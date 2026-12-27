#!/bin/bash
# Double-click on a Mac, once, to choose your admin username and password. Run it again if you forget them.
cd "$(dirname "$0")" || exit 1
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh"
stop() { echo; echo "$1"; echo "Press Return to close."; read -r _; exit "${2:-1}"; }

if ! node -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 13) ? 0 : 1)' 2>/dev/null; then
  stop "This needs a newer Node.js. Install it from https://nodejs.org/en/download, then double-click Set Up Admin again."
fi
. server/scripts/on-mac.sh
echo "Getting ready..."
prepare_accounts >/tmp/asmr-admin-setup.log 2>&1 || stop "That didn't work. Check your internet and that this Mac has 2 GB free, then double-click Set Up Admin again."
echo
(cd server && node --disable-warning=ExperimentalWarning scripts/make-admin.js) || stop "The admin login was not changed. Double-click Set Up Admin to try again."
echo
if curl -s --noproxy '*' -m 3 -o /dev/null "http://127.0.0.1:4173/"; then
  open "http://localhost:4173/admin" 2>/dev/null
  stop "Sign in on the page that just opened: http://localhost:4173/admin" 0
fi
stop "Next: double-click Start Live, then open http://localhost:4173/admin in Chrome and sign in." 0
