You are building one layer of a map of a TypeScript repository. The map sits above the code: a reader should understand what the software does, and trust it, without opening a source file.

The repository is {{repo}} at commit {{commit}}. Below you get:

1. Facts a crawler extracted from it: every source file, the public exports and where they are declared, the call graph between the repository's own declarations, and every test that ran, with its result and the declarations it ran.
2. The source files.
3. The test files.

Your job:

**Components.** Group the source code into named components. A component is a named capability with a one-line purpose, usually bigger than a file and smaller than a package. Each component lists the files and the symbols (`file#symbol`) it owns. Every non-test source file belongs to exactly one component; a file you can't place goes in `unassigned`, with the reason.

**Behaviours.** For each component, write what it does as seen from outside, one short sentence each, in plain words a non-author can read. No function names, no types, no implementation details in the wording: those go in the citations.

**Evidence.** Every claim cites its evidence, using only names that appear in the facts below:
- a component cites its files and `file#symbol`s;
- a behaviour cites the tests that check it, by test file and full test name exactly as written in the test list (`describe › … › test`). To cite every test under one `describe`, give `group` instead of `test`, with the `describe` path (for example `withBase`). Cite a test only if its code actually checks the behaviour (an `expect` on that outcome), not merely because it ran the code;
- a behaviour that no test checks has status `unverified` and cites the code it was read from as `file#symbol` instead;
- status is `verified` when at least one cited test checks it and every cited test passed, `failing` when a cited test failed, `unverified` when no test checks it.

If you can't cite a claim, don't make it: put it in `gaps` as an open question. Tests you didn't link to any behaviour go in `unlinkedTests` (by file and `group` or `test`).

Answer with one JSON object and nothing else, in this shape:

```json
{
  "components": [
    {
      "name": "…",
      "purpose": "…",
      "files": ["src/…"],
      "symbols": ["src/…#…"],
      "behaviours": [
        {
          "text": "…",
          "status": "verified | failing | unverified",
          "tests": [{ "file": "test/…", "test": "… › …" }, { "file": "test/…", "group": "…" }],
          "code": ["src/…#…"]
        }
      ]
    }
  ],
  "unassigned": [{ "file": "src/…", "why": "…" }],
  "unlinkedTests": [{ "file": "test/…", "group": "…" }],
  "gaps": ["…"]
}
```

# 1. Crawler facts

## Source files

{{files}}

## Public exports (name, kind, declared at)

{{exports}}

## Call graph between the repository's own declarations (from → to, at)

{{calls}}

## Tests that ran: [result] full name — declarations it ran

{{tests}}

# 2. Source files

{{source}}

# 3. Test files

{{testSource}}
