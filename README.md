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

An idea being explored. How it's built is still open: a crawler that reads the code and its tests, a Claude skill, or both.

Design notes so far:

- [The map as a file](docs/recommendation/map-file.md): its format, evidence links, regeneration on pull requests, map-level diffs and an MCP server for agents.

## Licence

MIT. See [LICENSE](LICENSE).
