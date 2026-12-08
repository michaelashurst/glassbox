# glassbox (command line)

The glassbox tool. For now it has one command, `crawl`, which reads a TypeScript repo and writes the facts the map is built from. See [the recommendation](../../docs/recommendation/decision.md) for where it is going.

It is written in TypeScript on the compiler API that ts-morph bundles (TypeScript 6; the `typescript` package's 7.x has no JavaScript API). Node 22.18 or later runs the source directly, so there is no build step.

## glassbox crawl &lt;repo&gt;

From the top of this repository:

```
pnpm install
pnpm run glassbox crawl path/to/repo
```

It reads the repo's `tsconfig.json` (or every `.ts` file when it has none) and writes `<repo>/.glassbox/facts.json`. Type errors in the repo don't stop it: they are listed in the file.

| Key | What it holds |
|---|---|
| `format` | The shape of the file, `1`. |
| `commit` | The commit checked out in the repo (`git rev-parse HEAD`), or `null` outside git. |
| `crawler` | glassbox's version and the TypeScript compiler version it read the code with. |
| `modules` | Every non-test source file, sorted by path: its `lines`, `imports` and `exports`. |
| `diagnostics` | Type errors in those files: `file`, `line`, `code`, `message`. |

**Not listed as modules:** tests (files under `test/`, `tests/`, `__tests__/`, `__mocks__/`, `spec/`, and `*.test.*`, `*.spec.*`, `*.bench.*`, `*.test-d.*`), JSON files, and `.d.ts` files the tsconfig doesn't list itself.

**Each import** (`import`, `import x = require()`, and `export … from`, as `re-export`): the `specifier`, its `line`, the repo file it `resolved` to (or `null`), whether it is `external` (a package or a Node built-in), whether the statement is `typeOnly`, and its `names`. Each name is the name the other module exports (`default`, or `*` for a namespace or `export *`), with `as` when the local name differs and its own `typeOnly` (`import { type A }`). A side-effect import has no names. `resolved: null` with `external: false` is an import that doesn't resolve.

**Each export**, sorted by name: its `kind` (function, class, interface, type, enum, variable, namespace, other), whether it is `typeOnly`, and the `file` and `line` that declare it, followed through `export { … } from` and `export *` to the end. `reExported` is true when that file is another one; `external` when the declaration is in a package.

Paths are relative to the repo with `/`. Lines start at 1. The same commit gives the same file, byte for byte.

## Tests

`pnpm test` at the top of the repository runs them, with the research scripts' tests. `test/ufo.test.ts` checks the crawl of unjs/ufo at `f06c800` against the crawler trial's [`modules.json`](../../docs/research/map-approach/crawler-trial/modules.json); it runs only when ufo is cloned in `.trial/ufo`:

```
git clone https://github.com/unjs/ufo .trial/ufo
git -C .trial/ufo checkout f06c800
```
