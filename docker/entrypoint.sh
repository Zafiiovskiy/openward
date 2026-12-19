#!/bin/sh
set -e
# With a backup target set, Litestream restores the database if it's missing,
# then runs the app and streams every change to the replica.
if [ -n "$LITESTREAM_REPLICA_URL" ]; then
  litestream restore -if-db-not-exists -if-replica-exists /data/openward.db
  exec litestream replicate -exec "node /app/.output/server/index.mjs"
fi
exec node /app/.output/server/index.mjs
