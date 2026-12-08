// Its own config, so Vitest doesn't look further up and find glassbox's.
export default {
  test: {
    include: ["src/**/*.test.ts", "test/**/*.test.ts"],
  },
};
