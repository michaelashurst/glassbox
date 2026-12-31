# glassbox (command line)

The glassbox tool. Its commands: `crawl`, which reads a TypeScript repo and writes the facts the map is built from, then runs the repo's tests and writes their results; `map`, which holds a claims file (the meaning, from Claude) to those facts and writes the map, or asks Claude for the claims with `--claude`; `view`, which shows the map in a browser; `diff`, which compares two maps; `check-sample`, which draws a hand-check sheet of behaviours; `check-score`, which scores the filled sheet; and `tools`, which serves code-level queries as an MCP server. A [Claude Code skill](#claude-code-skill) lets Claude Code answer questions from the map. See [the recommendation](../../docs/recommendation/decision.md) for where it is going.

It is written in TypeScript on the compiler API that ts-morph bundles (TypeScript 6; the `typescript` package's 7.x has no JavaScript API). Node 22.18 or later runs the source directly, so there is no build step.

## glassbox crawl &lt;repo&gt;

From the top of this repository:

```
pnpm install
pnpm run glassbox crawl path/to/repo
```

It reads the repo's `tsconfig.json` (or every `.ts` file when it has none) and writes `<repo>/.glassbox/facts.json`. Type errors in the repo don't stop it: they are listed in the file.

| Key | What it holds |
|---|---|
| `format` | The shape of the file, `1`. |
| `commit` | The commit checked out in the repo (`git rev-parse HEAD`), or `null` outside git. |
| `crawler` | glassbox's version and the TypeScript compiler version it read the code with. |
| `modules` | Every non-test source file, sorted by path: its `ref` (the whole file), `lines`, `generated` (`true`, present only for generated code: a `generated` folder in its path, `@generated` / `DO NOT EDIT` / `auto-generated` in its first 5 lines, or `linguist-generated` in `.gitattributes`; the query tool `code` then gives `{ generated: true, signature }`, never the code), `imports` and `exports`. |
| `diagnostics` | Type errors in those files: `file`, `line`, `code`, `message`. |
| `declarations` | Every module-level function, const holding a function, and member of a module-level class, sorted by `key`. |
| `calls` | The call graph: every call, `new`, getter read and function reference in those files, with loose edges marked. |
| `boundary` | The public API: the `entries` and every export of them, with signatures, docs and `throw`s. |
| `entry_points` | For an app only (package.json has no `exports`, `main` or `bin`; the key is absent otherwise): its routes as `{ kind: "route", path, component }`, `component` being the ref of the screen. Read statically: route objects with a string-literal `path` (`element`, `Component`, `component` or `lazy`; `children` nested under their parent's path), else JSX `<Route path element>`, else the files of a `pages/` or `routes/` folder. Routes built at run time are not listed. The query function and tool `list_entry_points` list them (a library's public exports, for a library). |
| `clusters` | Proposed groups of declarations, from the call graph and shared imports: every declaration is in exactly one. |

**Evidence refs.** Every module, export, declaration and call edge cites the code it is about by an evidence ref, `<path>#<symbol>@<hash>` ([the map file, §2](../../docs/recommendation/map-file.md#evidence-links)): `src/a.ts#parse@3f9c1a`. The symbol is the declaration's key as below (`Class.method` for a member), or `*` for a whole file. The hash is the first 6 hex characters of a SHA-256 of the symbol's source text, with every run of whitespace (line endings too) read as one space; the doc comment above it is not part of it, and an overloaded function's text is all its overloads. So a ref changes when its code changes, and not when the code moves in the file.

**Not listed as modules:** tests (files under `test/`, `tests/`, `__tests__/`, `__mocks__/`, `spec/`, and `*.test.*`, `*.spec.*`, `*.bench.*`, `*.test-d.*`), JSON files, and `.d.ts` files the tsconfig doesn't list itself.

**Each import** (`import`, `import x = require()`, and `export … from`, as `re-export`): the `specifier`, its `line`, the repo file it `resolved` to (or `null`), whether it is `external` (a package or a Node built-in), whether the statement is `typeOnly`, and its `names`. Each name is the name the other module exports (`default`, or `*` for a namespace or `export *`), with `as` when the local name differs and its own `typeOnly` (`import { type A }`). A side-effect import has no names. `resolved: null` with `external: false` is an import that doesn't resolve.

**Each export**, sorted by name: its `kind` (function, class, interface, type, enum, variable, namespace, other), whether it is `typeOnly`, and the `file` and `line` that declare it, followed through `export { … } from` and `export *` to the end. `reExported` is true when that file is another one; `external` when the declaration is in a package. `ref` cites the declaration under the name it is declared with (`null` when it is in a package).

**Each declaration**: its `key` (`src/a.ts#name`, `src/a.ts#Class.member`, `src/a.ts#Class.constructor`, and `src/a.ts#Class.name(set)` for a setter), its `ref` (`<key>@<hash>`), its `kind` (function, variable, constructor, method, getter, setter), whether it is `exported`, and its `file`, `line` and `endLine`, and the `column` it starts at and the `endColumn` just past its end (from 0, in UTF-16 code units, after any leading comment; the same for CRLF and LF checkouts). Nested functions and anonymous callbacks are not declarations of their own: their calls count as their owner's. An overloaded function is one declaration, at its implementation.

**Each call** (edge): `from`, the declaration it sits in (or `file#<module>` for top-level code); `to`; its `kind`: `call`, `new`, `getter` (reading a property that is a getter) or `reference` (a function passed or stored as a value); and the `file` and `line` of the call site, which for `a.b()` is the line of `b`, so each call in a multi-line chain has its own line. `to` is a declaration's key, or a class's key for `new` on a class with no constructor; `lib:Name` for the standard library or a package (`lib:Array.filter`); or `unresolved:<the callee's text>`. An edge is `loose` when the crawler can't say what runs: it is unresolved, or its target is in the repo but is not a declaration, such as a callback parameter (`src/a.ts#fn<Parameter:12>`) or a const holding a library function (`const floor = Math.floor`). Loose edges are kept, not dropped. `fromRef` cites the caller (the whole file, `file#*@<hash>`, for top-level code) and `toRef` the callee when it is a declaration or a class in the repo; it is `null` for a library, unresolved or loose callee.

**The boundary**: `entries` are the modules package.json names (`exports`, `main`, `module`, `types`, `bin`), with a `dist/`, `lib/`, `build/` or `out/` path read as `src/` and the extension as `.ts`; without any, the first of `src/index.ts`, `index.ts`, `lib/index.ts`, `src/main.ts`, `mod.ts`. **Each export** of them, sorted by entry and name, has its `kind`, the `file` and `line` that declare it (the implementation, for an overloaded function), its `ref`, its doc comment's first paragraph as `summary` and its `tags` (`name` and `text`), the `throws` written in its own body (`what` and `line`; throws in callees are not followed), and `schemaImports`: imports of runtime-schema libraries (zod, valibot, yup, joi, superstruct, typebox, arktype, io-ts, runtypes, effect's Schema) in its file. By kind:

- a function, or a const holding one: `signatures`, one per overload (or the one), each with `typeParameters`, `params` (`name`, `declared` type as written, resolved `type`, `optional`, `rest`, `default`), `returns` (`declared`, `type`), and `deprecated` when that overload's own docs say so. An overloaded function also has its `implementation` signature, which holds the defaults.
- a class: `extends`, `implements`, `constructors` and `members` (`name`, `kind`, `type`, `optional`).
- an interface: `extends` and `members`.
- a type alias: `written`, as written.
- anything else: its `type`.

An export declared in a package has only its name, kind and `file: null`.

**Clusters** are a proposal for the map's components, for Claude to name and adjust; they carry no names. Every declaration is in exactly one. They are made in four steps, all deterministic:

1. A class's members count as one unit, as the class is one export; every other declaration is a unit of its own.
2. Two units are tied with weight 1 when a call edge that is not `loose` runs between them, either way. Declarations that use the same imported name (in their body, signature or types, such as a shared `QueryObject` type) are tied too: a name used by *n* of them adds 1/(*n*−1) to each pair, so it gives each user weight 1 however widely it is shared. Top-level code and loose edges tie nothing.
3. Louvain modularity grouping runs on those ties, visiting units in key order and breaking every tie by order.
4. Declarations with no ties at all can't be placed by the graph: they are grouped by file.

Each cluster, sorted by `id`, has:

- `id`: `cluster:<key>`, after its anchor, the member with the most call partners inside the cluster (exported first, then by key); `cluster:<file>#*` for a file's declarations with no ties.
- `members`: their evidence refs, sorted.
- `files`: the files they are in.
- `calls`: the call edges between members (`from`, `to` by key, and `count`, the number of call sites).
- `imports`: each imported `name` two or more members use, with the members that use it (`by`). The name is `file#name` where it is declared in the repo, following re-exports, or `<specifier>#<name>` for a package (`default`, or `*` for a namespace import).

Paths are relative to the repo with `/`. Lines start at 1. The same commit gives the same file, byte for byte, on any OS and whatever line endings the checkout has: every object's keys are written in code-unit order, every list is sorted (by key, by path, or by line; parameters, overloads and type parameters keep their source order, which is their meaning), lines end in `\n`, and the file holds no times or dates.

## .glassbox/crawl-timing.json

Each crawl also writes what it took, beside facts.json and apart from it, so facts.json stays the same from run to run:

| Key | What it holds |
|---|---|
| `commit` | As in facts.json. |
| `tools` | The versions of `glassbox`, `typescript`, `tsMorph` and `node`, and the `platform`. |
| `factsSha256` | The SHA-256 of facts.json's text: two runs on the same commit give the same hash. |
| `steps` | Milliseconds per step: `loadAndTypeCheck` (reading the tsconfig and files and type-checking them), `modules`, `callGraph`, `boundary`, `clusters`, and the `total`. |
| `tests` | The test run below, once it has given results: the `vitest` version, `run` (milliseconds of Vitest's process, with glassbox's per-test hook in it) and `total` (the whole step: the run, copying the hook in, reading the reports and placing each test's covers). `null` with `--no-tests` or when the run gave no results. Not in `steps.total`. |

On unjs/ufo at `f06c800` a crawl takes about 0.95 s on a Windows laptop (Node 22.23), nearly all of it loading and type-checking. What the test run adds over a plain `vitest run` is measured in [docs/research/test-run-time/](../../docs/research/test-run-time/); `pnpm run trial:test-time` measures it again.

## .glassbox/test-results.json

After the facts, `crawl` runs the repo's own Vitest suite once (`vitest run` in the repo's folder, with the repo's config) and writes the result of every test. `pnpm run glassbox crawl --no-tests path/to/repo` skips the run.

"The repo's own Vitest" is `vitest` listed in the repo's `package.json` and installed where Node finds it from the repo (a workspace's hoisted copy counts). When there is none, or it is listed but not installed, or the run gives no report, the crawl writes no test-results.json and says why. A failing test is a result, not an error: the crawl still exits 0.

**Node's own runner.** When vitest is not listed and the `test` script runs `node --test …`, the crawl runs that command's node arguments with `--import <repo>/.glassbox/node-test/node-setup.mjs` and a reporter that reports nothing but writes each test's describe path and status. Root-level `beforeEach`/`afterEach` hooks in the setup file take a V8 precise-coverage snapshot around every test (they do fire per test, so no per-file fallback is used). With Node ≥22.18 type stripping the offsets are already in the `.ts` file; a script with an inline source map is taken back through it. test-results.json has the same shape, with `runner: {name: "node", version}` and, in crawl-timing.json, `tests.node` in place of `tests.vitest`. Vitest wins when both are listed. Fixture: `test/fixtures/node-test`.

| Key | What it holds |
|---|---|
| `format` | The shape of the file, `1`. |
| `commit` | As in facts.json. |
| `runner` | `name` (`vitest`) and the `version` that ran. |
| `tests` | Every test Vitest reported, sorted by `file`, then in the reporter's order within a file. |

**Each test**: its `id`, `<file>::<describe> › … › <test name>` (`<file>::<test name>` with no describe), the `file` relative to the repo, its full `name` (the part after `::`), and its `status`: `passed`, `failed` or `skipped` (Vitest's `todo` and `pending` count as skipped). When the same id comes up again in a file, as a table of cases with the same name does, the second and later get `#2`, `#3` in the reporter's order. The file holds no times or failure messages, and is written like facts.json (sorted keys, `\n`), so the same results give the same bytes.

**`covers`**: the facts.json evidence refs of the declarations the test ran, sorted. glassbox takes one V8 coverage snapshot per test (its counters are cleared before the test and read after it, so after the repo's own `beforeEach` and `afterEach` hooks too), keeps the functions with a non-zero count in the repo's files, and places each one in a declaration. V8 gives a function's start as an offset in the code Vite made from the `.ts` file; after a file's tests the hook takes it back to a line and column of the `.ts` file through that module's source map (which Vitest keeps in the worker's module graph), and the function counts for the innermost declaration whose span (`line`:`column` to `endLine`:`endColumn`) holds it. So:

- A callback or nested function, named or not, counts as the declaration it is written in: a test that runs only the arrow `makeAdder` returns covers `makeAdder`. Two methods of the same name in two classes are told apart.
- Vitest's wrapper around each module and Vite's export getters are dropped: they are not the repo's code.
- A function in no declaration (an arrow in a top-level object, a class's field initialisers) is left out.
- Module top-level code is left out, and so is a function that only runs while its module loads.
- A skipped test covers nothing. With `test.concurrent`, tests that overlap share their snapshots.

For the run, the snapshot hook is copied into `<repo>/.glassbox/per-test/` (so it uses the repo's own Vitest) and added after the repo's own `setupFiles` by a reporter that reports nothing; the folder is removed afterwards. The hook and reporter are [`src/per-test/`](src/per-test/). The hook reads Vitest's worker state (`__vitest_worker__.evaluatedModules`) for the source maps, which is Vitest's own, not a public API; it was written against Vitest 5.1.

## glassbox map &lt;repo&gt; --claims &lt;file&gt;

After a crawl, from the top of this repository:

```
pnpm run glassbox crawl path/to/repo
pnpm run glassbox map path/to/repo --claims path/to/claims.json
```

The trust check's ufo map is kept in [`docs/research/trust/ufo/`](../../docs/research/trust/ufo/): its `map.yaml` (85 behaviours, commit f06c800), `claims.json` and `map-run.json`. On a fresh crawl of ufo at f06c800, `glassbox map <repo> --claims claims.json` rebuilds the map with no Claude call.

It reads the crawl's `<repo>/.glassbox/facts.json` and `test-results.json` (it doesn't crawl or run tests itself) and the claims file below, holds every claim to them by the rules of [the map file, §2](../../docs/recommendation/map-file.md#rules-the-generator-enforces-before-it-writes-the-file), and writes `<repo>/.glassbox/map.yaml` and, beside it, `<repo>/.glassbox/map-log.json`. In order:

1. The claims' code citations are resolved to evidence refs (`resolveClaims`, below): what doesn't resolve is dropped (rule 1), a component with no code left is dropped (rule 2).
2. Each behaviour's test citations are held to the tests' coverage (`holdTestsToCoverage`, [`src/map/verify.ts`](src/map/verify.ts)): a group (`{ "file", "group" }`) becomes `<file>::<group> › *` and stands for its tests; a test or group that isn't in test-results.json is dropped (rule 3); a behaviour citing tests but no code gets the component's code its tests ran, marked `# from coverage`; a link whose tests ran none of the behaviour's evidence is dropped (`coverage`); a behaviour left with no evidence is dropped (rule 2); and each `status` is worked out from the tests kept, by the §2 table.
3. The map is put together (`assembleMap`, [`src/map/assemble.ts`](src/map/assemble.ts)): the `tests` list (every test, with the behaviours it verifies), the gaps (`unverified-behaviour`, `test-verifies-nothing-stated`, `uncovered-code` for each declaration no test ran, and the claims' `stale-evidence` and `open-question`), and rule 5: every non-test source file is in exactly one component's code or in `unassigned`; one the claims leave out is added to `unassigned`.

The map's header: `repo` is package.json's `repository` as `owner/name`, else its `name`, else the folder's name; `commit` is facts.json's; `generator.crawler` is `glassbox <version> (typescript <version>, vitest <version>)` from facts.json and test-results.json, and `generator.model` and `prompt` are the claims file's `generator`, or `unknown`.

**Exit codes.** Nothing is written unless it exits 0.

| Code | When |
|---|---|
| 0 | map.yaml and map-log.json are written. |
| 1 | The claims put a file in two components (rule 5; it names the file and the components), or the map doesn't fit map.schema.json. |
| 2 | Bad usage; no such repo folder; facts.json or test-results.json missing, not JSON or not the shape `crawl` writes; facts.json has no `commit` (the repo isn't in git); the two files are for different commits; or the claims file is missing, not JSON, or not the claims shape (every problem is listed). |

The same facts, test results and claims give the same bytes in both files, on any OS. `test/map-command.test.ts` runs the command on a copy of `test/fixtures/refs` with a made-up test run and [`test/fixtures/map/geometry.claims.json`](test/fixtures/map/geometry.claims.json), and holds the files it writes, byte for byte, to [`geometry.map.yaml`](test/fixtures/map/geometry.map.yaml) and [`geometry.map-log.json`](test/fixtures/map/geometry.map-log.json).

### .glassbox/map-log.json

What the generator dropped, kept or added on the way, so no claim leaves the map unseen. Written like facts.json (sorted keys, `\n`, no times).

| Key | What it holds |
|---|---|
| `format` | The shape of the file, `1`. |
| `commit` | The commit the map describes. |
| `counts` | How many entries are `dropped`, `kept` (a ref cited with a hash the code no longer has) and `added` (a file put in `unassigned`). |
| `entries` | Every entry, in the order the steps above made them. |

**Each entry**: the `rule` of §2 it is about (`1`, `2`, `3`, `5`, or `coverage` for a test link its tests' coverage doesn't back); the `action` (`dropped`, `kept`, `added`); `what` it is about (`ref`, `test`, `file`, `component`, `behaviour`, `input`, `output`, `connection`); `at`, the id of the component, behaviour, input (`<component>/inputs/<id>`), output or connection it sits in or is, or `unassigned`; `ref`, the citation or test ref as the claims wrote it, when it is about one; and a `note` in plain words. For example:

```json
{ "action": "dropped", "at": "geometry/doubles-a-number", "note": "the test ran none of the behaviour's evidence",
  "ref": "test/geometry.test.ts::add › 1 + 2", "rule": "coverage", "what": "test" }
```

## .glassbox/map.yaml

The map file's shape ([the map file, §2](../../docs/recommendation/map-file.md#2-shape-of-the-file)) is [`map.schema.json`](map.schema.json), a JSON Schema (draft-07) at the top of this package, which publishes it. Beyond the shape, it holds the map to what it promises: every component has a `code` ref, every behaviour, input, output and connection an `evidence` ref, every evidence ref a 6-hex hash, and every gap but an `open-question` a `ref`. [`src/map/map.ts`](src/map/map.ts) writes the file with the `yaml` package:

- `mapText(map)` gives the text: keys in the §2 order, every list of things with an `id` sorted by it, ref lists sorted, `unassigned` by file and `gaps` by kind, ref and note (code-unit order), no line folding, `\n` line ends. A ref a behaviour's `fromCoverage` names (evidence the generator took from its tests' coverage) is written with `# from coverage`. The same map gives the same bytes, whatever order it was built in.
- `parseMapText(text)` reads it back, `# from coverage` comments into `fromCoverage`, so writing what it reads gives the same bytes. `fromCoverage` is not in map.schema.json, so `validateMap(parseMapText(text))` fails on any map with `# from coverage` marks: check `parseDocument(text).toJS()` with `validateMap` before calling `parseMapText`, as `loadMap` in `src/view/server.ts` does.
- `validateMap(data)` checks plain data against the schema with Ajv and lists what doesn't fit; `writeMap(file, map)` writes only a map that fits.

`test/map.test.ts` writes the [§3 worked example](../../docs/recommendation/map-file.md#3-worked-example), with hashes, to [`test/fixtures/map/ufo-query-strings.map.yaml`](test/fixtures/map/ufo-query-strings.map.yaml).

### The claims file

Claude's meaning comes in as a claims file, `--claims`: JSON in the shape of the Claude trial's [`output.json`](../../docs/research/map-approach/claude-trial/output.json) (`components` with `name`, `purpose`, `files`, `symbols` and `behaviours` of `text`, `status`, `tests` and `code`; `unassigned`, `unlinkedTests`, `gaps`), which may also give an `id` to a component, behaviour, input, output or connection, `inputs` and `outputs` on a component (`name`, `type`, `evidence`), top-level `connections` (`from` and `to` by component id or name, `carries`, `type`, `kind`, `evidence`) and a `generator` (`model`, `prompt`). Code is cited as `file#symbol` (optionally with `@hash`) or as a bare file; a test as `{ "file", "test" }` (its full name, after `::` in its id) or a whole `describe` group as `{ "file", "group" }`. Claude's `status` is read but not used: the generator works out its own. Keys it doesn't know are ignored. A small one:

```json
{
  "generator": { "model": "claude-opus-5-5", "prompt": "5f137275d5287f28" },
  "components": [{
    "name": "Geometry", "purpose": "Works out sums and areas.",
    "files": [], "symbols": ["src/geometry.ts#add", "src/geometry.ts#area"],
    "behaviours": [
      { "text": "Adds two numbers.", "status": "verified", "tests": [{ "file": "test/geometry.test.ts", "test": "add › 1 + 2" }], "code": ["src/geometry.ts#add"] },
      { "text": "Multiplies width by height.", "status": "verified", "tests": [{ "file": "test/geometry.test.ts", "group": "area" }], "code": [] }
    ]
  }],
  "unassigned": [{ "file": "src/index.ts", "why": "It only re-exports." }],
  "unlinkedTests": [{ "file": "test/geometry.test.ts", "test": "snapshot" }],
  "gaps": ["Is the setter for a box's size tested anywhere?"]
}
```

[`src/map/claims.ts`](src/map/claims.ts):

- `readClaims(file)` / `parseClaims(data)` read it, and throw a `ClaimsError` listing every problem when it doesn't fit.
- `resolveClaims(claims, facts)` holds it to facts.json. Components, behaviours (`<component>/<slug>`), inputs, outputs and connections (`<from>--<to>--<slug>`) get the id given, else a slug of their name or text (at most 48 characters), with `-2`, `-3` on clashes. Each cited `file#symbol` becomes its facts ref with `@hash`, and each file `path#*@hash` (a component's `code` is its files, then its symbols). A citation that names nothing in facts.json is dropped and logged (rule 1); one cited with a hash the code no longer has is kept as cited, with a `stale-evidence` gap; a component with no code left, or an input, output or connection with no evidence left, is dropped and logged (rule 2), as is a connection to a component not kept (rule 3). Tests and Claude's status are carried through for the generator to hold to coverage; the claims' `gaps` become `open-question`s.

`test/claims.test.ts` reads the trial's output.json, and resolves [`test/fixtures/claims/geometry.claims.json`](test/fixtures/claims/geometry.claims.json) against a crawl of `test/fixtures/refs`.

`glassbox map --claude` makes paid model calls and leaves `claims.json` behind; `glassbox map <repo> --claims <file>` rebuilds the map from that file without cost.

The map code under `src/map` needs the private r3y UI checkout for some criteria; without it, a real-repo check is not met. Plan that checkout's location before Stories that need it.

## glassbox view [repo] [--port n] [--no-open]

After `glassbox map`, from the top of this repository:

```
pnpm run glassbox view path/to/repo
```

It reads `<repo>/.glassbox/map.yaml` (the current folder's when `repo` is left out) and checks it against [`map.schema.json`](map.schema.json). If the map is missing or doesn't fit, it says which and exits 2. Otherwise it serves the viewer on `http://127.0.0.1:4400/` (any free port when 4400 is taken; `--port n` picks one, and fails with exit 1 if it is taken), prints the URL and opens it in the default browser; `--no-open` only prints it. Ctrl+C stops it. It uses `node:http` alone, answers only on 127.0.0.1, and refuses a request whose `Host` isn't `127.0.0.1`, `localhost` or `[::1]` (403), so another site can't read the repo's code through it.

| Request | Answer |
|---|---|
| `GET /` | The viewer page, [`viewer/index.html`](viewer/index.html), and the files beside it. |
| `GET /map.json` | map.yaml as JSON, read and checked again on every request, so re-running `glassbox map` shows on refresh. Each behaviour's `fromCoverage` lists the evidence written `# from coverage`. If the map has gone since the server started: 404 `{ "problem": "missing", "error": "There is no map: …" }`; if it isn't YAML or doesn't fit the schema: 500 `{ "problem": "unreadable", "error": "The map can't be read: …" }`. The page then shows its "No map to show" screen. |
| `GET /code?ref=<ref>` | The code an evidence ref in the map cites (any `code`, `evidence` or `covers` ref, or a gap's ref), read from the working copy: `{ ref, path, startLine, endLine, text, hash, stale }`. The symbol is found by name, not by line: a function, const, class, interface, type or enum, `Class.member`, `Class.constructor`, `Class.name(set)`, or `*` for the whole file. `text` is its whole lines (every overload, for an overloaded one) with `\n` line ends; `hash` is its hash now, worked out as the crawler does; `stale` is `true` when that differs from the ref's. 404 for a ref the map doesn't cite; 410 when the file or the symbol is no longer in the working copy; 400 with no `ref`; and the `/map.json` errors when the map can't be loaded. |

A C# span read (`readDotnetSpans` in [`src/dotnet.ts`](src/dotnet.ts)) checks the .NET SDK once per process and passes `--no-build` to `dotnet run` after the first successful read, so a page citing many C# files does not rebuild the helper for each one. Restart `glassbox view` after changing the helper in `packages/glassbox-dotnet/`.

The server is [`src/view/server.ts`](src/view/server.ts), the code lookup [`src/view/code.ts`](src/view/code.ts) and the command [`src/view/command.ts`](src/view/command.ts). `test/view.test.ts` runs it on a copy of `test/fixtures/refs` with [`geometry.map.yaml`](test/fixtures/map/geometry.map.yaml) as its map.

### The whole map

The page opens on the whole map. Everything on it comes from map.yaml:

- **Header:** the repo, the commit and how many of the map's behaviours are verified, with a bar of all of them by status.
- **Cards:** one per component, with its name, summary, a bar of its behaviours by status and a count for each status (`✓ 4 verified`, `✗ 1 failing`, `– 1 skipped`, `! 1 unverified`). A card with an unverified or failing behaviour has an amber edge. Status is always shown by symbol and word as well as colour, and a legend under the map explains the marks.
- **Arrows:** one curved arrow per pair of components that have a connection, with a label pill that lists what each connection between them `carries`. A component sits below every component that sends to it (a cycle is broken in id order), and each row is ordered by its neighbours with ties broken by id, so the same map is drawn the same way on every load.
- **Gaps,** beside the map (first, on a phone): every gap by kind, in this order: behaviours no test checks, tests that verify nothing stated, code no test runs, evidence whose code has changed, and open questions; then the files in no component. The first two kinds always show, saying "None found" when they are empty. The others show only when they have entries.
- **Hover or focus** a card to light its arrows and the gaps that name it and dim what isn't connected to it. Hover a gap to light the card it names: a behaviour's component, or the component whose code holds the gap's ref.
- **Keyboard:** every card and gap is a link, so Tab reaches it and Enter opens it. A card opens `#/c/<component>`, a behaviour gap `#/c/<component>/b/<behaviour>`, a test that verifies nothing stated `#/t/<test id>`, and another gap that names no component `#/gap/<n>`.
- Light and dark themes follow the system setting. Motion is at most 0.25 s and is off under `prefers-reduced-motion`. A phone gets the components as a list, each with whom it sends to and is used by.

### A component's panel

Clicking a card, or a gap that names a component, opens that component's panel beside the map (the map shrinks to make room; on a phone the panel fills the screen). It shows:

- the component's name, summary, counts by status and its bar;
- **Goes in → comes out:** its inputs and outputs by plain name and type, as an in → component → out strip;
- **Connections:** each connection it sends and each it is used by, with what it carries, each a link to the component at the other end;
- **Behaviours:** every behaviour with its mark in words, symbol and colour (`✓ Verified`, `✗ Failing`, `– Skipped`, `! Unverified`) and how many tests check it; unverified first, then failing and skipped, then verified, in map order within each. Each is a link to its detail.

The clicked card keeps an accent ring while its panel is open. The open component is in the URL (`#/c/<component>`), so a link opens straight to it and the browser's Back button closes it. Esc, Close and the "Map" link return to the map: a step back in history when the panel was opened from the map, else to `#/`. A route to a component the map doesn't have shows the map.

### A behaviour's detail

Clicking a behaviour, or a gap for a behaviour no test checks, shows its detail in the panel, at `#/c/<component>/b/<behaviour>` (a behaviour the component doesn't have shows the component). A breadcrumb leads back to the component and the map; going back to the component outlines and focuses the behaviour you came from. It shows:

- the behaviour's words and its status as a headline (`✓ Verified: every test that checks it passes`, `✗ Failing: a test fails`, `– Skipped: …`, `! Unverified: no test checks it`);
- **The code it is about:** each evidence ref's code from `/code`, with its file, lines and symbol, in a monospace block with line numbers, coloured in the page ([`viewer/lib/code.js`](viewer/lib/code.js): keywords, strings and regex literals, numbers, comments and called names; no highlighting library). A long symbol shows 12 lines and a button for the rest. A ref the generator filled from coverage is tagged `from coverage`; one whose hash no longer matches is tagged `⚠ code changed since the map`, with a note that this is today's code. When the code can't be loaded (the file or symbol has gone, or the server isn't answering) it says so plainly, with the reason. Each ref is asked for once per page load.
- **Tests that check it:** each test in `verified_by` with its status as a word, symbol and colour (`✓ Passed`, `✗ Failed`, `– Skipped`), or, for a group (`<file>::<describe path> › *`), how many cases the map's tests hold for it and how many passed, failed and skipped, opening to its cases (failed, then skipped, then passed). A test ref the map's tests don't hold says `Not in the map's tests`. An unverified behaviour says `No test checks this behaviour.`

A test that verifies nothing stated opens at `#/t/<test id>`: the test's name, file and status, the behaviours it verifies (none, for such a gap) and the code it covers, each ref shown as above.

The page is plain browser modules, CSS and HTML, with no framework, web font or dependency: [`viewer/app.js`](viewer/app.js) draws it, [`viewer/style.css`](viewer/style.css) styles it, and the logic is in [`viewer/lib/`](viewer/lib/): counts, connection groups, gaps, routes and the panels' contents in `model.js`, the code colouring in `code.js`, and the layout in `layout.js`. `test/viewer.test.ts` tests the logic. `test/viewer-page.test.ts` and `test/viewer-detail-page.test.ts` run `app.js` on a small stand-in for the DOM ([`test/fake-dom.ts`](test/fake-dom.ts)) with `/code` answered from a table; the second covers, on the geometry fixture, the failing, skipped, changed-code and code-unavailable states ufo has none of. On ufo, `test/ufo.test.ts` checks that the layout and gaps list cover every component, connection, gap and unassigned file in its map, that Query strings' panel lists its behaviours from map.yaml with the prototype-keys one first and unverified, and that every behaviour's detail loads: each cited ref's code reads from the working copy unchanged, and each test or group is found in the map's tests.

## glassbox diff &lt;old&gt; &lt;new&gt;

Lists the components and behaviours that changed between two maps. Each argument is a map.yaml, or a folder holding `.glassbox/map.yaml`. Components and behaviours are matched by `id`, never by text, and the output is sorted by id, so the same two maps always give the same text. Only a component's name, summary, code, inputs, outputs and behaviours, and the connections, are compared; the generator, the tests, the unassigned files and the gaps are ignored, and the commits show only in the first line.

`glassbox --help` prints the usage text in [`src/main.ts`](src/main.ts), one line per command. When a change widens what a command does, its usage line and the first sentence of its section here are updated with it. The diff usage line still says only "components and behaviours", though diff also compares inputs, outputs and connections.

```
pnpm glassbox diff packages/glassbox/test/fixtures/diff/old.yaml packages/glassbox/test/fixtures/diff/new.yaml
```

```
glassbox diff  1111111 → 2222222   4 components changed · 1 unchanged · 3 connections changed

+ Sign-in   (auth)

− Cache   (cache)

Query strings
  + input  Query object   Record<string, string>
  ~ input  Query string   string → string (optional)
  − output  Encoded query string   string
  ~ behaviour  Drops the special keys __proto__ and constructor.   unverified → verified   tests changed
  ~ behaviour  Keeps keys in the order they were written.   code changed
  ~ behaviour  Reads the query of a URL. → Reads the query of a full URL as a decoded object.
  + behaviour  Reads ; as a separator as well as &.   unverified
  ~ behaviour  Skips empty pairs such as a lone &.   tests changed
  − behaviour  Writes an object as a query string.   unverified

URL tools
  ~ name  URL helpers → URL tools
  ~ summary  Joins and cleans URLs. → Joins, cleans and compares URLs.
  ~ code changed

Connections
  + Sign-in → Query strings   The caller's identity   string   call
  − Cache → Query strings   Answers kept for a query   string   call
  ~ Query strings → URL tools
      carries  The query part of a URL → The query part of a full URL
      type  string → object
      kind  call → event
```

`+` and `−` mark a component, input, output, behaviour or connection added or removed; `~` marks one whose name, summary, type, wording or status changed, with the old and the new. A component's inputs and outputs are matched by port `id`; connections by `id`, shown after the components as `from → to` by component name with what they carry, its type and kind (a changed one lists each field's old and new). `code changed` under a component means its `code` refs changed, and on a behaviour that its cited `evidence` changed; `tests changed` means its `verified_by` changed. A component with only such changes counts as changed. Behaviour text is cut to one line. Maps that are alike print `No changes` and exit 0; maps that differ exit 1; a map that is missing or broken prints one `glassbox: <file>: <why>` line and exits 2. The logic is in [`src/diff/`](src/diff/) (`diffMaps` gives the structured result, `format.ts` the text) and `test/diff.test.ts` runs it on [`test/fixtures/diff`](test/fixtures/diff/).

## glassbox check-sample &lt;repo&gt; [--seed n] [--size n] [--out file]

Draws a fixed-seed sample of a map's behaviours into a Markdown sheet a person checks by hand. It reads `<repo>/.glassbox/map.yaml` and writes `<repo>/.glassbox/check-sheet.md` (or `--out file`). The default seed is 1 and the default size 50. A missing or broken map exits 2 with a message.

Every behaviour is listed by behaviour id (`<component-id>/<slug>`) in map order, shuffled with a small seeded PRNG (mulberry32, in [`src/check/sample.ts`](src/check/sample.ts)), and the first `size` are kept. The sheet keeps map order, so the same map, seed and size give a byte-identical sheet. When `size` is at least the number of behaviours, every behaviour is on the sheet and the sheet and the command say so.

The sheet starts with a header (repo, commit, model, seed, size, the sha256 of map.yaml, how many behaviours are on it). Then one `###` section per behaviour, headed by its id, with `Claim:`, `Status:` (verified, unverified, failing or skipped), `Code:` (each cited ref as `file:start-end` with its code in a fenced block, read as the viewer's `/code` lookup reads it; a ref that can't be read says why, and one whose code changed since the map says so) and `Tests:`. Under those are the verdict lines, each on its own line so a later command can read them line by line: `- [ ] right`, `- [ ] wrong`, `- [ ] invented`, `- [ ] real gap` (unverified behaviours only), and `Notes:`. A person marks a box with an `x` and writes after `Notes:`.

`test/check-sample.test.ts` runs it on [`ufo-query-strings.map.yaml`](test/fixtures/map/ufo-query-strings.map.yaml) with a small `src/query.ts` written beside it.

## glassbox check-score &lt;sheet&gt; [--json]

Scores a filled hand-check sheet from `check-sample`. It reads the sheet by line (code fences skipped): a `### ` heading starts a behaviour, `- [x]` (or `X`) marks a box, and the text after `Notes:` is the note. Each behaviour needs exactly one of right, wrong or invented. It prints, for example:

```
ufo @ f06c800, seed 1: 50 checked, 46 right (92%), 3 wrong, 1 invented. Target 9 in 10: met.
```

then a `Wrong:` and an `Invented:` list (id and note) and `Real gaps: n of m unverified` with the ids of those marked `real gap`. The target is met when right is at least 9 in 10 of those checked (exactly 90% counts). `--json` prints the same as JSON. Exit 0 when scored (met or not), 1 when a behaviour is unmarked or marked twice (every one is named), 2 for bad usage or a missing or unreadable file. If a `map.yaml` sits beside the sheet (or in a `.glassbox` folder beside it) and its hash differs from the sheet's, a warning line is printed and the sheet is still scored. Code: [`src/check/score.ts`](src/check/score.ts); tests: `test/check-score.test.ts`.

## Claude Code skill

The skill, [`skill/glassbox/SKILL.md`](skill/glassbox/SKILL.md), tells Claude Code to answer questions about a repo from its glassbox map, and to build the map first when it is missing. It runs the `glassbox` command, so three things are needed: `glassbox` on your PATH, the skill in Claude Code's skills folder, and (for code-level questions) the tools added to Claude Code. You need Node 22.18 or later and `claude` on PATH.

**1. Put `glassbox` on your PATH.** From this repository:

```
pnpm install
cd packages/glassbox
pnpm link --global
```

Check it from a folder outside this repository: `glassbox --version` should print the version. Node won't strip TypeScript types from files under `node_modules`, so a copy of the package installed into some `node_modules` (such as `npm install -g` of a packed tarball) may fail to run. A link (`pnpm link --global`) points at this folder, outside `node_modules`, and is the way that is meant to work. If `pnpm link --global` can't find a global bin folder, run `pnpm setup` once and open a new terminal.

**2. Add the skill.** Copy or link the `glassbox` skill folder into your personal skills, for every project:

```
mkdir -p ~/.claude/skills
cp -r packages/glassbox/skill/glassbox ~/.claude/skills/glassbox
```

or into one repo's `.claude/skills/` to use it there only (`<repo>/.claude/skills/glassbox`). A link instead of a copy keeps the skill up to date when this repository changes. Start a new Claude Code session (or restart it) in the repo you want to ask about: `glassbox` is then listed among the available skills (ask Claude "what skills do you have?"), and Claude uses it when your question fits its description.

**3. Add the tools.** For the map's components, tests and gaps, and for callers, callees and the code of a function, Claude Code needs glassbox's MCP server. It reads the crawl's `facts.json` and the map's `map.yaml`, so run both `glassbox crawl .` and `glassbox map` on the repo first (the server won't start without the crawl; the map tools say how to rebuild when the map is missing). Then:

```
claude mcp add glassbox -- glassbox tools /path/to/repo
```

Check with `claude mcp list`. The map tools read the saved map on every call and name its commit, with a warning when the repo has moved on:

| Tool | Answers |
| --- | --- |
| `list_components` | What the components of the map are: id, name, summary, number of behaviours. |
| `component` | One component in full (by id or name): its behaviours with status, verifying tests, and the files and lines each cites (no code: use `code`). |
| `tests_covering` | Which tests cover a function (a ref, `path#symbol` or a bare name), with their status and the behaviours they verify. |
| `list_gaps` | The map's gaps: kind, what they point at and why; optionally one kind only. |

The crawl's tools (`list_clusters`, `list_entry_points`, `cluster`, `get_declaration`, `callers`, `callees`, `tests_for`, `code`) answer the code-level questions. Without the tools the skill still answers from `map.yaml`, and says so for code-level questions. To see the map tools answer, run `pnpm run demo:mcp` at the top of this repository: an MCP client asks the server for the components, one component, a function's tests and the gaps of a saved map (Mavlas's, or a small fixture when that is not restored).

**Ask it things like:**

- "What does this repo do?"
- "Where is query-string parsing handled?"
- "What tests check that `__proto__` keys are dropped?"
- "Which behaviours are unverified?"
- "Who calls `encodeQuery`?" (uses the tools)

**It costs Claude calls to build a map.** If the repo has no `.glassbox/map.yaml`, the skill tells you first, then runs `glassbox crawl <repo>` and `glassbox map <repo> --claude`. `map --claude` needs `claude` on PATH and makes one call to group the code, then one or more per component: it spends tokens and takes minutes. The tokens, cost and time of every call are written to `<repo>/.glassbox/map-run.json`. Once the map exists, questions are answered from the file and cost nothing extra. If the repo has moved on since the map's commit, the skill says the answer may be out of date and offers to rebuild; it rebuilds only if you say yes. `glassbox map <repo> --claims <file>` rebuilds from an existing claims file without calls.

## Tests

`pnpm test` at the top of the repository runs them, with the research scripts' tests. To run one file, give its path from the top of the repository, such as `pnpm test tools/claude-trial/check.test.mjs` or `pnpm test packages/glassbox/test/map.test.ts`. `test/viewer-layout-overlap.test.ts` checks the Map layout: no card overlaps a card, no label pill overlaps a card or pill, and no arrow crosses a card. It runs on a dense synthetic map always, and on Mavlas's real map only when `.trial/mavlas/.glassbox/map.yaml` exists (restore it with `node tools/demo/mavlas.mjs setup`). Below 1100px wide the Map page shows the stacked list instead of the drawing. `test/ufo.test.ts` also runs `glassbox map` on ufo with the Claude trial's [`output.json`](../../docs/research/map-approach/claude-trial/output.json) as the claims, after its test run: the map validates against map.schema.json, a second run gives byte-identical map.yaml and map-log.json, every source file is placed once, and every component, behaviour, code citation and test link of output.json that the map doesn't hold has a `dropped` entry in the log. It checks the crawl of unjs/ufo at `f06c800` against the crawler trial's [`modules.json`, `call-graph.json` and `boundary.json`](../../docs/research/map-approach/crawler-trial/) (71 declarations; 277 edges, 133 of them between ufo's own declarations and 9 unresolved; 60 public exports), and its clusters against [`docs/research/map-approach/clusters/`](../../docs/research/map-approach/clusters/); it runs only when ufo is cloned in `.trial/ufo`. Its test-results check (a second crawl giving byte-identical test-results.json, 489 tests, statuses as in the trial's [`vitest-results.json`](../../docs/research/map-approach/crawler-trial/vitest-results.json), 2 `#2` ids; 69 of 71 declarations covered, all but `src/punycode.ts#s` and `src/url.ts#createURL`, as in the trial's [`checks.json`](../../docs/research/map-approach/crawler-trial/checks.json); no anonymous function a test ran left outside a declaration; `$URL › constructor errors › null throw` covering only `$URL`'s declarations) runs the Vitest the crawl finds from ufo: ufo's own once its dependencies are installed, else this workspace's (the clone sits inside it):

```
git clone https://github.com/unjs/ufo .trial/ufo
git -C .trial/ufo checkout f06c800
pnpm --dir .trial/ufo install
```

`test/tests.test.ts` runs the Vitest fixture in `test/fixtures/vitest` (passing, failing, skipped, to-do and repeated-name tests, and a class with a constructor, getter, setter and method for `covers`) in place, with this workspace's Vitest, and the fixture in `test/fixtures/arrows`, built from arrow callbacks, for placing functions through the source maps.

Tests that read a committed text file (a fixture map, SKILL.md, a source file) normalise its line endings with `.replace(/\r\n/g, "\n")` before matching, because a Windows checkout gives CRLF; see `map.test.ts`, `view.test.ts` and `skill.test.ts`.

No test may start the real `claude`, which is signed in and spends its owner's allowance. A test writes a stand-in, a node script named `claude`, to a folder it puts first on `PATH`; `test/setup.ts` runs that with node on every system, and makes starting `claude` without one an error.
