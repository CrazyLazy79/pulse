#!/usr/bin/env bash
# Pulse launcher — starts the local news server (if it isn't already up) and
# opens it in your default browser.
#
# It runs entirely on its own: no terminal window left open, no agent, no
# Freebuff. Point a .desktop shortcut at this file and Pulse behaves like any
# other app.
#
#   ./launch.sh              start and open Pulse
#   ./launch.sh --no-open    start without opening a browser
#   ./launch.sh status       is it running, and where?
#   ./launch.sh stop         stop the server this launcher started
#
#   PULSE_PORT=5200 ./launch.sh    prefer another port

set -uo pipefail

DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
RUN_DIR="$DIR/.run"
LOG="$RUN_DIR/pulse.log"
PIDFILE="$RUN_DIR/pulse.pid"
PREFERRED_PORT="${PULSE_PORT:-5173}"
LAST_PORT=$((PREFERRED_PORT + 11))

DO_OPEN=1
ACTION=start

for arg in "$@"; do
  case "$arg" in
    stop | --stop) ACTION=stop ;;
    status | --status) ACTION=status ;;
    --no-open) DO_OPEN=0 ;;
    -h | --help)
      sed -n '2,17p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *)
      echo "Unknown option: $arg (try --help)" >&2
      exit 2
      ;;
  esac
done

# ── helpers ────────────────────────────────────────────────────────────────

# Desktop environments launch with a bare PATH, so look a little wider than
# `command -v node` before giving up.
find_node() {
  local candidate
  if command -v node >/dev/null 2>&1; then
    command -v node
    return 0
  fi
  for candidate in \
    /usr/local/bin/node \
    /usr/bin/node \
    /bin/node \
    /snap/bin/node \
    "$HOME/.local/bin/node" \
    "$HOME/.volta/bin/node"; do
    if [ -x "$candidate" ]; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  for candidate in \
    "$HOME"/.nvm/versions/node/*/bin/node \
    "$HOME"/.fnm/node-versions/*/installation/bin/node; do
    if [ -x "$candidate" ]; then
      printf '%s\n' "$candidate"
      return 0
    fi
  done
  return 1
}

health() {
  local port="$1"
  if command -v curl >/dev/null 2>&1; then
    curl -fsS --max-time 2 "http://127.0.0.1:$port/api/health" 2>/dev/null | grep -q '"ok":true'
  elif [ -n "${NODE_BIN:-}" ]; then
    "$NODE_BIN" -e 'fetch(process.argv[1]).then(r=>r.json()).then(j=>process.exit(j&&j.ok?0:1)).catch(()=>process.exit(1))' \
      "http://127.0.0.1:$port/api/health" >/dev/null 2>&1
  else
    # No curl and no node: as a last resort, ask the shell for the socket.
    (exec 3<>"/dev/tcp/127.0.0.1/$port") >/dev/null 2>&1
  fi
}

running_port() {
  local p
  for ((p = PREFERRED_PORT; p <= LAST_PORT; p++)); do
    if health "$p"; then
      printf '%s' "$p"
      return 0
    fi
  done
  return 1
}

open_browser() {
  local url="$1" opener=""
  [ "$DO_OPEN" -eq 1 ] || return 0

  for candidate in xdg-open gio sensible-browser open; do
    if command -v "$candidate" >/dev/null 2>&1; then
      opener="$candidate"
      break
    fi
  done

  if [ -z "$opener" ]; then
    echo "Open $url in your browser." >&2
    return 0
  fi

  # setsid keeps the browser alive after this script (and any terminal) exits.
  if command -v setsid >/dev/null 2>&1; then
    setsid "$opener" "$url" >/dev/null 2>&1 &
  else
    "$opener" "$url" >/dev/null 2>&1 &
  fi
}

pid_alive() {
  [ -n "${1:-}" ] && kill -0 "$1" 2>/dev/null
}

pid_is_pulse() {
  local pid="$1" args
  args="$(ps -p "$pid" -o args= 2>/dev/null || true)"
  case "$args" in
    *server.mjs*) return 0 ;;
    *) return 1 ;;
  esac
}

fatal() {
  if command -v notify-send >/dev/null 2>&1; then
    notify-send --urgency=critical "Pulse could not start" "$1" >/dev/null 2>&1 || true
  fi
  echo "Pulse: $1" >&2
  exit 1
}

# ── actions ────────────────────────────────────────────────────────────────

if [ "$ACTION" = stop ]; then
  if [ ! -f "$PIDFILE" ]; then
    port="$(running_port || true)"
    if [ -n "$port" ]; then
      echo "Pulse is answering on http://localhost:$port but was not started by this launcher;"
      echo "stop the process that owns that port instead."
      exit 1
    fi
    echo "Pulse is not running."
    exit 0
  fi

  pid="$(cat "$PIDFILE" 2>/dev/null || true)"

  if ! pid_alive "$pid"; then
    rm -f "$PIDFILE"
    echo "Pulse is not running (cleared a stale pid file)."
    exit 0
  fi

  if ! pid_is_pulse "$pid"; then
    rm -f "$PIDFILE"
    echo "Refusing to kill pid $pid — it is not the Pulse server." >&2
    exit 1
  fi

  kill -TERM "$pid" 2>/dev/null || true
  for _ in $(seq 1 20); do
    pid_alive "$pid" || break
    sleep 0.25
  done
  pid_alive "$pid" && kill -KILL "$pid" 2>/dev/null || true
  rm -f "$PIDFILE"
  echo "Pulse stopped."
  exit 0
