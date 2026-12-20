#!/bin/sh
set -e
case "${1:-}" in
  # The updater's trial run: upgrade the database in /data (a copy) and stop. No backup stream.
  migrate)
    NUXT_MIGRATE_ONLY=1 exec node /app/.output/server/index.mjs
    ;;
  # A consistent copy of /data/openward.db while the app keeps running.
  backup)
    exec node /app/db-tool.mjs backup "$2"
    ;;
esac
# With a backup target set, Litestream restores the database if it's missing,
# then runs the app and streams every change to the replica.
if [ -n "$LITESTREAM_REPLICA_URL" ]; then
  litestream restore -if-db-not-exists -if-replica-exists /data/openward.db
  exec litestream replicate -exec "node /app/.output/server/index.mjs"
fi
exec node /app/.output/server/index.mjs
