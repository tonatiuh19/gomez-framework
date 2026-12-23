#!/usr/bin/env bash
# Installs the Gomez Report Hub watcher on this Mac (runs at login, restarts if it stops).
# Usage: bash install.sh            (asks for the watcher token)
#        bash install.sh --test     (one foreground Claude run, to check permissions)
#        bash install.sh --keepalive-test   (refresh the AutoCheck tab once; allow Chrome control when asked)
#        bash install.sh --set-autocheck-login   (save the AutoCheck login in the macOS Keychain for auto-login)
#        bash install.sh --clear-autocheck-login (remove it; auto-login stops)
#        bash install.sh --set-mfsn-login    (same for the MyFreeScoreNow affiliate portal)
#        bash install.sh --clear-mfsn-login
# Re-running it updates the watcher files and keeps the saved token.
set -euo pipefail

SRC="$(cd "$(dirname "$0")" && pwd)"
HOME_DIR="$HOME/.gomez-hub-watcher"
LABEL="com.gomez.hub-watcher"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
HUB_URL="${HUB_URL:-https://www.go-mez.com}"

mkdir -p "$HOME_DIR" "$HOME/Library/LaunchAgents"
chmod 700 "$HOME_DIR"
# Files next to this script (repo checkout) or downloaded from the hub (curl install).
for f in hub-watcher.sh prompt.md; do
  if [ -f "$SRC/$f" ]; then cp "$SRC/$f" "$HOME_DIR/$f"
  else curl -fsSL --max-time 30 "$HUB_URL/hub-watcher/$f" -o "$HOME_DIR/$f"
  fi
done
chmod 755 "$HOME_DIR/hub-watcher.sh"

if [ "${1:-}" = "--keepalive-test" ]; then
  echo "Checking the AutoCheck and MyFreeScoreNow tabs once. If macOS asks to allow control of Google Chrome, click Allow."
  /bin/bash "$HOME_DIR/hub-watcher.sh" --keepalive-once
  exit $?
fi

KC_SERVICE="gomez-hub-autocheck"
if [ "${1:-}" = "--set-autocheck-login" ]; then
  echo "Saving the AutoCheck login in this Mac's Keychain (encrypted; never sent to the hub)."
  printf "AutoCheck Customer ID (leave empty if the page has none): "; read -r CUST
  printf "AutoCheck username: "; read -r USERNAME_IN
  [ -n "$USERNAME_IN" ] || { echo "Username is required."; exit 1; }
  security add-generic-password -U -s "$KC_SERVICE" -a customer_id -w "$CUST" >/dev/null
  security add-generic-password -U -s "$KC_SERVICE" -a username -w "$USERNAME_IN" >/dev/null
  echo "Now type the AutoCheck password (it is not shown; macOS asks twice):"
  # -w as the last argument makes security prompt for it, so it never appears in a command line.
  security add-generic-password -U -s "$KC_SERVICE" -a password -w || { echo "Password not saved."; exit 1; }
  rm -f "$HOME_DIR/autologin.autocheck.com.failures" "$HOME_DIR/autologin.autocheck.com.last"
  echo "Saved. Also enable in Chrome: View > Developer > Allow JavaScript from Apple Events."
  echo "Test now (AutoCheck tab on the sign-in page):  bash $0 --keepalive-test"
  exit 0
fi
if [ "${1:-}" = "--clear-autocheck-login" ]; then
  for a in customer_id username password; do security delete-generic-password -s "$KC_SERVICE" -a "$a" >/dev/null 2>&1 || true; done
  echo "AutoCheck login removed from the Keychain. Auto-login is off."
  exit 0
fi

KC_MFSN="gomez-hub-mfsn"
if [ "${1:-}" = "--set-mfsn-login" ]; then
  echo "Saving the MyFreeScoreNow affiliate portal login in this Mac's Keychain (encrypted; never sent to the hub)."
  printf "MyFreeScoreNow email: "; read -r USERNAME_IN
  [ -n "$USERNAME_IN" ] || { echo "Email is required."; exit 1; }
  security add-generic-password -U -s "$KC_MFSN" -a username -w "$USERNAME_IN" >/dev/null
  echo "Now type the MyFreeScoreNow password (it is not shown; macOS asks twice):"
  security add-generic-password -U -s "$KC_MFSN" -a password -w || { echo "Password not saved."; exit 1; }
  rm -f "$HOME_DIR/autologin.myfreescorenow.com.failures" "$HOME_DIR/autologin.myfreescorenow.com.last"
  echo "Saved. Also enable in Chrome: View > Developer > Allow JavaScript from Apple Events."
  echo "Test now:  bash $0 --keepalive-test"
  exit 0
