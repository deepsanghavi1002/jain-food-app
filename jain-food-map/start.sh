#!/usr/bin/env bash

set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT_ENV_FILE="$PROJECT_DIR/.env"
PI_ENV_FILE="$PROJECT_DIR/deploy/raspberry-pi/jain-food-map.env"

if [ -f "$ROOT_ENV_FILE" ]; then
  set -a
  . "$ROOT_ENV_FILE"
  set +a
elif [ -f "$PI_ENV_FILE" ]; then
  set -a
  . "$PI_ENV_FILE"
  set +a
fi

if command -v node >/dev/null 2>&1; then
  NODE_BIN="$(command -v node)"
elif [ -x "/Applications/Codex.app/Contents/Resources/node" ]; then
  NODE_BIN="/Applications/Codex.app/Contents/Resources/node"
else
  echo "Node.js was not found on PATH."
  echo "Install Node.js or run this project from Codex where the bundled Node binary is available."
  exit 1
fi

exec "$NODE_BIN" "$PROJECT_DIR/server.js"
