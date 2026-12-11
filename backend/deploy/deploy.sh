#!/usr/bin/env bash
# A NEW BUILD ONTO THE BOX (docs/NEXT_coop.md §3 — the draining restart):  ./deploy.sh user@box
# The box never builds (2 cores, 4 GB: a fat-LTO release build is slow there and Cargo's target/ grows to gigabytes —
# docs/REST.md, 2026-12-11). The Linux binary comes, by default, from GitHub: the last good run of
# .github/workflows/server.yml for this branch (`gh` signed in). Copied beside the running one, swapped in, and the
# service restarted — which drains the old one first (beyondtheridge.service) — then its health asked.
#   BIN=path/to/overhill-server ./deploy.sh user@box   a binary you have (built for Linux x86-64)
#   BUILD=local ./deploy.sh user@box                    cross-built here (TARGET, default x86_64-unknown-linux-gnu —
#                                                       wants a Linux linker and C compiler: aws-lc and SQLite are C)
set -euo pipefail
BOX=${1:?usage: deploy.sh user@box}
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
scp "$BIN" "$BOX:/tmp/overhill-server.new"
ssh "$BOX" 'sudo install -m 755 /tmp/overhill-server.new /srv/beyondtheridge/overhill-server.new \
  && sudo mv /srv/beyondtheridge/overhill-server.new /srv/beyondtheridge/overhill-server \
  && sudo systemctl restart beyondtheridge \
  && sleep 2 && curl -fsS http://127.0.0.1:5280/v1/status | head -c 300 && echo'