fi

if [ "$ACTION" = status ]; then
  port="$(running_port || true)"
  if [ -z "$port" ]; then
    echo "Pulse is not running."
    exit 1
  fi
  pid="$(cat "$PIDFILE" 2>/dev/null || true)"
  if pid_alive "$pid"; then
    echo "Pulse is running at http://localhost:$port (pid $pid)."
  else
    echo "Pulse is running at http://localhost:$port (started outside this launcher)."
  fi
  exit 0
fi

# ── start ──────────────────────────────────────────────────────────────────

NODE_BIN="$(find_node || true)"
if [ -z "$NODE_BIN" ]; then
  fatal "Node.js 18+ was not found. Install Node, then try again."
fi

if ! "$NODE_BIN" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 18 ? 0 : 1)' 2>/dev/null; then
  fatal "Node.js 18+ is required, but $("$NODE_BIN" -v 2>/dev/null || echo 'an old version') is first on PATH."
fi

# Already up? Just show it.
existing="$(running_port || true)"
if [ -n "$existing" ]; then
  echo "Pulse is already running at http://localhost:$existing"
  open_browser "http://localhost:$existing"
  exit 0
fi

# A pid file from a crashed run would only get in the way.
stale="$(cat "$PIDFILE" 2>/dev/null || true)"
if [ -n "$stale" ] && ! pid_alive "$stale"; then
  rm -f "$PIDFILE"
fi

mkdir -p "$RUN_DIR" || fatal "Could not create $RUN_DIR"

: >"$LOG"
rm -f "$PIDFILE"

# Start the server in a session of its own. Closing the terminal, the launcher,
# or whatever shell started it must not take Pulse down with it.
export PULSE_PID_FILE="$PIDFILE"
SERVER_PID=""
FORKED=0

if command -v setsid >/dev/null 2>&1 && setsid --fork true >/dev/null 2>&1; then
  PORT="$PREFERRED_PORT" setsid --fork "$NODE_BIN" "$DIR/server.mjs" >>"$LOG" 2>&1 &
  LAUNCH_PID=$!
  FORKED=1
elif command -v setsid >/dev/null 2>&1; then
  PORT="$PREFERRED_PORT" setsid "$NODE_BIN" "$DIR/server.mjs" >>"$LOG" 2>&1 &
  LAUNCH_PID=$!
else
  PORT="$PREFERRED_PORT" nohup "$NODE_BIN" "$DIR/server.mjs" >>"$LOG" 2>&1 &
  LAUNCH_PID=$!
fi

# The server reports the port it actually bound (it steps up when the preferred
# one is taken) and writes its own pid, so we never have to trust $! —
# `setsid --fork` does not hand the child pid back.
url=""
for i in $(seq 1 200); do
  sleep 0.25
  if [ -z "$url" ]; then
    url="$(grep -aoE 'http://localhost:[0-9]+' "$LOG" 2>/dev/null | tail -n 1 || true)"
  fi
  if [ -z "$SERVER_PID" ] && [ -f "$PIDFILE" ]; then
    SERVER_PID="$(cat "$PIDFILE" 2>/dev/null || true)"
  fi
  if [ -n "$url" ] && [ -n "$SERVER_PID" ]; then
    break
  fi
  if [ "$FORKED" -eq 0 ] && ! pid_alive "$LAUNCH_PID"; then
    break
  fi
  # No port and nothing on disk after ~10s means it never came up.
  if [ "$i" -ge 40 ] && [ -z "$url" ] && [ ! -f "$PIDFILE" ]; then
    break
  fi
done

if [ -z "$SERVER_PID" ] && [ "$FORKED" -eq 0 ] && pid_alive "$LAUNCH_PID"; then
  SERVER_PID="$LAUNCH_PID"
fi

if [ -z "$url" ] || [ -z "$SERVER_PID" ]; then
  tail -n 12 "$LOG" >&2 2>/dev/null || true
  rm -f "$PIDFILE"
  fatal "The server exited before it was ready. See $LOG"
fi

printf '%s\n' "$SERVER_PID" >"$PIDFILE"

port="${url##*:}"
ready=0
for _ in $(seq 1 40); do
  if health "$port"; then
    ready=1
    break
  fi
  sleep 0.25
done

if [ "$ready" -ne 1 ]; then
  tail -n 12 "$LOG" >&2 2>/dev/null || true
  rm -f "$PIDFILE"
  fatal "The server started but never answered on port $port."
fi

echo "Pulse is live at $url (pid $SERVER_PID)"
echo "Stop it with: $DIR/launch.sh stop"

open_browser "$url"
exit 0
