#!/usr/bin/env bash
# QA round 3: a quick look (80 games, one seed) at every official table size no balance session ever measured (sizes 3 up;
# 2 players is F3's). Screening only: a table that looks bad here needs a second seed (fair.ts) before it's a finding.
cd "$(dirname "$0")/../.."
OUT=qa/round-3/out/p6-census.log
while pgrep -f qa/round-3/sims.sh > /dev/null; do sleep 5; done
for t in embervale:5 shattered-isles:5 twin-realms:5 twin-realms:6 twin-realms:7 moon-coast:5 moon-coast:6 moon-coast:7 greatmarch:4 greatmarch:5 greatmarch:6 ringsea:3 ringsea:4 ringsea:5 crownlands:3 crownlands:4 wyrmland:4 wyrmland:5 ashwing:3 ashwing:4 ashwing:5 sundered-crowns:3 sundered-crowns:4 sundered-crowns:5 krakenmere:3 krakenmere:4 krakenmere:5 rootholm:3 rootholm:4 rootholm:5 greatmarch:7 ringsea:7 crownlands:7 wyrmland:7 ringsea:8 greatmarch:9 ringsea:9 crownlands:9 wyrmland:9 wyrmland:10 krakenmere:6 rootholm:6 ashwing:7 krakenmere:7 rootholm:7 sundered-crowns:9 ashwing:9 ashwing:10 sundered-crowns:10 krakenmere:9 rootholm:9; do
  npx tsx qa/round-3/fair.ts $t ${GAMES:-80} census >> $OUT 2>&1
done
echo "census done" >> $OUT
