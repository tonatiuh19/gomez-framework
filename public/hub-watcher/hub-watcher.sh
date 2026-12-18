#!/usr/bin/env bash
# Gomez Report Hub — Mac watcher.
# Asks the hub every POLL_SECONDS whether jobs are waiting (plain HTTPS, no AI cost).
# When the hub says run=true it starts ONE Claude Code run that drains the queue,
# waits for it to finish, then keeps polling. launchd keeps this script alive forever.
# Between runs it also: keeps the AutoCheck tab active (reload every KEEPALIVE_MINUTES while
# the person is idle), shows a Mac notification if AutoCheck signs out, and updates itself
# (prompt.md before every run, this script hourly) from the hub.
set -u

WATCHER_VERSION="1.4.0"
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
KEEPALIVE_IDLE_SECONDS="${KEEPALIVE_IDLE_SECONDS:-120}"   # below this the Mac counts as in use: the tab on screen is not reloaded
KEEPALIVE_MATCH="${KEEPALIVE_MATCH:-autocheck.com myfreescorenow.com}"   # sites kept signed in (space-separated)
KEEPALIVE_OPEN_CHROME="${KEEPALIVE_OPEN_CHROME:-1}"   # reopen Chrome (in the background) if it was quit
KEEP_AWAKE="${KEEP_AWAKE:-1}"   # 1 = keep the Mac from idle-sleeping while the watcher runs (built-in caffeinate)
AUTO_LOGIN="${AUTO_LOGIN:-1}"   # 1 = sign back in to AutoCheck with the login saved in the macOS Keychain (install.sh --set-autocheck-login)
AUTO_LOGIN_MINUTES="${AUTO_LOGIN_MINUTES:-30}"   # at most one attempt per this many minutes
AUTO_LOGIN_MAX_FAILURES="${AUTO_LOGIN_MAX_FAILURES:-3}"   # then stop trying until a person signs in (avoids locking the account)
KEYCHAIN_SERVICE="gomez-hub-autocheck"
idle=0
AUTO_UPDATE="${AUTO_UPDATE:-1}"
SELF="$HOME_DIR/hub-watcher.sh"


# Sign-in state the keep-alive last saw per hub provider, reported to the hub on every poll.
# Files older than 30 min are not reported (the state is no longer known).
SESSION_PROVIDERS="autocheck.com=autocheck"
session_header() {
  local pair site provider f st h=""
  for pair in $SESSION_PROVIDERS; do
    site="${pair%%=*}"; provider="${pair#*=}"; f="$HOME_DIR/session.$site"
    [ -f "$f" ] || continue
    [ $(( $(date +%s) - $(stat -f %m "$f" 2>/dev/null || echo 0) )) -le 1800 ] || continue
    st="$(cat "$f")"
    case "$st" in ok|login_required) h="${h:+$h,}$provider=$st" ;; esac
  done
  printf '%s' "$h"
}
set_session() { printf '%s' "$2" > "$HOME_DIR/session.$1"; }

poll() {
  curl -sS --max-time 20 \
    -H "Authorization: Bearer $WATCHER_TOKEN" \
    -H "X-Watcher-Version: $WATCHER_VERSION" \
    -H "X-Watcher-Sessions: $(session_header)" \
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
# Label used in logs and notifications for a keep-alive site.
site_label() {
  case "$1" in
    autocheck.com) echo "AutoCheck" ;;
    myfreescorenow.com) echo "MyFreeScoreNow" ;;
    *) echo "$1" ;;
  esac
}
# Pre-1.2.0 kept a single AutoCheck URL in keepalive.url.
if [ -f "$HOME_DIR/keepalive.url" ] && [ ! -f "$HOME_DIR/keepalive.autocheck.com.url" ]; then
  mv -f "$HOME_DIR/keepalive.url" "$HOME_DIR/keepalive.autocheck.com.url"
fi

