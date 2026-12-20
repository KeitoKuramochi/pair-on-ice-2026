#!/bin/bash
# 学習した A とゲームを一度に起動する（Mac・Linux）。止めるときは Ctrl+C
#   bash model/start.sh   → http://localhost:8770/
cd "$(dirname "$0")/.."
PY=model/.venv/bin/python; [ -x "$PY" ] || PY=python3
[ -f model/weights/base_text/config.json ] || { echo "先に準備: $PY model/setup.py"; exit 1; }
$PY model/serve.py & SP=$!
trap 'kill $SP 2>/dev/null' EXIT
until curl -s localhost:8771/health >/dev/null; do kill -0 $SP 2>/dev/null || { echo "A の起動に失敗"; exit 1; }; sleep 2; done
node demo/server.mjs
