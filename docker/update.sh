#!/bin/sh
# Updates OpenWard on the ward server without losing data. See docs/UPDATES.md.
#
#   sudo docker/update.sh             update to OPENWARD_UPDATE_IMAGE (in .env) if it has changed
#   sudo docker/update.sh <image>     update to that image, e.g. ghcr.io/zafiiovskiy/openward:1.4.2
#   docker/update.sh --check          only say whether an update is waiting
#   sudo docker/update.sh --install   run it every night (a systemd timer)
#
# Each update copies the live database, upgrades a second copy with the new version as a trial,
# switches only if that worked, and waits for the new version to answer /api/health. If it doesn't,
# the previous version comes back on the same database (migrations only add, so it still works).
# Only if that fails too is the copy from before the update put back, and the database it
# replaces is kept beside it. Nothing is ever deleted except old copies beyond the last few.
set -eu

cd "$(dirname "$0")/.."
root=$(pwd)
service=openward
label='{{index .Config.Labels "org.opencontainers.image.version"}}'

# A setting from the environment, else from .env next to docker-compose.yml.
setting() {
  value=$(printenv "$1" || true)
  if [ -z "$value" ] && [ -f "$root/.env" ]; then
    value=$(grep -E "^$1=" "$root/.env" | tail -n 1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//')
  fi
  printf '%s' "$value"
}

data=$(setting OPENWARD_DATA); data=${data:-$root/data}
updates="$data/updates"
wait_s=$(setting OPENWARD_UPDATE_WAIT); wait_s=${wait_s:-180}
poll_s=$(setting OPENWARD_UPDATE_POLL); poll_s=${poll_s:-2}
keep=$(setting OPENWARD_UPDATE_KEEP); keep=${keep:-5}
logfile=

log() {
  line="$(date '+%Y-%m-%d %H:%M:%S') $*"
  echo "$line"
  if [ -n "$logfile" ]; then echo "$line" >> "$logfile"; fi
}
die() { log "$*"; exit 1; }
# One line the app (or a person) can read: what happened last, to which version, when.
status() { printf '%s %s %s\n' "$1" "$2" "$(date '+%Y-%m-%dT%H:%M:%S%z')" > "$updates/status"; }

version_of() {
  v=$(docker image inspect -f "$label" "$1" 2>/dev/null || true)
  if [ -z "$v" ] || [ "$v" = '<no value>' ]; then v=unknown; fi
  printf '%s' "$v"
}

# Does OpenWard answer /api/health, as version $1 when that is a real version?
answers() {
  out=$(docker compose exec -T "$service" wget -qO- http://127.0.0.1:3000/api/health 2>/dev/null) || return 1
  printf '%s' "$out" | grep -q '"ok": *true' || return 1
  case "$1" in dev|unknown|'') return 0 ;; esac
  printf '%s' "$out" | grep -qF "\"release\":\"$1\"" || printf '%s' "$out" | grep -qF "\"release\": \"$1\""
}

wait_for() {
  waited=0
  step=$poll_s; if [ "$step" -lt 1 ]; then step=1; fi
  while [ "$waited" -lt "$wait_s" ]; do
    if answers "$1"; then return 0; fi
    sleep "$poll_s"
    waited=$((waited + step))
  done
  return 1
}

start() { docker compose up -d --no-build --no-deps --force-recreate "$service" >> "$logfile" 2>&1; }

prune() {
  ls -1t "$updates"/before-*.db 2>/dev/null | tail -n +"$((keep + 1))" | while read -r old; do rm -f "$old"; done
}

install_timer() {
  if [ "$(id -u)" != 0 ]; then echo "Run it with sudo." >&2; exit 1; fi
  at=$(setting OPENWARD_UPDATE_TIME); at=${at:-04:00}
  cat > /etc/systemd/system/openward-update.service <<EOF
[Unit]
Description=Update OpenWard (copy, trial upgrade, switch, go back if it doesn't answer)
After=docker.service network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=$root/docker/update.sh
EOF
  cat > /etc/systemd/system/openward-update.timer <<EOF
[Unit]
Description=Update OpenWard every night

[Timer]
OnCalendar=*-*-* $at
RandomizedDelaySec=15m
Persistent=false

[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload
  systemctl enable --now openward-update.timer
  echo "OpenWard now updates itself every night at about $at. Log: $updates/update.log"
}

mode=update
target=
case "${1:-}" in
  --check) mode=check ;;
  --install) install_timer; exit 0 ;;
  -h|--help) sed -n '2,13p' "$0" | sed 's/^# \{0,1\}//'; exit 0 ;;
  -*) echo "Unknown option $1. See --help." >&2; exit 2 ;;
  *) target=${1:-} ;;
