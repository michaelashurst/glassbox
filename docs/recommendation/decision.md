# Recommendation: crawler, Claude skill or both, and the first version to build

The closing section of the recommendation on how glassbox builds its map. It names the approach, compares it with the other options on cost, speed and risk, and lists the first goals to build, in order.

> **Where the numbers come from.** Every figure marked *measured* is from the two trials on [unjs/ufo](https://github.com/unjs/ufo) at `f06c800`, saved on this branch and not run again: the crawler trial ([section 2 of the approach](map-approach.md#2-hard-facts-a-crawler-can-extract), [`run-timing.json`](../research/map-approach/crawler-trial/run-timing.json)) and the Claude trial ([section 3](map-approach.md#3-what-claude-adds), [`run.json`](../research/map-approach/claude-trial/run.json)). ufo is small (about 1,500 lines in 7 source files, 489 tests), so figures for bigger repos are *projected* from those measurements and labelled as such. The first build goals measure them at size, and [What would change this](#6-what-would-change-this) lists the results that would reverse the choice.

## 1. The choice

**Both: a crawler for facts, Claude for meaning, and a generator between them that only writes claims it can check.** Shipped as one command-line tool (`glassbox`), run the same way locally and in CI. A Claude skill comes later as a thin front end that calls the tool; it is not where the map is made.

| Part | Does | Never does |
|---|---|---|
| Crawler | Reads the TypeScript repo with the compiler API: modules, exports, call graph, types at boundaries, a content hash per symbol. Runs the tests with per-test coverage. Proposes clusters of symbols from the call graph for Claude to group from. Writes `facts.json` and `test-results.json`. Same input, same output. | Names or describes anything |
| Claude | Groups symbols into named components, writes behaviours, inputs, outputs and connections in plain words, links tests to behaviours. Each claim cites refs the crawler produced. | Sets a test status, invents a ref, decides a gap |
| Generator | Checks every claim against the facts, drops what it cannot cite, works out status and gaps, sorts and writes `.glassbox/map.yaml` ([the map as a file](map-file.md)). | Calls a model to fix a rule failure |

The boundary is the one the architecture note set: **facts come from the crawler, meaning comes from Claude, and every piece of meaning cites facts.** It is the only option that meets both checks the recommendation is judged against (every claim cites its evidence; a behaviour with no test is `unverified`) by construction rather than by trusting the model.

**What the trials showed, in one paragraph.** The crawler's facts were reliable and repeatable: byte-identical output on two runs, a call graph that missed nothing the tests ran, and per-test coverage that joined all 489 tests to the functions they ran, in about 4 s for the whole pipeline. Claude, given those facts and the source, wrote 61 plain-words behaviours: 59 right, 2 wrong, 0 invented, with every citation resolving. Its weakest part was grouping: four of five components were just files, and one was a grab-bag. Each part did what the other can't, which is the case for both.

## 2. Against the other options

| | Crawler only | Claude skill only | **Both (chosen)** |
|---|---|---|---|
| What it is | Static analysis plus test run; components are folders, behaviours are test names | Claude Code reads the repo with its file tools and writes the map | Crawler facts → Claude meaning → generator checks |
| Plain-words components and behaviours | No. ufo's best test names are `withQuery › /?foo=1 with {}`, and 433 of its 489 tests are generated from tables, so their names are expressions. Untested code has no behaviours at all, so the `unverified` check has nothing to find. | Yes | Yes: 61 on ufo, 59 right (measured) |
| Every claim cites evidence | Yes, trivially | Only as far as the model cites well. Nothing checks a path or symbol it writes. | Yes, enforced. On ufo all of Claude's citations resolved against the crawler's facts (measured). |
| Which tests verify a behaviour | From coverage, but with no behaviours to attach them to | Guessed from test names and reading; it can't know which code a test runs | Claude proposes, coverage confirms. Coverage alone can't tell *ran* from *checked*: `$URL › getters` ran 34 declarations (measured). |
| Same map twice | Yes: byte-identical on ufo (measured) | No: wording, grouping and ids drift each run, so PR diffs are noisy | Facts and status yes; wording held stable by copying unchanged components |
| Cost on ufo, one full map | $0 | at least the Claude trial's $1.06: the trial was one call with tools off and everything in the prompt, the cheapest a skill could be (measured) | $1.06 (measured; one call, as in the trial) |
| Time on ufo, one full map | 4–9 s (measured) | at least 114 s (measured, as above) | 4–9 s + 114 s (measured) |
| Cost per pull request, ~50k-line repo (projected) | $0 | ~$35 or more: nothing tells it what changed, so every PR is a full map, and the repo doesn't fit one call | ~$2–5: only changed components go to Claude; $0 when no component's facts changed |
| Time to a first map | Short | Shortest: a prompt and a skill file | Longest: crawler, coverage and generator first. The trial scripts are a start for all three. |
| Main weakness | Doesn't deliver the product: no meaning | Can't be trusted or diffed: no facts | More to build; Claude's input must be trimmed to keep per-PR cost down |

**Why not crawler only.** It produces a reliable index, not a map a person can read without the code. The trial shows how far off it is: the crawler can't name ufo's components, its test names are often JSON, and the 6 behaviours with no test (such as the guard against prototype pollution) only appear because Claude read the code.

**Why not a Claude skill only.** It is the quickest way to something that looks right, which is the problem: a reviewer of agent-written code is the reader, and the map would be one more piece of unchecked model output. In the trial Claude was accurate *because* it was handed the crawler's list of tests and what each one ran, and every claim was checked against it. A skill without those facts has no way to know which code a test runs, so "verified by" would be a guess. It can't regenerate incrementally either, so every PR costs a full read of the repo and the diff shows churn rather than change.

**Why a skill at all, later.** People will want to ask "what does this repo do?" from inside Claude Code. A skill that runs `glassbox map` and then reads the map (or uses the MCP server) gives them that without a second way of building the map. Same facts, same rules, same file.

## 3. Cost and speed per run

### Measured on ufo

| Run | Tokens | Cost | Wall clock |
|---|---|---|---|
| Crawl: static facts (modules, exports, call graph, boundary types) | none | $0 | 1.8–7.1 s, mostly loading and type-checking |
| Tests alone | none | $0 | 0.55–0.8 s |
| Whole-suite coverage | none | $0 | about 1.1 s |
| Per-test coverage (one V8 snapshot per test) | none | $0 | about 1.1 s, so roughly 1.4–2× the plain test run |
| Whole crawler pipeline, five runs | none | $0 | 4.0–9.4 s, usually about 4 s |
| Claude, one call for the whole map (`claude-opus-5-5`) | 95,480 in (written to a 1-hour prompt cache), 15,000 out (5,240 of them thinking) | $1.06 at list prices | 114 s |
| MCP query | none: reads the file | $0 | not measured; a file read |

The Claude call's input was a 194,374-character prompt: the crawler's facts, then all 7 source files and all 14 test files in full. Almost all of the cost is that input. Its time is mostly output: 15,000 tokens in 114 s.

### Projected for a bigger repo

Measured rates from the one Claude call: about **64 input tokens, $0.70 and 75 s per 1,000 source lines**, with tests and facts included, for 61 behaviours from 1,500 lines. Projected for a TypeScript repo of about 50k lines, 30 components of about 1,700 lines each, sending Claude one component at a time with the same kind of input:

| Run | Claude tokens (projected) | Cost (projected) | Wall clock (projected) |
|---|---|---|---|
| Crawl and tests with per-test coverage | none | $0, CI minutes only | static facts plus 1.4–2× the normal suite; at size, unmeasured |
| Full map, 30 components | ~3.2M in, ~0.5M out | ~$35 | crawl + tests + about 8–10 min with 6–8 calls in parallel (about an hour one at a time) |
| Pull request touching 2–4 components | ~220–440k in, ~35–70k out | ~$2.40–4.80 | crawl + tests + about 2–3 min (calls in parallel) |
| PR with no component's facts changed | none: statuses refresh, wording is copied | $0 | crawl + tests |

These assume the trial's input: whole source files and whole test files per component. That is the one thing to change. **The per-PR projection is above the $2 a PR that §6 set as the line for "reduce what goes into each call"**, so the first Claude goal sends, per component, the crawler's facts slice, signatures instead of bodies where it can, and only the tests that ran the component's code. How much that saves is not measured yet; goal 4 measures it. A cheaper model for wording, and reading the prompt cache on repeated runs within the hour, are two further levers, also unmeasured.

A full regeneration happens only when the crawler, model or prompt changes, as its own pull request ([§4 of the map file](map-file.md#4-regenerating-the-map-on-each-pull-request)), so the cost that recurs is the per-PR row.

On ufo the slow part was Claude (114 s against about 4 s for the crawler). On a repo with a long test suite, the suite with per-test coverage will be the slow part instead; for those repos the first version should be able to reuse the test job's coverage output rather than run the suite twice.

## 4. Main risks

| Risk | Why it matters | What the trials showed | What reduces it |
|---|---|---|---|
| **Claude's input costs too much at size** | Whole files per component projects to $2–5 a PR on a 50k-line repo, above the line set for it. | One call for all of ufo cost $1.06, and nearly all of it was input. A 50k-line repo doesn't fit one call at all. | Send facts, signatures and only the tests that ran the component; measure on a larger repo (goals 4 and 5); cache and a cheaper model as further levers. |
| **Grouping into components is weak** | Components are the top layer of the map. A grab-bag component is hard to read, and regrouping between runs churns ids and diffs. | Four of five components were just files; "URL manipulation helpers" held all 31 symbols of `utils.ts`. `withQuery`, `getQuery` and `filterQuery` arguably belong with "Query strings". | The crawler proposes clusters from the call graph and export structure; Claude names and adjusts them; unchanged components are copied. Goal 4 hand-checks grouping. |
| **Plausible but wrong behaviours** | The rules catch claims with no citation, not a sentence that cites the right code and says the wrong thing. This is the residual risk of the chosen approach. | 2 of 61 wrong, 0 invented. Both wrong ones claimed a wider rule than the code follows (file URLs, `..` steps). | Hand-check on each trial repo with a bar (goal 4). Show the cited code and test next to the text in the diff and viewer, so a reviewer can check a claim in one click. |
| **"Ran" taken for "checked"** | Coverage confirms almost any link Claude proposes for a broad test. | `$URL › getters` ran 34 declarations, punycode's encoder among them. Claude judged *checks* rather than *ran* well: 3 of 55 verified behaviours cite tests that only partly check them. | Keep the coverage check as a floor; ask Claude to name the assertion; show integration tests apart from unit tests. |
| **Generated and duplicate test names** | A citation by file and test name is ambiguous or unreadable. | 433 of 489 tests come from tables; 2 full names occur twice; Claude cited a whole `describe` group 39 times. | Test refs can name a group; duplicates get a case index ([map file §2](map-file.md#evidence-links)). Names come from the reporter, never from reading the test file. |
| **Per-test coverage on other code** | It is the fact that turns "Claude says this test checks this" into evidence. | Reliable on ufo for named functions, and as fast as whole-suite coverage. Anonymous functions can't be placed without source maps. | Goal 2 adds the source-map step that `@vitest/coverage-v8` already does, and is measured on a codebase built from arrow callbacks. |
| **Call graph gaps** | Dependency injection, callbacks, event emitters and dynamic imports hide connections from static analysis. | Nothing missing against what ran on ufo; 9 unresolved calls, all in a minified file; 11 edges to callbacks or aliased library functions. | Record `kind` and mark loose edges; accept missing edges in v1 and list them per repo. |
| **TypeScript's compiler API is splitting** | The `typescript` package's latest (7, the native port) has no classic JavaScript compiler API. | The crawler used the TypeScript 6.0 bundled in ts-morph 28. | Build on ts-morph's bundled `ts`; watch the native API and plan a port when it is stable. |
| **One small repo** | Every measurement is from ufo, a public library of about 1,500 lines, not from a codebase like the ones glassbox is for. | ufo has no runtime schemas, no functions passed as values and little untested code, so those paths weren't tried. | Goals 4 and 5 add a larger TypeScript repo, and record tokens, cost and time per component there. |

## 5. First goals to build, in order

Each is sized to come back as its own goal to plan. TypeScript only; no screens. One map per repo in this first version (monorepos with one map per package come later). The trial repo is ufo at `f06c800`, as in #5 and #6, because glassbox has no TypeScript code of its own yet. Goals 4 and 5 add one larger public TypeScript repo (20k lines or more) to measure cost at size. The scripts in [`tools/crawler-trial/`](../../tools/crawler-trial/) and [`tools/claude-trial/`](../../tools/claude-trial/) are the starting point for goals 1 to 4.

1. **Crawler: the facts of a TypeScript repo.** Done when `glassbox crawl` on ufo writes `facts.json` (modules, exports, call graph, boundary types, an evidence ref with content hash for every symbol, and proposed clusters of symbols from the call graph), two runs on the same commit give byte-identical files, and the run time is recorded.
2. **Tests and per-test coverage.** Done when `glassbox crawl` also runs ufo's Vitest suite and records each test's id (with a case index for duplicate names), status and the evidence refs it covers, anonymous functions are placed through source maps, a hand check of 20 tests finds their coverage right, and the added time over a plain test run is recorded.
3. **Generator and map file, no model yet.** Done when `glassbox map --claims <file>` turns `facts.json`, `test-results.json` and a claims file (the Claude trial's `output.json` will do) into a `.glassbox/map.yaml` that validates against `map.schema.json`, expands group refs, fills evidence from coverage where a behaviour cites only tests, works out every status and gap, and drops (and logs) any claim with no resolvable evidence or a test link coverage doesn't back.
4. **Claude writes the claims, one component at a time.** Done when `glassbox map` produces ufo's full map and a larger repo's with Claude, grouping from the crawler's clusters and asking for inputs, outputs and connections too; nothing in either map is uncited; a hand check of every component and at least 50 behaviours reports right, wrong and invented counts (target: no invented behaviours, 90% or more right, no component that is a whole file of unrelated helpers); and tokens, cost and wall-clock time per component are recorded.
5. **Regenerate on pull requests, with a map-level diff.** Done when a pull request on each trial repo gets an updated `map.yaml` committed and a map-level diff posted as a comment, only components whose facts changed are sent to Claude, a PR that changes no component's facts calls Claude zero times, and a PR touching up to 4 components costs under $2 on the larger repo.
6. **MCP server for agents.** Done when `glassbox mcp` answers `list_components`, `get_component`, `find_behaviour`, `tests_for`, `connections`, `impact_of` and `gaps` from `map.yaml` alone, every answer carries its evidence refs with line ranges and the map's commit, and a ref whose hash no longer matches the code is reported as stale.
7. **Claude skill front end.** Done when a Claude Code skill in the glassbox repo runs `glassbox map` on the open repo if its map is missing or stale and answers "what does this do?" questions from the map, citing the same refs.

The interactive viewer comes after these: it needs designs, and goals 3 to 6 give it a stable file and a query surface to draw from.

## 6. What would change this

Read these against goals 2, 4 and 5 when they land. The trials have already settled two of the earlier ones: per-test coverage worked on ufo, and Claude invented nothing when every citation was checked.

- **Per-test coverage can't be made to work on a larger repo** (goal 2): keep the approach, but `verified_by` becomes "Claude's link plus per-file coverage", marked as weaker in the map. If even that fails, the `unverified` check rests on Claude alone, and the choice should be revisited.
- **Claude invents behaviours on the larger repo** (goal 4, more than a few): add a second, checking pass before going further, or narrow Claude to naming components and wording test names, closer to crawler only.
- **Per-PR cost stays above $2, or time above 10 min, after trimming the input** (goal 5): try a cheaper model for wording and cached prompts before changing the approach; if still too high, regenerate on merge to `main` rather than on every PR push.
- **Grouping stays weak even with the crawler's clusters** (goal 4): let components be the crawler's clusters, with Claude only naming them, and accept a less readable top layer.
