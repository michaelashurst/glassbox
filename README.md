# glassbox

See what your software does without reading its code.

glassbox draws an interactive map of a codebase one layer above the code. Each component is a named capability, such as "Payment gateway", and shows:

- **Behaviours** it supports, in plain words: "the same request twice charges once", "rejects an expired card".
- **Inputs and outputs**: what it takes and what it gives back.
- **Connections**: which components it talks to, and what flows between them.
- **Evidence**: the tests that verify each behaviour, and whether they passed.

Gaps show up on their own: a behaviour no test verifies, or a test that verifies nothing stated.

You never have to open the code to understand the system, but every claim on the map links to the code and tests behind it.

## Status

An idea being explored. The recommendation is **both**: a crawler for the facts (structure, calls, types, which code each test runs), Claude for the meaning (components and behaviours in plain words), and a generator that only writes claims it can cite. Its cost and time figures are estimates until the crawler and Claude trials land.

Design notes so far:

- [The map as a file](docs/recommendation/map-file.md): its format, evidence links, regeneration on pull requests, map-level diffs and an MCP server for agents.
- [Recommendation](docs/recommendation/decision.md): crawler, Claude skill or both, cost and speed per run, main risks, and the first goals to build.

- [How glassbox builds its map](docs/recommendation/map-approach.md): a recommendation in progress. It starts with what the map must show, who reads it, and the checks the approach is judged against. Section 2 reports a crawler trial on a small public TypeScript repository: what static analysis and per-test coverage extract reliably, and what they miss. Its raw output is in [docs/research/map-approach/crawler-trial](docs/research/map-approach/crawler-trial/). Section 3 sets out the Claude trial: Claude names components and writes behaviours from the crawler output and the tests. It has a harness to run it and a check to mark its answer. It hasn't been run yet. Its output will go in [docs/research/map-approach/claude-trial](docs/research/map-approach/claude-trial/).

## Licence

MIT. See [LICENSE](LICENSE).
