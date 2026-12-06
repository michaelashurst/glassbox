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
