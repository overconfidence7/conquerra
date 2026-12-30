import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";
// (Session 35: at most 14 test workers. On a 20-core laptop vitest's default of one a core left the heaviest map
// tests starved enough that one ran past vitest's own one-minute call between a worker and the runner, now and then.
// Orchestrator, Oct 26: and never more workers than the machine has cores, less one: a fixed 14 on GitHub's 2-core
// runner starved the suite into timeouts on every push of session 35, with every test passing on the laptop.)
// Dec 30: at most 6. With 14 a deploy from the laptop stopped: every heavy test took four times as long as it does with
// room to breathe, three ran past their limits, and six calls ran past vitest's minute. Fewer at once finish sooner each.
const workers = Math.max(1, Math.min(6, availableParallelism() - 1));
// `testTimeout`: only there to catch a test that hangs; vitest's own 5 seconds is less than a property test can take on a busy
// computer, and says nothing about whether the game is right.
export default defineConfig({
  test: { setupFiles: ["./vitest.setup.ts"], include: ["packages/*/test/**/*.test.ts", "apps/*/test/**/*.test.ts"], maxWorkers: workers, testTimeout: 60_000 },
});
