#!/bin/bash
# Builds pg-safeupdate from one pinned commit and installs it into every Postgres server on this machine
# (/usr/lib/postgresql/<major>/), so the SQL suite and the System rehearsal run client writes as a deployed instance does.
#
# Why: a deployed instance's `authenticator`, the role every PostgREST request logs in as, preloads `supautils, safeupdate`
# (`session_preload_libraries`), and safeupdate refuses a DELETE or UPDATE whose WHERE is empty, inside a function or a trigger
# too. On 28 November a bare drain in a commit trigger passed every test and refused every post on dw.gripe (#1305). Where it is
# loaded: tools/test-sql.mjs (PRELOAD, every session on a file's clone) and tools/rehearse/setup.ts (the run's connection, once the
# migrations are in). Both refuse to run without it.
#
#   scripts/install-safeupdate.sh            fetch the pinned commit, then build and install it for each server here
#   scripts/install-safeupdate.sh --fetch <dir>   only fetch the pinned commit into <dir>, a new directory
#   scripts/install-safeupdate.sh <dir>           build and install from <dir>, fetched by --fetch elsewhere
#                                                 (CI's Postgres service image has no git: the runner fetches, and a
#                                                 throwaway container of the service's image builds; see sql.yml)
#
# The pin is a commit, not a tag or a branch: git checks the commit's id against what it fetched, so the source is exactly the
# one read (tag 1.7, the commit #1306 read safeupdate.c at). To move it, change PIN in a PR of its own; the suite then runs on it.
# A server's headers (postgresql-server-dev-<major>) are installed when missing; within a major version Postgres keeps its ABI, so
# headers a minor release apart build a library the server loads. Installing them can upgrade that major's server packages,
# which a server already running cannot survive (its plpgsql.so no longer matches it), so never run this inside a live server's
# container: sql.yml builds in a throwaway one. JIT bitcode is not built (with_llvm=no): safeupdate is a parse
# hook, and the bitcode would need clang.
#
# Idempotent: it rebuilds and reinstalls each time. Run by scripts/setup-container.sh, .claude/hooks/session-start.sh (when
# missing), .github/workflows/sql.yml and .github/workflows/rehearsal.yml.
set -euo pipefail

PIN=37dbc9c4acf5e2504adf2b218e9c6b41751022f3
REPO=https://github.com/eradman/pg-safeupdate.git

export DEBIAN_FRONTEND=noninteractive
sudo_or_plain() { if [ "$(id -u)" -ne 0 ] && command -v sudo >/dev/null 2>&1; then sudo "$@"; else "$@"; fi; }

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

fetch() {
  git init -q "$1"
  git -C "$1" fetch -q --depth 1 "$REPO" "$PIN"
  git -C "$1" checkout -q FETCH_HEAD
  local got
  got="$(git -C "$1" rev-parse HEAD)"
  [ "$got" = "$PIN" ] || { echo "install-safeupdate: fetched $got, not the pinned $PIN" >&2; exit 1; }
}

if [ "${1:-}" = "--fetch" ]; then
  [ -n "${2:-}" ] && [ ! -e "$2" ] || { echo "install-safeupdate: --fetch takes a directory that does not exist yet" >&2; exit 1; }
  fetch "$2"
  echo "install-safeupdate: pg-safeupdate $PIN fetched into $2"
  exit 0
elif [ $# -ge 1 ]; then
  src="$1"
  [ -f "$src/safeupdate.c" ] || { echo "install-safeupdate: $src holds no safeupdate.c" >&2; exit 1; }
else
  src="$work/src"
  fetch "$src"
fi

shopt -s nullglob
servers=(/usr/lib/postgresql/*/bin/postgres)
[ ${#servers[@]} -gt 0 ] || { echo "install-safeupdate: no Postgres server under /usr/lib/postgresql/" >&2; exit 1; }

updated=no
for server in "${servers[@]}"; do
  major="$(basename "$(dirname "$(dirname "$server")")")"
  pg_config="/usr/lib/postgresql/$major/bin/pg_config"
  # Both PGXS and this major's own server headers: a machine can hold one major's makefiles and another's headers.
  if [ ! -x "$pg_config" ] || [ ! -f "$("$pg_config" --pgxs 2>/dev/null || echo /nonexistent)" ] \
    || [ ! -f "$("$pg_config" --includedir-server 2>/dev/null || echo /nonexistent)/postgres.h" ] || ! command -v make >/dev/null || ! command -v gcc >/dev/null; then
    [ "$updated" = yes ] || { sudo_or_plain apt-get update -qq; updated=yes; }
    # The headers at the installed server's own version first, so nothing else moves. Where the archive no longer holds that
    # version, or its packages pin another client (a runner whose Postgres came from elsewhere), the major's server, client and
    # headers are installed together at one version: safe on a machine whose server is not running, which is why a live
    # server's container never runs this.
    owner="$(dpkg-query -S "$server" 2>/dev/null | cut -d: -f1 || true)"
    version="$( [ -n "$owner" ] && dpkg-query -W -f='${Version}' "$owner" 2>/dev/null || true)"
    # A server from the PGDG archive whose source is gone (GitHub's runner image: Postgres 18.7 from PGDG, while Ubuntu's archive
    # holds 18.6, whose headers pin another client) gets that source back first, by postgresql-common's own script.
    pgdg_setup=/usr/share/postgresql-common/pgdg/apt.postgresql.org.sh
    if [[ "$version" == *pgdg* ]] && ! grep -rqs apt.postgresql.org /etc/apt/sources.list /etc/apt/sources.list.d/ && [ -x "$pgdg_setup" ]; then
      sudo_or_plain "$pgdg_setup" -y >/dev/null
    fi
    if [ -z "$version" ] || ! sudo_or_plain apt-get install -y -qq --no-install-recommends make gcc libc6-dev "postgresql-server-dev-$major=$version" >/dev/null 2>&1; then
      if ! sudo_or_plain apt-get install -y -qq --no-install-recommends make gcc libc6-dev "postgresql-$major" "postgresql-client-$major" "postgresql-server-dev-$major" >/dev/null; then
        # What the archive offers against what is installed, so a failure here says which package stands in the way.
        echo "install-safeupdate: no headers for Postgres $major; $server is from ${owner:-no package} ${version:-of no version}" >&2
        dpkg-query -W 'postgresql*' 'libpq*' >&2 || true
        apt-cache policy "postgresql-$major" "postgresql-client-$major" "postgresql-server-dev-$major" >&2 || true
        apt-mark showhold >&2 || true
        exit 1
      fi
    fi
  fi
  build="$work/build-$major"
  cp -r "$src" "$build"
  make -s -C "$build" PG_CONFIG="$pg_config" with_llvm=no >/dev/null
  sudo_or_plain make -s -C "$build" PG_CONFIG="$pg_config" with_llvm=no install >/dev/null
  echo "install-safeupdate: pg-safeupdate $PIN installed for Postgres $major ($("$pg_config" --pkglibdir)/safeupdate.so)"
done
