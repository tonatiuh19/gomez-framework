#!/usr/bin/env bash
# Removes the Gomez Report Hub watcher (keeps the log).
LABEL="com.gomez.hub-watcher"
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
rm -f "$HOME/Library/LaunchAgents/$LABEL.plist" "$HOME/.gomez-hub-watcher/config"
echo "Watcher removed. Log kept in ~/.gomez-hub-watcher/watcher.log"
