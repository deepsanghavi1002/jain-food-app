# Raspberry Pi Deployment

This app can run directly on a Raspberry Pi and sit behind Cloudflare Tunnel (`cloudflared`).

## 1. Install Node.js on the Pi

As of May 8, 2026, the current Node.js LTS release is `v24.15.0`.

If your Raspberry Pi OS is 64-bit, the cleanest path is the official Node.js ARM64 binary:

```bash
cd /tmp
curl -fsSLO https://nodejs.org/dist/v24.15.0/node-v24.15.0-linux-arm64.tar.xz
sudo mkdir -p /usr/local/lib/nodejs
sudo tar -xJf node-v24.15.0-linux-arm64.tar.xz -C /usr/local/lib/nodejs
echo 'export PATH=/usr/local/lib/nodejs/node-v24.15.0-linux-arm64/bin:$PATH' >> ~/.bashrc
echo 'export PATH=/usr/local/lib/nodejs/node-v24.15.0-linux-arm64/bin:$PATH' >> ~/.zshrc
export PATH=/usr/local/lib/nodejs/node-v24.15.0-linux-arm64/bin:$PATH
node -v
npm -v
```

If your Pi is running 32-bit Raspberry Pi OS, use the distro packages instead:

```bash
sudo apt update
sudo apt install -y nodejs npm
node -v
npm -v
```

## 2. Install the app on the Pi

Copy the project to the Pi, for example:

```bash
rsync -av /path/to/jain-food-map/ pi@YOUR_PI:/opt/jain-food-map
```

## 3. Add the runtime environment file

Copy the example env file and adjust it if needed:

```bash
cd /opt/jain-food-map
cp deploy/raspberry-pi/jain-food-map.env.example deploy/raspberry-pi/jain-food-map.env
```

Recommended values for a Cloudflare Tunnel setup:

- `HOST=127.0.0.1`
- `PORT=4173`
- `COOKIE_SECURE=true`

Recommended values for direct LAN access such as `http://pinas.local:4173`:

- `HOST=0.0.0.0`
- `PORT=4173`
- `COOKIE_SECURE=false`

## 4. Start the app manually once

```bash
cd /opt/jain-food-map
./start.sh
```

Check:

```bash
curl http://127.0.0.1:4173/api/health
```

## 5. Install the systemd service

```bash
sudo cp deploy/raspberry-pi/jain-food-map.service /etc/systemd/system/jain-food-map.service
sudo systemctl daemon-reload
sudo systemctl enable --now jain-food-map
sudo systemctl status jain-food-map
```

## 6. Point Cloudflare Tunnel at the local app

Use the example in [cloudflared-ingress.example.yml](/Users/deepsanghavi/projects/jain-food-map/deploy/raspberry-pi/cloudflared-ingress.example.yml) and route your hostname to:

```text
http://127.0.0.1:4173
```

Then restart or reload `cloudflared` on the Pi.

## 7. Where the data lives

Shared app data is stored in:

`/opt/jain-food-map/data/db.json`

Back that file up if you care about the crowdsourced content.

## Notes

- Sessions are stored in memory, so a service restart logs users out.
- The default service file runs as the `pi` user. Change that if your Pi uses a different app user.