# Reload the tabs of one site. Args: site busy. Prints nothing; logs the outcome.
keepalive_site() {
  local site="$1" busy="$2" label; label="$(site_label "$site")"
  local state="$HOME_DIR/keepalive.$site.url" flag="$HOME_DIR/keepalive.$site.signedout"
  local saved=""; [ -f "$state" ] && saved="$(cat "$state")"
  local out
  # Reload every tab of the site (all windows), except the one the person is looking at while
  # the Mac is in use. If none is open, reopen the last good page in a background tab — only
  # when that cannot pull Chrome in front of the person. Prints "url<TAB>title" per tab.
  out="$(osascript - "$site" "$saved" "$busy" 2>&1 <<'OSA'
on run argv
  set needle to item 1 of argv
  set fallback to item 2 of argv
  set busy to (item 3 of argv) is "1"
  set found to {}
  set inUse to 0
  tell application "Google Chrome"
    set isFront to frontmost
    set skipTab to missing value
    if busy and isFront and (count of windows) > 0 then set skipTab to id of active tab of window 1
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
    if (count of found) is 0 and fallback is not "" and not (busy and isFront) then
      if (count of windows) is 0 then make new window
      set t to make new tab at end of tabs of window 1 with properties {URL:fallback}
      set end of found to t
    end if
  end tell
  if (count of found) is 0 then return ""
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
)" || { log "keep-alive: $label: Chrome automation failed: $(printf '%s' "$out" | tr -s '\n\r' ' ' | head -c 200)"; return 0; }
  if [ -z "$out" ]; then log "keep-alive: $label: no tab open"; return 0; fi
  [ "$out" = "IN_USE" ] && return 0   # the person is on that tab right now
  local signed_out=0 good_url=""
  while IFS=$'\t' read -r url title; do
    [ -z "$url" ] && continue
    if printf '%s %s' "$url" "$title" | grep -Eqi 'login|log in|sign ?in|signin|session (has )?expired'; then
      signed_out=1
    else
      good_url="$url"
    fi
  done <<< "$out"
  if [ -n "$good_url" ]; then printf '%s' "$good_url" > "$state"; fi
  if [ "$signed_out" = "1" ] && [ -z "$good_url" ]; then
    log "keep-alive: $label shows a sign-in page"
    if [ "$site" = "autocheck.com" ] && autologin; then
      set_session "$site" ok
      if [ -f "$flag" ]; then rm -f "$flag"; fi
      return 0
    fi
    set_session "$site" login_required
    if [ ! -f "$flag" ]; then
      notify "$label cerro sesion. Inicia sesion en Chrome para que los reportes sigan."
      : > "$flag"
    fi
  else
    set_session "$site" ok
    rm -f "$HOME_DIR/autologin.failures"
    if [ -f "$flag" ]; then log "keep-alive: $label signed in again"; rm -f "$flag"; fi
    log "keep-alive: $label tab refreshed (idle ${idle}s, in use: $busy)"
  fi
}

