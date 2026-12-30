#!/bin/bash
# Starts, opens and stops the installed app. Called by My Learning Hub.app.
# Usage: hub.sh open | stop | status
set -u

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
APP="$ROOT/app"
STATE="$ROOT/server.state" # "<process id> <port>"
LOG="$ROOT/server.log"

fail() { echo "$1" >&2; exit 1; }

is_up() { curl -fsS -m 2 "http://127.0.0.1:$1/api/health" >/dev/null 2>&1; }

# Sets PID and PORT if the server we started is still running.
find_server() {
  PID="" PORT=""
  [ -f "$STATE" ] && read -r PID PORT < "$STATE"
  # A process id can be reused by another program, so check it is ours.
  [ -n "$PID" ] && ps -p "$PID" -o command= 2>/dev/null | grep -qF "$APP/server/app.py"
}

port_is_free() { ! nc -z 127.0.0.1 "$1" >/dev/null 2>&1; }

start_server() {
  [ -x "$ROOT/venv/bin/python" ] && "$ROOT/venv/bin/python" -c "" 2>/dev/null \
    || fail "Part of the app is missing. Run the installer again. Your library is safe."
  PORT=""
  for candidate in 5001 5002 5003 5004 5005 5006 5007 5008 5009; do
    if port_is_free "$candidate"; then PORT="$candidate"; break; fi
  done
  [ -n "$PORT" ] || fail "Ports 5001 to 5009 are all in use. Quit another program and try again."

  # Apps opened from Finder get a short PATH that leaves out Homebrew, where ffmpeg usually is.
  export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"
  export LEARNING_HUB_DATA_DIR="$ROOT/library" APP_PORT="$PORT" PYTHONDONTWRITEBYTECODE=1
  (umask 077; : > "$LOG")
  cd "$APP" || fail "The app folder is missing. Run the installer again. Your library is safe."
  nohup "$ROOT/venv/bin/python" "$APP/server/app.py" >> "$LOG" 2>&1 < /dev/null &
  PID=$!
  echo "$PID $PORT" > "$STATE"

  for _ in $(seq 1 120); do
    is_up "$PORT" && return
    kill -0 "$PID" 2>/dev/null || break
    sleep 0.25
  done
  kill "$PID" 2>/dev/null
  rm -f "$STATE"
  fail "$(tail -n 1 "$LOG" | cut -c1-200)

The full log is in $LOG"
}

open_window() {
  local url="http://127.0.0.1:$PORT" browser
  # A browser's app mode gives the hub its own window with no tabs or address bar.
  for browser in "Google Chrome" "Microsoft Edge" "Brave Browser"; do
    if [ -d "/Applications/$browser.app" ]; then
      open -na "$browser" --args "--app=$url" "--window-size=1360,860" && return
    fi
  done
  open "$url"
}

stop_server() {
  if find_server; then
    kill "$PID" 2>/dev/null
    for _ in $(seq 1 40); do kill -0 "$PID" 2>/dev/null || break; sleep 0.1; done
    kill -9 "$PID" 2>/dev/null
  fi
  rm -f "$STATE"
}

case "${1:-}" in
  open)
    if ! { find_server && is_up "$PORT"; }; then stop_server; start_server; fi
    [ "${HUB_NO_WINDOW:-}" = 1 ] || open_window
    ;;
  stop) stop_server ;;
  status) if find_server; then echo "Running at http://127.0.0.1:$PORT"; else echo "Not running"; fi ;;
  *) fail "Usage: hub.sh open | stop | status" ;;
esac
