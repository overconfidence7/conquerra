#!/usr/bin/env bash
# QA round 2, Part 0: round 1's checks against wrangler dev, in order, one at a time (2 cores).
#   qa/round-2/p0-run.sh [room|browser|all]
# Output goes to qa/round-2/out/p0-*.log; round 1's own scripts still write their evidence into qa/round-1/out/,
# so this copies what they wrote into qa/round-2/out/p0-r1out/ and puts round 1's evidence back as it was.
set -u
cd "$(dirname "$0")/../.."
OUT="${OUT:-qa/round-2/out}"
mkdir -p "$OUT/p0-r1out"
unset HTTP_PROXY HTTPS_PROXY http_proxy https_proxy
what="${1:-all}"

wrangler_up() {
  setsid nohup env WRANGLER_SEND_METRICS=false npx wrangler dev --config apps/web/wrangler.jsonc --local --port 8787 >> "$OUT/wrangler.log" 2>&1 < /dev/null &
  for _ in $(seq 1 60); do curl -s -o /dev/null http://127.0.0.1:8787/ && return 0; sleep 2; done
  echo "wrangler didn't come up" >&2; return 1
}
# (The wrangler process's own command line reads "wrangler.js dev", and the patterns are bracketed so pkill never
# matches this script or its shell. Round 2's first try matched neither and left two servers on one storage.)
wrangler_down() { pkill -f "[w]rangler.js dev"; pkill -f "[w]rangler-dist/cli.js dev"; sleep 3; pkill -9 -f "[w]orkerd serve"; sleep 1; }

if [ "$what" = room ] || [ "$what" = all ]; then
  curl -s -o /dev/null http://127.0.0.1:8787/ || wrangler_up
  node qa/round-2/api-abuse.mjs > "$OUT/p0-api-abuse.log" 2>&1; echo "exit $?" >> "$OUT/p0-api-abuse.log"
  node qa/round-1/room-restart.mjs before > "$OUT/p0-restart-before.log" 2>&1; echo "exit $?" >> "$OUT/p0-restart-before.log"
  wrangler_down; wrangler_up
  node qa/round-1/room-restart.mjs after > "$OUT/p0-restart-after.log" 2>&1; echo "exit $?" >> "$OUT/p0-restart-after.log"
  node qa/round-1/propose-poison.mjs > "$OUT/p0-propose-poison.log" 2>&1; echo "exit $?" >> "$OUT/p0-propose-poison.log"
fi
if [ "$what" = browser ] || [ "$what" = all ]; then
  curl -s -o /dev/null http://127.0.0.1:8787/ || wrangler_up
  node qa/round-1/browser-e2e.mjs E1,E2,E3,E4,E5,E6,E7 > "$OUT/p0-browser-e2e.log" 2>&1; echo "exit $?" >> "$OUT/p0-browser-e2e.log"
  node qa/round-1/reroll-probe.mjs R,L > "$OUT/p0-reroll.log" 2>&1; echo "exit $?" >> "$OUT/p0-reroll.log"
fi
# Keep what round 1's scripts wrote this time, and put round 1's own evidence back.
for f in $(git status --porcelain qa/round-1/out | awk '{print $2}'); do
  if [ -f "$f" ]; then cp "$f" "$OUT/p0-r1out/"; fi
done
git checkout -- qa/round-1/out 2>/dev/null
git clean -fdq qa/round-1/out 2>/dev/null
echo "p0-run $what done" >> "$OUT/p0-run.done"
