# How glassbox builds its map: crawler, Claude skill, or both

A recommendation, written in sections. This first section says what the map must show and who it is for. It also sets the checks that every later section is judged against. The later sections add the crawler trial, what Claude adds, the map file, and the final recommendation.

## 1. What the map must show, who reads it, and how we judge it

### What the map shows for a TypeScript repo

The map sits one layer above the code. A reader should understand what the software does, and trust it, without opening a source file. For one TypeScript repository at one commit, it shows:

**Components.** A component is a named capability, such as "Payment gateway" or "Order history", with a one-line purpose. It owns a set of source files and exported symbols. It is usually bigger than a file and smaller than a package. Each non-test source file belongs to exactly one component. Any file that doesn't is listed as *unassigned*, never left out without saying so.

**Behaviours, in plain words.** These are what the component does, as seen from outside it. Each is one short sentence a non-author can read, such as "the same request twice charges once", "rejects an expired card", or "takes card number, expiry and amount". Behaviours describe outcomes, not code: no function names, no types, no implementation details. Each behaviour has a status:

| Status | Meaning |
|---|---|
| verified | At least one linked test checks this behaviour, and every linked test passed on the latest run. |
| failing | At least one linked test checks it, and at least one of them failed on the latest run. |
| unverified | No test checks it. The behaviour comes from the code alone. |

**Inputs and outputs.** These are what crosses the component's boundary, taken from the TypeScript at that boundary:

- inputs: parameters of its exported functions and methods, request bodies of its routes or handlers, messages or events it consumes, and runtime schemas (for example zod) where they exist;
- outputs: return values, responses, events it emits, errors it throws or returns, and lasting effects such as writes to a store or calls to an outside service.

Each one is shown as a name and a plain description, such as "card details: number, expiry, CVC". The exact type is one click away.

**Connections.** These are the other components it calls or is called by, plus outside systems (a database, a payment provider, a queue). Each connection has a direction and says what flows along it, such as "Checkout → Payment gateway: a charge request".

**Tests, and what they verify.** For each behaviour, the map lists the tests that check it. Each test is named by file and full test name (`describe` › `it`) and shows its result on the latest run (passed, failed, skipped), with the commit it ran on. Tests that check nothing stated on the map are listed as *unlinked tests*. Behaviours with no test are already marked *unverified*. Together these two lists show the gaps.

An example of the level of detail meant. It is made up to show the shape, not taken from the trial:

> **Payment gateway**: takes a payment for an order and records the result.
> - *Inputs*: card details (number, expiry, CVC); amount and currency; an idempotency key.
> - *Outputs*: a payment receipt, or a decline reason; a payment record saved.
> - *Connects to*: Checkout (called by, sends a charge request); card provider (calls, sends the charge); Order history (calls, sends the payment record).
> - *Behaviours*:
>   - the same request twice charges once: **verified** by `payments/charge.test.ts` › charge › "returns the first receipt for a repeated idempotency key" (passed)
>   - rejects an expired card: **failing**, `payments/validate.test.ts` › validate › "rejects expiry in the past" (failed)
>   - retries the card provider once on a timeout: **unverified**, from `payments/provider.ts` › `chargeWithRetry`

### Who reads it

1. **People reviewing code that agents wrote.** They need to see what a change does to the system, not just which lines moved. On a pull request they read the map and its diff: behaviours added, changed or removed; new connections; behaviours that went from verified to unverified or failing. They judge the change at that level and open the code only when the map points them to it.
2. **Agents, through an MCP server.** They ask the map questions instead of reading files. For example: which component handles refunds? What calls the payment gateway? Which tests verify "rejects an expired card"? What could break if I change this function? They get answers with the same citations a person sees, so they can go straight to the right file or test.

Both readers depend on the same thing: what the map says must be true and traceable. A map that sounds right but can't be checked is worse than none, because it is trusted in place of the code.

### The checks

The later sections (the crawler trial, what Claude adds, the map file, and the recommendation) are judged against these checks. The first two are the core promise. The rest follow from it.

