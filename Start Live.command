#!/bin/bash
# Double-click on a Mac to open the Live screen for streaming. Keep this window open while you stream.
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh"
URL="http://localhost:4173/stream"
stop() { echo; echo "$1"; echo "Press Return to close."; read -r _; exit 1; }

if ! command -v npm >/dev/null; then
  open "https://nodejs.org/en/download"
  stop "Node.js is missing. Install it from the page that just opened, then double-click Start Live again."
fi
# A short fingerprint of files, so a changed game is always prepared again before it opens.
mark() { find "$@" -type f ! -name .DS_Store -exec cksum {} + 2>/dev/null | sort | cksum; }

LOCK=$(mark package-lock.json)
if [ ! -d node_modules ] || [ -f .needs-build ] || [ "$(cat node_modules/.made-from 2>/dev/null)" != "$LOCK" ]; then
  echo "New version: getting the game ready. This can take a few minutes..."
  npm ci --no-audit --no-fund || stop "That didn't work. Check your internet and try again."
  echo "$LOCK" > node_modules/.made-from
fi
GAME=$(mark src public index.html vite.config.js package-lock.json)
if [ ! -f dist/index.html ] || [ -f .needs-build ] || [ "$(cat .made-from 2>/dev/null)" != "$GAME" ]; then
  echo "Preparing the game..."
  npm run build >/tmp/asmr-live-build.log 2>&1 || stop "The game could not be prepared. Send a photo of /tmp/asmr-live-build.log to Claude."
  echo "$GAME" > .made-from
  rm -f .needs-build
fi

node node_modules/vite/bin/vite.js preview --port 4173 --strictPort --host 127.0.0.1 >/tmp/asmr-live.log 2>&1 &
SERVER=$!
trap 'kill $SERVER 2>/dev/null' EXIT
for _ in $(seq 40); do curl -s -o /dev/null "http://127.0.0.1:4173/" && break; sleep 0.25; done
kill -0 $SERVER 2>/dev/null || stop "The game is already open in another window. Close that one first."

# The admin login runs beside the game. It starts by itself in the background, and the stream works without it.
(
  . server/scripts/on-mac.sh && prepare_accounts && cd server && exec node --disable-warning=ExperimentalWarning src/index.js
) >/tmp/asmr-live-accounts.log 2>&1 &
ACCOUNTS=$!
trap 'kill $SERVER $ACCOUNTS 2>/dev/null' EXIT

CHROME="/Applications/Google Chrome.app"
if [ -d "$CHROME" ]; then
  # its own clean window: no tabs or bookmarks on stream, and it keeps drawing when another window covers it
  open -na "$CHROME" --args --user-data-dir="$HOME/.asmr-live-chrome" --no-first-run --no-default-browser-check \
    --app="$URL" --window-size=1280,748 --disable-backgrounding-occluded-windows --disable-renderer-backgrounding --disable-background-timer-throttling
else
  open "$URL"
fi
echo
echo "The Live screen is open. Keep this window open while you stream."
echo "Your admin page: http://localhost:4173/admin"
echo "To stop, close the game and then this window."
# keeps the Mac awake for as long as the game runs
caffeinate -dims -w $SERVER 2>/dev/null &
wait $SERVER
