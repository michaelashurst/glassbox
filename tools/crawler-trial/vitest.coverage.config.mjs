// Runs the trial repo's own tests once, with whole-suite V8 coverage (@vitest/coverage-v8,
// reported in Istanbul's format). This is the baseline the per-test run is compared with.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = fileURLToPath(new URL("../../.trial/ufo/", import.meta.url));
const out = fileURLToPath(new URL("../../docs/research/map-approach/crawler-trial/", import.meta.url));

export default defineConfig({
  test: {
    root,
    include: ["test/**/*.test.ts"],
    reporters: ["default", ["json", { outputFile: out + "vitest-results.json" }]],
    coverage: {
      enabled: true,
      provider: "v8",
      include: ["src/**/*.ts"],
      reporter: ["json", "json-summary", "text"],
      reportsDirectory: out + "coverage",
    },
  },
});
