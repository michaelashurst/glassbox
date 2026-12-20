# Demo guide: glassbox on a .NET solution (Mavlas)

## What the demo shows

The **Map** part serves the saved Claude map of Mavlas's .NET solution with `glassbox view`. The demo never crawls Mavlas and never calls a model: the crawl with coverage takes about 82 minutes, so it is run once and its output is kept in `docs/research/dotnet/mavlas/saved/`.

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

1. Set the clone address: `MAVLAS_REPO_URL=<url>`, or `{"repo": "<url>"}` in `docs/research/dotnet/mavlas/source.json`. `node tools/demo/mavlas.mjs setup` clones its `main` branch into `.trial/mavlas`; or clone it there yourself.
2. Crawl with tests (about 82 minutes): `pnpm glassbox crawl --solution services/Mavlas.slnx .trial/mavlas`. Add `--no-tests` to skip the test run and its coverage.
3. Build the map with Claude: `pnpm glassbox map --claude .trial/mavlas`.
4. Write the report and the hand-check sheet: `pnpm trial:dotnet:report`. It rewrites the sheet every time; copy a filled one aside first.
5. Keep the map for the demo: `pnpm trial:dotnet:save`. It copies `map.yaml`, `facts.json`, `test-results.json` and `map-log.json` into `docs/research/dotnet/mavlas/saved/`. Commit them only if this repo may hold Mavlas's claims and code references.
6. Each demo then runs `node tools/demo/mavlas.mjs setup` (clone if needed, check out the commit the map was built from, copy the saved map in) and `pnpm glassbox view .trial/mavlas --share --no-open --port 4400`.

Until step 5 is done there is no saved map, and the demo's setup stops with a message saying so.

## What the checks save

Each check saves a Chrome screenshot into `R3Y_OUT`, tagged by file name to its criterion: `c6-overview.png` (the whole map), `c7-service.png` (one service opened), `c8-call-path.png` (one behaviour with its cited code and tests). They need Chrome or Chromium (set `CHROME` to its path).

## No check can judge

- Whether each claim is right, wrong or invented: that is the hand-check sheet.
- Whether the map reads well, and whether labels are readable on a phone.
