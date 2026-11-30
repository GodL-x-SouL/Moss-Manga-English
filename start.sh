#!/usr/bin/env bash
# Linux/macOS equivalent of start.bat — starts the preview server in the background.
# Usage: ./start.sh          -> serve at http://127.0.0.1:5123
#        ./start.sh --open   -> also open the browser (needs xdg-open / open)
#        ./start.sh --port 5124
set -e
cd "$(dirname "$0")"

if ! command -v node >/dev/null 2>&1; then
  echo "Node not found. Please install Node 22 or newer first."
  exit 1
fi

if [ ! -f config/config.json ]; then
  echo "First run - generating default config..."
  node manga.mjs doctor
fi

node manga.mjs serve "$@"
