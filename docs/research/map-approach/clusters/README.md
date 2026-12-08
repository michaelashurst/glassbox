# Clusters on ufo, against the Claude trial's components

`glassbox crawl` now proposes clusters of declarations from the call graph and shared imports (the method is in [the glassbox README](../../../../packages/glassbox/README.md#glassbox-crawl-repo)). [`clusters.json`](clusters.json) holds the ones it gives for unjs/ufo at `f06c800`, the repo both trials read. `packages/glassbox/test/ufo.test.ts` checks that the crawl still gives them. This note compares them with the five components Claude made in the [Claude trial](../claude-trial/output.json).

## The nine clusters

| Cluster | Members | Files |
|---|---|---|
| `src/encoding.ts#decode` | `decode`, `decodeQueryKey`, `decodeQueryValue`, `parseAuth`, `parseHost`, `parseQuery`, `isEqual`, `isSamePath` | encoding, parse, query, utils |
| `src/encoding.ts#encodeQueryKey` | `encodeQueryKey`, `encodeQueryValue`, `encodeQueryItem` | encoding, query |
| `src/parse.ts#parseURL` | `parseURL`, `parsePath`, `parseFilename`, `stringifyParsedURL`, `stringifyQuery`, `withQuery`, `getQuery`, `filterQuery`, `withFragment`, `withoutFragment`, `withoutHost`, `resolveURL` | parse, query, utils |
| `src/punycode.ts#toASCII` | `toASCII`, `c`, `s`, `u` | punycode |
| `src/url.ts#$URL.href` | all 16 `$URL` members, `createURL`, `encode`, `encodeHash`, `encodePath`, `encodeParam`, `encodeHost`, `decodePath`, `normalizeURL` | url, encoding, utils |
| `src/utils.ts#withBase` | `withBase`, `withoutBase`, `joinURL`, `joinRelativeURL`, `hasProtocol`, `isEmptyURL`, `isNonEmptyURL`, `hasTrailingSlash`, `withTrailingSlash`, `withoutTrailingSlash` | utils |
| `src/utils.ts#withProtocol` | `withProtocol`, `withHttp`, `withHttps`, `withoutProtocol` | utils |
| `src/utils.ts#hasLeadingSlash` | `hasLeadingSlash`, `withLeadingSlash`, `withoutLeadingSlash` | utils |
| `src/utils.ts#*` | `cleanDoubleSlashes`, `isRelative`, `isScriptProtocol`. These have no ties to anything, so they are grouped by file. | utils |

All 71 declarations are in exactly one cluster. Interfaces and type aliases (`ParsedURL`, `QueryObject`, …) are not declarations in `facts.json`, so they are in no cluster. Claude's components listed them. Five of the nine clusters span files. Claude's components followed files in four cases out of five.

## Against Claude's five components

| Claude's component | Where its symbols land |
|---|---|
| Text encoding and decoding (`encoding.ts`, `punycode.ts`) | Split four ways: the decoders go with `decode`; the query encoders go with `encodeQueryItem`; `toASCII` and its helpers form their own cluster; the path, hash and host encoders go with `$URL`, which is their main caller. |
| URL parsing (`parse.ts`) | `parseURL`, `parsePath`, `parseFilename` and `stringifyParsedURL` stay together, joined by the URL-editing helpers that parse and rebuild a URL. `parseAuth` and `parseHost` go with `decode`, because their only repo call is `decode`. |
| Query strings (`query.ts`) | Split three ways: `parseQuery` with the decoders, `encodeQueryItem` with the query encoders, and `stringifyQuery` with `parseURL`. |
| URL object (`url.ts`) | Kept whole, as one unit, and it absorbs the encoders it calls, plus `normalizeURL`, which calls the same encoders. |
| URL manipulation helpers (all of `utils.ts`) | **Split** across seven clusters (below). |

### `withQuery`, `getQuery` and `filterQuery`

All three land together in `cluster:src/parse.ts#parseURL`. That cluster also holds `stringifyQuery`, `parseURL`, `stringifyParsedURL` and the other "parse it, change a part, rebuild it" helpers (`withFragment`, `withoutFragment`, `withoutHost`, `resolveURL`). They are tied by their calls to `parseURL`, `stringifyParsedURL` and `stringifyQuery`, and by the four names from `parse.ts` and `query.ts` that they all import (`imports` in the cluster).

So they leave the `utils.ts` grab-bag, as the trial review hoped. But they don't join a "Query strings" cluster, because there isn't one. `parseQuery` is pulled to the decoders it calls, and `encodeQueryItem` to the encoders it calls. The crawler groups by "who calls and imports what", and that puts these three with URL editing rather than with query-string text.

### Is `src/utils.ts` split?

Yes. Its 30 declarations fall into seven clusters. Claude's 31 symbols also counted the `HasProtocolOptions` interface.

- **Base paths, joining and trailing slashes** (10): `withBase`, `withoutBase`, `joinURL`, `joinRelativeURL`, `hasProtocol`, `isEmptyURL`, `isNonEmptyURL`, and the three trailing-slash helpers.
- **Protocol** (4): `withProtocol`, `withHttp`, `withHttps`, `withoutProtocol`.
- **Leading slash** (3): `hasLeadingSlash`, `withLeadingSlash`, `withoutLeadingSlash`.
- **Parse and rebuild** (7, sharing a cluster with `parse.ts`): `withQuery`, `getQuery`, `filterQuery`, `withFragment`, `withoutFragment`, `withoutHost`, `resolveURL`.
- **Comparison** (2, with `decode`): `isEqual`, `isSamePath`.
- **Normalize** (1, with `$URL`): `normalizeURL`.
- **No ties** (3, `cluster:src/utils.ts#*`): `cleanDoubleSlashes`, `isRelative`, `isScriptProtocol`. Nothing in the call graph or the imports can place them.

The first three of these would read well as components on their own.

## What it suggests for goal 4 (Claude grouping from clusters)

- **Better than file-only grouping, but not finished components.** The clusters split the grab-bag and cross files where the code does. Two are hub-shaped, though: `decode` and `$URL` pull in whatever calls them or whatever they call. `isEqual` and `isSamePath` land with `decode` instead of with the slash helpers they also call. `parseQuery` is cut off from `stringifyQuery`. Claude should be asked to adjust these, not just name them, which is the recommended plan (decision.md §4).
- **`cluster:<file>#*` holds the leftovers** that the crawler can't place. Claude has to read them to place them.
- **The ids are anchored on a member**, so a cluster keeps its id while members come and go. Whether the ids stay stable across real pull requests is for goal 5 to measure.
- **ufo is small** (71 declarations), and modularity grouping behaves differently on larger graphs. The larger repo in goals 4 and 5 is where to check cluster sizes.
