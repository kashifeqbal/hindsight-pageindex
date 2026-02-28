#!/usr/bin/env bash
set -euo pipefail

ROOT="/root/.openclaw/workspace/hindsight-pageindex"
LOG_DIR="$ROOT/logs"
mkdir -p "$LOG_DIR"

cd "$ROOT"
set -a
source .env
set +a

if /usr/bin/curl -fsS "http://127.0.0.1:${PORT:-8787}/health" >/dev/null 2>&1; then
  echo "[$(date -Is)] health ok" >> "$LOG_DIR/health.log"
  exit 0
fi

echo "[$(date -Is)] health failed, restarting service" >> "$LOG_DIR/health.log"
/usr/bin/systemctl restart hindsight-pageindex.service
sleep 2

if /usr/bin/curl -fsS "http://127.0.0.1:${PORT:-8787}/health" >/dev/null 2>&1; then
  echo "[$(date -Is)] health recovered after restart" >> "$LOG_DIR/health.log"
  exit 0
fi

echo "[$(date -Is)] ALERT: service unhealthy after restart" >> "$LOG_DIR/alerts.log"
exit 1
