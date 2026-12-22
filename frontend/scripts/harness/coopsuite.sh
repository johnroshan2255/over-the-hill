#!/usr/bin/env bash
# coopsuite.sh — EVERY CO-OP HARNESS, ONE AFTER ANOTHER, EACH AGAINST A FRESH SERVER (2026-12-11 — docs/REST.md §0):
# a server of its own a test (an empty database, on 127.0.0.1:5280 — its UDP on), its log kept, its panics counted; the
# tests that start their own server (OWN below) left to do so. A line a test in <out>/summary.txt:
#   HH:MM name exit=0 pass=N fail=N server_panics=N secs
#   bash scripts/harness/coopsuite.sh <out> [test[:timeout_s] …]     (from frontend/; the dev server on :5200 running;
#                                                                     the release server built: cd backend && cargo build --release)
# No tests named: the whole suite (coopall last — ~22 min; coopways, the whole map by four, is its own: name it).
# Not in it: coopfight (the weapons are off — features.ts WEAPONS_ON), coopcost / coopblink (costs, not checks),
# coopfollow (it follows a real player — LEAD=).
set -u
OUT=${1:?usage: coopsuite.sh <out> [tests…]}; shift
FE=$(cd "$(dirname "$0")/../.." && pwd); BE=$(cd "$FE/../backend" && pwd)
SERVER=$BE/target/release/overhill-server; [ -x "$SERVER.exe" ] && SERVER=$SERVER.exe
TESTS=("$@"); [ ${#TESTS[@]} -eq 0 ] && TESTS=(coopsession coopmenu coophost coopmap coopcrate coopgarage coopgaragepass coophill coopkeepdamage coopplane coopplanedrop coopplane4 coopwalkcar coopwreck cooptouch coopstrangers coopsurvey coopevent coopdrop udpcheck skysync towtest winchtest compwinch coop posejump coopram coopram4 coopdoor coopvanish coopfuel coopchute coopwrecker coophank coopwet coopborrow racegate coopall:3600)
OWN=" coopall coopdrop coopevent racegate coopstrangers coopsurvey udpcheck "
mkdir -p "$OUT"
# (macOS has no coreutils `timeout`: perl does the same — the test TERMinated after its seconds, which is
#  what makes puppeteer shut its browsers: killed outright they ran on, 14 of them, and spoiled every test after — 2026-12-22)
TO=(timeout); command -v timeout >/dev/null 2>&1 || TO=(perl -e '$t=shift; $p=fork; if(!$p){exec @ARGV} $SIG{ALRM}=sub{kill TERM=>$p; sleep 5; kill KILL=>$p; exit 142}; alarm $t; waitpid $p,0; exit($?>>8 || ($? ? 143 : 0))')
stop_server() {
  if command -v powershell >/dev/null 2>&1; then powershell -NoProfile -Command "Get-Process overhill-server -EA SilentlyContinue | Stop-Process -Force" >/dev/null 2>&1
  else pkill -x overhill-server 2>/dev/null; fi
  sleep 1
}
for t in "${TESTS[@]}"; do
  name=${t%%:*}; secs=${t#*:}; [ "$secs" = "$t" ] && secs=900
  stop_server
  if [[ "$OWN" != *" $name "* ]]; then
    db="$OUT/$name.db"; rm -f "$db"*
    (cd "$BE" && OVERHILL_ADDR=127.0.0.1:5280 OVERHILL_DB="$db" OVERHILL_MAPS="$FE/public/oth" OVERHILL_ADMIN=suite-admin-token-0001 OVERHILL_DRAIN_SECS=0 RUST_LOG=warn "$SERVER" > "$OUT/$name.server.log" 2>&1 &)
    for i in $(seq 1 40); do curl -sf http://127.0.0.1:5280/health >/dev/null && break; sleep 0.5; done
  fi
  t0=$(date +%s)
  (cd "$FE" && env PORT="${PORT:-5200}" SERVER="$SERVER" "${TO[@]}" "$secs" node "scripts/harness/$name.mjs" "$OUT/$name" > "$OUT/$name.log" 2>&1); code=$?
  fails=$(grep -c "^FAIL" "$OUT/$name.log"); passes=$(grep -c "^PASS" "$OUT/$name.log")
  panics=$(cat "$OUT/$name.server.log" 2>/dev/null | grep -ci "panicked"); panics=${panics:-0}
  echo "$(date +%H:%M) $name exit=$code pass=$passes fail=$fails server_panics=$panics $(( $(date +%s) - t0 ))s" | tee -a "$OUT/summary.txt"
done
stop_server
echo DONE | tee -a "$OUT/summary.txt"
