# Installing the shuttle system at the plant

This guide is for plant IT. Everything below runs on one server inside the plant; no app data is stored outside it.

## What you need

| Item | Minimum for 12 buses and about 100 people |
| --- | --- |
| Server | Linux (Ubuntu 24.04 recommended), 4 CPU cores, 8 GB RAM, 100 GB disk, on a UPS |
| Software | Docker with Docker Compose |
| Network | A public HTTPS address the phones can reach from the road (for example `shuttle.yourplant.com`), forwarded to the server. Only port 443 needs to be open. |
| Certificate | A valid TLS certificate for that address (Let's Encrypt is fine) |
| Accounts (for publishing the phone app) | Apple Developer account (iPhone) and Google Play Console account (Android) |

Outside services the system still uses, and what they receive:

- **Map tiles** (`tile.openstreetmap.org` by default): only which map squares a screen shows. For the full rollout, host your own tile server and set `VITE_MAP_TILE_URL` / `mapTileUrl` to it; OpenStreetMap's public servers are meant for light use only.
- **Push alerts** (Expo push service, which forwards to Google and Apple): only the alert title and text, such as "Your bus is near". No locations or attendance.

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
- `DASHBOARD_PASSWORD` = a strong password (for Supabase Studio, the admin console)
- Turn off public sign-ups: `DISABLE_SIGNUP=true` (accounts are created by the dispatcher only)

Start it and check every service is healthy:

```sh
sh run.sh start
docker compose ps
```

## 2. Load the shuttle database

Copy this repository's `supabase/migrations/*.sql` files and run them in order against the database (Supabase Studio → SQL editor, or `psql` with the `POSTGRES_PASSWORD` from `.env`; see the "Accessing Postgres" page of the Supabase guide for the connection string). Then set the plant settings:

```sql
alter database postgres set app.timezone = 'Asia/Baghdad';
alter database postgres set app.push_url = 'http://api-gw:8000/functions/v1/push';
alter database postgres set app.push_key = '<SERVICE_ROLE_KEY from .env>';
```

If `create extension pg_cron` fails, enable it in Studio → Database → Extensions and run migration `..._0004` again.

## 3. Install the server functions

```sh
cp -r <this repo>/supabase/functions/push        volumes/functions/push
cp -r <this repo>/supabase/functions/admin-users volumes/functions/admin-users
sh run.sh restart functions
```

## 4. Create the first dispatcher

In Studio → Authentication → Add user: email `<staff id>@staff.shuttle.local` (for example `d001@staff.shuttle.local`), a password, and "Auto confirm". Then in the SQL editor:

```sql
insert into profiles (id, full_name, staff_id, role, language)
select id, 'Dispatcher name', 'D001', 'dispatcher', 'ar' from auth.users where email = 'd001@staff.shuttle.local';
```

All other people are added from the dispatcher dashboard (People page).

## 5. Publish the dispatcher dashboard

```sh
cd dashboard
cp .env.example .env      # set the public address, the ANON_KEY from .env, and the plant's map position
npm ci && npm run build   # output in dashboard/dist
```

Serve `dashboard/dist` with any web server (nginx, or behind the same HTTPS proxy under `/dispatch`). It is a static site; it holds no secrets.

## 6. Build the phone app

Set `extra.supabaseUrl` and `extra.supabaseAnonKey` in `mobile/app.json`, then build with Expo's cloud build service:

```sh
cd mobile
npm ci
npx eas-cli@latest init          # creates the Expo project and fills extra.eas.projectId (needed for push)
npx eas-cli@latest build --platform all
```

For the pilot, install on test phones through TestFlight (iPhone) and an internal testing track (Android). Background location must be "Allow all the time" on Android and "Always" on iPhone for drivers. Google Play asks for a short video and explanation of background location use before public release.

## 7. Daily operation

- Trips for tomorrow are created automatically at 20:00 plant time from the routes and assignments.
- Trips a driver forgets to end are closed automatically after 3 hours.
- Detailed GPS points older than 90 days are deleted every night.

## Backups

Back up the Postgres volume daily (for example `pg_dump` from a cron job to another machine). Keep at least 30 days.
