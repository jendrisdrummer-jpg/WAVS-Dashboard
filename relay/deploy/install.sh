#!/bin/bash
# WAVS Relay: one-time setup (and later updates) on a fresh Ubuntu 24.04 server.
# deploy.sh runs this for you on the server, as root, after copying the relay to /opt/wavs-relay.
#
#   bash /opt/wavs-relay/deploy/install.sh relay.wavspro.com
#
# Safe to run again: it only installs what's missing and restarts the relay.
set -euo pipefail

DOMAIN="${1:?usage: install.sh <domain, e.g. relay.wavspro.com>}"
APP=/opt/wavs-relay
USER_NAME=wavsrelay

echo "== Installing FFmpeg, Node.js, Caddy and the firewall (first time takes a few minutes)"
export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
# A new droplet often runs its own updates for the first few minutes: wait for them instead of failing.
APT=(apt-get -q -o DPkg::Lock::Timeout=600)
need=()
for p in ffmpeg nodejs caddy ufw; do dpkg -s "$p" >/dev/null 2>&1 || need+=("$p"); done
if [ ${#need[@]} -gt 0 ]; then
  "${APT[@]}" update
  "${APT[@]}" install -y "${need[@]}"
fi
node -e 'if (+process.versions.node.split(".")[0] < 18) { console.error("Node.js 18 or newer needed"); process.exit(1) }'

echo "== Relay user and folders"
id "$USER_NAME" >/dev/null 2>&1 || useradd --system --home "$APP" --shell /usr/sbin/nologin "$USER_NAME"
mkdir -p "$APP/data"
chown -R "$USER_NAME:$USER_NAME" "$APP"
[ -f "$APP/.env" ] && chmod 600 "$APP/.env"

echo "== Relay service (starts on boot, restarts itself if it ever stops)"
cat > /etc/systemd/system/wavs-relay.service <<EOF
[Unit]
Description=WAVS Relay
After=network-online.target
Wants=network-online.target

[Service]
User=$USER_NAME
WorkingDirectory=$APP
Environment=RELAY_HOST=127.0.0.1
ExecStart=/usr/bin/node $APP/server.js
Restart=always
RestartSec=2
KillSignal=SIGTERM
TimeoutStopSec=10

[Install]
WantedBy=multi-user.target
EOF

echo "== HTTPS for $DOMAIN (Caddy gets the certificate from Let's Encrypt by itself)"
cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
	request_body {
		max_size 64MB
	}
	reverse_proxy 127.0.0.1:8095
}
EOF

echo "== Firewall: only SSH and HTTPS in"
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw --force enable >/dev/null

systemctl daemon-reload
systemctl enable --now wavs-relay >/dev/null 2>&1
systemctl restart wavs-relay
systemctl enable caddy >/dev/null 2>&1
systemctl reload-or-restart caddy

sleep 2
if curl -fsS http://127.0.0.1:8095/health >/dev/null; then
  echo "== Relay is running."
else
  echo "!! The relay didn't start. Last lines of its log:"
  journalctl -u wavs-relay -n 20 --no-pager
  exit 1
fi
