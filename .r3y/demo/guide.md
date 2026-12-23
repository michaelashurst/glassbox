# Demo guide: glassbox diff, and glassbox on a .NET solution (Mavlas)

## glassbox diff (Epic 13)

Run `pnpm run demo:diff all` (or `c1` … `c7` one at a time). It runs `glassbox diff` on `packages/glassbox/test/fixtures/diff/old.yaml` and `new.yaml`, prints each output with its `exit code: N`, and saves transcripts (`c1-components.txt` … `c7-readme.txt`) into `R3Y_OUT` (default `.trial/diff-demo`). It needs no server and no model call; each check fails if the output is not as promised.

- c1: `+ Sign-in`, `− Cache`, and `Query strings` / `URL tools` listed as changed, each by name.
- c2: first line `glassbox diff  1111111 → 2222222   4 components changed · 1 unchanged · 3 connections changed`.
- c3: behaviours added, removed, reworded (old → new), and `unverified → verified`.
- c4: `+ input`, `~ input`, `− output` and a `Connections` section (added, removed, changed).
- c5: identical maps print `No changes`, exit code 0; differing maps exit code 1.
- c6: a missing map and a broken map (the README passed as a map) each print one line naming the file, exit code 2.
- c7: `glassbox --help` lists `diff <old> <new>`; the README's diff section has an example.

Show:
- run: pnpm run demo:diff c1
- run: pnpm run demo:diff c2
- run: pnpm run demo:diff c3
- run: pnpm run demo:diff c4
- run: pnpm run demo:diff c5
- run: pnpm run demo:diff c6
- run: pnpm run demo:diff c7

Live demo: nothing new, because diff prints in a terminal.

Known wording gap: the `--help` text says "components and behaviours" and does not mention inputs, outputs or connections.

# Mavlas map viewer (earlier demo)

## What the demo shows

The **Map** part serves the saved Claude map of Mavlas's .NET solution with `glassbox view`. The demo never crawls Mavlas and never calls a model: the crawl with coverage takes about 82 minutes, so it is run once and its output is kept in `~/.glassbox/mavlas-saved`.

## Try it

1. Open **Map**. You see Mavlas's components and the lines between them.
2. Click a component (a service). Its behaviours open beside the map.
3. Click a behaviour. The C# it cites and the tests that cover it show, with file, lines and colours. A method changed since the map was built is marked as changed.
4. Open the same link on a phone: the page, its scripts and the code lookups use relative addresses, so they load through r3y's link.

## What good looks like

- Every behaviour cites code or tests; nothing is uncited.
- Routes listed as entry points carry their `MapGroup` prefix; a route whose prefix is not a constant string is left out, not shown without it.
- Links backed by per-class coverage are marked weaker.

## The Mavlas steps, in full (once, on your machine)

You need the .NET SDK (8 or later), your Mavlas clone, and Claude calls.

1. `node tools/demo/mavlas.mjs setup` clones `https://github.com/mavlas2-0/mavlas` (`main`) into `.trial/mavlas` if it is missing. Another address: `MAVLAS_REPO_URL=<url>`, or `{"repo": "<url>"}` in `docs/research/dotnet/mavlas/source.json`.
2. With no saved map, setup crawls with tests (about 82 minutes): `pnpm glassbox crawl --solution services/Mavlas.slnx .trial/mavlas`.
3. Then it builds the map with Claude: `pnpm glassbox map --claude .trial/mavlas`.
4. Then it saves the map (`pnpm trial:dotnet:save` does the same by hand): `map.yaml`, `facts.json`, `test-results.json` and `map-log.json` go to `~/.glassbox/mavlas-saved`, outside this public repo. Mavlas's map stays local.
5. Setup checks out the commit the map was built from and copies the map into `.trial/mavlas/.glassbox`. Later runs find the saved map and only do this step.
6. Write the report and the hand-check sheet: `pnpm trial:dotnet:report`. It rewrites the sheet every time; copy a filled one aside first.
7. The demo serves it with `pnpm glassbox view .trial/mavlas --share --no-open --port 4400`.

**The first setup takes about 82 minutes for the crawl, plus the Claude map run.** Run it once on its own before using the demo; every later setup takes seconds. If a step fails, setup stops with an error and saves nothing.

## What the checks save

Each check saves a Chrome screenshot into `R3Y_OUT`, tagged by file name to its criterion: `c6-overview.png` (the whole map), `c7-service.png` (one service opened), `c8-call-path.png` (one behaviour with its cited code and tests). They need Chrome or Chromium (set `CHROME` to its path). Without `CHROME`, `tools/demo/mavlas-shots.mjs` looks for Chrome or Edge under Program Files, Program Files (x86) and LocalAppData on Windows, then the usual Mac and Linux Chrome/Chromium paths.

## No check can judge

- Whether each claim is right, wrong or invented: that is the hand-check sheet.
- Whether the map reads well, and whether labels are readable on a phone.
