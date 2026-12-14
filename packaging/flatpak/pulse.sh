#!/bin/sh
# Starts the Pulse server inside the Flatpak sandbox, then opens its window.

set -eu

DIR=/app/pulse
DATA="$XDG_DATA_HOME/pulse"
LOG="$XDG_RUNTIME_DIR/pulse-$$.log"

mkdir -p "$DATA"
export PULSE_DATA_DIR="$DATA"
export PORT=5190

"$DIR/bin/node" "$DIR/server.mjs" >"$LOG" 2>&1 &
SERVER_PID=$!

cleanup() {
  kill "$SERVER_PID" 2>/dev/null || true
  wait "$SERVER_PID" 2>/dev/null || true
  rm -f "$LOG"
}
trap cleanup EXIT INT TERM

URL=""
TRIES=0
while [ "$TRIES" -lt 120 ]; do
  URL="$(grep -oE 'http://localhost:[0-9]+' "$LOG" 2>/dev/null | tail -n 1 || true)"
  [ -n "$URL" ] && break
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then
    cat "$LOG" >&2
    exit 1
  fi
  sleep 0.1
  TRIES=$((TRIES + 1))
done

if [ -z "$URL" ]; then
  echo "Pulse server did not start." >&2
  cat "$LOG" >&2
  exit 1
fi

python3 "$DIR/webview.py" "$URL"