esac
if [ -z "$target" ]; then target=$(setting OPENWARD_UPDATE_IMAGE); fi
[ -n "$target" ] || die "Set OPENWARD_UPDATE_IMAGE in .env, for example ghcr.io/zafiiovskiy/openward:stable."

if [ "$mode" = update ]; then
  mkdir -p "$updates" 2>/dev/null && [ -w "$updates" ] || die "Can't write to $updates. Run it with sudo."
  logfile="$updates/update.log"
  mkdir "$updates/.lock" 2>/dev/null || die "Another update is running. If none is, remove $updates/.lock."
  trap 'rmdir "$updates/.lock" 2>/dev/null || true' EXIT
fi

container=$(docker compose ps -q "$service" 2>/dev/null || true)
[ -n "$container" ] || die "OpenWard isn't running here. Start it with 'docker compose up -d' first."
current=$(docker inspect -f '{{.Image}}' "$container")
was=$(version_of "$current")

if [ "$(setting OPENWARD_UPDATE_PULL)" != 0 ]; then
  docker pull -q "$target" > /dev/null 2>&1 || die "Couldn't fetch $target. Nothing changed; still on $was."
fi
new=$(docker image inspect -f '{{.Id}}' "$target" 2>/dev/null) || die "There is no image $target. Nothing changed; still on $was."
release=$(version_of "$new")

if [ "$new" = "$current" ]; then
  log "Up to date: $was."
  exit 0
fi
if [ "$mode" = check ]; then
  echo "An update is waiting: $was -> $release."
  exit 0
fi

stamp=$(date '+%Y%m%d-%H%M%S')
snap="before-$(printf '%s' "$release" | tr -c 'A-Za-z0-9._-' '_')-$stamp.db"
log "Updating $was -> $release ($target)."

# 1. A consistent copy of the live database. OpenWard keeps running meanwhile.
docker run --rm -v "$data:/data" "$new" backup "/data/updates/$snap" >> "$logfile" 2>&1 \
  || die "Couldn't copy the database. Nothing changed; still on $was."
log "Copied the database to updates/$snap."

# 2. The trial: the new version upgrades a second copy. The live database is not touched.
trial="$updates/trial-$stamp"
mkdir "$trial"
cp "$updates/$snap" "$trial/openward.db"
if ! docker run --rm -v "$trial:/data" "$new" migrate >> "$logfile" 2>&1; then
  rm -rf "$trial"
  status failed "$release"
  die "Version $release couldn't upgrade a copy of the database. Nothing changed; still on $was."
fi
rm -rf "$trial"
log "Version $release upgraded a copy of the database."

# 3. Switch, and wait for the new version to answer.
docker tag "$new" openward:current
start
if wait_for "$release"; then
  status updated "$release"
  prune
  log "Updated to $release."
  exit 0
fi

# 4. It didn't answer: the previous version comes back on the same database, keeping what was written.
log "Version $release didn't answer within ${wait_s}s. Going back to $was on the same database."
docker tag "$current" openward:current
start
if wait_for "$was"; then
  status rolled-back "$release"
  die "Back on $was. The update to $release didn't work; nothing was lost."
fi

# 5. Neither answers: put back the copy from before the update, keeping the database it replaces.
log "Version $was didn't answer either. Putting back the copy from before the update; the database it replaces is kept in updates/failed-$stamp."
docker compose stop "$service" >> "$logfile" 2>&1
mkdir "$updates/failed-$stamp"
for file in openward.db openward.db-wal openward.db-shm; do
  if [ -e "$data/$file" ]; then mv "$data/$file" "$updates/failed-$stamp/"; fi
done
cp "$updates/$snap" "$data/openward.db"
start
if wait_for "$was"; then
  status restored "$release"
  die "Back on $was with the database from before the update. Anything written after $stamp is in updates/failed-$stamp."
fi
status down "$release"
log "OpenWard is not answering. See docs/UPDATES.md, 'If an update fails'."
exit 2
