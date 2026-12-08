# The test run on unjs/ufo: repeatability, time added, and a hand check of covers

`glassbox crawl` runs a repo's own Vitest suite and writes `.glassbox/test-results.json`. Each test gets a `covers` list: the declarations it ran. This page checks three things on unjs/ufo at `f06c800`:

- two crawls give the same file;
- how long the test run takes compared with a plain `vitest run`;
- whether `covers` is right for 20 tests, checked by hand against the test and source code.

Machine: a Windows laptop (win32-x64), Node 22.23.4. ufo's own dependencies were not installed (`.trial/ufo` is a bare clone), so the Vitest that ran is the one glassbox finds from ufo: this workspace's **5.1.2**. ufo itself asks for `vitest ^4.1.5`.

## Repeatability

`packages/glassbox/test/ufo.test.ts` ("writes a byte-identical test-results.json on a second crawl…") crawls ufo again, runs its tests again, and compares the two `test-results.json` texts byte for byte. They are identical: 489 tests, each with its status and `covers`. The same check covers facts.json. The test also checks that the second run's time reached `crawl-timing.json` as `tests`.

## Time added over a plain `vitest run`

`pnpm run trial:test-time` ([tools/test-time/run.mjs](../../../tools/test-time/run.mjs)) crawls ufo once. It then makes 5 rounds of timing, each round two runs back to back:

- a plain `vitest run` in ufo's folder;
- glassbox's test step, `runTests`, which is the same Vitest with the JSON reporter, the per-test V8 snapshot hook, and the work of placing each function in a declaration.

Taking turns spreads a warming or busy machine over both. The raw numbers are in [timing.json](timing.json).

| Run | Plain `vitest run` (ms) | glassbox's Vitest process (ms) | glassbox's whole test step (ms) |
|---|---:|---:|---:|
| 1 | 1314.8 | 1591.0 | 1825.4 |
| 2 | 1113.7 | 1456.5 | 1644.5 |
| 3 | 844.7 | 1369.9 | 1550.7 |
| 4 | 909.1 | 1492.0 | 1723.4 |
| 5 | 1101.7 | 1801.5 | 1981.8 |
| **Mean** | **1056.8** | **1542.2** | **1745.2** |
| **Median** | **1101.7** | **1492.0** | **1723.4** |

**glassbox adds about 0.69 s on average (median 0.62 s), +65%, to a 1.06 s suite.** About 0.49 s of that is inside Vitest's process: a V8 snapshot before and after each of 489 tests, and the JSON reporter. The other 0.2 s is glassbox's own work: copying the hook in, reading the reports, and placing each function through the source maps.

The overhead is mostly per test, so it grows with the number of tests, not with how long each test takes. On a suite of slower tests the percentage would be smaller. The crawl itself, about 0.95 s on ufo, comes before this and is not in these numbers. `crawl-timing.json` now records the test step as `tests: { vitest, run, total }`.

## Hand check of 20 tests' `covers`

Twenty tests across all 13 of ufo's test files. They include both repeated names (`#2`) and a generated table case: a `test.each` row whose own name ends in `#123`. For each one I followed the test's call through ufo's `src/` by hand. I listed every declaration it runs, counting callbacks as the declaration they are written in and leaving out native calls. Then I compared that list with `covers`.

A cover is right when the list matches exactly: nothing missing and nothing extra.

