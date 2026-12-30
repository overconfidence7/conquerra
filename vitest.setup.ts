import { beforeEach } from "vitest";

/**
 * A breath before every test. A worker reports its progress and gives up if it hasn't heard back within a minute, and it
 * can't hear anything while tests compute one after another without a pause: on a busy computer three map files in a row of
 * long tests ran past it ("Timeout calling onTaskUpdate") and stopped a deploy with every test passing (Dec 30). One
 * millisecond a test, and nothing a test sees.
 */
beforeEach(() => new Promise<void>((done) => setTimeout(() => setImmediate(done), 0)));
