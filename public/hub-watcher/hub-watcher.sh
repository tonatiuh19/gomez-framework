#!/usr/bin/env bash
# Gomez Report Hub — Mac watcher.
# Asks the hub every POLL_SECONDS whether jobs are waiting (plain HTTPS, no AI cost).
# When the hub says run=true it starts ONE Claude Code run that drains the queue,
# waits for it to finish, then keeps polling. launchd keeps this script alive forever.
set -u

WATCHER_VERSION="1.0.0"
HOME_DIR="${GOMEZ_HUB_HOME:-$HOME/.gomez-hub-watcher}"
CONFIG="$HOME_DIR/config"
PROMPT_FILE="$HOME_DIR/prompt.md"
LOG="$HOME_DIR/watcher.log"
LOCK="$HOME_DIR/.lock"

log() { printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >> "$LOG"; }

# Keep the log under ~5 MB.
rotate_log() {
  if [ -f "$LOG" ] && [ "$(stat -f%z "$LOG" 2>/dev/null || echo 0)" -gt 5000000 ]; then
    mv -f "$LOG" "$LOG.1"
  fi
}

if [ ! -f "$CONFIG" ]; then echo "Missing $CONFIG — run install.sh" >&2; exit 1; fi
# shellcheck disable=SC1090
. "$CONFIG"
: "${HUB_URL:?}" "${WATCHER_TOKEN:?}" "${CLAUDE_BIN:?}"
POLL_SECONDS="${POLL_SECONDS:-20}"
MAX_RUN_MINUTES="${MAX_RUN_MINUTES:-45}"
CLAUDE_EXTRA_ARGS="${CLAUDE_EXTRA_ARGS:---chrome}"

# Only one watcher at a time (a stale lock from a crash is cleared when its pid is gone).
if ! mkdir "$LOCK" 2>/dev/null; then
  old="$(cat "$LOCK/pid" 2>/dev/null || true)"
  if [ -n "$old" ] && kill -0 "$old" 2>/dev/null; then echo "Watcher already running (pid $old)"; exit 0; fi
  rm -rf "$LOCK"; mkdir "$LOCK"
fi
echo $$ > "$LOCK/pid"
trap 'rm -rf "$LOCK"; log "watcher stopped"; exit 0' INT TERM EXIT

poll() {
  curl -sS --max-time 20 \
    -H "Authorization: Bearer $WATCHER_TOKEN" \
    -H "X-Watcher-Version: $WATCHER_VERSION" \
    "$HUB_URL/api/hub/v1/agent/poll"
}

run_claude() {
  local reason="$1"
  log "starting Claude run (reason: $reason)"
  local started; started=$(date +%s)
  # shellcheck disable=SC2086
  "$CLAUDE_BIN" -p "$(cat "$PROMPT_FILE")" $CLAUDE_EXTRA_ARGS \
      --allowedTools "mcp__claude_ai_Gomez_Framework" "mcp__claude-in-chrome" \
      --output-format text >> "$LOG" 2>&1 &
  local pid=$!
  # Watchdog: a stuck run is stopped; its job lease expires and the job goes back to the queue.
  ( sleep $((MAX_RUN_MINUTES * 60)); kill "$pid" 2>/dev/null && log "run exceeded ${MAX_RUN_MINUTES} min — stopped" ) &
  local dog=$!
  wait "$pid"; local code=$?
  kill "$dog" 2>/dev/null; wait "$dog" 2>/dev/null
  log "Claude run finished (exit $code, $(( $(date +%s) - started ))s)"
}

log "watcher $WATCHER_VERSION started (poll ${POLL_SECONDS}s, hub $HUB_URL)"
failures=0
while true; do
  rotate_log
  body="$(poll 2>>"$LOG")"; rc=$?
  if [ $rc -ne 0 ] || ! printf '%s' "$body" | grep -q '"run"'; then
    failures=$((failures + 1))
    [ $((failures % 15)) -eq 1 ] && log "poll failed ($failures in a row): $(printf '%s' "$body" | head -c 200)"
    sleep $(( POLL_SECONDS * (failures < 6 ? failures : 6) ))
    continue
  fi
  failures=0
  if printf '%s' "$body" | grep -q '"run":true'; then
    reason="$(printf '%s' "$body" | sed -n 's/.*"reason":"\([a-z_]*\)".*/\1/p')"
    run_claude "${reason:-jobs_waiting}"
    sleep 5   # short pause, then the next poll picks up anything that arrived meanwhile
    continue
  fi
  sleep "$POLL_SECONDS"
done
