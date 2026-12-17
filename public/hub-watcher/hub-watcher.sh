#!/usr/bin/env bash
# Gomez Report Hub — Mac watcher.
# Asks the hub every POLL_SECONDS whether jobs are waiting (plain HTTPS, no AI cost).
# When the hub says run=true it starts ONE Claude Code run that drains the queue,
# waits for it to finish, then keeps polling. launchd keeps this script alive forever.
# Between runs it also: keeps the AutoCheck tab active (reload every KEEPALIVE_MINUTES while
# the person is idle), shows a Mac notification if AutoCheck signs out, and updates itself
# (prompt.md before every run, this script hourly) from the hub.
set -u

WATCHER_VERSION="1.1.1"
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
KEEPALIVE_MINUTES="${KEEPALIVE_MINUTES:-10}"   # 0 disables the keep-alive
KEEPALIVE_IDLE_SECONDS="${KEEPALIVE_IDLE_SECONDS:-120}"   # never reload while the person is using the Mac
KEEPALIVE_MATCH="${KEEPALIVE_MATCH:-autocheck.com}"
AUTO_UPDATE="${AUTO_UPDATE:-1}"
SELF="$HOME_DIR/hub-watcher.sh"
STATE_URL="$HOME_DIR/keepalive.url"


poll() {
  curl -sS --max-time 20 \
    -H "Authorization: Bearer $WATCHER_TOKEN" \
    -H "X-Watcher-Version: $WATCHER_VERSION" \
    "$HUB_URL/api/hub/v1/agent/poll"
}

# ---------- self-update ----------
update_prompt() {
  [ "$AUTO_UPDATE" = "1" ] || return 0
  local tmp="$HOME_DIR/.prompt.new"
  if curl -fsS --max-time 20 "$HUB_URL/hub-watcher/prompt.md" -o "$tmp" 2>/dev/null \
     && grep -q "Report Hub runner" "$tmp"; then
    if ! cmp -s "$tmp" "$PROMPT_FILE"; then mv -f "$tmp" "$PROMPT_FILE"; log "prompt.md updated from the hub"; fi
  fi
  rm -f "$tmp"
}

last_self_check=0
update_self() {
  [ "$AUTO_UPDATE" = "1" ] || return 0
  local now; now=$(date +%s)
  [ $((now - last_self_check)) -ge 3600 ] || return 0
  last_self_check=$now
  local tmp="$HOME_DIR/.watcher.new"
  if curl -fsS --max-time 20 "$HUB_URL/hub-watcher/hub-watcher.sh" -o "$tmp" 2>/dev/null \
     && bash -n "$tmp" 2>/dev/null && grep -q '^WATCHER_VERSION=' "$tmp"; then
    local v; v="$(sed -n 's/^WATCHER_VERSION="\(.*\)"/\1/p' "$tmp")"
    # Only move forward: a newer version number, never a downgrade.
    if [ -n "$v" ] && [ "$v" != "$WATCHER_VERSION" ] \
       && [ "$(printf '%s\n%s\n' "$WATCHER_VERSION" "$v" | sort -t. -k1,1n -k2,2n -k3,3n | tail -1)" = "$v" ]; then
      chmod 755 "$tmp"; mv -f "$tmp" "$SELF"
      log "watcher updated $WATCHER_VERSION -> $v, restarting"
      trap - INT TERM EXIT
      exec /bin/bash "$SELF"
    fi
  fi
  rm -f "$tmp"
}

# ---------- AutoCheck keep-alive ----------
idle_seconds() {
  ioreg -c IOHIDSystem 2>/dev/null | awk '/HIDIdleTime/ {print int($NF/1000000000); exit}'
}

notify() {
  osascript -e "display notification \"$1\" with title \"Report Hub\" sound name \"Funk\"" >/dev/null 2>&1 || true
}

