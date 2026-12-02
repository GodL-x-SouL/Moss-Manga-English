#!/usr/bin/env bash
# Start the studio in the FOREGROUND so the terminal stays attached.
# Press Ctrl+C here to stop the server cleanly.
set -e
cd "$(dirname "$0")"

PORT=5123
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