# ---------- AutoCheck auto-login ----------
# The login lives in the macOS Keychain (service gomez-hub-autocheck, accounts customer_id,
# username, password), saved by `install.sh --set-autocheck-login`. It is read inside the
# AppleScript (JXA) process, so it never appears in a command line, the log or the hub.
# Needs Chrome → View → Developer → Allow JavaScript from Apple Events.
# Returns 0 only when the sign-in page is gone after submitting.
autologin() {
  [ "$AUTO_LOGIN" = "1" ] || return 1
  security find-generic-password -s "$KEYCHAIN_SERVICE" -a password >/dev/null 2>&1 || {
    log "auto-login: no AutoCheck login saved (run install.sh --set-autocheck-login)"; return 1; }
  local fails=0 last=0 now; now=$(date +%s)
  [ -f "$HOME_DIR/autologin.failures" ] && fails="$(cat "$HOME_DIR/autologin.failures")"
  [ -f "$HOME_DIR/autologin.last" ] && last="$(cat "$HOME_DIR/autologin.last")"
  if [ "${fails:-0}" -ge "$AUTO_LOGIN_MAX_FAILURES" ]; then
    log "auto-login: paused after $fails failed attempts — a person must sign in once"; return 1
  fi
  if [ $((now - ${last:-0})) -lt $((AUTO_LOGIN_MINUTES * 60)) ]; then return 1; fi
  printf '%s' "$now" > "$HOME_DIR/autologin.last"
  local res
  res="$(osascript -l JavaScript - "$KEYCHAIN_SERVICE" 2>&1 <<'JXA'
function run(argv) {
  var svc = argv[0];
  var app = Application.currentApplication(); app.includeStandardAdditions = true;
  function kc(acct) {
    try { return app.doShellScript("security find-generic-password -w -s " + svc + " -a " + acct); } catch (e) { return ""; }
  }
  var host = /^https:\/\/([a-z0-9-]+\.)*autocheck\.com(\/|$)/i;
  var signin = /login|log in|sign ?in|signin|session (has )?expired/i;
  var chrome = Application("Google Chrome");
  var tab = null;
  var ws = chrome.windows();
  for (var i = 0; i < ws.length && !tab; i++) {
    var ts = ws[i].tabs();
    for (var j = 0; j < ts.length; j++) {
      var u = ts[j].url(), t = ts[j].title();
      if (host.test(u) && signin.test(u + " " + t)) { tab = ts[j]; break; }
    }
  }
  if (!tab) return "no_signin_tab";
  var cfg = { customerId: kc("customer_id"), username: kc("username"), password: kc("password") };
  if (!cfg.password) return "no_password";
  var js = "(function(c){" +
    "var vis=function(e){return e&&e.offsetParent!==null&&!e.disabled&&!e.readOnly;};" +
    "if(document.querySelector('iframe[src*=captcha],.g-recaptcha,.h-captcha,[data-sitekey]'))return 'captcha';" +
    "var pw=[].slice.call(document.querySelectorAll('input[type=password]')).filter(vis)[0];" +
    "if(!pw){return /code|verif|one-time|two-step|2-step|authenticat/i.test(document.body.innerText||document.body.textContent)?'mfa':'no_form';}" +
    "var form=pw.form||document;" +
    "var texts=[].slice.call(form.querySelectorAll('input:not([type]),input[type=text],input[type=email],input[type=tel],input[type=number]')).filter(vis);" +
    "var lbl=function(e){return ((e.name||'')+' '+(e.id||'')+' '+(e.placeholder||'')+' '+(e.getAttribute('aria-label')||'')+' '+((e.labels&&e.labels[0]&&e.labels[0].textContent)||'')).toLowerCase();};" +
    "var cust=texts.filter(function(e){return /customer|client|account|company/.test(lbl(e));})[0];" +
    "var user=texts.filter(function(e){return e!==cust&&/user|login|email/.test(lbl(e));})[0];" +
    "if(!cust&&!user){if(texts.length>=2){cust=texts[0];user=texts[1];}else if(texts.length===1){user=texts[0];}}" +
    "else if(!user){user=texts.filter(function(e){return e!==cust;})[0];}" +
    "var setv=function(el,v){var d=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');d.set.call(el,v);" +
    "el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));};" +
    "if(cust&&c.customerId)setv(cust,c.customerId);if(user&&c.username)setv(user,c.username);setv(pw,c.password);" +
    "var btn=form.querySelector('button[type=submit],input[type=submit]')||[].slice.call(form.querySelectorAll('button,a')).filter(function(b){return /sign ?in|log ?in/i.test(b.textContent);})[0];" +
    "if(btn){btn.click();}else if(pw.form){pw.form.requestSubmit?pw.form.requestSubmit():pw.form.submit();}else{return 'no_submit';}" +
    "return 'submitted';})(" + JSON.stringify(cfg) + ")";
  var r;
  try { r = tab.execute({ javascript: js }); }
  catch (e) { return /JavaScript|Apple Events/i.test(String(e)) ? "js_disabled" : "error: " + String(e).slice(0, 120); }
  if (r !== "submitted") return String(r);
  delay(10);
  var u2 = tab.url(), t2 = tab.title();
  if (!host.test(u2)) return "left_autocheck";
  if (signin.test(u2 + " " + t2)) {
    var mfa = tab.execute({ javascript: "/code|verif|one-time|two-step|2-step|authenticat/i.test(document.body.innerText||document.body.textContent)&&!document.querySelector('input[type=password]')?'mfa':'still_signin'" });
    return String(mfa);
  }
  return "ok";
}
JXA
)"
  res="$(printf '%s' "$res" | tr -s '\n\r' ' ' | head -c 200)"
  case "$res" in
    ok)
      rm -f "$HOME_DIR/autologin.failures"
      log "auto-login: AutoCheck signed in again"
      notify "AutoCheck: sesion iniciada de nuevo automaticamente."
      return 0 ;;
    mfa|captcha)
      printf '%s' "$AUTO_LOGIN_MAX_FAILURES" > "$HOME_DIR/autologin.failures"
      log "auto-login: AutoCheck asked for $res — a person must sign in"
      notify "AutoCheck pide codigo de verificacion. Inicia sesion en Chrome."
      return 1 ;;
    js_disabled)
      log "auto-login: Chrome blocks scripts — enable Chrome > View > Developer > Allow JavaScript from Apple Events"
      notify "Activa en Chrome: Ver > Opciones para desarrolladores > Permitir JavaScript de Apple Events."
      return 1 ;;
    no_signin_tab|no_password) log "auto-login: skipped ($res)"; return 1 ;;
    *)
      fails=$(( ${fails:-0} + 1 )); printf '%s' "$fails" > "$HOME_DIR/autologin.failures"
      log "auto-login: failed ($res), attempt $fails of $AUTO_LOGIN_MAX_FAILURES"
      return 1 ;;
  esac
}