1. **Every claim cites its evidence.** Nothing appears on the map without at least one pointer to the code or tests behind it:
   - a component lists the files and exported symbols it owns;
   - a behaviour lists the tests that verify it (file and full test name). An unverified behaviour cites the code it was read from (file and symbol);
   - an input or output cites the declaration it comes from (file, symbol, and the parameter, return or schema);
   - a connection cites the call site or import it comes from (file and line or symbol);
   - a test result cites the run it came from (commit and runner).

   A claim that can't be cited is left off the map, or listed as an open question. It is never shown as fact.
2. **Behaviours with no test are marked unverified.** A behaviour is shown as *verified* only when a linked test checks it and passed. One with no linked test is *unverified*. One whose test failed is *failing*. Nothing makes an untested behaviour look tested.
3. **Citations resolve.** Every file, symbol and test cited exists at the map's commit. This can be checked by a machine, without a person reading the code.
4. **Nothing is silently left out.** Every non-test source file is in a component or listed as unassigned. Every test is linked to at least one behaviour or listed as unlinked.
5. **Plain words.** A behaviour, input or output reads correctly to someone who has not seen the code. Identifiers belong in the citations, not in the wording.
6. **Facts are repeatable.** Running again on the same commit gives the same structure, connections, I/O and test links. Only the wording written by Claude may vary, and the citations under it may not.

How each later section uses them:

| Section | Judged mainly on |
|---|---|
| Hard facts a crawler can extract | 1, 3, 4 and 6: which citations it can produce reliably, and what it misses |
| What Claude adds | 1, 2 and 5: right, wrong and invented components and behaviours, each claim with its citation |
| The map as a file | 1 to 4: the format holds a citation and status for every claim, and a PR diff shows changes in them |
| Recommendation | All six, plus cost and time per run |

The scope is TypeScript only, tried on our own repositories. Building the product and any screens are out of scope for this goal.

## 2. Hard facts a crawler can extract

This section reports a trial: a small crawler run on one public TypeScript repository, with its output checked by hand. It says which facts static analysis and per-test coverage get reliably, what each tool's output looked like, and what they got wrong or missed. The raw output is saved so that the Claude trial and the decision can reuse it without running anything again.

### The trial

