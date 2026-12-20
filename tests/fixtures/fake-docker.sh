#!/bin/sh
# A stand-in for `docker` that understands only what docker/update.sh asks of it, for the tests.
# State lives in $FAKE_DOCKER:
#   images      one image per line: "<ref> <id> <version>"; a ref may also be found by its id
#   running     the id of the image the openward container runs (empty: stopped)
#   broken      ids whose container doesn't answer /api/health
#   badmigrate  ids whose trial migration fails
#   offline     if present, pulls fail
#   calls       every call, one per line
set -eu
s=$FAKE_DOCKER
echo "$*" >> "$s/calls"

resolve() { awk -v r="$1" '$1 == r || $2 == r { print $2 " " $3; exit }' "$s/images"; }
listed() { [ -f "$s/$1" ] && grep -qx "$2" "$s/$1"; }
volume() { # the host folder mounted at /data
  while [ $# -gt 0 ]; do
    if [ "$1" = -v ]; then printf '%s' "${2%:/data}"; return; fi
    shift
  done
}

case "$1" in
  pull) [ ! -e "$s/offline" ] ;;
  image)
    # image inspect -f <format> <ref>
    found=$(resolve "$5"); [ -n "$found" ] || exit 1
    case "$4" in *.Id*) echo "${found% *}" ;; *) echo "${found#* }" ;; esac
    ;;
  inspect) cat "$s/running" ;;
  tag)
    found=$(resolve "$2")
    # Like docker, an image that loses its tag stays, found by its id.
    awk -v t="$3" '$1 == t { print $2 " " $2 " " $3; next } { print }' "$s/images" > "$s/images.new"
    echo "$3 $found" >> "$s/images.new"
    mv "$s/images.new" "$s/images"
    ;;
  run)
    # run --rm -v <host>:/data <id> migrate | run --rm -v <host>:/data <id> backup /data/<file>
    host=$(volume "$@")
    for last; do :; done
    if [ "$last" = migrate ]; then
      shift $(($# - 2)); id=$1
      if listed badmigrate "$id"; then echo "migration failed"; exit 1; fi
      echo "migrated by $id" >> "$host/openward.db"
    else
      shift $(($# - 3)); file=$host${3#/data}
      cat "$host/openward.db" > "$file"
    fi
    ;;
  compose)
    case "$2" in
      ps) if [ -s "$s/running" ]; then echo c1; fi ;;
      up) resolve openward:current | cut -d' ' -f1 > "$s/running" ;;
      stop) : > "$s/running" ;;
      exec)
        id=$(cat "$s/running"); [ -n "$id" ] || exit 1
        if listed broken "$id"; then exit 1; fi
        version=$(resolve "$id" | cut -d' ' -f2)
        printf '{"ok":true,"release":"%s","schema":"0011_stations"}' "$version"
        ;;
    esac
    ;;
  *) echo "fake docker: $*" >&2; exit 1 ;;
esac
