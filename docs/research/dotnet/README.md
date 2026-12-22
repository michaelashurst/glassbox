# Trying glassbox on a .NET solution

Needs the .NET SDK (8 or later). Without it `glassbox crawl` stops with exit 2.

```
pnpm glassbox crawl --solution <path to the .sln or .slnx> <repo>
pnpm glassbox map --claude <repo>
pnpm trial:dotnet:report --solution <the same path>
pnpm glassbox view <repo>
```

- `--solution` is needed when the solution is not at the top of the repo (Mavlas: `services/Mavlas.slnx`), or when the top holds more than one. The path is read from the repo's folder first.
- The crawl runs `dotnet restore` in the repo, which writes an `obj/` folder there.

## How long the test run takes

Coverage is **per test class**, not per test: the crawl runs `dotnet test` once for the results, then once per test class with coverage, so tests in a class with several tests share their coverage (`coverage: "per-class"` in `test-results.json`; the map shows those links as weaker). A class with one test is exact.

That is many runs. When each test class starts its own database (Mavlas starts one Postgres per class) it is slow: **the Mavlas crawl took about 82 minutes**. Use `--no-tests` to crawl without the test run (the map then has no test links).

## Citations in the map

Claude is asked to cite the `key` the tools give. The map also accepts, for a C# repo, a bare method name for all of its overloads (`PlanCalculator.Calculate`) and a type name. A type the file declares is listed as an export of its file in `facts.json`, so an entity type with no method bodies (`User`) resolves to its own text; a type name the file does not declare (`Invented`) is dropped. Anything else that does not resolve is dropped and counted in `map-log.json`; the write-up counts it and does not fail.

## The Mavlas demo

`node tools/demo/mavlas.mjs setup` clones Mavlas into `.trial/mavlas` and restores the saved map from `~/.glassbox/mavlas-saved`. That map is built once, which takes about 82 minutes plus a paid `map --claude` run; `save` copies a fresh `.trial/mavlas/.glassbox` map there. The map stays outside this public repo.

## Endpoints

Minimal-API routes follow `MapGroup` prefixes through a local variable and through a helper that is handed the group (`MapGoals(app.MapGroup("/goals"))`, or `app.MapGroup("/goals").MapGoals()`). A helper called from several places lists its routes once per prefix.