| | |
|---|---|
| Repository | [unjs/ufo](https://github.com/unjs/ufo), URL utilities |
| Commit | `f06c800d0c59f2a4a1b9ba65eb6cb61a84419be6` (`main`, cloned 2026-12-06), package version 1.6.4 |
| Licence | MIT |
| Size | 7 source files, 1,578 lines; 13 test files with 489 tests, plus 1 type-only test file |
| Its own tests | vitest; `@vitest/coverage-v8` is already a dev dependency. All 489 pass. |
| Tools | TypeScript compiler API (TypeScript 6.0, as bundled in ts-morph 28.0.0); ts-morph 28.0.0; vitest 5.1.2 with `@vitest/coverage-v8` 5.1.2; V8's own profiler through `node:inspector`; Node 22.23.4 on Windows x64 |
| Time | 4.0 to 9.4 s for the whole pipeline over five runs, usually about 4 s. Static facts took 1.8 to 7.1 s (loading and type-checking was most of it), whole-suite coverage about 1.1 s, per-test coverage about 1.1 s, and joining 0.1 s. The tests alone take 0.55 to 0.8 s. |
| Repeatable | Two full runs of the final scripts gave byte-identical output in every file except the ones that hold durations (hashes in `run-timing.json`). |

glassbox has no TypeScript code of its own yet, so the trial used a small public repository instead of one of ours. ufo was picked because it is MIT-licensed, has a real test suite that runs with coverage, and is small enough to check by hand.

TypeScript 7 (the native port, now the `typescript` package's latest) no longer ships the classic JavaScript compiler API: it only has an `unstable/` API that drives a native binary. ts-morph bundles TypeScript 6.0 with the classic API, so the "compiler API" here is that bundled `ts`. Any crawler we build should expect this split.

**Raw output** is in [`docs/research/map-approach/crawler-trial/`](../research/map-approach/crawler-trial/). The scripts that made it are in [`tools/crawler-trial/`](../../tools/crawler-trial/). To run it again, clone ufo into `.trial/ufo` and run `pnpm run trial`.

| File | What it holds | Tool |
|---|---|---|
| `modules.json` | Every file: its imports (resolved to a file) and its exports (resolved through `export *` to where they are declared) | Compiler API |
| `call-graph.json` | 71 declarations, and 277 call edges, each with its call site | ts-morph |
| `boundary.json` | The 60 public exports of `src/index.ts`: signatures, types, defaults, docs, `throw`s | ts-morph |
| `tests-static.json` | Test files, their `describe`/`test` calls, and what each test file imports from `src/` | ts-morph |
| `vitest-results.json` | All 489 tests by full name, with pass or fail | vitest JSON reporter |
| `coverage/` | Whole-suite coverage in Istanbul's JSON format | `@vitest/coverage-v8` |
| `per-test/*.json` | For each test, the functions it ran, how many times, and how many blocks inside each it didn't reach | V8 profiler, one snapshot per test |
| `test-links.json` | The join: every test, its result, and the declarations it ran, as `file#symbol` | `report.mjs` |
| `checks.json` | The numbers quoted below | `report.mjs` |
| `run-timing.json` | Commit, tool versions, step timings, and output hashes | `run.mjs` |

### What each fact looked like, and how far it can be trusted

**Modules and imports: reliable.** The compiler API resolves every relative import to a file and every export to the file and line that declares it, even through `index.ts`'s five `export *` lines. From `modules.json`:

```json
{ "kind": "import", "specifier": "./query", "resolved": "src/query.ts",
  "names": ["QueryObject", "parseQuery", "stringifyQuery"], "typeOnly": false, "at": "src/url.ts:2" }
{ "name": "withQuery", "kind": "function", "declaredAt": "src/utils.ts:348", "reExported": true }
```

Missed: an import is marked type-only only when it is written `import type`. Here `QueryObject` is only a type, but it shares an import with two functions, so the edge doesn't say that part of it is type-only. Running the compiler over the test files gave 17 type errors (the repo's `tsconfig` checks only `src/`). They don't affect the facts, but a crawler must not stop on type errors.

**Exports and the types at the boundary: reliable for what is declared.** ufo exports 60 symbols: 51 functions, 1 class, 4 interfaces and 4 type aliases. For each one, ts-morph gave the declaration site, every overload, each parameter's written and resolved type, defaults, optional and rest parameters, the return type (declared or inferred), the first paragraph of its doc comment, its doc tags (such as `@deprecated`), and the `throw` statements in its body. From `boundary.json`:

```json
{ "name": "resolveURL", "declaredAt": "src/utils.ts:618",
  "summary": "Resolves multiple URL segments into a single URL.",
  "signatures": [{ "params": [
      { "name": "base", "declared": null, "type": "string", "optional": true, "default": "\"\"" },
      { "name": "inputs", "declared": "string[]", "type": "string[]", "rest": true }],
    "returns": { "declared": "string", "type": "string" } }],
  "throws": [{ "what": "new TypeError", "at": "src/utils.ts:620" }] }
```

Missed or weak:
- **Types are not the runtime boundary.** `new $URL(input = "")` is typed `string`, but the constructor checks for other types and throws, and three tests pass it `null`, `123` and an object. The types say nothing about that behaviour; only the code and the tests do.
- **Throws are only the ones written in the body.** Errors thrown by callees (such as punycode's `RangeError` through `encodeHost`) are not followed. That would need the call graph.
- **Docs are uneven.** 10 of the 60 exports have no doc summary, mostly the interfaces and types. Docs are input for Claude, not facts.
- **No runtime schemas.** ufo uses none (no zod or similar), so schema extraction wasn't tested. The crawler records imports of known schema libraries, and found none.
- My first version read docs and `throw`s from the first overload of `hasProtocol`, which has no body, so it showed no docs. I found this while checking the output by hand and fixed it. A crawler has to read the implementation signature.

**Call graph: complete on this repo, with known blind spots.** ts-morph's type checker resolves each callee to its declaration. That includes calls through imports, `new`, and property reads that run a getter (10 of them in `$URL`, such as `this.href` → `encodedAuth`). From `call-graph.json`:

```json
{ "from": "src/url.ts#$URL.href", "to": "src/url.ts#$URL.encodedAuth", "kind": "getter", "at": "src/url.ts:107" }
{ "from": "src/encoding.ts#encodeHost", "to": "src/punycode.ts#toASCII", "kind": "call", "at": "src/encoding.ts:175" }
```

There were 277 edges: 133 between ufo's own declarations, 135 into the standard library (such as `Array.filter`), and 9 unresolved. **Checked against what actually ran, nothing was missing.** For each test file, I took the symbols it imports and followed the static graph from them. Of the 2,498 test-to-declaration links that coverage recorded, every one was reachable that way. Static reach is wider than what ran, as it should be: `url.test.ts` can reach 45 declarations and its tests ran 38.

Wrong or missed:
- All **9 unresolved calls** are in `punycode.ts`, a minified, `@ts-nocheck` copy of punycode: immediately-invoked anonymous functions and calls on untyped values.
- **11 edges point at something that is not a function**: two consts holding library functions (`const e = Math.floor`, `const r = String.fromCharCode`) and two callback parameters (`t` in punycode, `predicate` in `filterQuery`). The crawler can't say what runs there.
- **Functions passed as values** would show as `reference` edges. ufo has none, so this part wasn't tested.
- Anonymous functions and nested functions are folded into the named declaration they sit in. That suits a map, but it means callbacks inside a function have no identity of their own.
- My first version cited every call in a multi-line chain (`Object.keys(q).filter().map().join()`) at the chain's first line. It now cites the line of each method name.

**Tests, read statically: names unreliable.** Reading the test files finds 56 `test(...)` call sites, but 42 of them sit inside loops over tables of cases, and only 15 have a literal name. At runtime they become 489 tests, named by expressions like `JSON.stringify(t.base) + " + " + JSON.stringify(t.input)`. **Test names have to come from running the tests (the reporter), not from reading them.**

Even runtime names are not unique: 2 full names occur twice (`query.test.ts › withQuery › /?test with {}` and `utilities.test.ts › stringifyParsedURL › [object Object]`). A citation by file and full name (check 1) is ambiguous for those. It needs the case's position as well. The type-only test file (`types.test-d.ts`) doesn't run under a normal `vitest run`, so it has no results to cite.

**Which code each test runs, from per-test coverage: reliable for named functions.** vitest's coverage gives one total for the whole suite, so the crawler takes its own V8 coverage snapshot around every test through `node:inspector`. It resets the counters before each test and reads them after. Each test then gets the functions it ran, with call counts. From `per-test/test__url.test.ts.json`, the test `$URL › constructor errors › null throw`:

```json
"ran": [ { "file": "src/url.ts", "name": "$URL", "calls": 1, "blocksNotRun": 1 },
         { "file": "src/url.ts", "name": "(anonymous)", "calls": 1, "blocksNotRun": null },
         { "file": "src/url.ts", "name": "<instance_members_initializer>", "calls": 1, "blocksNotRun": 0 } ]
```

Joined to the static declarations in `test-links.json`, each test lists the `file#symbol`s it ran:

```json
{ "file": "test/base.test.ts", "test": "withBase › \"/\" + \"/\"", "status": "passed",
  "imports": ["src/utils.ts#withBase", "src/utils.ts#withoutBase"],
  "ran": [ { "key": "src/utils.ts#isEmptyURL", "calls": 1, "blocksNotRun": 0 },
           { "key": "src/utils.ts#withBase",   "calls": 1, "blocksNotRun": 2 } ] }
```

That is right: `withBase("/", "/")` returns as soon as `isEmptyURL` says the base is empty.

How it held up:
- All 489 per-test records joined to the reporter's results by file and full name.
- 69 of the 71 declarations ran in at least one test. The 2 that never ran (punycode's overflow handler `s`, and the deprecated `createURL`) are the same 2 that `@vitest/coverage-v8` reports as never run. Every named function that whole-suite coverage saw run also appears in some test's per-test record.
- A typical test runs 3 declarations (median). The most is 34, in `$URL › getters`.
- Per-test coverage cost about the same wall time as whole-suite coverage (about 1.1 s each).

Missed or misleading:
- **Anonymous functions can't be named.** V8 reports offsets in the code Vite produced, not in the `.ts` file, so without source maps an anonymous function can't be placed. Some of the "(anonymous)" counts aren't ufo's code at all. In the `null throw` test above, the constructor throws before any callback could run, so that anonymous function must come from Vite's module wrapping (most likely its export getter for `$URL`). Without source maps, Vite's functions and ufo's callbacks can't be told apart. ufo is mostly named functions, so little was lost here. A codebase built from arrow callbacks would need the source-map step that `@vitest/coverage-v8` already does.
- **Ran is not verified.** Coverage says what a test ran, not what it checked. `$URL › getters` runs 34 declarations, among them the punycode encoder, though its URL has no non-ASCII host. Deciding which ran code a test actually verifies is a judgement, so it belongs to the next section.
- **Module top-level code** runs once per file, before the first test, so it is left out of every test's list.
- `blocksNotRun` counts branches a test didn't take, but without source maps they can't be placed on lines.

### Against the checks

| Check | What the crawler gives | Gaps |
|---|---|---|
| 1. Every claim cites its evidence | File and line for every import, export, declaration, call site and `throw`. File and full name for every test, with its result. `file#symbol` for every test-to-code link. The commit and runner are in `run-timing.json`. | Duplicate test names (2 here) need a case index. Calls into callbacks and aliased library functions (11) have no declaration to cite. |
| 3. Citations resolve | Every key is built from a declaration the compiler found at the commit, so it resolves by construction. Machine-checkable. | Anonymous functions have no key, by design. |
| 4. Nothing silently left out | Every source file is in `modules.json`. Every runtime test is in `test-links.json`. The 2 declarations no test runs are listed by name. | Static test discovery misses 433 of the 489 tests (they are generated), so only the runtime list is complete. Type-only tests have no runtime result. |
| 6. Facts are repeatable | Byte-identical output across two full runs. Line endings are normalised so a Windows and a Linux checkout give the same text. | Timings vary (4.0 to 9.4 s), so they are kept out of the hashed files. |

**What this section settles:** a crawler can reliably supply the structure (files, imports, exports and where they are declared), the declared inputs and outputs of the public API, a call graph that missed nothing that ran on this repo, the full list of tests with results, and, for every test, the named functions it ran. It can't supply runtime-only input rules, errors thrown deeper in the call chain, which of the code a test ran it actually checks, or stable names for generated tests. Those either need Claude's reading of the code and tests, or a different citation (a case index). The Claude trial should start from `test-links.json`, `boundary.json` and `call-graph.json`.

## 3. What Claude adds

This section is a trial of the part a crawler can't do. Claude gets the crawler's saved output plus ufo's own source and test files. It groups the code into named components and writes plain-words behaviours, and links each behaviour to the tests that check it. The trial is judged mainly on checks 1, 2 and 5. Its answer is checked by machine and then by hand. Its tokens, cost and time are recorded for the recommendation.

> **Status: run once, on 8 Dec 2026, with Claude Opus 5.5 (`claude-opus-5-5`).** The prompt, the raw answer, the run record and the machine check are saved in [`docs/research/map-approach/claude-trial/`](../research/map-approach/claude-trial/), so the decision can reuse them without running again.

### The trial

| | |
|---|---|
| Repository | [unjs/ufo](https://github.com/unjs/ufo) at `f06c800d0c59f2a4a1b9ba65eb6cb61a84419be6`, the same commit as section 2 |
| Model | `claude-opus-5-5` (Claude Opus 5.5) by default. The model that actually answered is recorded from Claude Code's `modelUsage` in `run.json`. |
| Input | The crawler facts: source files, the 60 public exports with where each is declared, the 133 call edges between ufo's own declarations, and all 489 tests with their result and the declarations each ran. Then the 7 source files and the 14 test files, in full. |
| Prompt | Template in [`tools/claude-trial/prompt.md`](../../tools/claude-trial/prompt.md). The exact prompt sent is saved as `prompt.md` beside the output. |
| Output | One JSON object: components (name, purpose, files, symbols), each with behaviours (text, status, tests or code cited), plus unassigned files, unlinked tests and gaps |
| One call | One `claude -p --output-format json` run through the signed-in Claude Code: one turn, its tools off, its system prompt replaced by one line, from an empty folder. So the tokens (`usage`), cost (`total_cost_usd`) and time (`duration_ms`) are those of one map. |
| Run it | `pnpm run trial:claude`. See [`docs/research/map-approach/claude-trial/`](../research/map-approach/claude-trial/) for the steps and the files it saves. |

**How each claim cites its evidence.** The prompt lets Claude cite only names that appear in the crawler facts:

- A component cites its files and `file#symbol`s.
- A behaviour cites tests by test file and full name (`describe › … › test`), as the reporter gave them. It may also cite a whole `describe` group, because 433 of ufo's 489 tests are generated from tables of cases.
- An unverified behaviour cites the `file#symbol` it was read from.
- A claim Claude can't cite goes under `gaps` as an open question, not on the map.

Claude is told to cite a test only when the test's code checks the behaviour (an `expect` on that outcome), not just because the test ran the code. Section 2 left exactly this judgement open.

### How the answer is checked

**By machine** ([`tools/claude-trial/check.mjs`](../../tools/claude-trial/check.mjs), saved as `citation-check.json`). It looks up every cited file, symbol and test in the crawler output, which covers check 3. It also reports:

- citations that name something that doesn't exist;
- behaviours whose status doesn't match their cited tests' results (check 2);
- files in two components, or in none and not listed as unassigned (check 4);
- how many tests are neither linked nor listed as unlinked (check 4).

A failed citation is an invented claim, whatever the wording says.

**By hand**, against ufo's code and tests:

| Verdict | A component is… | A behaviour is… |
|---|---|---|
| right | a capability a reader would recognise, whose files and symbols belong together | true of the code, worded in plain words, and its cited tests do check it |
| wrong | real, but split or merged badly, or with files that belong elsewhere | true of the code but cites tests that don't check it, has the wrong status, or isn't in plain words |
| invented | not there in the code | not true of the code, or cites something that doesn't exist |

Each behaviour is also marked on its citations: all of its cited tests check it, some do, or none do. The hand check counts these, and lists each wrong or invented item with the reason.

### Results

#### The run

From [`run.json`](../research/map-approach/claude-trial/run.json) and [`response.json`](../research/map-approach/claude-trial/response.json):

| | |
|---|---|
| Model | `claude-opus-5-5` (Claude Opus 5.5), the only model in Claude Code's `modelUsage` |
| How | `claude -p --output-format json --model claude-opus-5-5 --max-budget-usd 5 --tools "" --system-prompt <one line>`, prompt on stdin, 1 turn, stop reason `end_turn` |
| Prompt | 194,374 characters ([`prompt.md`](../research/map-approach/claude-trial/prompt.md), sha `5f137275d5287f28`) |
| Input tokens | 95,480: 2 uncached plus 95,478 written to the prompt cache (1-hour cache), none read from it |
| Output tokens | 15,000, of which 5,240 were thinking |
| Cost | $1.06 (`total_cost_usd` 1.0638, at list prices). On a subscription this is what the call would cost through the API, not a charge. |
| Time | 114.0 s (`duration_ms` 113,990; the harness's own wall clock was 115.0 s) |

The answer was the JSON asked for and nothing else ([`output.raw.md`](../research/map-approach/claude-trial/output.raw.md), parsed as [`output.json`](../research/map-approach/claude-trial/output.json)).

Almost all of the cost is the input written to the cache: 95k tokens of source, tests and crawler facts for a 1,466-line library. A second run within the hour would read that prompt from the cache instead.

#### Machine check

From [`citation-check.json`](../research/map-approach/claude-trial/citation-check.json):

| | |
|---|---|
| Components | 5 |
| Behaviours | 61 (55 verified, 6 unverified, 0 failing) |
| Citations that don't resolve | 0 |
| Status that doesn't match the cited tests' results | 0 |
| Files in two components | 0 |
| Files left out without saying so | 0 (`src/index.ts` is listed as unassigned: "only re-exports the other modules") |
| Tests neither linked nor listed as unlinked | 0 of 489 |
| Gaps | 6 |

Every file, symbol and test Claude cited exists in the crawler output, so by the rule above nothing was invented. 489 of 489 tests are linked to a behaviour, mostly through `group` citations: Claude made 39 citations of a whole `describe` group and 47 of a single test.

#### Hand check

I read every component and behaviour against ufo's source (all 7 files) and checked the cited tests in `parse.test.ts`, `query.test.ts`, `url.test.ts`, `normalize.test.ts`, `join.test.ts` and `utilities.test.ts` case by case. For groups in `encoding.test.ts`, `base.test.ts`, `trailing-slash.test.ts`, `double-slash.test.ts`, `resolve.test.ts`, `is-same.test.ts` and `punycode.test.ts`, I checked the claim against the code and the group's test names, not each case's expected value.

| | Right | Wrong | Invented |
|---|---|---|---|
| Components (5) | 4 | 1 | 0 |
| Behaviours (61) | 59 | 2 | 0 |

**Components.** "Text encoding and decoding" (`encoding.ts` plus `punycode.ts`), "URL parsing", "Query strings" and "URL object (deprecated)" are capabilities a reader would recognise. **Wrong:** "URL manipulation helpers" is all of `utils.ts`: 31 symbols and 26 behaviours covering protocol checks, slashes, base paths, query editing, joining, resolving, normalising, comparison and fragments. That is one file, not one capability. Claude grouped by file almost everywhere; the one merge it made (`punycode.ts` into encoding) is the only grouping that goes beyond the file list. `withQuery`, `getQuery` and `filterQuery` arguably belong with "Query strings".

**Wrong behaviours:**

- "File URLs have no host, and a Windows drive letter starts the path." Only `file:///…` has no host. `parseURL("file://server/share")` keeps `server` as the host. The cited tests both use `file:///`, so the claim is wider than the code and its evidence.
- "Joins URL segments and resolves '..' steps; when the steps go above the start it keeps '../' …" Not as stated. `joinRelativeURL("/a", "../../d")` gives `/d` and `("/a/b", "../../../d")` gives `/d`. Only `("/a", "../../../d")` gives `../d`. The code counts depth in a way that drops one level, and the sentence describes a rule the code doesn't follow. The "never climbs above a protocol and host" half is right.

**Right, but the citations only partly check the claim** (all of the cited tests pass, and some do check it):

- "Splits a URL into protocol, credentials, host, path, query and fragment" cites the `parseURL` group. No case there has credentials; every expected `auth` is `""`.
- "Splits credentials into a decoded user name and password" cites `$URL › getters`, which checks `john` and `doe` but nothing that needs decoding.
- "If text contains a malformed escape, decoding returns it unchanged" cites `normalizeURL › /%c` and `/%`. These check it only through `normalizeURL` (`/%c` comes back as `/%25c`), not on `decode` itself.

All the other verified behaviours cite tests whose `expect`s check the outcome described. There are some good catches. It cites `withQuery › /?foo=1 with {}` for "keys with an undefined value are left out": the test's name hides `{ foo: undefined }`, because `JSON.stringify` drops it, and Claude read the test code rather than the name. For "an empty fragment leaves the URL unchanged" it followed the code and the test, not `withFragment`'s own doc comment, which says the opposite. It also found the `withoutBase("/legacy//evil.com")` cases and described the security reason for them.

**Plain words.** The 61 behaviours name no function or type. A few use terms a non-author may not know ("percent-encoded", "prototype pollution", "'xn--' form").

**Unverified and gaps.** The 6 unverified behaviours (decoding query values, a default protocol, dropping `__proto__`/`constructor` keys, leading slashes, empty URLs, the `createURL` shortcut) really have no test that checks them directly. Each cites the code it was read from. The 6 gaps are real open questions, not claims made anyway. For example, `test/types.test-d.ts` doesn't appear among the tests that ran, and the prototype-pollution guard has no test.

#### Against checks 1, 2 and 5

- **Check 1 (what it does, in plain words): met, with the grouping caveat.** Claude added what section 2 said a crawler can't: 61 plain sentences, including runtime rules no type shows (query values that are lists repeat the key, `null` gives a bare key, a base path doesn't match `/admin-dashboard`). The component layer is weak. Four of five components are just files, and the fifth is a grab-bag.
- **Check 2 (verified vs not): met.** The statuses match the test results, and the 6 unverified behaviours are honestly marked. Claude judged which tests *check* a behaviour, not which ran it, which section 2 left open. It got that right except in the three partial cases above.
- **Check 5 (cost): about $1.06 and 2 minutes for a 1,466-line library**, with 95k input tokens. Input grows with the source and tests, so a repository 10 times the size would not fit one call this way. It would need the crawler facts plus a selection of files per component.

**What this suggests for the decision:** Claude's sentences and test links were accurate enough to put on a map once every citation is machine-checked: 0 invented, 2 of 61 wrong. Grouping into components was the weakest part, and it may need structure from the crawler (the call graph, or how exports cluster) rather than Claude's reading alone.
