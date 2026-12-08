# Lessons

Kept by the people working this project, in r3y. Every agent reads these. Change them in r3y's
Knowledge; r3y opens a pull request for a person to merge.

- **engineer**: Design notes for glassbox live under docs/recommendation/ and are linked from the README's Status section.
- **engineer**: The `typescript` npm package is now 7.x and has no classic JavaScript compiler API; TypeScript analysis scripts should use the `ts` that ts-morph bundles.
- **engineer**: The ufo clone that the crawler trial reads (`.trial/ufo`) is gitignored, so a fresh copy of the repo doesn't have ufo's source or tests.
- **engineer**: `claude -p --output-format json` prints `usage`, `total_cost_usd`, `duration_ms` and `modelUsage`, and on a subscription the cost is the list-price equivalent, not a charge.
- **engineer**: `pnpm run <script> --flag` passes `--flag` to the script as is, so the trial scripts take flags without an extra `--`.
- **engineer**: `pnpm test` runs only the tests under `tools/` (`vitest run --dir tools`), so the ufo clone's own tests in `.trial/ufo` are never run by it.
- **goal-reviewer**: In table-driven vitest suites, test names exist only at runtime: take them from the test reporter, not from reading test files, and cite a case index too, since full names can repeat.
- **goal-reviewer**: The crawler trial's raw output (unjs/ufo at commit f06c800, MIT) is saved in docs/research/map-approach/crawler-trial/; start from test-links.json, boundary.json and call-graph.json instead of running the trial again.
- **goal-reviewer**: When a glassbox item needs something from outside the repository (a public repo to clone, packages to download), the goal's plan names it, so the person can settle it before the build starts.
- **product-owner**: glassbox's recommendation goal (goal 1) depends on goals 2 and 3 (#5 crawler, #6 Claude trial outputs); its done when can't be met until those merge.
- **reviewer**: The Claude trial harness needs the gitignored `.trial/ufo` clone and an API key, so a fresh agent copy can't produce the measured run.
- **tech-lead**: `pnpm run trial:claude:check <answer>` re-checks a saved Claude answer's citations against the committed crawler output offline and only prints the result; it writes a file only if you give it a third path.
- **tech-lead**: glassbox's crawler output for unjs/ufo is saved under `docs/research/map-approach/crawler-trial/`, and later research reuses it without crawling again.
- **tech-lead**: glassbox's research for choosing how the map is built lives in one shared document, so items that add sections to it must be built one after another.
