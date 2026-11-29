#!/bin/sh
set -e

# Start in-container Redis so caching, rate limits, and session invalidation run in <1ms
if command -v redis-server >/dev/null 2>&1; then
  redis-server --daemonize yes --bind 127.0.0.1 --port 6379 --maxmemory 256mb --maxmemory-policy allkeys-lru --save "" || true
  export REDIS_URL="${REDIS_URL:-redis://127.0.0.1:6379/0}"
fi

export ENV="${ENV:-production}"
export TRUST_PROXY_HEADERS="${TRUST_PROXY_HEADERS:-true}"

exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-7860}" --workers 1
