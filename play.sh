#!/usr/bin/env bash
set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

PORT="${PORT:-4173}"
URL="http://127.0.0.1:${PORT}/"

# Build if dist/ is missing
if [[ ! -d "$DIR/dist" ]]; then
  echo "Brak katalogu dist/ — buduję grę..."
  if [[ ! -d "$DIR/node_modules" ]]; then
    npm install
  fi
  npm run build
fi

SERVER_PID=""
cleanup() {
  if [[ -n "$SERVER_PID" ]] && kill -0 "$SERVER_PID" 2>/dev/null; then
    kill "$SERVER_PID" 2>/dev/null || true
  fi
}
trap cleanup EXIT INT TERM

if [[ -x "$DIR/node_modules/.bin/vite" ]]; then
  "$DIR/node_modules/.bin/vite" preview --host 127.0.0.1 --port "$PORT" --strictPort >/dev/null 2>&1 &
  SERVER_PID=$!
elif command -v python3 >/dev/null 2>&1; then
  python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$DIR/dist" >/dev/null 2>&1 &
  SERVER_PID=$!
else
  npx --yes serve -s "$DIR/dist" -l "tcp://127.0.0.1:${PORT}" >/dev/null 2>&1 &
  SERVER_PID=$!
fi

# Wait until server responds
for _ in $(seq 1 40); do
  if command -v curl >/dev/null 2>&1 && curl -fsS "$URL" >/dev/null 2>&1; then
    break
  fi
  sleep 0.15
done

echo "=========================================="
echo "  SÓL ZAPOMNIENIA: KRONIKA ZALANYCH (1987)"
echo "  Otwieram grę: $URL"
echo "  Naciśnij Ctrl+C, aby zatrzymać serwer."
echo "=========================================="

# Brave/Chromium najpierw: tylko te przeglądarki pokazują grę w HDR. Własny wybór: BROWSER_CMD=firefox ./play.sh
BROWSER_BIN=""
for b in "${BROWSER_CMD:-}" brave-origin-nightly brave-origin brave chromium google-chrome-stable; do
  if [[ -n "$b" ]] && command -v "$b" >/dev/null 2>&1; then BROWSER_BIN="$b"; break; fi
done

if [[ -n "$BROWSER_BIN" ]]; then
  "$BROWSER_BIN" "$URL" >/dev/null 2>&1 &
elif command -v xdg-open >/dev/null 2>&1; then
  xdg-open "$URL" >/dev/null 2>&1 &
elif command -v open >/dev/null 2>&1; then
  open "$URL" >/dev/null 2>&1 &
fi

wait "$SERVER_PID"
