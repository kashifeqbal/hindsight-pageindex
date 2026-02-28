#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VENDOR_DIR="$ROOT/vendor"
PAGEINDEX_DIR="$VENDOR_DIR/PageIndex"

mkdir -p "$VENDOR_DIR"
if [ ! -d "$PAGEINDEX_DIR/.git" ]; then
  git clone --depth=1 https://github.com/VectifyAI/PageIndex.git "$PAGEINDEX_DIR"
fi

cd "$ROOT"
python3 -m venv .venv
source .venv/bin/activate
pip install --upgrade pip
pip install -r "$PAGEINDEX_DIR/requirements.txt"

echo "Done. Next:"
echo "1) cp .env.example .env"
echo "2) set CHATGPT_API_KEY + API_TOKEN in .env"
echo "3) npm run start"
