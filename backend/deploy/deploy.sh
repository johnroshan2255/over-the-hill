#!/usr/bin/env bash
# A NEW BUILD ONTO THE BOX BY HAND (docs/NEXT_coop.md §3 — the draining restart):  ./deploy.sh box
# (by itself: a push to `main` — .github/workflows/server.yml's deploy job; this is the same by hand, from a machine
#  that holds the deploy key: KEY, default ~/.ssh/overhill_deploy)
# The box never builds (2 cores, 4 GB: a fat-LTO release build is slow there and Cargo's target/ grows to gigabytes —
# docs/REST.md, 2026-12-11). The Linux binary comes, by default, from GitHub: the last good run of
# .github/workflows/server.yml for this branch (`gh` signed in). Copied beside the running one, swapped in, and the
# service restarted — which drains the old one first (beyondtheridge.service) — then its health asked.
#   BIN=path/to/overhill-server ./deploy.sh box        a binary you have (built for Linux x86-64)
#   BUILD=local ./deploy.sh box                         cross-built here (TARGET, default x86_64-unknown-linux-gnu —
#                                                       wants a Linux linker and C compiler: aws-lc and SQLite are C)
set -euo pipefail
BOX=${1:?usage: deploy.sh box}
cd "$(dirname "$0")/.."
if [ -n "${BIN:-}" ]; then
  :
elif [ "${BUILD:-}" = local ]; then
  TARGET=${TARGET:-x86_64-unknown-linux-gnu}
  cargo build --release --target "$TARGET"
  BIN="target/$TARGET/release/overhill-server"
else
  BRANCH=$(git rev-parse --abbrev-ref HEAD)
  RUN=$(gh run list --workflow server.yml --branch "$BRANCH" --status success --limit 1 --json databaseId --jq '.[0].databaseId')
  [ -n "$RUN" ] || { echo "no good build of the server on $BRANCH yet — push it (or BIN= / BUILD=local)"; exit 1; }
  DIR=$(mktemp -d)
  gh run download "$RUN" --name overhill-server-linux --dir "$DIR"
  BIN="$DIR/overhill-server"
  echo "the server of run $RUN ($(git log -1 --format=%h "$(gh run view "$RUN" --json headSha --jq .headSha)" 2>/dev/null || echo '?'))"
fi
# (through the pipeline's own door — the `deploy` user, whose key says three words and no more: btr-receive. The same
#  road GitHub's deploy job takes; btr-install checks the binary, swaps it, restarts, and puts the old one back if the
#  new one does not answer.)
HOST=${BOX#*@}
KEY=${KEY:-$HOME/.ssh/overhill_deploy}
box() { ssh -i "$KEY" -o IdentitiesOnly=yes -o ControlPath=none -o ServerAliveInterval=20 "deploy@$HOST" "$@"; }
tar -C ../frontend/public/oth -cf - valley/height.bin valley/far.bin valley/meta.json 2>/dev/null | box maps
box server <"$BIN"
