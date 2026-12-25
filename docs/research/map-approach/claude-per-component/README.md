# Claude per component: ufo end to end

`glassbox map --claude` run on [unjs/ufo](https://github.com/unjs/ufo) at `f06c800d0c59f2a4a1b9ba65eb6cb61a84419be6`, with `claude-opus-5-5`. It makes one Claude call to group the crawler's clusters into components, then one call per component to write its claims through the glassbox tools, then one call per component for its connections. The one-call trial it is compared with is in [`../claude-trial/`](../claude-trial/): one prompt holding everything, $1.06, 114 s.

Run on 17 Dec 2026. To run it again:

```
git clone https://github.com/unjs/ufo .trial/ufo
git -C .trial/ufo checkout f06c800d0c59f2a4a1b9ba65eb6cb61a84419be6
pnpm glassbox crawl .trial/ufo
pnpm glassbox map --claude .trial/ufo
```

| File | What it holds |
|---|---|
| `run.json` | A copy of `.trial/ufo/.glassbox/map-run.json`: every call, with tokens, cost, time, tool calls and attempts |
| `hand-check.md` | The sheet to fill in: every component and every behaviour, right / wrong / invented |

The map itself (`map.yaml`, 351 KB, mostly the 489 tests) is not committed; the run makes it again.

## Result (c1)

- **7 components, 71 behaviours, 20 connections**, 489 tests, 0 unassigned files.
- Behaviours: 32 verified by a passing test, 39 unverified (no test runs that code), 0 failing.
- `map-log.json`: **0 dropped, 0 kept stale, 0 files added to unassigned, 0 uncovered calls.** Nothing in the map is uncited: every claim kept its citations, and all 66 calls between components are in a connection.
- 411 gaps (the map's own list of what it does not say).
- No call failed. The grouping call was repeated once, because its first answer merged clusters without giving a reason; the second was accepted. The 7 claim calls and 5 connection calls each took one attempt. (`punycode-host-conversion` and `public-api-barrel` have no connection call: neither makes a call into another component; the one call into punycode is described from the calling side, in the percent-encoding call.)

## Tokens, cost and time per component (c2)

Claims call plus connections call for each component. "In" is fresh input tokens; Claude Code also caches its context, so cache writes and reads are shown. Time is the sum of each call's duration.

| Component | Calls | Tool calls | In | Cache write | Cache read | Out | Cost | Time |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Percent encoding & decoding | 2 | 20 | 16 | 76,296 | 225,245 | 4,715 | $0.75 | 37.4 s |
| Query string handling | 2 | 12 | 16 | 70,233 | 243,396 | 3,612 | $0.68 | 29.9 s |
| URL parsing & serialization | 2 | 15 | 14 | 93,066 | 182,834 | 4,409 | $0.87 | 33.9 s |
| $URL object model | 2 | 20 | 16 | 52,166 | 224,789 | 5,379 | $0.57 | 41.8 s |
| URL string utilities | 2 | 26 | 18 | 66,939 | 291,084 | 7,079 | $0.74 | 54.1 s |
| Punycode host conversion | 1 | 7 | 12 | 33,571 | 169,945 | 2,669 | $0.36 | 24.0 s |
| Public API barrel | 1 | 4 | 10 | 25,474 | 125,341 | 1,341 | $0.26 | 12.5 s |
| Grouping into components | 2 | 0 | 18 | 52,069 | 206,832 | 6,370 | $0.59 | 55.2 s |
| **Total** | **14** | **104** | **120** | **469,814** | **1,669,466** | **35,574** | **$4.80** | **288.8 s** |

By step: grouping $0.59 / 55.2 s; claims $3.26 / 203.7 s; connections $0.96 / 29.9 s.

## Against the one-call trial

| | One call (`claude-trial`) | Per component (this run) | Ratio |
|---|---:|---:|---:|
| Claude calls | 1 | 14 | 14× |
| Output tokens | 15,000 | 35,574 | 2.4× |
| Input tokens | 95,480 | 120 fresh + 469,814 cache write + 1,669,466 cache read | not like for like |
| Cost | $1.06 | $4.80 | 4.5× |
| Time | 114 s | 288.8 s of call time | 2.5× |
| Does it cover | components and behaviours | components, behaviours, inputs and outputs, connections | more |

Read the comparison with care:

- **Time is summed, not wall clock.** The 7 claim calls ran in parallel (`--jobs` defaults to 6), so the run took less real time than 288.8 s. `map-run.json` does not record the wall clock; the longest single call was 44.6 s. A run started by hand and timed would give that figure.
- **Input tokens do not compare directly.** The trial's 95,480 is the one prompt. Here each call reads the context again from the cache, so the cache-read figure counts the same text many times over; the money column is the fair one.
- **The two runs ask for different things.** The trial predates inputs, outputs and connections; this run also writes those, with each call able to look things up through the tools (104 tool calls) rather than being handed everything.
- **One run each.** Both numbers are from a single run; they will move from run to run.

## Hand check (c3)

[`hand-check.md`](hand-check.md) lists all 7 components and all 71 behaviours with a right / wrong / invented column to fill in. The person who reviews fills it in; this run has not been hand-checked. A later map of ufo was hand-checked: [49 of 50 right](../../trust/ufo/README.md).
