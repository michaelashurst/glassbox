# Crawler trial: raw output

Raw output of the crawler trial on [unjs/ufo](https://github.com/unjs/ufo) at commit `f06c800d0c59f2a4a1b9ba65eb6cb61a84419be6` (MIT). The write-up, with what each file shows and what it got wrong, is section 2 of [How glassbox builds its map](../../../recommendation/map-approach.md#2-hard-facts-a-crawler-can-extract).

Paths in these files are relative to the ufo repository. Symbols are cited as `src/file.ts#name` or `src/file.ts#Class.member`.

Start with:

- `test-links.json`: every test (file, full name, result) and the declarations it ran.
- `boundary.json`: the public API, with its signatures, types, docs and `throw`s.
- `call-graph.json`: who calls whom, with call sites.
- `checks.json`: the numbers quoted in the write-up.

To make it again: clone ufo into `.trial/ufo` at that commit, then run `pnpm install` and `pnpm run trial` at the top of this repository. The scripts are in [`tools/crawler-trial/`](../../../../tools/crawler-trial/).
