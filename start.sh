#!/usr/bin/env bash
# Start MOSS Manga Studio in the FOREGROUND.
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
  echo "No terminal emulator found. Open a terminal and run: cd '$BASE' && ./start.sh" >&2
  exit 1
fi

cd "$BASE"

PORT="${PORT:-5123}"
while [ "$#" -gt 0 ]; do
  case "$1" in
    --port|-p) PORT="$2"; shift 2 ;;
    --port=*) PORT="${1#--port=}"; shift ;;
    *) echo "Usage: ./start.sh [--port 5123]" >&2; exit 1 ;;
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

export HOST=127.0.0.1
export PORT
echo "Starting MOSS Manga Studio on http://127.0.0.1:${PORT}  (Ctrl+C to stop)"
exec node server.mjs
