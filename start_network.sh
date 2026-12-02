#!/usr/bin/env bash
# Start MOSS Manga Studio on ALL network interfaces in the FOREGROUND.
# Double-clicking this file from a file manager re-launches it inside a visible
# terminal window. Press Ctrl+C in that window to stop the server.
set -e

SELF="$(readlink -f "$0" 2>/dev/null || printf '%s' "$0")"
BASE="$(cd "$(dirname "$SELF")" && pwd)"
ARGS=$(printf ' %q' "$@")

# No controlling terminal (e.g. double-clicked): open a real terminal and run there.
if [ -z "${MOSS_LAUNCHED_TERMINAL:-}" ] && [ ! -t 1 ]; then
  export MOSS_LAUNCHED_TERMINAL=1
  CMD="cd $(printf %q "$BASE") && MOSS_LAUNCHED_TERMINAL=1 $(printf %q "$SELF")$ARGS; echo; echo 'Studio stopped. Press Enter to close this window.'; read -r _; exec bash"
  for term in gnome-terminal xfce4-terminal konsole mate-terminal lxterminal tilix xterm kitty alacritty; do
    if command -v "$term" >/dev/null 2>&1; then
      case "$term" in
        gnome-terminal) "$term" -- bash -lc "$CMD" ;;
        xfce4-terminal|mate-terminal|lxterminal|tilix) "$term" -e "bash -lc $(printf %q "$CMD")" ;;
        *) "$term" -e bash -lc "$CMD" ;;
      esac
      exit 0
    fi
  done
  echo "No terminal emulator found. Open a terminal and run: cd '$BASE' && ./start_network.sh" >&2
  exit 1
fi

cd "$BASE"

PORT="${PORT:-5123}"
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
