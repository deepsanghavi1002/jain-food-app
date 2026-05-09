# Raspberry Pi Deployment

This app can run directly on a Raspberry Pi and sit behind Cloudflare Tunnel (`cloudflared`).

## 1. Install the app on the Pi

Copy the project to the Pi, for example:

```bash
rsync -av /path/to/jain-food-map/ pi@YOUR_PI:/opt/jain-food-map
```

Make sure Node.js is available on the Pi shell:

```bash
node -v
```

## 2. Add the runtime environment file

Copy the example env file and adjust it if needed:

```bash
cd /opt/jain-food-map
cp deploy/raspberry-pi/jain-food-map.env.example deploy/raspberry-pi/jain-food-map.env
```

Recommended values for a Cloudflare Tunnel setup:

- `HOST=127.0.0.1`
- `PORT=4173`
- `COOKIE_SECURE=true`

## 3. Start the app manually once

```bash
cd /opt/jain-food-map
./start.sh
```

Check:

```bash
curl http://127.0.0.1:4173/api/health
```

## 4. Install the systemd service

```bash
sudo cp deploy/raspberry-pi/jain-food-map.service /etc/systemd/system/jain-food-map.service
sudo systemctl daemon-reload
sudo systemctl enable --now jain-food-map
sudo systemctl status jain-food-map
```

## 5. Point Cloudflare Tunnel at the local app

Use the example in [cloudflared-ingress.example.yml](/Users/deepsanghavi/projects/jain-food-map/deploy/raspberry-pi/cloudflared-ingress.example.yml) and route your hostname to:

```text
http://127.0.0.1:4173
```

Then restart or reload `cloudflared` on the Pi.

## 6. Where the data lives

Shared app data is stored in:

`/opt/jain-food-map/data/db.json`

Back that file up if you care about the crowdsourced content.

## Notes

- Sessions are stored in memory, so a service restart logs users out.
- The default service file runs as the `pi` user. Change that if your Pi uses a different app user.
