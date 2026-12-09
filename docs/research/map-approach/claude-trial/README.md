# Claude trial: prompt and raw output

The Claude trial gives Claude the crawler's saved output (in [`../crawler-trial/`](../crawler-trial/)), plus the source and test files of [unjs/ufo](https://github.com/unjs/ufo) at commit `f06c800d0c59f2a4a1b9ba65eb6cb61a84419be6` (MIT). It asks Claude for named components and plain-words behaviours, each with citations. The write-up is section 3 of [How glassbox builds its map](../../../recommendation/map-approach.md#3-what-claude-adds).

Claude is called through the signed-in Claude Code CLI (`claude -p --output-format json`), not the Messages API, so no API key is needed. The call is one turn with Claude Code's tools turned off (`--tools ""`), its system prompt replaced by a one-line one, and run from an empty temporary folder so no project files are read in.

**Run on 8 Dec 2026** with `claude-opus-5-5`: 95,480 input tokens, 15,000 output tokens, $1.06, 114 s. The files below are from that run. The results and hand check are in section 3 of the recommendation. (`response.json` leaves out one field, `credential_expires_at`, the sign-in's expiry date.)

> **The tool has moved on since.** `tools/claude-trial` now also asks for each component's inputs and outputs and the connections between components, and writes to [`../claude-claims/`](../claude-claims/), so the files here stay the record of this first run. The prompt sent is saved in full in `prompt.md` below; the steps below are how it was run, and `pnpm run trial:claude --out docs/research/map-approach/claude-trial` would write here again, with the new prompt.

Running it wrote these files here:

| File | What it holds |
|---|---|
| `prompt.md` | The exact prompt sent: the template in [`tools/claude-trial/prompt.md`](../../../../tools/claude-trial/prompt.md) filled in with the crawler facts, the source files and the test files |
| `output.raw.md` | Claude's answer, exactly as it came back |
| `response.json` | The whole JSON that `claude -p` printed: result, token usage per model, cost, duration |
| `output.json` | The answer parsed as JSON |
| `run.json` | Commit, the `claude` arguments, model, tokens in and out (`usage`), cost (`total_cost_usd`), time (`duration_ms` and the harness's own wall clock), and hashes of the prompt and answer |
| `citation-check.json` | The machine check: citations that name a file, symbol or test that doesn't exist; statuses that don't match the cited tests' results; files and tests left out without saying so |

To run it, from the top of this repository:

1. Clone ufo into `.trial/ufo` and check out `f06c800d0c59f2a4a1b9ba65eb6cb61a84419be6`. Then run `pnpm install`.
2. Optional: run `pnpm run trial:claude --prompt-only` to write `prompt.md` and look at it before you spend anything.
3. With Claude Code installed and signed in, run `pnpm run trial:claude`. The model defaults to `claude-opus-5-5` (`--model <id>` picks another), the spend is capped at $5 (`--max-budget-usd <n>`), and the answer at 32000 tokens (`--max-tokens <n>`). If `claude` isn't found on Windows, add `--claude claude.cmd`.
4. To check an answer again later, run `pnpm run trial:claude:check docs/research/map-approach/claude-trial/output.raw.md`.

`total_cost_usd` is the cost Claude Code reports for the call at API prices. On a subscription it is what the same call would cost through the API, not a charge.

`pnpm test` runs the citation checker's own tests (`tools/claude-trial/check.test.mjs`) against the committed crawler output. They need neither the ufo clone nor a key.
