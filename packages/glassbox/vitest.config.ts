import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Only glassbox's own tests: the fixture repos hold test files of their own.
    include: ["test/*.test.ts"],
    // Keeps every test from starting the real claude.
    setupFiles: ["test/setup.ts"],
    // Builds the C# reader once, so test files don't build it over each other.
    globalSetup: ["test/build-helper.ts"],
    // Each crawl builds a TypeScript program.
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
