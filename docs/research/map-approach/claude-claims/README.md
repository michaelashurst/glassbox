# Claude claims: components, behaviours, inputs, outputs and connections

This is the second run of [`tools/claude-trial`](../../../../tools/claude-trial/), on [unjs/ufo](https://github.com/unjs/ufo) at commit `f06c800d0c59f2a4a1b9ba65eb6cb61a84419be6` (MIT). The [first run](../claude-trial/) asked only for components and behaviours. This run also asks for each component's inputs and outputs, and for the connections between components. Every input, output and connection may cite only names in the crawler facts. A type comes from the boundary types (one line per export, made by [`boundary-types.mjs`](../../../../tools/claude-trial/boundary-types.mjs) from [`../crawler-trial/boundary.json`](../crawler-trial/boundary.json)). Connection evidence comes from the call graph.

**Run on 9 Dec 2026** with `claude-opus-5-5`: 318,482 input tokens (written to the prompt cache; none read from it), 16,452 output tokens (4,503 of them thinking), $2.88, 123 s (`duration_ms`; 128 s on the harness's wall clock). Prompt sha `80f9134565c927fc`. The full record is in `run.json`. The input is larger than the first run's 95,480 tokens because the prompt now carries the boundary types too.

What came back, from `citation-check.json`:

- 5 components (URL encoding, URL parsing, Query strings, URL object, URL helpers) with 57 behaviours;
- 15 inputs and 15 outputs: every component has at least one of each;
- 10 connections, all of kind `call`, each with both ends naming a component, and with what it carries, its type and its evidence;
- two citations that don't resolve: `src/punycode.ts#e` and `#r` in URL encoding's `symbols`. These are the minified punycode helpers, which the crawler doesn't name. Every input, output and connection citation resolves.

## The map from these claims

```
pnpm glassbox crawl .trial/ufo
pnpm glassbox map .trial/ufo --claims docs/research/map-approach/claude-claims/claims.json
```

These write `.trial/ufo/.glassbox/map.yaml`: 5 components, 57 behaviours (48 verified, 9 unverified), 10 connections, 489 tests, 1 unassigned file and 17 gaps. The map validates against `map.schema.json`. `map-log.json` drops the two punycode refs and nothing else. `packages/glassbox/test/ufo.test.ts` checks this map when the ufo clone is there: every component has an input and an output, every connection has all its fields, every ref resolves, and everything dropped is logged.

## Files

| File | What it holds |
|---|---|
| `prompt.md` | The exact prompt sent: [`tools/claude-trial/prompt.md`](../../../../tools/claude-trial/prompt.md) filled in with the crawler facts, the boundary types, the source files and the test files |
| `output.raw.md` | Claude's answer, exactly as it came back |
| `response.json` | The whole JSON that `claude -p` printed, without `credential_expires_at` |
| `output.json` | The answer parsed as JSON |
| `claims.json` | `output.json` with a `generator` header (model and prompt sha): the file `glassbox map --claims` reads |
| `run.json` | Commit, the `claude` arguments, model, tokens (`usage`), cost (`totalCostUsd`), time (`durationMs`, `wallMs`), and hashes of the prompt and answer |
| `citation-check.json` | The machine check: citations that don't resolve, connections whose ends name no component, components without inputs or outputs, statuses that don't match the tests, and files and tests left out |

To run it again, follow the steps in [`../claude-trial/README.md`](../claude-trial/README.md#claude-trial-prompt-and-raw-output). `pnpm run trial:claude` now writes here. The spend is capped at $5, and the answer at 64,000 tokens.
