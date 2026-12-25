# ufo's map, hand-checked

Result: **49 of 50 sampled behaviours right (98%), 1 wrong, 0 invented. The target of 9 in 10 is met.**

## What was checked

| | |
|---|---|
| Repository | [unjs/ufo](https://github.com/unjs/ufo) at `f06c800d0c59f2a4a1b9ba65eb6cb61a84419be6` |
| Map | 7 components, 85 behaviours (69 verified, 16 unverified), 19 connections, from `glassbox crawl` then `glassbox map --claude` (model `claude-opus-5-6`) |
| Sample | `glassbox check-sample --seed 1`, 50 of 85 behaviours |
| Filled by | Claude (the engineer agent of Story 111), by reading ufo's source at the cited lines. It is not a person's check: a person spot-checks the sheet at Review. |
| Scored by | `glassbox check-score`, saved as [`score.json`](score.json) |

**This is a new map.** The 17 Dec map (71 behaviours) was never saved, so it cannot be redrawn. This one has 85 behaviours because Claude's grouping and wording differ from run to run. Its cost was about $5.0 ($0.57 grouping, $3.90 per-component behaviours, $0.49 connections; see [`map-run.json`](map-run.json)).

## Score against the target and the one-call trial

| | Behaviours checked | Right | Wrong | Invented | Share right |
|---|---|---|---|---|---|
| Target | | | | | 9 in 10 |
| One-call trial ([`decision.md`](../../../recommendation/decision.md)) | 61 (all) | 59 | 2 | 0 | 97% |
| This map (per component, sample of 50 of 85) | 50 | 49 | 1 | 0 | 98% |

The two are not a like-for-like comparison: the one-call trial checked every behaviour of a different, smaller map, and this one checked a sample. Both clear 9 in 10 with no invented behaviour.

## The wrong one

`url-manipulation/adds-or-replaces-a-url-s-fragment-encoding-the` says `withFragment` can also remove the fragment. It can't: an empty hash returns the input unchanged (`src/utils.ts:737-739`), so the branch that would clear it (`src/utils.ts:741`) never runs. Removal is `withoutFragment`. As in the one-call trial, the wrong claim states a wider rule than the code follows, and it cites the right code.

## Real gaps

Of the 9 unverified behaviours in the sample, 1 is marked a real gap: `createURL` has no test that calls it. The others are code that tests do run, or re-exports, and were not marked.

## Files

- [`map.yaml`](map.yaml): the map.
- [`claims.json`](claims.json): Claude's claims. `glassbox map <repo> --claims claims.json` on a fresh crawl rebuilds the map.
- [`map-run.json`](map-run.json): calls, tokens and cost.
- [`sheet.md`](sheet.md): the filled sheet, with a reason beside each wrong behaviour.
- [`score.json`](score.json): `glassbox check-score --json`.

To draw the sample again, first clone ufo at f06c800 into `.trial/ufo`, then run `glassbox check-sample .trial/ufo --seed 1` after putting `map.yaml` in `.trial/ufo/.glassbox/`.
