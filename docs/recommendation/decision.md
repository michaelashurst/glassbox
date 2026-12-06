# Recommendation: crawler, Claude skill or both, and the first version to build

The closing section of the recommendation on how glassbox builds its map. It names the approach, compares it with the other options on cost, speed and risk, and lists the first goals to build, in order.

> **How firm the numbers are.** The crawler trial (#5) and the Claude trial (#6) were not merged when this was written, so there were no measured times, token counts or hand-check results to quote. Every cost and time below is an **estimate**, worked out from the shape of the work (what goes into each Claude call, what the crawler has to do) and labelled as one. The first build goals re-measure them on a real repo of ours, and [What would change this](#6-what-would-change-this) lists the results that would reverse the choice.

## 1. The choice

**Both: a crawler for facts, Claude for meaning, and a generator between them that only writes claims it can check.** Shipped as one command-line tool (`glassbox`), run the same way locally and in CI. A Claude skill comes later as a thin front end that calls the tool; it is not where the map is made.

| Part | Does | Never does |
|---|---|---|
| Crawler | Reads the TypeScript repo with the compiler API: modules, exports, call graph, types at boundaries, a content hash per symbol. Runs the tests with per-test coverage. Writes `facts.json` and `test-results.json`. Same input, same output. | Names, groups or describes anything |
| Claude | Groups symbols into named components, writes behaviours, inputs, outputs and connections in plain words, links tests to behaviours. Each claim cites refs the crawler produced. | Sets a test status, invents a ref, decides a gap |
| Generator | Checks every claim against the facts, drops what it cannot cite, works out status and gaps, sorts and writes `.glassbox/map.yaml` ([the map as a file](map-file.md)). | Calls a model to fix a rule failure |

The boundary is the one the architecture note set: **facts come from the crawler, meaning comes from Claude, and every piece of meaning cites facts.** It is the only option that meets both checks the recommendation is judged against (every claim cites its evidence; a behaviour with no test is `unverified`) by construction rather than by trusting the model.

## 2. Against the other options

| | Crawler only | Claude skill only | **Both (chosen)** |
|---|---|---|---|
| What it is | Static analysis plus test run; components are folders, behaviours are test names | Claude Code reads the repo with its file tools and writes the map | Crawler facts → Claude meaning → generator checks |
| Plain-words components and behaviours | No. Folder names and test names are the best it has; untested code has no behaviours at all, so the `unverified` check has nothing to find | Yes | Yes |
| Every claim cites evidence | Yes, trivially | Only as far as the model cites well. Nothing checks a path or symbol it writes, and it cannot know which code a test runs | Yes, enforced: refs must resolve and hash-match, test links must be backed by coverage |
| Which tests verify a behaviour | From coverage, but with no behaviours to attach them to | Guessed from test names and reading; no coverage | Claude proposes, coverage confirms |
| Same map twice | Yes | No: wording, grouping and ids drift each run, so PR diffs are noisy | Facts and status yes; wording held stable by copying unchanged components |
| Cost per full map (est., ~30-component repo) | ~$0 | ~$5–20: reads most of the source every run, plus tool-call turns | ~$3–6 |
| Cost per pull request (est.) | ~$0 | Same as a full map: there is nothing to tell it what changed | ~$0.20–0.60: only changed components go to Claude |
| Time per PR (est.) | Test suite × 1.5–3 (coverage) + under a minute | 10–30 min | Test suite × 1.5–3 + 1–3 min |
| Time to a first map | Short | Shortest: a prompt and a skill file | Longest: crawler, coverage and generator first |
| Main weakness | Doesn't deliver the product: no meaning | Can't be trusted or diffed: no facts | More to build; per-test coverage is the hard part |

**Why not crawler only.** It produces a reliable index, not a map a person can read without the code. The README's promise ("Payment gateway", "rejects an expired card") needs language, and the gaps glassbox exists to show (a behaviour with no test) can't be found if the only behaviours are the tests.

**Why not a Claude skill only.** It is the quickest way to something that looks right, which is the problem: a reviewer of agent-written code is the reader, and the map would be one more piece of unverified model output. It has no way to know which code a test runs, so "verified by" would be a guess. It can't regenerate incrementally, so every PR costs a full read of the repo and the diff shows churn rather than change. It also breaks the stated boundary.

**Why a skill at all, later.** People will want to ask "what does this repo do?" from inside Claude Code. A skill that runs `glassbox map` and then reads the map (or uses the MCP server) gives them that without a second way of building the map. Same facts, same rules, same file.

## 3. Cost and speed per run

Estimates for a TypeScript repo of about 50k lines, 30 components and 400 tests. They are what the first goals measure, not results.

**Per Claude call (one component).** Input: the component's facts slice (symbols, signatures, call edges, boundary types) ~3–6k tokens, the source of the tests that cover it ~4–12k, its existing map entry ~1k, prompt and schema ~2k. Total ~10–20k in, ~1.5–3k out.

**Full map.** One grouping call over a summary of the whole repo's facts (~50–100k in, ~5k out), then one call per component.

| Run | Claude tokens (est.) | Cost (est.) | Wall clock (est.) |
|---|---|---|---|
| Crawl only (facts, hashes) | none | $0 | 10–40 s |
| Tests with per-test coverage | none | CI minutes only | 1.5–3 × the normal suite |
| Full map, ~30 components | ~350–700k in, ~50–95k out | ~$3–6 | crawl + tests + 3–6 min (6–8 components in parallel) |
| Pull request touching 2–4 components | ~20–80k in, ~3–12k out | ~$0.20–0.60 | crawl + tests + 1–2 min |
| PR with no component's facts changed | none: statuses refresh, wording is copied | $0 | crawl + tests |
| MCP query | none: reads the file | $0 | milliseconds |

Dollar figures assume about $5 per million input tokens and $25 per million output tokens for the model in the `generator` block; recompute from the token columns with the current price list. A full regeneration happens only when the crawler, model or prompt changes, as its own pull request ([§4 of the map file](map-file.md#4-regenerating-the-map-on-each-pull-request)), so the cost that recurs is the per-PR row.

The slow part of every run is the test suite with per-test coverage, not Claude. A repo whose suite already takes 10 minutes will take 15–30 with per-test coverage; for those repos, the first version should allow reusing the test job's coverage output instead of running the suite twice.

## 4. Main risks

| Risk | Why it matters | What reduces it |
|---|---|---|
| **Per-test coverage is unreliable or slow** | It is the fact that turns "Claude says this test checks this" into evidence. If Vitest/Jest can't attribute coverage to single tests cheaply, `verified_by` loses its check. | Build it second, before Claude, and measure it on our repo. Fallback: per-file coverage plus the test's imports, marked as weaker evidence in the map. |
| **Plausible but wrong behaviours** | The rules catch claims with no citation, not a sentence that cites the right code and says the wrong thing. This is the residual risk of the chosen approach. | Hand-check behaviours on the trial repo with an accuracy bar (goal 4). Show the cited code next to the text in the diff and viewer so a reviewer can check a claim in one click. |
| **Broad tests inflate "verified"** | An integration test runs most of the code, so coverage confirms almost any link Claude proposes. | Keep the coverage check, but have Claude name the assertion that checks the behaviour, and show integration tests apart from unit tests. Measure on the trial. |
| **Grouping drift** | If Claude regroups code between runs, ids churn and diffs fill with noise. | Copy unchanged components; pass existing ids and grouping to every call; measure how much a forced full regeneration regroups. |
| **Call graph gaps** | Dependency injection, callbacks, event emitters and dynamic imports hide connections from static analysis. | Record `kind` and mark connections the crawler inferred loosely; accept missing edges in v1 and list them as a known limit per repo. |
| **Cost on large repos** | The first full map of a big repo is the expensive run. | Incremental by default; full runs only on generator changes; cap components per call. |
| **The trials disagree with these estimates** | All numbers here are estimates (see top). | Goals 1, 2 and 4 each record measured time and tokens; [§6](#6-what-would-change-this) says which results reverse the choice. |

## 5. First goals to build, in order

Each is sized to come back as its own goal to plan. TypeScript only; no screens. One map per repo in this first version (monorepos with one map per package come later). The trial repo is the one #5 and #6 use.

1. **Crawler: the facts of a TypeScript repo.** Done when `glassbox crawl` on the trial repo writes `facts.json` (modules, exports, call graph, boundary types, an evidence ref with content hash for every symbol), two runs on the same commit give byte-identical files, and the run time is recorded.
2. **Tests and per-test coverage.** Done when `glassbox crawl` also runs the trial repo's Vitest or Jest suite and records each test's id, status and the evidence refs it covers, a hand check of 20 tests finds their coverage right, and the added time over a plain test run is recorded.
3. **Generator and map file, no model yet.** Done when `glassbox map --claims <file>` turns `facts.json`, `test-results.json` and a hand-written claims file into a `.glassbox/map.yaml` that validates against `map.schema.json`, works out every status and gap, and drops (and logs) any claim with no resolvable evidence or a test link coverage doesn't back.
4. **Claude writes the claims.** Done when `glassbox map` produces the trial repo's full map with Claude, nothing in it is uncited, a hand check of every component and at least 50 behaviours reports right, wrong and invented counts (target: no invented behaviours, 80% or more right), and tokens, cost and wall-clock time for the run are recorded.
5. **Regenerate on pull requests, with a map-level diff.** Done when a pull request on the trial repo gets an updated `map.yaml` committed and a map-level diff posted as a comment, only components whose facts changed are sent to Claude, and a PR that changes no component's facts calls Claude zero times.
6. **MCP server for agents.** Done when `glassbox mcp` answers `list_components`, `get_component`, `find_behaviour`, `tests_for`, `connections`, `impact_of` and `gaps` from `map.yaml` alone, every answer carries its evidence refs with line ranges and the map's commit, and a ref whose hash no longer matches the code is reported as stale.
7. **Claude skill front end.** Done when a Claude Code skill in the glassbox repo runs `glassbox map` on the open repo if its map is missing or stale and answers "what does this do?" questions from the map, citing the same refs.

The interactive viewer comes after these: it needs designs, and goals 3 to 6 give it a stable file and a query surface to draw from.

## 6. What would change this

Read these against the trial results (#5, #6) and goals 1, 2 and 4 when they land:

- **Per-test coverage can't be made to work on our repos** (goal 2): keep the approach, but `verified_by` becomes "Claude's link plus per-file coverage", marked as weaker in the map. If even that fails, the `unverified` check rests on Claude alone, and the choice should be revisited.
- **Claude invents behaviours often despite the citation rules** (goal 4, more than a few per repo): add a second, checking pass before going further, or narrow Claude to naming components and wording test names, closer to crawler only.
- **Per-PR Claude cost or time is far above the estimates** (goal 5, say more than $2 or 10 min for a typical PR): reduce what goes into each call (signatures, not bodies) before changing the approach.
- **Claude, reading code directly, matches the crawler's facts closely in the #6 trial**: still not a reason for skill only, since nothing would check it on the next run, but it would make the crawler's call graph a lower priority than coverage.
