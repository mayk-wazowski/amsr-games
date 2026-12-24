# Shared by "Start Live.command" and "Set Up Admin.command": where this Mac keeps the admin login.
# It is in the home folder, not in the game's folder, so putting in a new version of the game keeps it.
export SQLITE_PATH="$HOME/.asmr-live/accounts.db" DATABASE_URL="" STATIC_DIR="" NODE_ENV="development" HOST="127.0.0.1" PORT="8787"

# Gets the account server's own packages, once per version. Run it from the game's folder.
prepare_accounts() {
  (umask 077; mkdir -p "$HOME/.asmr-live") || return 1
  local lock
  lock=$(cksum < server/package-lock.json)
  if [ ! -d server/node_modules ] || [ "$(cat server/node_modules/.made-from 2>/dev/null)" != "$lock" ]; then
    (cd server && npm ci --no-audit --no-fund) || return 1
    echo "$lock" > server/node_modules/.made-from
  fi
  chmod 700 "$HOME/.asmr-live"
}
