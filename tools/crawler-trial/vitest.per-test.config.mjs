// Runs the trial repo's own tests with a setup file that takes a V8 coverage snapshot
// around every single test, so each test gets its own list of functions it ran.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL("../../.trial/ufo/", import.meta.url));
const out = fileURLToPath(new URL("../../docs/research/map-approach/crawler-trial/", import.meta.url));

process.env.TRIAL_PER_TEST_OUT = out + "per-test";
process.env.TRIAL_ROOT = root;

export default defineConfig({
  test: {
    root,
    include: ["test/**/*.test.ts"],
    setupFiles: [fileURLToPath(new URL("./per-test-setup.mjs", import.meta.url))],
    reporters: ["default", ["json", { outputFile: out + "vitest-results-per-test.json" }]],
  },
});
