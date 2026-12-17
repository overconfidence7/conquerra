#!/usr/bin/env bash
# QA round 2, Part 1: the grammar fuzzer under coverage, at growing sizes, until the engine's branch coverage stops
# rising. Needs c8 in a scratch folder (C8=/path/to/node_modules/.bin/c8) and qa/node_modules -> ../apps/web/node_modules.
#   qa/round-2/fuzz-coverage.sh 10 40 120
set -u
cd "$(dirname "$0")/../.."
C8="${C8:-/home/claude/scratch/node_modules/.bin/c8}"
OUT=qa/round-2/out
for n in "$@"; do
  rm -rf "$OUT/cov-$n"
  "$C8" --temp-directory "$OUT/cov-$n/raw" --report-dir "$OUT/cov-$n" --reporter=json-summary --reporter=json --reporter=text-summary \
    --include 'packages/engine/src/**' --exclude-after-remap npx tsx qa/round-2/fuzz-orders.ts "$n" "cov$n" > "$OUT/fuzz-$n.log" 2>&1
  echo "games $n exit $?" >> "$OUT/fuzz-coverage.txt"
  tail -6 "$OUT/fuzz-$n.log" >> "$OUT/fuzz-coverage.txt"
  rm -rf "$OUT/cov-$n/raw"
done