last_keepalive=0
logged_out_notified=0
keepalive() {
  local force="${1:-}"
  [ "$KEEPALIVE_MINUTES" -gt 0 ] 2>/dev/null || [ -n "$force" ] || return 0
  local now; now=$(date +%s)
  local idle; idle="$(idle_seconds)"; idle="${idle:-0}"
  if [ -z "$force" ]; then
    [ $((now - last_keepalive)) -ge $((KEEPALIVE_MINUTES * 60)) ] || return 0
    pgrep -xq "Google Chrome" || return 0            # never launch Chrome
  fi
  # Runs on schedule whether or not the person is using the Mac (waiting for an idle Mac meant
  # it never ran on a Mac in use, and AutoCheck timed out). While the Mac is in use, the tab the
  # person is looking at (active tab of the front Chrome window, Chrome frontmost) is left alone.
  local busy=1; [ "$idle" -ge "$KEEPALIVE_IDLE_SECONDS" ] && busy=0; [ -n "$force" ] && busy=0
  last_keepalive=$now
  local saved=""; [ -f "$STATE_URL" ] && saved="$(cat "$STATE_URL")"
  # Reload every AutoCheck tab (all windows). If none is open, reopen the last good page in a
  # background tab. Prints "url<TAB>title" per tab after the reload.
  local out
  out="$(osascript - "$KEEPALIVE_MATCH" "$saved" "$busy" 2>&1 <<'OSA'
on run argv
  set needle to item 1 of argv
  set fallback to item 2 of argv
  set busy to (item 3 of argv) is "1"
  set found to {}
  set inUse to 0
  tell application "Google Chrome"
    set skipTab to missing value
    if busy and frontmost and (count of windows) > 0 then set skipTab to id of active tab of window 1
    repeat with w in windows
      repeat with t in tabs of w
        if (URL of t) contains needle then
          if skipTab is not missing value and (id of t) is skipTab then
            set inUse to inUse + 1
          else
            reload t
            set end of found to t
          end if
        end if
      end repeat
    end repeat
    if (count of found) is 0 and inUse > 0 then return "IN_USE"
    if (count of found) is 0 and fallback is not "" and not busy and (count of windows) > 0 then
      set t to make new tab at end of tabs of window 1 with properties {URL:fallback}
      set end of found to t
    end if
  end tell
  delay 8
  set res to ""
  tell application "Google Chrome"
    repeat with t in found
      set res to res & (URL of t) & tab & (title of t) & linefeed
    end repeat
  end tell
  return res
end run
OSA
)" || { log "keep-alive: Chrome automation failed: $(printf '%s' "$out" | head -c 200)"; return 0; }
  if [ -z "$out" ]; then log "keep-alive: no AutoCheck tab open"; return 0; fi
  if [ "$out" = "IN_USE" ]; then return 0; fi   # the person is on the AutoCheck tab right now
  local signed_out=0 good_url=""
  while IFS=$'\t' read -r url title; do
    [ -z "$url" ] && continue
    if printf '%s %s' "$url" "$title" | grep -Eqi 'login|log in|sign ?in|signin|session (has )?expired'; then
      signed_out=1
    else
      good_url="$url"
    fi
  done <<< "$out"
  if [ -n "$good_url" ]; then printf '%s' "$good_url" > "$STATE_URL"; fi
  if [ "$signed_out" = "1" ] && [ -z "$good_url" ]; then
    log "keep-alive: AutoCheck shows a sign-in page"
    if [ "$logged_out_notified" = "0" ]; then
      notify "AutoCheck cerro sesion. Inicia sesion en Chrome para que los reportes sigan."
      logged_out_notified=1
    fi
  else
    [ "$logged_out_notified" = "1" ] && log "keep-alive: AutoCheck signed in again"
    logged_out_notified=0
    log "keep-alive: AutoCheck tab refreshed (idle ${idle}s, in use: $busy)"
  fi
}

run_claude() {
  local reason="$1"
  update_prompt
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

# One-shot keep-alive check (install.sh --keepalive-test): runs once in front of the person,
# which also triggers macOS's one-time "allow control of Google Chrome" prompt.
if [ "${1:-}" = "--keepalive-once" ]; then
  LOG=/dev/stdout
  keepalive force
  exit 0
fi

# Only one watcher at a time (a stale lock from a crash is cleared when its pid is gone).
if ! mkdir "$LOCK" 2>/dev/null; then
  old="$(cat "$LOCK/pid" 2>/dev/null || true)"
  # After a self-update this same process exec()s the new script and keeps its pid and lock.
  if [ -n "$old" ] && [ "$old" != "$$" ] && kill -0 "$old" 2>/dev/null; then echo "Watcher already running (pid $old)"; exit 0; fi
  rm -rf "$LOCK"; mkdir "$LOCK"
fi
echo $$ > "$LOCK/pid"
trap 'rm -rf "$LOCK"; log "watcher stopped"; exit 0' INT TERM EXIT

log "watcher $WATCHER_VERSION started (poll ${POLL_SECONDS}s, hub $HUB_URL)"
failures=0
while true; do
  rotate_log
  update_self
  keepalive
  body="$(poll 2>>"$LOG")"; rc=$?
  if [ $rc -ne 0 ] || ! printf '%s' "$body" | grep -q '"run"'; then
    failures=$((failures + 1))
    [ $((failures % 15)) -eq 1 ] && log "poll failed ($failures in a row): $(printf '%s' "$body" | tr -s '\n\r' ' ' | head -c 200)"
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
