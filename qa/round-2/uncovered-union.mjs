// QA round 2, Part 1: the engine's branches that neither the engine's own tests nor the grammar fuzzer ever reach.
//   node qa/round-2/uncovered-union.mjs qa/round-2/out/cov-engine-tests/coverage-final.json(.gz: gunzip first) qa/round-2/out/cov-150/coverage-final.json
import { readFileSync } from "node:fs";
const files = process.argv.slice(2).map((f) => JSON.parse(readFileSync(f, "utf8")));
const key = (f, l) => `${f.replace(/.*packages\/engine\/src\//, "")}:${l.start.line}:${l.start.column}`;
const seen = files.map(() => new Map());
files.forEach((c, i) => {
  for (const [f, d] of Object.entries(c))
    for (const [k, b] of Object.entries(d.branchMap))
      d.b[k].forEach((h, j) => {
        const loc = b.locations[j]?.start?.line ? b.locations[j] : b.loc;
        const kk = key(f, loc);
        seen[i].set(kk, (seen[i].get(kk) ?? 0) + h);
      });
});
const [tests, fuzz] = seen;
const never = [...tests].filter(([k, h]) => h === 0 && (fuzz.get(k) ?? 0) === 0).map(([k]) => k);
const fuzzOnly = [...tests].filter(([k, h]) => h === 0 && (fuzz.get(k) ?? 0) > 0).map(([k]) => k);
const by = (list) => Object.entries(list.reduce((a, k) => ((a[k.split(":")[0]] ??= []).push(k.split(":")[1]), a), {})).sort((a, b) => b[1].length - a[1].length);
console.log(`branch arms: ${tests.size} in the tests' map; missed by the tests ${[...tests.values()].filter((h) => h === 0).length}; of those reached by the fuzzer ${fuzzOnly.length}; reached by neither ${never.length}`);
console.log("\nReached by neither (file: count, lines):");
for (const [f, ls] of by(never)) console.log(`  ${f}: ${ls.length}  ${[...new Set(ls)].join(",")}`);
console.log("\nReached only by the fuzzer (file: count, lines):");
for (const [f, ls] of by(fuzzOnly)) console.log(`  ${f}: ${ls.length}  ${[...new Set(ls)].join(",")}`);