fi
if [ "${1:-}" = "--clear-mfsn-login" ]; then
  for a in username password; do security delete-generic-password -s "$KC_MFSN" -a "$a" >/dev/null 2>&1 || true; done
  echo "MyFreeScoreNow login removed from the Keychain. Its auto-login is off."
  exit 0
fi

if [ "${1:-}" = "--test" ]; then
  # shellcheck disable=SC1091
  . "$HOME_DIR/config"
  echo "Running one Claude pass in the foreground…"
  "$CLAUDE_BIN" -p "$(cat "$HOME_DIR/prompt.md")" ${CLAUDE_EXTRA_ARGS:---chrome} \
    --allowedTools "mcp__claude_ai_Gomez_Framework" "mcp__claude-in-chrome" --output-format text
  exit $?
fi

CLAUDE_BIN="$(command -v claude || true)"
for c in "$HOME/.local/bin/claude" "$HOME/.claude/local/claude" /opt/homebrew/bin/claude /usr/local/bin/claude; do
  [ -z "$CLAUDE_BIN" ] && [ -x "$c" ] && CLAUDE_BIN="$c"
done
if [ -z "$CLAUDE_BIN" ]; then
  echo "Claude Code is not installed. Install it first:  curl -fsSL https://claude.ai/install.sh | bash"
  echo "Then run:  claude   (sign in with your Claude account once), and run this installer again."
  exit 1
fi

if [ -f "$HOME_DIR/config" ] && grep -q '^WATCHER_TOKEN=gmza_' "$HOME_DIR/config" && [ "${1:-}" != "--new-token" ]; then
  echo "Keeping the existing watcher token (use --new-token to replace it)."
  TOKEN="$(sed -n 's/^WATCHER_TOKEN=//p' "$HOME_DIR/config")"
else
  printf "Paste the watcher token (gmza_…, input hidden): "
  read -rs TOKEN; echo
fi
if ! printf '%s' "$TOKEN" | grep -Eq '^gmza_[0-9A-Za-z]{40}$'; then echo "That is not a watcher token."; exit 1; fi

echo "Checking the token with the hub…"
if ! curl -fsS --max-time 20 -H "Authorization: Bearer $TOKEN" "$HUB_URL/api/hub/v1/agent/poll" >/dev/null; then
  echo "The hub rejected the token or is unreachable."; exit 1
fi

umask 077
cat > "$HOME_DIR/config" <<CFG
HUB_URL=$HUB_URL
WATCHER_TOKEN=$TOKEN
CLAUDE_BIN=$CLAUDE_BIN
POLL_SECONDS=20
MAX_RUN_MINUTES=45
CLAUDE_EXTRA_ARGS=--chrome
KEEPALIVE_MINUTES=10
KEEPALIVE_IDLE_SECONDS=120
KEEPALIVE_MATCH="autocheck.com myfreescorenow.com"
KEEPALIVE_OPEN_CHROME=1
KEEP_AWAKE=1
AUTO_LOGIN=1
AUTO_UPDATE=1
CFG

cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/bash</string><string>$HOME_DIR/hub-watcher.sh</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>30</integer>
  <key>ProcessType</key><string>Background</string>
  <key>EnvironmentVariables</key>
  <dict><key>PATH</key><string>$(dirname "$CLAUDE_BIN"):/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string></dict>
  <key>StandardOutPath</key><string>$HOME_DIR/launchd.out</string>
  <key>StandardErrorPath</key><string>$HOME_DIR/launchd.err</string>
</dict>
</plist>
PL

# bootout returns before launchd has fully unloaded the old job; bootstrapping too
# early fails with "Bootstrap failed: 5: Input/output error". Wait until it is gone,
# then retry the bootstrap a few times.
DOMAIN="gui/$(id -u)"
launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
for _ in $(seq 1 20); do
  launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1 || break
  sleep 0.5
done
loaded=0
for _ in 1 2 3 4 5; do
  if launchctl bootstrap "$DOMAIN" "$PLIST" 2>/dev/null; then loaded=1; break; fi
  # Already loaded (e.g. launchd re-registered it): restart it on the new files instead.
  if launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; then
    launchctl kickstart -k "$DOMAIN/$LABEL" && loaded=1 && break
  fi
  sleep 2
done
if [ "$loaded" != 1 ]; then
  echo "Could not start the watcher service. Run this installer again in a minute."; exit 1
fi
launchctl enable "$DOMAIN/$LABEL"
echo "Installed. The watcher runs now and at every login."
echo "Log:    tail -f $HOME_DIR/watcher.log"
echo "Test:   bash $0 --test   (one Claude pass in front of you)"
echo "Keep-alive check:  bash $0 --keepalive-test"
echo "Auto-login (optional):  bash $0 --set-autocheck-login   and   --set-mfsn-login"