keepalive() {
  local force="${1:-}"
  [ "$KEEPALIVE_MINUTES" -gt 0 ] 2>/dev/null || [ -n "$force" ] || return 0
  local now; now=$(date +%s)
  if [ -z "$force" ]; then
    [ $((now - last_keepalive)) -ge $((KEEPALIVE_MINUTES * 60)) ] || return 0
  fi
  last_keepalive=$now
  if ! pgrep -xq "Google Chrome"; then
    if [ "$KEEPALIVE_OPEN_CHROME" != "1" ]; then return 0; fi
    # Chrome was quit or crashed: without it the sites time out. Reopen it in the background
    # (-g: does not come to the front); the per-site step below reopens each saved page.
    log "keep-alive: Chrome was not running — reopening it"
    open -g -a "Google Chrome" || { log "keep-alive: could not open Chrome"; return 0; }
    local i; for i in 1 2 3 4 5 6 7 8 9 10; do pgrep -xq "Google Chrome" && break; sleep 1; done
    sleep 8   # let Chrome restore its windows
  fi
  idle="$(idle_seconds)"; idle="${idle:-0}"
  # While the Mac is in use, the tab on screen is left alone (see keepalive_site).
  local busy=1; [ "$idle" -ge "$KEEPALIVE_IDLE_SECONDS" ] && busy=0; [ -n "$force" ] && busy=0
  local site
  for site in $KEEPALIVE_MATCH; do keepalive_site "$site" "$busy"; done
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

# Keep the Mac awake (idle sleep only; the display may still turn off) for as long as this
# process lives. caffeinate -w exits by itself when the watcher stops. After a self-update
# (exec keeps the same pid) the existing caffeinate is reused instead of starting a second one.
if [ "$KEEP_AWAKE" = "1" ] && command -v caffeinate >/dev/null 2>&1; then
  if ! pgrep -f "caffeinate -i -w $$\$" >/dev/null 2>&1; then
    caffeinate -i -w $$ >/dev/null 2>&1 &
    log "keep-awake: Mac idle sleep blocked while the watcher runs"
  fi
fi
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
