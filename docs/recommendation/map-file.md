# The map as a file: format, evidence links and regeneration on pull requests

Part of the recommendation on how glassbox builds its map (crawler, Claude skill, or both). This section proposes:

1. the shape of the map file;
2. how its evidence links work;
3. one worked example;
4. how the map is regenerated on each pull request;
5. what a map-level diff of a pull request looks like;
6. how an MCP server answers agents' questions from it.

It follows the boundary in the architecture note: **facts come from the crawler, meaning comes from Claude, and every piece of meaning cites facts.** The map is judged against two checks: every claim cites its evidence, and a behaviour with no test is marked `unverified`.

> **Where the example comes from.** The worked example in §3, and the diff and MCP examples after it, use one real component from the trials: *Query strings* in [unjs/ufo](https://github.com/unjs/ufo) at `f06c800`. Its name, summary, behaviours and test links are Claude's answer in the Claude trial ([`output.json`](../research/map-approach/claude-trial/output.json)). Its symbols, types, call sites and per-test coverage are the crawler trial's output ([`boundary.json`](../research/map-approach/crawler-trial/boundary.json), [`call-graph.json`](../research/map-approach/crawler-trial/call-graph.json), [`test-links.json`](../research/map-approach/crawler-trial/test-links.json)). Nothing was run again. Where the example needs something neither trial produced, it says so in a comment.

## 1. Where the map lives

| File | Committed? | What it holds | Written by |
|---|---|---|---|
| `.glassbox/map.yaml` | Yes | Components, behaviours, inputs and outputs, connections, evidence links, test status, gaps | The generator: crawler facts plus Claude's meaning |
| `.glassbox/facts.json` | No: a CI artifact | The crawler's raw facts: modules, exports, call graph, boundary types, coverage per test | Crawler |
| `.glassbox/test-results.json` | No: a CI artifact | The raw result of every test in the run | Test runner |

Only `map.yaml` is committed. It is the thing people review and agents query. The raw facts are large and change on every edit, so committing them would bury the map diff in noise. The map keeps a content hash of every piece of code it cites, so it can tell when its evidence has gone stale without carrying the facts.

**YAML, not JSON.** The map is read in pull-request diffs by people, so it should be easy to read line by line: no braces and few quotes. Long behaviour texts don't need escaping. The format is still validated by a JSON Schema (`.glassbox/map.schema.json`, published with the tool), and the MCP server and viewer load it as plain data.

**Kept stable so diffs stay small.** These rules matter more than the syntax:

- Every component, behaviour, input, output, connection and test has a stable `id` (a slug). Ids are kept across regenerations and never derived from line numbers.
- Lists are sorted by `id`, and keys are written in a fixed order.
- There are no timestamps or run durations in the file. The map records the commit it describes, nothing else that changes per run.
- Evidence cites a file and a symbol plus a content hash, not line numbers. A line number changes whenever code above it moves. The viewer and the MCP server work out lines when they read the map.

## 2. Shape of the file

```yaml
glassbox: 1                       # format version
repo: <name>
commit: <sha the map describes>
generator:                        # what made it, so a diff can tell "the code changed" from "the tool changed"
  crawler: <version>
  model: <Claude model id>
  prompt: <hash of the prompt used>

components:
  - id: <slug>
    name: <plain-words name>      # claim (Claude)
    summary: <one sentence>       # claim (Claude)
    code:                         # fact (crawler): what the component is made of
      - <evidence ref>
    inputs:
      - id: <slug>
        name: <plain words>       # claim
        type: <TypeScript type at the boundary>   # fact
        evidence: [<evidence ref>]
    outputs:
      - (same shape as inputs)
    behaviours:
      - id: <component-id>/<slug>
        text: <plain words>       # claim
        evidence: [<evidence ref>]            # the code that implements it
        verified_by: [<test ref>]             # tests or test groups that check it (empty if none)
        status: verified | failing | skipped | unverified

connections:
  - id: <from>--<to>--<slug>
    from: <component id>
    to: <component id>
    carries: <plain words>        # claim
    type: <TypeScript type>       # fact
    kind: call | http | event | queue | db
    evidence: [<evidence ref>]    # the call site, from the call graph

tests:
  - id: <file>::<describe> › <test name>[#<n>]
    file: <path>
    name: <full test name>
    status: passed | failed | skipped
    verifies: [<behaviour id>]    # claim (Claude), checked against coverage
    covers: [<evidence ref>]      # fact (per-test coverage)

unassigned:                       # source files in no component, with why (check 4)
  - file: <path>
    why: <plain words>            # claim

gaps:                             # worked out by the generator, plus Claude's open questions
  - kind: unverified-behaviour | test-verifies-nothing-stated | uncovered-code | stale-evidence | open-question
    ref: <behaviour id, test id or evidence ref>
    note: <plain words>
```

### What each part answers

| The map must show | Where in the file | Fact or claim |
|---|---|---|
| Components | `components[].name`, `summary`, `code` | Name and summary are Claude's claims; `code` is the crawler's grouping of modules and symbols |
| Behaviours in plain words | `components[].behaviours[].text` | Claim, citing `evidence` and `verified_by` |
| Inputs and outputs | `components[].inputs`, `outputs` | Name is a claim; `type` and `evidence` come from the boundary types the crawler found |
| Connections | `connections[]` | `from`, `to`, `kind` and `evidence` come from the call graph; `carries` is Claude's wording |
| Evidence links | every `evidence`, `code` and `covers` entry | Fact |
| Test status | `tests[].status`, rolled up into `behaviours[].status` | Fact, from the test run |

### Evidence links

One evidence ref is a short string, so it reads well in a diff and can be pasted into a search box:

```
<path>#<symbol>@<hash>
src/query.ts#parseQuery@<hash>
```

- `path`: the file, relative to the repo root.
- `symbol`: the exported name, or `Class.method`, as the TypeScript compiler names it. A whole file is cited as `<path>#*`. This is the `file#symbol` key the crawler trial already produced for every declaration, call edge and test link.
- `hash`: the first 6 hex characters of a SHA-256 of the symbol's source text, whitespace normalised. When the code changes, the hash changes. A ref whose hash no longer matches the code at `commit` is `stale-evidence`. The trial crawler recorded `file:line` for each declaration but no hash, so the example in §3 leaves the hash out; the first build goal adds it.

Tests are cited by their test id, `<file>::<describe path> › <test name>`, the full name the Vitest reporter gives. The crawler trial found two things the id has to allow for:

- **Generated tests.** 433 of ufo's 489 tests come from loops over tables of cases, so Claude cited a whole `describe` group 39 times. A test ref may name a group, `<file>::<describe path> › *`. The generator expands it to the tests in the group and checks each one's coverage, as for a single test.
- **Duplicate names.** Two of ufo's full test names occur twice (for example `test/query.test.ts::withQuery › /?test with {}`). The second and later ones get `#2`, `#3` by the order the reporter lists them.

### Behaviour status

The generator works out each behaviour's `status` from its tests. Claude never sets it. The words are the ones [§1 of the approach](map-approach.md#the-checks) uses:

| Tests in `verified_by` | `status` |
|---|---|
| None | `unverified`, plus an `unverified-behaviour` gap |
| Any failed | `failing` |
| All skipped | `skipped` |
| Otherwise, all passed (some may be skipped) | `verified` |

A test is only kept in `verified_by` if its coverage (`covers`) touches at least one of the behaviour's `evidence` refs. That is how a claim from Claude ("this test checks this behaviour") is held to a fact from the crawler ("this test ran this code"). If Claude links a test that never runs the behaviour's code, the link is dropped and the generator logs it.

In the Claude trial, 48 of the 55 verified behaviours cited tests but no code. For those, the generator fills `evidence` with the component's own symbols that the cited tests ran, from per-test coverage, and marks the line `# from coverage`. So every behaviour still cites code, and that code is a fact, not a guess.

Coverage confirms that a test *ran* the code, not that it *checks* the behaviour. In the trial that judgement was Claude's, and the hand check found 3 of 55 verified behaviours whose tests only partly check the claim (see [§3 of the approach](map-approach.md#hand-check)). The map can't catch those by rule; showing the cited test next to the behaviour lets a reviewer catch them.

### Rules the generator enforces before it writes the file

1. Every `evidence`, `code` and `covers` ref resolves to a real symbol at `commit`, with a matching hash.
2. Every component has at least one `code` ref, and every behaviour, input, output and connection has at least one `evidence` ref. A claim Claude cannot cite is dropped, not written.
3. Every test ref in `verified_by` exists in `tests` (a group ref must match at least one test), and every behaviour id in `verifies` exists in `components`.
4. A behaviour with no tests is `unverified`. A test that verifies no behaviour shows up as a `test-verifies-nothing-stated` gap.
5. Every non-test source file is in exactly one component's `code` or in `unassigned`.
6. The file validates against `map.schema.json`.

The trial's [`check.mjs`](../../tools/claude-trial/check.mjs) is a first version of these rules: it checks that every cited file, symbol, test and group resolves (rule 1, without hashes), that each status matches its tests' results, and rule 5, and it counts tests that are neither linked nor listed. On the ufo run it found nothing to drop. It does not yet hold a test link to that test's coverage; the generator adds that.

Rules 2 and 4 are the two checks the whole recommendation is judged against, enforced by the tool rather than trusted to the model.

## 3. Worked example

One component from the trials: *Query strings*, ufo's `src/query.ts`. It is an excerpt of ufo's map: the other four components Claude found are named only where a connection points to them, and only some of the tests are listed. It shows verified behaviours, one with no test, connections both ways, an unassigned file and an open question.

All 489 of ufo's tests passed in the trial, so the example has no `failing` behaviour. §5 shows what one looks like in a diff.

```yaml
# Refs are written without @hash: the trial crawler recorded file:line, not hashes.
# Lines marked "# not from the trials" are written for this example: the Claude
# trial's prompt asked for components, behaviours, unassigned files and gaps, not
# for inputs, outputs or connections.
glassbox: 1
repo: unjs/ufo
commit: f06c800d0c59f2a4a1b9ba65eb6cb61a84419be6
generator:
  crawler: tools/crawler-trial (ts-morph 28.0.0, vitest 5.1.2)
  model: claude-opus-5-5
  prompt: 5f137275d5287f28

components:
  # text-encoding, url-parsing, url-object and url-helpers left out of this excerpt
  - id: query-strings
    name: Query strings
    summary: Converts between query strings and key-value objects.
    code:
      - src/query.ts#ParsedQuery          # declared src/query.ts:19
      - src/query.ts#QueryObject          # src/query.ts:17
      - src/query.ts#QueryValue           # src/query.ts:8
      - src/query.ts#encodeQueryItem      # src/query.ts:94
      - src/query.ts#parseQuery           # src/query.ts:47
      - src/query.ts#stringifyQuery       # src/query.ts:132
    inputs:
      - id: query-object
        name: Query object               # not from the trials
        type: "QueryObject = Record<string, QueryValue | QueryValue[]>"
        evidence:
          - src/query.ts#QueryObject
          - src/query.ts#stringifyQuery
      - id: query-string
        name: Query string               # not from the trials
        type: "string (optional, default \"\")"
        evidence:
          - src/query.ts#parseQuery
    outputs:
      - id: parsed-query
        name: Query values by key        # not from the trials
        type: "T extends ParsedQuery = Record<string, string | string[]>"
        evidence:
          - src/query.ts#ParsedQuery
          - src/query.ts#parseQuery
      - id: query-text
        name: Encoded query string       # not from the trials
        type: string
        evidence:
          - src/query.ts#stringifyQuery
    behaviours:
      - id: query-strings/bare-key-and-undefined-values
        text: Keys with no value are written as a bare key, and keys with an undefined value are left out.
        evidence:
          - src/query.ts#stringifyQuery
        verified_by:
          - "test/query.test.ts::withQuery › /?foo=1 with {\"foo\":null}"
          - "test/query.test.ts::withQuery › /?foo=1 with {}"
        status: verified
      - id: query-strings/builtin-names-are-plain-keys
        text: Keys that share a name with built-in object properties, such as toString, are stored as ordinary entries.
        evidence:
          - src/query.ts#parseQuery        # from coverage: Claude cited the test only
        verified_by:
          - "test/query.test.ts::getQuery › http://foo.com/?toString=foo"
        status: verified
      - id: query-strings/drops-prototype-keys
        text: Drops the special keys '__proto__' and 'constructor' to prevent prototype pollution.
        evidence:
          - src/query.ts#parseQuery
        verified_by: []
        status: unverified
      - id: query-strings/list-value-repeats-key
        text: Writes a list value as the same key repeated once for each item.
        evidence:
          - src/query.ts#encodeQueryItem
        verified_by:
          - "test/query.test.ts::withQuery › / with {\"param\":[\"\",\"3\"]}"
          - "test/query.test.ts::withQuery › / with {\"param\":[\"3\",\"\"]}"
        status: verified
      - id: query-strings/repeated-key-becomes-list
        text: Reads a query string into an object; a key that repeats becomes a list of values, empty values included.
        evidence:
          - src/query.ts#parseQuery
        verified_by:
          - "test/query.test.ts::getQuery › http://foo.com/?param="
          - "test/query.test.ts::getQuery › http://foo.com/?param=&param=2&param=3"
          - "test/query.test.ts::getQuery › http://foo.com/?param=&param=3"
          - "test/query.test.ts::getQuery › http://foo.com/?param=3&param="
        status: verified
      - id: query-strings/writes-values-as-text
        text: When writing a query, numbers and booleans become text, nested objects become encoded JSON, and empty lists are left out.
        evidence:
          - src/query.ts#encodeQueryItem
          - src/query.ts#stringifyQuery
        verified_by:
          - "test/query.test.ts::withQuery › / with {\"a\":\"X\",\"b[]\":[],\"c\":\"Y\"}"
          - "test/query.test.ts::withQuery › / with {\"param\":{\"a\":{\"nested\":{\"object\":123}}}}"
          - "test/query.test.ts::withQuery › /?foo=1 with {\"foo\":true,\"bar\":false}"
          - "test/query.test.ts::withQuery › /?test with {\"foo\":0}"
        status: verified

connections:
  # from, to, kind, type and evidence are the crawler's call edges; carries is not from the trials
  - id: query-strings--text-encoding--decode
    from: query-strings
    to: text-encoding
    carries: Each query key and value to be decoded
    type: string
    kind: call
    evidence:                            # call sites src/query.ts:61, :65
      - src/query.ts#parseQuery
      - src/encoding.ts#decodeQueryKey
      - src/encoding.ts#decodeQueryValue
  - id: query-strings--text-encoding--encode
    from: query-strings
    to: text-encoding
    carries: Each query key and value to be escaped
    type: string
    kind: call
    evidence:                            # call sites src/query.ts:102, :109, :114
      - src/query.ts#encodeQueryItem
      - src/encoding.ts#encodeQueryKey
      - src/encoding.ts#encodeQueryValue
  - id: url-helpers--query-strings--read-write
    from: url-helpers
    to: query-strings
    carries: A URL's query to read as an object, and an object to write back as a query
    type: "string → ParsedQuery; QueryObject → string"
    kind: call
    evidence:                            # call sites src/utils.ts:350, 351, 375, 379, 397, 602, 651–653
      - src/utils.ts#filterQuery
      - src/utils.ts#getQuery
      - src/utils.ts#normalizeURL
      - src/utils.ts#resolveURL
      - src/utils.ts#withQuery
  - id: url-object--query-strings--read-write
    from: url-object
    to: query-strings
    carries: The URL's query, read when the object is made and written back for its search text
    type: "string → ParsedQuery; QueryObject → string"
    kind: call
    evidence:                            # call sites src/url.ts:36, :65
      - src/url.ts#$URL.constructor
      - src/url.ts#$URL.search

tests:
  # 2 of the 13 tests this component's behaviours cite; the rest follow the same pattern
  - id: "test/query.test.ts::getQuery › http://foo.com/?toString=foo"
    file: test/query.test.ts
    name: getQuery › http://foo.com/?toString=foo
    status: passed
    verifies: [query-strings/builtin-names-are-plain-keys]
    covers:                              # per-test coverage, one V8 snapshot per test
      - src/encoding.ts#decode
      - src/encoding.ts#decodeQueryKey
      - src/encoding.ts#decodeQueryValue
      - src/parse.ts#parsePath
      - src/parse.ts#parseURL
      - src/query.ts#parseQuery
      - src/utils.ts#getQuery
      - src/utils.ts#hasProtocol
  - id: "test/query.test.ts::withQuery › /?foo=1 with {}"
    file: test/query.test.ts
    name: withQuery › /?foo=1 with {}
    status: passed
    verifies: [query-strings/bare-key-and-undefined-values]
    covers:
      - src/encoding.ts#decode
      - src/encoding.ts#decodeQueryKey
      - src/encoding.ts#decodeQueryValue
      - src/parse.ts#parsePath
      - src/parse.ts#parseURL
      - src/parse.ts#stringifyParsedURL
      - src/query.ts#parseQuery
      - src/query.ts#stringifyQuery
      - src/utils.ts#hasProtocol
      - src/utils.ts#withQuery

unassigned:
  - file: src/index.ts
    why: Package entry point that only re-exports the other modules; it has no logic or symbols of its own.

gaps:
  - kind: open-question
    ref: test/types.test-d.ts
    note: Type-level checks that getQuery and parseQuery accept a generic result type do not appear among the tests that ran, so their outcome is unknown.
  - kind: unverified-behaviour
    ref: query-strings/drops-prototype-keys
    note: Nothing tests the guard that drops '__proto__' and 'constructor' query keys; the prototype-pollution protection is read from code only.
```

How to read it without the code: *Query strings* turns a query string into values by key and an object back into a query string. It has six behaviours. Five are verified by passing tests in `test/query.test.ts`. One, the guard against prototype pollution, has no test, and the `gaps` list says so in the words Claude wrote in the trial. It hands each key and value to *Text encoding* to escape or decode, and is used by the URL helpers and the URL object. Every line points to a symbol or a test a reader can open.

What the example shows about the approach:

- **Claude's part held up here.** The hand check in the trial marked all six of this component's behaviours right. The test for "keys with an undefined value are left out" is a good one: its name, `/?foo=1 with {}`, hides the `{ foo: undefined }` in the test code, and Claude read the code, not the name. Its coverage shows `stringifyQuery` ran but `encodeQueryItem` did not, which is what leaving the key out means.
- **The coverage check passes for every link.** Each of the 13 cited tests ran the code its behaviour cites, so the generator keeps every link.
- **Grouping is the weak part, and the map shows it.** `withQuery`, `getQuery` and `filterQuery` live in `src/utils.ts`, so Claude put them in *URL manipulation helpers*, not here. The hand check said they arguably belong with *Query strings*. On the map, that shows up as the heavy `url-helpers → query-strings` connection: five helpers calling into this component. Grouping by the call graph, not just by file, would pull them in.
- **Inputs, outputs and connections need asking for.** The trial's prompt didn't ask Claude for them, so their names and `carries` texts here are not from the trials. Their types and evidence are crawler facts, so the first build goals only need Claude to word them.

## 4. Regenerating the map on each pull request

A CI job (GitHub Actions in our repos) runs on every pull request that touches source or test files.

```
pull request opened or updated
  1. check out the PR head and the base branch's map.yaml
  2. crawl            crawler → facts.json                       (deterministic, no model)
  3. test             run tests with per-test coverage → test-results.json, coverage in facts.json
  4. find changes     hash each component's facts; compare with the hashes behind the base map
  5. describe         Claude re-describes only the components whose facts changed, plus new code
                      that belongs to no component. Unchanged components are copied from the base map.
  6. assemble         merge, work out every behaviour status and gap, sort, apply the rules in §2
  7. validate         schema + evidence rules; fail the check if any rule fails
  8. publish          commit map.yaml to the PR branch ("glassbox: update map"),
                      post the map-level diff as a PR comment, upload facts.json and test-results.json
```

Design choices behind the steps:

- **Incremental by default (step 5).** Only components whose facts changed go to Claude. This keeps cost per pull request tied to the size of the change, not the size of the repo. It also keeps the map stable: a component whose code didn't change keeps its exact wording, so the diff shows nothing for it. A full regeneration runs when the `generator` block changes (a new crawler, model or prompt), as its own pull request, so a tool change is never mixed with a code change.
- **Stable ids across regenerations.** Claude is given the existing ids and wording for the component it re-describes and asked to keep them where the behaviour still holds. A new id appears only for a new behaviour. This is what lets the diff say "this behaviour changed" rather than "one removed, one added".
- **Test status updates every run, wording doesn't.** Steps 3 and 6 refresh `status` for every test and behaviour even when Claude is not called, because they are facts and cheap.
- **Who writes the commit.** The job pushes the updated `map.yaml` to the PR branch, so `main` always holds a map that matches its code. For pull requests from forks, where CI can't push, the job posts the diff and the full map as an artifact instead, and the check reports that the map is out of date until a maintainer reruns it.
- **What blocks merge.** Only a broken map: a schema error, or a claim with no evidence that slipped through. Gaps (`unverified` behaviours, failing tests) are shown in the diff, not enforced; each team can choose to make them blocking later.
- **Running it locally.** The same steps run as one command (`glassbox map`), so an author or an agent can see the map diff before pushing.

## 5. A map-level diff of a pull request

The PR comment compares the base map with the new one by `id`, not by text, and leaves out anything that didn't change. No pull request was run in the trials, so this one is made up, on top of the real map in §3. Say a pull request to ufo adds a test for the prototype-pollution guard, adds support for `;` as a query separator with a test that still fails, moves `getQuery` from `src/utils.ts` into `src/query.ts`, and adds a snapshot test. It would show:

```
glassbox map  main@f06c800 → #PR@<head>       2 components changed · 3 unchanged

Query strings
  ~ behaviour  Drops the special keys '__proto__' and 'constructor'…   ⚠ unverified → ✓ verified (1 test)
  + behaviour  Reads ';' as a separator as well as '&'                  ✗ failing (1 of 1 tests)
  > behaviour  Reads the query of a full URL as a decoded object        moved from URL manipulation helpers

URL manipulation helpers
  < behaviour  Reads the query of a full URL as a decoded object        moved to Query strings

Connections
  ~ URL manipulation helpers → Query strings    call sites 9 → 8 (getQuery moved)

Tests
  ! test/query.test.ts::parseQuery › matches snapshot                   verifies nothing stated
```

Each line links to the behaviour in the viewer, and from there to its evidence and tests. What a reviewer gets from it:

- **What the software does differently**, in plain words, before opening any code: a guard now tested, a new behaviour that doesn't work yet, a behaviour moved between components.
- **What is claimed without proof, or failing**: the new `;` behaviour sits next to the code that added it, while the author is still around to fix it.
- **Changes that need a look**: a behaviour that moved, a changed connection, a test that checks nothing the map states.

A move is shown as a move, not as a removal and an addition. The behaviour's id changes with its component, and its evidence path changes with the file, but `getQuery`'s symbol name and source hash don't. The diff matches behaviours across components by the symbol and hash they cite.

The diff marks a change as *meaning only* when Claude reworded a behaviour whose evidence hashes did not change. That is the generator's wording drifting, not the software changing, and the reviewer can skip it. Incremental regeneration should make this rare.

## 6. An MCP server that answers agents' questions

`glassbox mcp` starts an MCP server over stdio that loads `.glassbox/map.yaml` from the working copy. It reads the file only; it never runs the crawler or Claude. So it is fast, free to call, and gives the same answer as the map a person reviewed.

**Tools**

| Tool | Question it answers | Returns |
|---|---|---|
| `list_components()` | What is this system made of? | id, name, summary, number of behaviours and how many are verified |
| `get_component(id)` | What does Query strings do? | The component's whole entry: behaviours, inputs, outputs, connections, gaps |
| `find_behaviour(query)` | Where do we guard against prototype pollution? | Matching behaviours (text search over names and behaviour texts) with their component, evidence and status |
| `tests_for(behaviour_id)` | Which tests check this, and do they pass? | The `verified_by` tests with status and file |
| `connections(component_id)` | What calls Query strings, and with what? | In and out connections with what they carry and their call sites |
| `impact_of(path_or_symbol)` | If I change `parseQuery`, what could break? | The components and behaviours whose evidence cites it, and the tests that cover it |
| `gaps(component_id?)` | What is unverified? | The `gaps` list, filtered |

**Resources**: `glassbox://map` (the whole file) and `glassbox://component/{id}`, for clients that would rather read than call.

**Rules for every answer**

- Every answer carries its evidence refs, with the line range worked out from the current code. An agent can open exactly the code behind an answer and nothing else.
- Every answer carries the map's `commit`. If the working copy's `HEAD` differs, or a cited hash no longer matches the code on disk, the answer says the map may be stale and names the refs that no longer match. The server doesn't hide or patch stale data.
- The server answers only from the map. If a question is about something the map doesn't hold, it says so rather than guessing, so the agent knows to read the code.

**An example exchange** on the ufo map from §3. An agent asked to "let query strings use `;` as a separator" starts by calling:

```
→ find_behaviour("key that repeats")
← query-strings/repeated-key-becomes-list
   "Reads a query string into an object; a key that repeats becomes a list of values, empty values included."
   status: verified · 4 tests in test/query.test.ts
   evidence: src/query.ts#parseQuery (from L47)
   map commit f06c800 (matches HEAD)

→ impact_of("src/query.ts#parseQuery")
← components: query-strings
   behaviours: repeated-key-becomes-list (verified), builtin-names-are-plain-keys (verified),
               drops-prototype-keys (unverified)
   called by: url-helpers (withQuery, filterQuery, getQuery, normalizeURL, resolveURL),
              url-object ($URL.constructor)
   tests that ran it: 102
   gaps: drops-prototype-keys has no test
```

The answers are the §3 map plus the crawler trial's facts: the five helpers and the constructor come from `call-graph.json`, and the 102 tests are the ones whose per-test coverage in `test-links.json` includes `parseQuery`. From two calls the agent knows the change reaches `getQuery`, `withQuery` and four other callers, which tests to run, and that the prototype-pollution guard it is about to touch has no test. It has read no file yet, and when it does, it opens `parseQuery` first.

## Open questions for the recommendation

The trials answered the first version of these. What is still open:

- **Real numbers for a pull request.** The Claude trial measured one call for the whole of ufo (about 95k tokens in, 15k out, $1.06, 114 s). The cost of an incremental regeneration needs measuring on a real pull request: how many components one touches, and Claude's tokens per component when it is sent one at a time. [The recommendation](decision.md#3-cost-and-speed-per-run) works from the measured run until then.
- **Component grouping.** Claude grouped by file in four of five components, and put all 31 symbols of `src/utils.ts` into one grab-bag. Grouping needs structure from the crawler (the call graph, how exports cluster), not Claude's reading alone. How much a full regeneration regroups is still unmeasured, since the trial ran once.
- **Group citations.** 39 of Claude's 86 test citations named a whole `describe` group. A group ref checks the claim only as well as every case in the group does, and the hand check couldn't check each case's expected value in seven files. The map keeps group refs (§2), and the viewer should show how many cases a group holds.
- **Monorepos.** One map per package or one per repo is left to the first version to decide.