| # | Test | `covers` | What the trace shows | Right? |
|---|---|---|---|---|
| 1 | `base.test.ts::withBase › "/foo" + "/bar"` | withBase, isEmptyURL, hasProtocol, withoutTrailingSlash, hasTrailingSlash, joinURL, isNonEmptyURL, withTrailingSlash | `/bar` doesn't start with `/foo`, so it reaches `joinURL`, whose `.filter` arrow calls `isNonEmptyURL` | yes |
| 2 | `base.test.ts::withoutBase › "/legacy//evil.com"-"/legacy"` | withoutBase, isEmptyURL, withoutTrailingSlash, hasTrailingSlash | the leading-slash collapse is an inline regex, so no other call | yes |
| 3 | `double-slash.test.ts::cleanDoubleSlashes › no input` | cleanDoubleSlashes | its `.map` arrow runs once on `""`, inside cleanDoubleSlashes | yes |
| 4 | `encoding.test.ts::encodeParam › a/b` | encodeParam, encodePath, encode | the chain of three | yes |
| 5 | `is-same.test.ts::isSamePath › /%D1%82… == /тест` | isSamePath, withoutTrailingSlash, hasTrailingSlash, decode | | yes |
| 6 | `join.test.ts::joinRelativeURL › …("https://google.com/", "../foo")…` | joinRelativeURL, hasProtocol | `..` with one segment `https://google.com` calls `hasProtocol`, which is true, so it is skipped | yes |
| 7 | `normalize.test.ts::normalizeURL › http://✪df.ws/123` | 18 refs: normalizeURL, parseURL, hasProtocol, parsePath, decodePath, decode, encodePath, encode, encodeHash, encodeHost, toASCII, punycode's `c` and `u`, parseQuery, stringifyQuery, stringifyParsedURL, withoutTrailingSlash, hasTrailingSlash | `✪df` is not ASCII, so punycode encodes it with `c` and `u`. The query is empty, so there is no key decoding and no `encodeQueryItem`. The test's own `withoutTrailingSlash` adds `hasTrailingSlash` | yes |
| 8 | `parse.test.ts::parseFilename › /path/to/.hidden-file,true` | parseFilename, parseURL, hasProtocol, parsePath | no protocol, so parsePath | yes |
| 9 | `punycode.test.ts::punycode (toASCII) › -x.β` | toASCII, `c`, `u` | `β` needs encoding; `s` (the error thrower) is not reached. For contrast, the all-ASCII `-x.xn--nxa` covers only toASCII | yes |
| 10 | `query.test.ts::withQuery › /?test with {}` | 14 refs: withQuery, parseURL, hasProtocol, parsePath, parseQuery, decodeQueryKey, decodeQueryValue, decode, stringifyQuery, encodeQueryItem, encodeQueryKey, encodeQueryValue, encode, stringifyParsedURL | `?test` parses to `{test: ""}`, which is written back through `encodeQueryItem`, then `encodeQueryKey`, `encodeQueryValue` and `encode` | yes |
| 11 | `query.test.ts::withQuery › /?test with {}#2` (repeat) | 10 refs: as #10 but without encodeQueryItem, encodeQueryKey, encodeQueryValue, encode | the second case is `{ test: undefined }`, which `JSON.stringify` also prints as `{}`. `stringifyQuery` filters the `undefined` out, so nothing is encoded. The two tests sharing a name get different, correct covers | yes |
| 12 | `query.test.ts::filterQuery › /foo?bar=1&baz=2 filter "bar"` | 14 refs: filterQuery and #10's chain except withQuery | the test's own `predicate` is in the test file, not counted | yes |
| 13 | `resolve.test.ts::resolveURL › [ '/a?foo=bar#123', 'b/', 'c/' ] -> /a/b/c/?foo=bar#123` (`test.each` row; its name ends in `#123`) | resolveURL, isNonEmptyURL, parseURL, hasProtocol, parsePath, withTrailingSlash, withoutLeadingSlash, hasLeadingSlash, stringifyParsedURL | only the base has a query, so no parseQuery or stringifyQuery. `withTrailingSlash` without its flag doesn't call `hasTrailingSlash` | yes |
| 14 | `resolve.test.ts::resolveURL › invalid URL (null)` | resolveURL | throws before anything else | yes |
| 15 | `trailing-slash.test.ts::withTrailingSlash, queryParams: true › foo?123#abc` | withTrailingSlash, hasTrailingSlash | with the flag, `hasTrailingSlash(input, true)` is called | yes |
| 16 | `url.test.ts::$URL › getters` | 34 refs: the constructor, all 14 getters and methods it reads (encodedAuth, fullpath, hasProtocol, hostname, href, isAbsolute, origin, password, port, search, searchParams, toJSON, toString, username), parseAuth, parseHost, toASCII, and the parse, query and encoding chain | `append` is not called and is absent. The `query = {}` field initialiser is not a declaration | yes |
| 17 | `url.test.ts::$URL › append` | 30 refs: as #16 minus hostname, port, username, password, origin, searchParams, toJSON, parseHost; plus append, withTrailingSlash, withoutLeadingSlash, hasLeadingSlash | `append` joins the paths. `toString` goes through `href`, which reads `encodedAuth` (so parseAuth is there) but never `hostname` or `port` (so no parseHost) | yes |
| 18 | `utilities.test.ts::stringifyParsedURL › [object Object]` | stringifyParsedURL | the input is an object, so the test skips `parsePath` | yes |
| 19 | `utilities.test.ts::stringifyParsedURL › [object Object]#2` (repeat) | stringifyParsedURL | the other object row, the same path | yes |
| 20 | `utilities.test.ts::isEqual › /foo%20bar/ == /foo bar {"encoding":true}` | isEqual, withTrailingSlash, withLeadingSlash, hasLeadingSlash | `encoding: true` skips `decode`, and `decode` is absent | yes |

**All 20 are right.** Each list matches the hand trace exactly, with nothing missing and nothing extra. Several cases show `covers` drawing distinctions a whole-file coverage report could not:

- the two `withQuery › /?test with {}` tests differ by the encode chain;
- `isEqual` with `encoding: true` has no `decode`;
- `$URL › append` has `parseAuth` but not `parseHost`;
- the non-ASCII punycode tests have `c` and `u`, and the ASCII ones don't.

Callbacks count as the declaration they are written in (`joinURL`'s filter, `cleanDoubleSlashes`' map, `encodeQueryItem`'s map). The test files' own callbacks are left out.

## Found on the way

The existing check "gives the 2 repeated full names #2 ids" picked repeats by matching `#\d+$` on the id. It had been written without a ufo clone to run it against. When run, it caught the `resolveURL` row in #13, whose own name ends in `#123`. It now compares each id with `file::name`. That gives exactly the two repeats, `withQuery › /?test with {}#2` and `stringifyParsedURL › [object Object]#2`.
