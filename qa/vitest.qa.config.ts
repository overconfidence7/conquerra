import { defineConfig } from "vitest/config";
// The QA rounds' own suite (qa/README.md). Kept apart from `pnpm test` on purpose: these tests are written to find
// problems, so some of them fail until the problem they found is fixed.
export default defineConfig({
  test: { include: ["apps/web/test/qa/**/*.qa.ts"], maxWorkers: 1, testTimeout: 600_000, hookTimeout: 600_000 },
});
