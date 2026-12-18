# Claude per component: a second, larger repo (r3y's UI)

The same `glassbox map --claude` run as [ufo's](README.md), on the web UI of a private project (238 TypeScript files, 1,799 declarations, 16,112 calls), with `claude-opus-5-5`, on 18 Dec 2026. Only numbers and verdicts are published here. The map, the component names and the sheet with behaviour text stay local, because the code is not public. Components are labelled C1 to C8.

## Result (c1)

- **8 components, 108 behaviours, 85 connections** covering 976 calls between components. The UI has no tests, so all 108 behaviours are unverified.
- `map-log.json`: **0 dropped, 0 kept stale, 0 files added to unassigned, 0 uncovered calls.** Nothing in the map is uncited.
- 1,936 gaps. No call failed or needed a second attempt (16 calls, one attempt each).
- Two things had to be handled to get a map written (see below): a glassbox bug in the ref pattern, and the missing `test-results.json`.
- The map was written with `glassbox map --claims` from the `claims.json` the `--claude` run had already produced (a second paid run was not made). glassbox's own tests pass with the fix; the viewer was not opened in a browser in this run, so "the viewer opens it" (c1) is not yet checked by hand: `pnpm glassbox view .trial/r3y-ui/ui`.

## Tokens, cost and time per component (c2)

Claims call plus connections call for each component. Cache columns as in ufo's table. Time is the sum of call durations.

| Component | Calls | Tool calls | In | Cache write | Cache read | Out | Cost | Time |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| C1 | 2 | 38 | 22 | 91,678 | 450,343 | 11,045 | $1.04 | 82.2 s |
| C2 | 1 | 24 | 24 | 60,543 | 455,335 | 5,655 | $0.69 | 46.2 s |
| C3 | 2 | 29 | 20 | 120,115 | 362,146 | 21,059 | $1.45 | 147.1 s |
| C4 | 2 | 39 | 24 | 130,249 | 684,433 | 15,899 | $1.50 | 114.1 s |
| C5 | 2 | 29 | 22 | 97,160 | 552,607 | 10,236 | $1.09 | 76.1 s |
| C6 | 2 | 25 | 16 | 122,166 | 386,275 | 14,263 | $1.34 | 99.9 s |
| C7 | 2 | 28 | 16 | 144,183 | 424,813 | 14,882 | $1.54 | 104.9 s |
| C8 | 2 | 22 | 18 | 93,478 | 379,615 | 10,630 | $1.04 | 77.1 s |
| Grouping | 1 | 0 | 8 | 42,063 | 83,669 | 9,418 | $0.54 | 66.9 s |
| **Total** | **16** | **234** | **170** | **901,635** | **3,779,236** | **113,087** | **$10.23** | **814.6 s** |

By step: grouping $0.54 / 66.9 s; claims $6.84 / 452.7 s; connections $2.85 / 295.0 s. Time is summed, not wall clock; component calls ran in parallel (`--jobs` 6), and the longest single call was 95.8 s.

Compared with ufo ($4.80, 288.8 s, 14 calls, 7 components, 71 behaviours): 2.1× the cost, 2.8× the summed time, 1.5× the behaviours. Cost per component (claims plus connections) averages $1.21 here against $0.69 on ufo.

## Does the $2-per-PR projection hold? (c2)

[decision.md](../../../recommendation/decision.md) projects a pull request that touches 2 to 4 components at about $2.40 to $4.80, and sets $2 as the line for goal 5. On this repo:

- A PR touching 2 components costs about **$2.4** at the mean ($1.21 each), $1.73 at the cheapest two, $3.04 at the dearest two ($1.54 and $1.50).
- 3 components: about $3.6; 4 components: about $4.8 (range $3.9 to $5.8).
- Regrouping is not needed unless files move between components, so the $0.54 grouping call is left out.

**Verdict: the $2 line does not hold.** Two or more changed components cost more than $2 on a repo this size. The projected range of $2.40 to $4.80 does hold: the mean is at its bottom edge for 2 components and at its top for 4. Cutting cost is therefore still open: the cheaper model and cached prompts listed in decision.md, or regenerating on merge to `main` rather than per PR. Connections cost $0.26 to $0.71 per component and were 28% of the total, so trimming what they are sent is the first lever. One run only; these will move from run to run.

## Hand check (c3)

A sheet listing all 8 components and all 108 behaviours (the check covers at least 50, spread across every component) is local only: it sits beside the map in the `.glassbox/` folder of the private checkout (not in this repo). Verdict counts, to be filled in from it once the person has checked:

| | Count |
|---|---:|
| Behaviours checked | not yet |
| Right | not yet |
| Wrong | not yet |
| Invented | not yet |

## What had to change to get this run

- **A glassbox bug, fixed with this write-up.** Refs to JavaScript private members (`Class.#method`) contain a second `#`, and the map schema and the viewer's ref parser refused any name with one. The pattern now allows `#` in the name part after the first one.
- **No tests, so no `test-results.json`.** `map` refuses to run without it. An empty one (no tests) was written by hand for this run. A repo with no test suite should not need that; a follow-up.
- Dependencies were not installed in the checkout, so the crawl reports 10,188 type errors. Calls resolved through those types are probably under-counted. Not re-run.
