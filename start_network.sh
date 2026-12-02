#!/usr/bin/env bash
# Start the studio in the FOREGROUND and listen on ALL network interfaces,
# so phones/tablets/laptops on the same Wi-Fi can open it too.
# Press Ctrl+C here to stop the server cleanly.
set -e
cd "$(dirname "$0")"

PORT=5123
while [ "$#" -gt 0 ]; do
  case "$1" in
    --port|-p) PORT="$2"; shift 2 ;;
    --port=*) PORT="${1#--port=}"; shift ;;
    *) echo "Usage: ./start_network.sh [--port 5123]" >&2; exit 1 ;;
  esac
done

if ! command -v node >/dev/null 2>&1; then
  echo "Node not found. Please install Node 22 or newer first." >&2
  exit 1
fi

if [ ! -f config/config.json ]; then
  echo "First run - generating default config..."
  node manga.mjs doctor --no-update
fi

LAN_IP=$(hostname -I 2>/dev/null | awk '{print $1}')
if [ -z "$LAN_IP" ]; then
  LAN_IP=$(ip -4 -o addr show scope global 2>/dev/null | awk '{print $4}' | cut -d/ -f1 | head -1)
fi
[ -z "$LAN_IP" ] && LAN_IP="<this-machine-IP>"

export HOST=0.0.0.0
export PORT
echo "Starting MOSS Manga Studio on the local network..."
echo "  This device:  http://127.0.0.1:${PORT}"
echo "  Other devices: http://${LAN_IP}:${PORT}"
echo "  (Allow port ${PORT} through the firewall if other devices cannot connect.)"
echo "  Press Ctrl+C here to stop the server."
exec node server.mjs
