#!/bin/bash
# Run on the VPS as root from the repo (after git pull + backend build).
set -euo pipefail
ROOT="${LIVESHOW_ROOT:-/var/www/liveshow}"
UNIT_DIR="$ROOT/deploy/systemd"

if [[ ! -f "$ROOT/backend/dist/main.js" ]]; then
    echo "Hiányzik $ROOT/backend/dist/main.js — előbb: cd backend && npm run build" >&2
    exit 1
fi
if [[ ! -x "$UNIT_DIR/liveshow-api-watchdog.sh" ]]; then
    chmod +x "$UNIT_DIR/liveshow-api-watchdog.sh"
fi

install -d /var/lib/liveshow
install -m 644 "$UNIT_DIR/liveshow-api.service" /etc/systemd/system/liveshow-api.service
install -m 644 "$UNIT_DIR/liveshow-api-watchdog.service" /etc/systemd/system/liveshow-api-watchdog.service
install -m 644 "$UNIT_DIR/liveshow-api-watchdog.timer" /etc/systemd/system/liveshow-api-watchdog.timer
install -m 644 "$UNIT_DIR/liveshow-api-watchdog-keeper.service" /etc/systemd/system/liveshow-api-watchdog-keeper.service
install -m 644 "$UNIT_DIR/liveshow-api-watchdog-keeper.timer" /etc/systemd/system/liveshow-api-watchdog-keeper.timer

# Az API-t a PM2 futtatja. A systemd egység csak második példányt indítana a 3200-as porton.
systemctl daemon-reload
systemctl disable --now liveshow-api.service || true
systemctl enable --now liveshow-api-watchdog.timer
systemctl enable --now liveshow-api-watchdog-keeper.timer
sleep 2
curl -sS --max-time 8 http://127.0.0.1:3200/health || true
echo
systemctl --no-pager --full status liveshow-api-watchdog.timer | head -n 12
