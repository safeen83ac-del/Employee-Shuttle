# Shuttle tracker

Employee shuttle system for the plant: 12 minibuses taking about 88 employees from pickup stops near home to the plant in the morning and back in the evening.

- **Phone app** (`mobile/`, Android and iPhone, English and Arabic): drivers start a trip, share the bus location, and check passengers in by QR scan or by tapping their name. Employees see their bus live, get "bus is near" alerts, show a rotating QR code, and can say they are not riding.
- **Dispatcher dashboard** (`dashboard/`, web): live map of all buses, today's trips and no-shows, routes, stops, assignments, people, and attendance exports for Excel.
- **Backend** (`supabase/`): database, access rules, trip logic and push alerts, self-hosted on a server at the plant.

Design plan: see the project's design document. Install guide: [docs/INSTALL.md](docs/INSTALL.md).

## How a day works

1. At 20:00 the server creates tomorrow's trips and passenger lists from the plan.
2. Morning: the driver taps **Start trip**. The bus location is shared until **End trip**. Waiting employees get an alert when the bus is about 1.5 km away.
3. At each stop the driver scans QR codes or taps names, then taps **Leave this stop**. Anyone not checked in is marked missed, and both they and the dispatcher are alerted.
4. Evening: everyone checks in at the plant gate; each drop-off is recorded as the bus leaves their stop.

## Works with weak signal

The driver phone saves every GPS point and every check-in first and uploads when signal returns. QR codes are checked on the driver phone itself, so boarding never waits for the network. The employee QR code also works without signal.

## Privacy

Only the driver phone sends location, and only during a trip. Employees never send theirs and only see their own bus while it runs. Home addresses are not stored, only pickup stops. GPS detail is deleted after 90 days.

## Development

```sh
# database: migrations + end-to-end scenario test on a throwaway PostgreSQL
PGHOST=localhost PGUSER=postgres supabase/tests/run.sh

# phone app
cd mobile && npm ci && npm run typecheck && npm test && npx expo start

# dashboard
cd dashboard && npm ci && npm run build
```

The phone app uses native modules (background location, camera), so test it in a development build (`npx expo run:android` or an EAS development build), not Expo Go.
