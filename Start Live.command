#!/bin/bash
# Double-click on a Mac to open the Live screen for streaming. Keep this window open while you stream.
# "Start Live Tall.command" runs this too, with the stream page in phone shape.
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh"
SITE="http://localhost:4173"
if [ "$1" = "tall" ]; then PAGE="$SITE/stream/tall"; SIZE="432,796"; else PAGE="$SITE/stream"; SIZE="1280,748"; fi
stop() { echo; echo "$1"; echo "Press Return to close."; read -r _; exit 1; }
answers() { curl -s -m 3 -o /dev/null "http://127.0.0.1:4173/"; }

if ! node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 13) ? 0 : 1)' 2>/dev/null || ! command -v npm >/dev/null; then
  open "https://nodejs.org/en/download"
  stop "This needs a newer Node.js. Install it from the page that just opened, then double-click Start Live again."
fi
answers && stop "The game is already open in another window. Close that one first."

# A short fingerprint of files, so a changed game is always prepared again before it opens.
mark() { find "$@" -type f ! -name .DS_Store -exec cksum {} + 2>/dev/null | sort | cksum; }

LOCK=$(mark package-lock.json)
if [ ! -d node_modules ] || [ -f .needs-build ] || [ "$(cat node_modules/.made-from 2>/dev/null)" != "$LOCK" ]; then
  echo "New version: getting the game ready. This can take a few minutes..."
  npm ci --no-audit --no-fund || stop "That didn't work. Check your internet and try again."
  echo "$LOCK" > node_modules/.made-from
fi
GAME=$(mark src public server/live index.html vite.config.js package-lock.json)
if [ ! -f dist/index.html ] || [ -f .needs-build ] || [ "$(cat .made-from 2>/dev/null)" != "$GAME" ]; then
  echo "Preparing the game..."
  # into a folder of its own first: when it fails, the version that worked last is still whole
  rm -rf ./dist-new
  if npm run build -- --outDir dist-new --emptyOutDir >/tmp/asmr-live-build.log 2>&1 && [ -f dist-new/index.html ]; then
    rm -rf ./dist && mv dist-new dist || stop "The new version could not be put in place. Restart your Mac, then try again."
    echo "$GAME" > .made-from
    rm -f .needs-build
  elif [ -f dist/index.html ]; then
    echo
    echo "!! The new version could not be prepared, so this opens the last one that worked."
    echo "!! Send a photo of /tmp/asmr-live-build.log to Claude when you have time."
  else
    stop "The game could not be prepared. Send a photo of /tmp/asmr-live-build.log to Claude."
  fi
fi

# Runs a program for as long as this window is open: if it ever stops, it starts again two seconds later.
# keep_running calm ... waits longer each time (up to a minute), for the one the stream doesn't need.
keep_running() {
  local pid="" rest=2 calm=""
  [ "$1" = calm ] && { calm=1; shift; }
  trap 'kill $pid 2>/dev/null; exit 0' TERM INT HUP
  while :; do
    "$@" &
    pid=$!
    wait $pid
    echo "$(date '+%H:%M:%S') stopped, starting it again"
    sleep $rest & wait $!
    [ -n "$calm" ] && [ $rest -lt 60 ] && rest=$((rest * 3))
  done
}
game() { exec node node_modules/vite/bin/vite.js preview --port 4173 --strictPort --host 127.0.0.1 --bypass-lock; }
# The admin login runs beside the game, and the stream works without it.
accounts() { . server/scripts/on-mac.sh && prepare_accounts && cd server && exec node --disable-warning=ExperimentalWarning src/index.js; }

keep_running game >/tmp/asmr-live.log 2>&1 &
SERVER=$!
keep_running calm accounts >/tmp/asmr-live-accounts.log 2>&1 &
ACCOUNTS=$!
trap 'kill $SERVER $ACCOUNTS 2>/dev/null' EXIT
trap 'exit 0' INT TERM HUP
for _ in $(seq 60); do answers && break; sleep 0.25; done
answers || stop "The game didn't start. Send a photo of /tmp/asmr-live.log to Claude."

CHROME="/Applications/Google Chrome.app"
if [ -d "$CHROME" ]; then
  # one still open from last time would keep its old settings (this is only the stream's own Chrome, not yours)
  if pkill -f "user-data-dir=$HOME/.asmr-live-chrome" 2>/dev/null; then sleep 3; fi
  # Its own clean Chrome: no tabs or bookmarks on stream, it keeps drawing when another window covers it, the sound
  # may start without a click, and a hiccup of the graphics chip doesn't switch the 3D off.
  window() {
    open -na "$CHROME" --args --user-data-dir="$HOME/.asmr-live-chrome" --no-first-run --no-default-browser-check \
      --app="$1" --window-size="$2" --window-position="$3" --disable-backgrounding-occluded-windows --disable-renderer-backgrounding \
      --disable-background-timer-throttling --autoplay-policy=no-user-gesture-required --disable-domain-blocking-for-3d-apis
  }
  window "$PAGE" "$SIZE" "0,25"
  sleep 3 # the first window has to be there, or the two start at the same moment
  window "$SITE/control?window" "460,860" "980,25"
else
  open "$PAGE"
  open "$SITE/control"
fi
echo
echo "Two windows are open:"
echo "  1. The stream page. Only this one goes in OBS."
echo "  2. The stream controls, only for you. Close it and open it again any time: $SITE/control"
echo
echo "Keep this window open while you stream. To stop, close those two and then this one."
# keeps the Mac awake for as long as this window is open
caffeinate -dims -w $$ 2>/dev/null &
wait $SERVER
