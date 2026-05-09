# Jain Food Map

A small full-stack app for crowdsourcing Jain-friendly food listings. Users can create an account, browse shared map data, add restaurants and dish options, and help verify existing listings when menus or kitchen practices change.

## Features

- Shared restaurant data stored on the server instead of browser-only storage
- Account creation and login with hashed passwords and cookie sessions
- Add new Jain-friendly restaurants with dish-level notes
- Mark listings as verified or flag them for review when something changes
- Activity feed that shows recent community contributions
- Leaflet map with search and filters for verified and review-needed listings

## Run it locally

```bash
cd /Users/deepsanghavi/projects/jain-food-map
./start.sh
```

Then open `http://localhost:4173`.

If `node` is not available in your shell, `start.sh` will automatically fall back to the Node binary bundled with Codex at `/Applications/Codex.app/Contents/Resources/node`.

## Raspberry Pi deploy

There is a deployment bundle in [deploy/raspberry-pi](/Users/deepsanghavi/projects/jain-food-map/deploy/raspberry-pi) with:

- a `systemd` service file
- an environment file example
- a Pi-specific deployment guide

For a Cloudflare Tunnel setup, use `HOST=127.0.0.1` and `COOKIE_SECURE=true` so the app only listens locally on the Pi while cookies stay secure for the public HTTPS URL served through Cloudflare.

If you want to open the app directly on your LAN at something like `http://pinas.local:4173`, use `HOST=0.0.0.0` and `COOKIE_SECURE=false` instead.

## Notes

- Data is stored in [/Users/deepsanghavi/projects/jain-food-map/data/db.json](/Users/deepsanghavi/projects/jain-food-map/data/db.json).
- Sessions are kept in server memory, so users will need to log in again after a server restart.
- The app seeds a few sample restaurants the first time the server starts.
