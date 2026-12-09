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

An idea being explored. The recommendation is **both**: a crawler for the facts (structure, calls, types, which code each test runs), Claude for the meaning (components and behaviours in plain words), and a generator that only writes claims it can cite. Its figures are measured on one small public TypeScript repository ([unjs/ufo](https://github.com/unjs/ufo)) and projected from there for bigger ones.

Design notes:

- [How glassbox builds its map](docs/recommendation/map-approach.md): what the map must show, who reads it, and the checks the approach is judged against. Section 2 reports the crawler trial on ufo: what static analysis and per-test coverage extract reliably, and what they miss. Section 3 reports the Claude trial: Claude named components and wrote behaviours from the crawler's output and the tests, and the answer was checked by machine and by hand. The raw output of both is in [docs/research/map-approach](docs/research/map-approach/).
- [The map as a file](docs/recommendation/map-file.md): its format and evidence links, with a worked example from the trials, regeneration on pull requests, map-level diffs and an MCP server for agents.
- [Recommendation](docs/recommendation/decision.md): crawler, Claude skill or both, cost and speed per run, main risks, and the first goals to build.

The first part is being built: [`packages/glassbox`](packages/glassbox/), whose `glassbox crawl <repo>` writes a repo's modules, imports and exports to `.glassbox/facts.json` and its test results to `.glassbox/test-results.json`, and whose `glassbox map <repo> --claims <file>` holds a claims file to them and writes `.glassbox/map.yaml`, and whose `glassbox view <repo>` serves the map and the code it cites on 127.0.0.1 and opens it in the browser.

## Licence

MIT. See [LICENSE](LICENSE).
