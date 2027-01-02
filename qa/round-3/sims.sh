#!/usr/bin/env bash
# QA round 3's long simulator runs, one process on one core, so the page and room checks have the other.
cd "$(dirname "$0")/../.."
OUT=qa/round-3/out
npx tsx apps/sim/scripts/s30-sims.ts --digest 4 20 --seed s30d > $OUT/p0-digest.log 2>/dev/null
npx tsx apps/sim/scripts/captain-fingerprint.ts > $OUT/p0-fingerprint.log 2>&1
pnpm sim --games 40 --players 6 --map wyrmland --bots marshal --seed qa2 > $OUT/p0-sim-tip.log 2>&1
for t in embervale:3 greatmarch:3 shattered-isles:3 twin-realms:3 wyrmland:3 moon-coast:3 moon-coast:4 ringsea:6 crownlands:5 crownlands:8 ashwing:6 sundered-crowns:7; do
  npx tsx qa/round-3/fair.ts $t ${GAMES:-300} qa3a qa3b > $OUT/p6-fair-${t/:/-}.log 2>&1
done
echo done > $OUT/sims-done
