#!/usr/bin/env bash
# Usage: backup.sh https://your.domain   Run it hourly from cron on another machine.
# Keeps one copy of the live settings and log per day, for 90 days.
set -euo pipefail
DIR="$HOME/calisthenics-backups"
mkdir -p "$DIR"
tmp=$(mktemp "$DIR/.new.XXXXXX")
trap 'rm -f "$tmp"' EXIT
curl -fsS -m 30 --retry 3 "${1:?address of the app}/api/today" |
  python3 -c 'import json,sys; d=json.load(sys.stdin); assert isinstance(d["log"], list); json.dump({"settings": d["settings"], "log": d["log"]}, sys.stdout, indent=2)' > "$tmp"
mv "$tmp" "$DIR/$(date +%F).json"
find "$DIR" -name '20*.json' -mtime +90 -delete
