# Target architecture

**Status: a starting proposal, not decided.** Idea #1 explores whether glassbox is a Claude skill, a tool that crawls the code, or both. Change this document when the exploration decides.

## The model

- **Component**: a named capability, its description, and the code that belongs to it.
- **Behaviour**: a plain-words statement of what a component does, with its evidence.
- **Input / output**: what a component takes and gives back, in domain terms, with the types behind them.
- **Connection**: one component calling or sending to another, and what flows.
- **Evidence**: a link to code or a test, with its kind (test passed, test failed, code, name only).

## The pipeline

1. **Crawl (facts, deterministic).** Read the code's structure: modules, exports, calls, schemas, routes. Run the tests with per-test coverage, so each test is linked to the code it ran.
2. **Interpret (meaning, Claude).** Group code into components and name them. Write behaviours from the tests that touch each component, and inputs and outputs from its types. Every statement cites the facts it came from.
3. **Check.** Drop or flag claims without evidence. Mark behaviours with no test.
4. **Write the map.** One file in the repository (for example `glassbox.map.json`), stable between runs so diffs are small.

## How people and agents use it

- **CLI**: `glassbox map` builds or refreshes the map. `glassbox diff` compares two maps for a pull request.
- **Viewer**: a static web page that reads the map file: zoom from the whole system to one component, then to one behaviour and its tests.
- **Claude skill**: answers "what does X do / what verifies it" from the map.
- **MCP server**: lets agents query the map instead of reading files.

## First slice

TypeScript only, on our own repositories, with the CLI and viewer.
