# Employee Shuttle

Shuttle boarding system for the plant: 12 minibuses taking about 88 employees from pickup stops to the plant in the morning and back home in the evening.

It is **one website** that works on any phone (Android or iPhone) and on a PC. Nothing is installed from an app store, and there are no store fees. People can add it to their home screen to open it like an app. It does **not** track the location of buses, drivers or employees.

- **Drivers** see today's trips, scan each employee's QR code (or tap their name), and tap **Leave this stop**. Anyone not checked in is marked as missed.
- **Employees** see their trip and pickup stop, show a QR code that changes every 30 seconds, can say "I'm not riding this trip", get "your bus is coming next" when the bus leaves the stop before theirs, and can WhatsApp the driver.
- **The dispatcher** (on a PC) sees today's trips, who boarded, who missed the bus (with a WhatsApp button for each), alerts such as delays and SOS, and manages shifts, buses, stops, routes, people and attendance exports for Excel.

Pages for drivers and employees are in Arabic and English (right-to-left for Arabic). The dispatcher pages are in English.

## Parts

| Folder | What it is |
| --- | --- |
| `web/` | The website (React). After sign-in each person sees the pages for their role. |
| `supabase/` | The backend: database, access rules, trip logic and scheduled jobs, self-hosted on a server at the plant. |
| `docs/INSTALL.md` | Step-by-step install guide for plant IT. |

## How a day works

1. At 20:00 the server creates tomorrow's trips and passenger lists from the plan.
2. The driver opens the website, taps **Start trip**, and at each stop scans QR codes or taps names, then taps **Leave this stop**.
3. Leaving a stop marks anyone not checked in as missed, alerts them and the dispatcher, and tells the people at the next stop that the bus is coming.
4. Evening: everyone checks in at the plant gate; each drop-off is recorded as the bus leaves their stop.

## Weak signal

The driver page saves every action on the phone first and sends it when signal returns (it retries every 20 seconds). QR codes are checked on the driver's phone itself, so boarding never waits for the network. The employee QR code also works without signal once it has been opened once.

## Development

```sh
# backend: migrations + end-to-end trip scenario on a throwaway PostgreSQL
PGHOST=localhost PGUSER=postgres supabase/tests/run.sh

# website
cd web && npm ci && npm test && npm run build   # output in web/dist
npm run dev                                      # local preview
```
