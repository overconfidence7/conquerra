#!/usr/bin/env bash
# QA round 1, track B: the tables nobody balance-tests. Each line: a config, then the sim's crash count, how games
# ended and how long they ran. Writes qa/round-1/out/soak.txt.
cd "$(dirname "$0")/../.." || exit 1
OUT=qa/round-1/out/soak.txt; mkdir -p qa/round-1/out; : > "$OUT"
run() { echo "### $*" >> "$OUT"; timeout 1500 pnpm -s sim "$@" 2>&1 | grep -E "^===|Games:|How games ended|Game length|CPU per turn|crash|Error|at " | head -12 >> "$OUT"; echo >> "$OUT"; }
run --games 40 --players 2 --map rootholm --bots marshal --seed qa1
run --games 30 --players 2 --map rootholm --bots marshal --fog blackout --seed qa2
run --games 60 --players 2 --map krakenmere --bots captain --seed qa3
run --games 100 --players 4 --bots marshal --luck 0 --seed qa4
run --games 100 --players 4 --bots marshal --luck 1 --seed qa5
run --games 100 --players 4 --bots captain --fallen off --spoils off --fate off --diplomacy off --spies off --walls off --seed qa6
run --games 60 --players 2 --mode conquest --bots marshal --seed qa7
run --games 40 --players 3 --map ringsea --bots recruit --seed qa8
run --games 20 --players 10 --map rootholm --mix recruit,recruit,recruit,recruit,recruit,marshal,marshal,marshal,marshal,marshal --seed qa9
run --games 10 --players 20 --map rootholm --bots marshal --fog blackout --seed qa10
for m in greatmarch shattered-isles twin-realms moon-coast crownlands ashwing sundered-crowns; do run --games 30 --players 2 --map $m --bots marshal --seed qa-$m; done
echo DONE >> "$OUT"
