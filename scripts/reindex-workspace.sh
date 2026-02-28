#!/usr/bin/env bash
set -euo pipefail

ROOT="/root/.openclaw/workspace/hindsight-pageindex"
LOG_DIR="$ROOT/logs"
STATE_DIR="$ROOT/state"
STATE_FILE="$STATE_DIR/reindex-state"
mkdir -p "$LOG_DIR" "$STATE_DIR"

cd "$ROOT"
set -a
source .env
set +a

if ! /usr/bin/curl -fsS "http://127.0.0.1:${PORT:-8787}/health" >/dev/null 2>&1; then
  echo "[$(date -Is)] runtime unhealthy" >> "$LOG_DIR/reindex.log"
  echo 1 > "$STATE_FILE"
  exit 1
fi

set +e
/usr/bin/flock -n /tmp/hindsight-reindex.lock /usr/bin/npm run ingest:workspace >> "$LOG_DIR/reindex.log" 2>&1
rc=$?
set -e

if [ "$rc" -eq 0 ]; then
  echo 0 > "$STATE_FILE"
  exit 0
fi

prev=0
[ -f "$STATE_FILE" ] && prev=$(cat "$STATE_FILE" 2>/dev/null || echo 0)
cur=$((prev + 1))
echo "$cur" > "$STATE_FILE"

echo "[$(date -Is)] reindex failed (count=$cur)" >> "$LOG_DIR/reindex.log"
if [ "$cur" -ge 2 ]; then
  echo "[$(date -Is)] ALERT: reindex failed twice consecutively" >> "$LOG_DIR/alerts.log"
fi

exit "$rc"
