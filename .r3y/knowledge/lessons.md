# Lessons

Kept by the people working this project, in r3y. Every agent reads these. Change them in r3y's
Knowledge; r3y opens a pull request for a person to merge.

- The Claude trial harness (`pnpm run trial:claude`) calls the signed-in Claude Code CLI (`claude -p`), not the Messages API, so it needs no API key, only the gitignored `.trial/ufo` clone and a machine where `claude` is signed in.
- The crawler trial's raw output (unjs/ufo at commit f06c800, MIT) is saved in docs/research/map-approach/crawler-trial/; start from test-links.json, boundary.json and call-graph.json instead of running the trial again.
- When a glassbox item needs something from outside the repository (a public repo to clone, packages to download, a signed-in CLI such as `claude` to run), the goal's plan names it and how it is met, so the person can settle it before the build starts.
- **engineer**: A nested `vitest run` searches parent folders for a config, so a fixture repo inside packages/glassbox needs its own `vitest.config.mjs` or it picks up glassbox's.
- **engineer**: Design notes for glassbox live under docs/recommendation/ and are linked from the README's Status section.
- **engineer**: In this repo's vitest, a `describe.skipIf(...)` body still runs while tests are collected, so work that needs an optional fixture (like `.trial/ufo`) belongs in `beforeAll`.
- **engineer**: Root `pnpm test` runs `vitest run --dir tools` and then `vitest run --root packages/glassbox`. The ufo comparison tests (packages/glassbox/test/ufo.test.ts) skip unless the gitignored `.trial/ufo` clone is present, and ufo's own tests are never run.
- **engineer**: The `typescript` npm package is now 7.x and has no classic JavaScript compiler API; TypeScript analysis scripts should use the `ts` that ts-morph bundles.
- **engineer**: The glassbox CLI's TypeScript runs straight under Node 22's type stripping, so its source must use only syntax Node can strip (no enums or parameter properties) and import with `.ts` extensions.
- **engineer**: The trials' saved outputs live in `docs/research/map-approach/crawler-trial/` (test-links.json maps each test to the `file#symbol`s it ran) and `docs/research/map-approach/claude-trial/` (output.json is Claude's map, run.json its tokens, cost and time).
- **engineer**: The ufo clone that the crawler trial reads (`.trial/ufo`) is gitignored, so a fresh copy of the repo doesn't have ufo's source or tests.
- **engineer**: Vitest 5 doesn't put Vite's source map in the module code it runs (unless a debugger is open). In the worker it's at `__vitest_worker__.evaluatedModules.getModuleSourceMapById(id)`.
- **engineer**: Vitest CLI flags replace the matching config arrays rather than adding to them (`--setupFiles` would drop a repo's own), so glassbox adds its per-test hook through a reporter's `onInit` instead.
- **engineer**: `claude -p --output-format json` prints `usage`, `total_cost_usd`, `duration_ms` and `modelUsage`, and on a subscription the cost is the list-price equivalent, not a charge.
- **engineer**: `pnpm run <script> --flag` passes `--flag` to the script as is, so the trial scripts take flags without an extra `--`.
- **engineer**: facts.json `declarations` holds only functions, function consts and class members, never interfaces or type aliases, so anything counted over declarations leaves types out.
- **engineer**: glassbox's `facts.json` text comes only from `factsText` in `packages/glassbox/src/crawl.ts`, which sorts every object's keys, so the order fields are built in never changes the output.
- **engineer**: glassbox's evidence-ref hashing lives in `packages/glassbox/src/refs.ts` and works on raw TypeScript nodes, so ts-morph callers pass `.compilerNode` to get the same ref for a symbol everywhere.
- **goal-reviewer**: In table-driven vitest suites, test names exist only at runtime: take them from the test reporter, not from reading test files, and cite a case index too, since full names can repeat.
- **goal-reviewer**: In the Claude trial on unjs/ufo, Claude's plain-words behaviours and test links were accurate (0 of 61 invented, 2 wrong; $1.06, 114 s, 95k input tokens), but its components just followed source files, so component grouping needs structure from the crawler.
- **goal-reviewer**: When a glassbox goal's done when uses outputs from another goal (trial data, a crawler run), plan its build to start only after that goal is merged; items built on placeholders pass review but fail acceptance.
- **goal-reviewer**: glassbox builds its map with both: a crawler for facts, Claude for meaning, and a generator that drops any claim it can't cite, writing `.glassbox/map.yaml`. docs/recommendation/decision.md §5 lists the seven build goals in order, and map-file.md has the file's schema.
- **goal-reviewer**: packages/glassbox has no typecheck script and no @types/node, so its tsconfig.json serves editors only; vitest is the only check on its code.
- **tech-lead**: `pnpm run trial:claude:check <answer>` re-checks a saved Claude answer's citations against the committed crawler output offline and only prints the result; it writes a file only if you give it a third path.
- **tech-lead**: facts.json writes its top-level keys alphabetically (boundary, calls, clusters, commit, crawler, declarations, diagnostics, format, modules), so `clusters` comes third, not last.
- **tech-lead**: glassbox's crawler output for unjs/ufo is saved under `docs/research/map-approach/crawler-trial/`, and later research reuses it without crawling again.
- **tech-lead**: glassbox's research for choosing how the map is built lives in one shared document, so items that add sections to it must be built one after another.
