# The map as a file: format, evidence links and regeneration on pull requests

Part of the recommendation on how glassbox builds its map (crawler, Claude skill, or both). This section proposes:

1. the shape of the map file;
2. how its evidence links work;
3. one worked example;
4. how the map is regenerated on each pull request;
5. what a map-level diff of a pull request looks like;
6. how an MCP server answers agents' questions from it.

It follows the boundary in the architecture note: **facts come from the crawler, meaning comes from Claude, and every piece of meaning cites facts.** The map is judged against two checks: every claim cites its evidence, and a behaviour with no test is marked `unverified`.

> **About the worked example.** The crawler trial (#5) and the Claude trial (#6) were not merged when this section was written, so their raw output was not available. The example below is illustrative: a small TypeScript payment module of the kind the trials target, written in exactly the shape proposed here. Once #5 and #6 land, swap it for one real component from the trial output. Only the values change: `repo`, the `code` and `evidence` paths, symbols and hashes, the test ids, and the behaviour texts Claude wrote.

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
        verified_by: [<test id>]              # tests that check it (empty if none)
        status: passed | failed | skipped | unverified

connections:
  - id: <from>--<to>--<slug>
    from: <component id>
    to: <component id>
    carries: <plain words>        # claim
    type: <TypeScript type>       # fact
    kind: call | http | event | queue | db
    evidence: [<evidence ref>]    # the call site, from the call graph

tests:
  - id: <file>::<describe> > <test name>
    file: <path>
    name: <full test name>
    status: passed | failed | skipped
    verifies: [<behaviour id>]    # claim (Claude), checked against coverage
    covers: [<evidence ref>]      # fact (per-test coverage)

gaps:                             # worked out by the generator, never by Claude
  - kind: unverified-behaviour | test-verifies-nothing-stated | uncovered-code | stale-evidence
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
src/payments/gateway.ts#PaymentGateway.charge@9c1e4a
```

- `path`: the file, relative to the repo root.
- `symbol`: the exported name, or `Class.method`, as the TypeScript compiler names it. A whole file is cited as `<path>#*`.
- `hash`: the first 6 hex characters of a SHA-256 of the symbol's source text, whitespace normalised. When the code changes, the hash changes. A ref whose hash no longer matches the code at `commit` is `stale-evidence`.

Tests are cited by their test id, `<file>::<describe path> > <test name>`, which is how Vitest and Jest name them in their reports.

### Behaviour status

The generator works out each behaviour's `status` from its tests. Claude never sets it:

| Tests in `verified_by` | `status` |
|---|---|
| None | `unverified`, plus an `unverified-behaviour` gap |
| Any failed | `failed` |
| All skipped | `skipped` |
| Otherwise, all passed (some may be skipped) | `passed` |

A test is only kept in `verified_by` if its coverage (`covers`) touches at least one of the behaviour's `evidence` refs. That is how a claim from Claude ("this test checks this behaviour") is held to a fact from the crawler ("this test ran this code"). If Claude links a test that never runs the behaviour's code, the link is dropped and the generator logs it.

### Rules the generator enforces before it writes the file

1. Every `evidence`, `code` and `covers` ref resolves to a real symbol at `commit`, with a matching hash.
2. Every component has at least one `code` ref, and every behaviour, input, output and connection has at least one `evidence` ref. A claim Claude cannot cite is dropped, not written.
3. Every test id in `verified_by` exists in `tests`, and every behaviour id in `verifies` exists in `components`.
4. A behaviour with no tests is `unverified`. A test that verifies no behaviour shows up as a `test-verifies-nothing-stated` gap.
5. The file validates against `map.schema.json`.

Rules 2 and 4 are the two checks the whole recommendation is judged against, enforced by the tool rather than trusted to the model.

## 3. Worked example

One component, *Payment gateway*, from an illustrative TypeScript payments service (see the note at the top). It shows every part of the shape: a behaviour that passes, one that fails, one with no test, a connection to a second component, and a test that verifies nothing stated.

```yaml
glassbox: 1
repo: payments-service
commit: 4f2a91c
generator:
  crawler: 0.1.0
  model: claude-opus-5-5
  prompt: b71d02

components:
  - id: ledger
    name: Ledger
    summary: Keeps an append-only record of money moving in and out.
    code:
      - src/ledger/ledger.ts#Ledger@f019aa
    inputs:
      - id: ledger-entry
        name: Ledger entry
        type: "LedgerEntry { chargeId: string; amount: number; currency: string }"
        evidence:
          - src/ledger/types.ts#LedgerEntry@6ae3c1
    outputs: []
    behaviours: []

  - id: payment-gateway
    name: Payment gateway
    summary: Takes a card payment request, charges it through the card provider once, and records it in the ledger.
    code:
      - src/payments/gateway.ts#PaymentGateway@3e81b0
      - src/payments/idempotency.ts#IdempotencyStore@a40c77
      - src/payments/card.ts#validateCard@51d9e2
    inputs:
      - id: charge-request
        name: Charge request
        type: "ChargeRequest { amount: number; currency: string; card: CardDetails; idempotencyKey: string }"
        evidence:
          - src/payments/types.ts#ChargeRequest@0b7f13
    outputs:
      - id: charge-result
        name: Charge result
        type: "ChargeResult { status: 'charged' | 'declined'; chargeId?: string; reason?: DeclineReason }"
        evidence:
          - src/payments/types.ts#ChargeResult@c2a6d4
    behaviours:
      - id: payment-gateway/charges-once-per-idempotency-key
        text: The same request sent twice charges the card once and returns the first result again.
        evidence:
          - src/payments/gateway.ts#PaymentGateway.charge@9c1e4a
          - src/payments/idempotency.ts#IdempotencyStore.getOrSet@7d3b52
        verified_by:
          - "src/payments/gateway.test.ts::PaymentGateway > charge > calls the provider once for two identical requests"
          - "src/payments/gateway.test.ts::PaymentGateway > charge > returns the first result for a repeated idempotency key"
        status: passed
      - id: payment-gateway/records-charge-in-ledger
        text: Records every successful charge in the ledger.
        evidence:
          - src/payments/gateway.ts#PaymentGateway.charge@9c1e4a
        verified_by: []
        status: unverified
      - id: payment-gateway/rejects-expired-card
        text: Rejects a card whose expiry date has passed, without calling the card provider.
        evidence:
          - src/payments/card.ts#validateCard@51d9e2
        verified_by:
          - "src/payments/card.test.ts::validateCard > rejects a card that expired last month"
        status: failed

connections:
  - id: payment-gateway--ledger--records-charge
    from: payment-gateway
    to: ledger
    carries: A ledger entry for each successful charge
    type: LedgerEntry
    kind: call
    evidence:
      - src/payments/gateway.ts#PaymentGateway.charge@9c1e4a

tests:
  - id: "src/payments/card.test.ts::validateCard > formats the masked number"
    file: src/payments/card.test.ts
    name: validateCard > formats the masked number
    status: passed
    verifies: []
    covers:
      - src/payments/card.ts#maskNumber@e40d18
  - id: "src/payments/card.test.ts::validateCard > rejects a card that expired last month"
    file: src/payments/card.test.ts
    name: validateCard > rejects a card that expired last month
    status: failed
    verifies: [payment-gateway/rejects-expired-card]
    covers:
      - src/payments/card.ts#validateCard@51d9e2
  - id: "src/payments/gateway.test.ts::PaymentGateway > charge > calls the provider once for two identical requests"
    file: src/payments/gateway.test.ts
    name: PaymentGateway > charge > calls the provider once for two identical requests
    status: passed
    verifies: [payment-gateway/charges-once-per-idempotency-key]
    covers:
      - src/payments/gateway.ts#PaymentGateway.charge@9c1e4a
      - src/payments/idempotency.ts#IdempotencyStore.getOrSet@7d3b52
  - id: "src/payments/gateway.test.ts::PaymentGateway > charge > returns the first result for a repeated idempotency key"
    file: src/payments/gateway.test.ts
    name: PaymentGateway > charge > returns the first result for a repeated idempotency key
    status: passed
    verifies: [payment-gateway/charges-once-per-idempotency-key]
    covers:
      - src/payments/gateway.ts#PaymentGateway.charge@9c1e4a
      - src/payments/idempotency.ts#IdempotencyStore.getOrSet@7d3b52

gaps:
  - kind: unverified-behaviour
    ref: payment-gateway/records-charge-in-ledger
    note: No test checks that a successful charge is written to the ledger.
  - kind: test-verifies-nothing-stated
    ref: "src/payments/card.test.ts::validateCard > formats the masked number"
    note: Covers maskNumber, which no stated behaviour cites.
```

How to read it without the code: the Payment gateway takes a charge request and gives back a charge result. It has three behaviours. The idempotency one is verified by two passing tests. The expired-card one has a failing test. The ledger one has no test at all, and the `gaps` list says so. It talks to the Ledger, passing a `LedgerEntry`. Every line above points to a symbol or a test a reader can open if they want to.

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

The PR comment compares the base map with the new one by `id`, not by text, and leaves out anything that didn't change. For the example above, a pull request that adds refunds and fixes the expired-card bug would show:

```
glassbox map  main@4f2a91c → #142@b83e07d       3 components changed · 11 unchanged

Payment gateway
  + behaviour  Refunds a charge at most once                       ✓ passed (2 tests)
  ~ behaviour  Rejects a card whose expiry date has passed…         ✗ failed → ✓ passed
  ~ input      Charge request: + field `metadata?: Record<string, string>`
  - behaviour  Retries a declined card once                         (code removed: gateway.ts#retryDecline)
  ! gap        Records every successful charge in the ledger        still unverified

Refunds  (new component)
  + Refunds: Reverses a charge and records the reversal in the ledger
  + behaviour  Refuses to refund more than was charged              ⚠ unverified: no test

Connections
  + Refunds → Payment gateway    looks up the original charge (call)
  + Refunds → Ledger             a reversing ledger entry (call)

Tests
  ! src/payments/refunds.test.ts::Refunds > logs the refund         verifies nothing stated
```

Each line links to the behaviour in the viewer, and from there to its evidence and tests. What a reviewer gets from it:

- **What the software does differently**, in plain words, before opening any code: one behaviour added, one fixed, one removed, a new component.
- **What is now claimed without proof**: the new `unverified` behaviour sits next to the code that added it, while the author is still around to add a test.
- **Changes that need a look**: a removed behaviour, a changed input type, a new connection between components.

The diff marks a change as *meaning only* when Claude reworded a behaviour whose evidence hashes did not change. That is the generator's wording drifting, not the software changing, and the reviewer can skip it. Incremental regeneration should make this rare.

## 6. An MCP server that answers agents' questions

`glassbox mcp` starts an MCP server over stdio that loads `.glassbox/map.yaml` from the working copy. It reads the file only; it never runs the crawler or Claude. So it is fast, free to call, and gives the same answer as the map a person reviewed.

**Tools**

| Tool | Question it answers | Returns |
|---|---|---|
| `list_components()` | What is this system made of? | id, name, summary, number of behaviours and how many are verified |
| `get_component(id)` | What does the Payment gateway do? | The component's whole entry: behaviours, inputs, outputs, connections, gaps |
| `find_behaviour(query)` | Where do we handle idempotency? | Matching behaviours (text search over names and behaviour texts) with their component, evidence and status |
| `tests_for(behaviour_id)` | Which tests check this, and do they pass? | The `verified_by` tests with status and file |
| `connections(component_id)` | What calls the Ledger, and with what? | In and out connections with what they carry and their call sites |
| `impact_of(path_or_symbol)` | If I change `PaymentGateway.charge`, what could break? | The components and behaviours whose evidence cites it, and the tests that cover it |
| `gaps(component_id?)` | What is unverified? | The `gaps` list, filtered |

**Resources**: `glassbox://map` (the whole file) and `glassbox://component/{id}`, for clients that would rather read than call.

**Rules for every answer**

- Every answer carries its evidence refs, with the line range worked out from the current code. An agent can open exactly the code behind an answer and nothing else.
- Every answer carries the map's `commit`. If the working copy's `HEAD` differs, or a cited hash no longer matches the code on disk, the answer says the map may be stale and names the refs that no longer match. The server doesn't hide or patch stale data.
- The server answers only from the map. If a question is about something the map doesn't hold, it says so rather than guessing, so the agent knows to read the code.

**An example exchange**: an agent asked to "add a refund endpoint" starts by calling:

```
→ find_behaviour("charge once")
← payment-gateway/charges-once-per-idempotency-key
   "The same request sent twice charges the card once and returns the first result again."
   status: passed · 2 tests
   evidence: src/payments/gateway.ts#PaymentGateway.charge (L42–67)
             src/payments/idempotency.ts#IdempotencyStore.getOrSet (L12–30)
   map commit 4f2a91c (matches HEAD)

→ impact_of("src/payments/gateway.ts#PaymentGateway.charge")
← components: payment-gateway
   behaviours: charges-once-per-idempotency-key (passed), records-charge-in-ledger (unverified)
   connections: payment-gateway → ledger
   tests: 2 in src/payments/gateway.test.ts
```

From two calls the agent knows to reuse `IdempotencyStore` for refunds, which tests to run, and that ledger writing is untested. It has read no file yet, and when it does, it opens only the two symbols it was pointed to.

## Open questions for the recommendation

- **Real numbers.** The cost and time of an incremental regeneration need measuring on the trial repo once #5 and #6 are merged: how many components a typical pull request touches, and Claude's tokens per component.
- **Component grouping drift.** If Claude regroups code into different components between runs, ids churn and the diff gets noisy. The proposal pins grouping by copying unchanged components, but how often a full regeneration regroups needs checking on the trial output.
- **Monorepos.** One map per package or one per repo is left to the first version to decide.
