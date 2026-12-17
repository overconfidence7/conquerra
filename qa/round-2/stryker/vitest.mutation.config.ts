import { defineConfig } from "vitest/config";
// QA round 2, Part 1: the engine's own tests for the five files under mutation (Stryker runs them per mutant).
export default defineConfig({
  test: {
    include: ["packages/engine/test/**/*.test.ts"],
    exclude: ["packages/engine/test/layout-versions.test.ts", "packages/engine/test/seat-rule.test.ts", "packages/engine/test/start-bonus.test.ts", "packages/engine/test/sea.test.ts", "packages/engine/test/text.test.ts", "packages/engine/test/explain.test.ts", "packages/engine/test/rng.test.ts"],
    maxWorkers: 2,
  },
});
