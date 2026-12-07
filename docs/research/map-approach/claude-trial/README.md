# Claude trial: prompt and raw output

The Claude trial gives Claude the crawler's saved output (in [`../crawler-trial/`](../crawler-trial/)), plus the source and test files of [unjs/ufo](https://github.com/unjs/ufo) at commit `f06c800d0c59f2a4a1b9ba65eb6cb61a84419be6` (MIT). It asks Claude for named components and plain-words behaviours, each with citations. The write-up is section 3 of [How glassbox builds its map](../../../recommendation/map-approach.md#3-what-claude-adds).

**Not run yet.** Only this README is here so far. The run needs ufo cloned into `.trial/ufo` and an Anthropic API key, and neither was available where the harness was built.

Running it writes these files here:

| File | What it holds |
|---|---|
| `prompt.md` | The exact prompt sent: the template in [`tools/claude-trial/prompt.md`](../../../../tools/claude-trial/prompt.md) filled in with the crawler facts, the source files and the test files |
| `output.raw.md` | Claude's answer, exactly as it came back |
| `response.json` | The whole API response: model, stop reason, token usage |
| `output.json` | The answer parsed as JSON |
| `run.json` | Commit, model, tokens in and out, cost and the prices it used, wall-clock time, and hashes of the prompt and answer |
| `citation-check.json` | The machine check: citations that name a file, symbol or test that doesn't exist; statuses that don't match the cited tests' results; files and tests left out without saying so |

To run it, from the top of this repository:

1. Clone ufo into `.trial/ufo` and check out `f06c800d0c59f2a4a1b9ba65eb6cb61a84419be6`. Then run `pnpm install`.
2. Optional: run `pnpm run trial:claude --prompt-only` to write `prompt.md` and look at it before you spend anything.
3. Set `ANTHROPIC_API_KEY` in your shell. Then run `pnpm run trial:claude --price-in <USD> --price-out <USD>`, giving the model's prices per million input and output tokens from Anthropic's price list. The model defaults to `claude-opus-5-5`; use `--model <id>` to pick another.
4. To check an answer again later, run `pnpm run trial:claude:check docs/research/map-approach/claude-trial/output.raw.md`.

The key is only read from the environment. It is never written to any of these files.

`pnpm test` runs the citation checker's own tests (`tools/claude-trial/check.test.mjs`) against the committed crawler output. They need neither the ufo clone nor a key.
