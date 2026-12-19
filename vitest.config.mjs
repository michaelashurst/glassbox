import { defineConfig } from "vitest/config";

// One run for the whole repo, so `pnpm test <file>` works for any test file.
export default defineConfig({
  test: {
    projects: [
      { test: { name: "tools", include: ["tools/**/*.test.{mjs,ts}"] } },
      "packages/glassbox",
    ],
  },
});
