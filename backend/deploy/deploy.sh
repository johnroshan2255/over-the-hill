#!/usr/bin/env bash
# A NEW BUILD ONTO THE BOX (docs/NEXT_coop.md §3 — the draining restart):  ./deploy.sh user@box
# Built here for the box's Linux (x86-64, static against musl: nothing to install there), copied beside the running
# one, swapped in, and the service restarted — which drains the old one first (beyondtheridge.service).
# NOT RUN ON A BOX YET (docs/NEXT_coop.md). The cross-build wants `rustup target add x86_64-unknown-linux-musl` and a
# C compiler / linker for it (SQLite is compiled in) — a musl cross toolchain, or `cargo zigbuild`; or build on the
# box itself (`cargo build --release` there) and copy `target/release/overhill-server` into place.
set -euo pipefail
BOX=${1:?usage: deploy.sh user@box}
TARGET=${TARGET:-x86_64-unknown-linux-musl}
cd "$(dirname "$0")/.."
cargo build --release --target "$TARGET"
scp "target/$TARGET/release/overhill-server" "$BOX:/tmp/overhill-server.new"
ssh "$BOX" 'sudo install -m 755 /tmp/overhill-server.new /srv/beyondtheridge/overhill-server.new \
  && sudo mv /srv/beyondtheridge/overhill-server.new /srv/beyondtheridge/overhill-server \
  && sudo systemctl restart beyondtheridge \
  && sleep 2 && curl -fsS http://127.0.0.1:5280/v1/status | head -c 300 && echo'
