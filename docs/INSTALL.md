# Installing the shuttle system at the plant

This guide is for plant IT. Everything runs on one server inside the plant; all data stays there. There is no phone app to publish: drivers and employees use a website.

## What you need

| Item | Minimum for 12 buses and about 100 people |
| --- | --- |
| Server | Linux (Ubuntu 24.04 recommended), 2 CPU cores, 4 GB RAM, 50 GB disk, on a UPS |
| Software | Docker with Docker Compose, and nginx (or any web server) |
| Network | A public HTTPS address that phones can reach from the road, for example `shuttle.yourplant.com`, forwarded to the server. Only port 443 needs to be open. |
| Certificate | A valid TLS certificate for that address (Let's Encrypt is free). HTTPS is required: phones only allow the camera (QR scanning) on HTTPS pages. |

Outside services used: none for data. WhatsApp buttons simply open WhatsApp on the phone with the person's number; nothing is sent to WhatsApp by the server.

## 1. Install the backend (self-hosted Supabase)

Follow the official guide, summarised here: <https://supabase.com/docs/guides/self-hosting/docker>

```sh
git clone --depth 1 --branch self-hosted/v0.8.6 https://github.com/supabase/supabase
mkdir supabase-project && cp -rf supabase/docker/. supabase-project
cd supabase-project
cp .env.example .env
sh utils/generate-keys.sh
sh utils/add-new-auth-keys.sh
```

Edit `.env`:

- `SUPABASE_PUBLIC_URL`, `API_EXTERNAL_URL` and `SITE_URL` = your public HTTPS address
- `DASHBOARD_PASSWORD` = a strong password (for Supabase Studio, the admin console; keep Studio reachable only inside the plant)
- Turn off public sign-ups: `DISABLE_SIGNUP=true` (accounts are created by the dispatcher only)

Start it and check every service is healthy:

```sh
sh run.sh start
docker compose ps
```

## 2. Load the shuttle database

Run this repository's `supabase/migrations/*.sql` files in order (Supabase Studio → SQL editor, or `psql` with the `POSTGRES_PASSWORD` from `.env`; see the "Accessing Postgres" page of the Supabase guide). Then set the plant's time zone:

```sql
alter database postgres set app.timezone = 'Asia/Baghdad';
```

If `create extension pg_cron` fails, enable it in Studio → Database → Extensions and run migration `..._0004_jobs.sql` again.

## 3. Install the user-management function

```sh
cp -r <this repo>/supabase/functions/admin-users volumes/functions/admin-users
sh run.sh restart functions
```

## 4. Create the first dispatcher

In Studio → Authentication → Add user: email `<staff id>@staff.shuttle.local` (for example `d001@staff.shuttle.local`), a password, and "Auto confirm". Then in the SQL editor:

```sql
insert into profiles (id, full_name, staff_id, role, language)
select id, 'Dispatcher name', 'D001', 'dispatcher', 'ar' from auth.users where email = 'd001@staff.shuttle.local';
```

Everyone else is added from the website (People page).

## 5. Publish the website

```sh
cd web
cp .env.example .env      # set the public address and the ANON_KEY from the Supabase .env
npm ci && npm run build   # output in web/dist
```

Serve `web/dist` over HTTPS with nginx. Example (the backend API stays on the same address under `/rest`, `/auth`, `/realtime`, `/functions`):

```nginx
server {
  listen 443 ssl;
  server_name shuttle.yourplant.com;
  ssl_certificate     /etc/letsencrypt/live/shuttle.yourplant.com/fullchain.pem;
  ssl_certificate_key /etc/letsencrypt/live/shuttle.yourplant.com/privkey.pem;

  # website
  root /var/www/shuttle;            # copy web/dist here
  location / { try_files $uri /index.html; }
  location = /sw.js { add_header Cache-Control "no-cache"; }

  # backend (Supabase gateway on port 8000)
  location ~ ^/(rest|auth|realtime|functions|storage)/ {
    proxy_pass http://127.0.0.1:8000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
  }
}
```

With this layout, set `VITE_SUPABASE_URL=https://shuttle.yourplant.com` in `web/.env`.

## 6. Give people the link

Send the address (for example by WhatsApp) with their staff ID and first password. On the phone:

- **Android (Chrome):** open the link → menu ⋮ → "Add to Home screen".
- **iPhone (Safari):** open the link → Share → "Add to Home Screen".
- Drivers: allow the camera when asked (for QR scanning).

## 7. Daily operation

- Trips for tomorrow are created automatically at 20:00 plant time from the routes and assignments.
- Trips a driver forgets to end are closed automatically after 3 hours.
- In-app alerts older than 30 days are deleted every night.

## Backups

Back up the Postgres volume daily (for example `pg_dump` from a cron job to another machine). Keep at least 30 days.
