You are building one layer of a map of a TypeScript repository. The map sits above the code: a reader should understand what the software does, and trust it, without opening a source file.

The repository is https://github.com/unjs/ufo at commit f06c800d0c59f2a4a1b9ba65eb6cb61a84419be6. Below you get:

1. Facts a crawler extracted from it: every source file, the public exports with where they are declared and their TypeScript types at the boundary, the call graph between the repository's own declarations, and every test that ran, with its result and the declarations it ran.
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

**Inputs and outputs.** For each component, list what goes into it and what comes out of it, as seen by its callers: at least one input and at least one output. Each has a `name` in plain words, a `type`, and `evidence`:
- `type` is the TypeScript type that crosses the component's edge, copied from the boundary types below (a parameter's or return type, or a declared interface or type alias). Write it as the crawler gives it; don't invent a type the facts don't show;
- `evidence` cites, as `file#symbol`, only names in the boundary types or the call graph below: the function, method or type that takes or gives it.

**Connections.** A connection is one component using another. Read them off the call graph below: there is a connection from component A to component B when a declaration A owns calls one B owns. Group the call edges between the same two components by what they carry. Each connection has:
- `from` and `to`: the components' names, exactly as you named them above;
- `carries`: what passes between them, in plain words;
- `type`: the TypeScript type of what passes, from the boundary types (the callee's parameter or return types);
- `kind`: `call` for a function or method call (the other kinds, `http`, `event`, `queue` and `db`, are for code that talks over a network, events, a queue or a database);
- `evidence`: the caller's and the callee's `file#symbol`s of the call edges it stands for, only names that appear in the call graph.

If you can't cite a claim, don't make it: put it in `gaps` as an open question. This holds for inputs, outputs and connections too: cite only names in the crawler facts. Tests you didn't link to any behaviour go in `unlinkedTests` (by file and `group` or `test`).

Answer with one JSON object and nothing else, in this shape:

```json
{
  "components": [
    {
      "name": "…",
      "purpose": "…",
      "files": ["src/…"],
      "symbols": ["src/…#…"],
      "inputs": [{ "name": "…", "type": "…", "evidence": ["src/…#…"] }],
      "outputs": [{ "name": "…", "type": "…", "evidence": ["src/…#…"] }],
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
  "connections": [
    { "from": "…", "to": "…", "carries": "…", "type": "…", "kind": "call", "evidence": ["src/…#…", "src/…#…"] }
  ],
  "unassigned": [{ "file": "src/…", "why": "…" }],
  "unlinkedTests": [{ "file": "test/…", "group": "…" }],
  "gaps": ["…"]
}
```

# 1. Crawler facts

## Source files

- src/encoding.ts (177 lines)
- src/index.ts (6 lines)
- src/parse.ts (230 lines)
- src/punycode.ts (101 lines)
- src/query.ts (139 lines)
- src/url.ts (149 lines)
- src/utils.ts (776 lines)

## Public exports (name, kind, declared at)

- $URL (class) at src/url.ts:15
- HasProtocolOptions (interface) at src/utils.ts:32
- ParsedAuth (interface) at src/parse.ts:19
- ParsedHost (interface) at src/parse.ts:24
- ParsedPath (type) at src/parse.ts:17
- ParsedQuery (type) at src/query.ts:19
- ParsedURL (interface) at src/parse.ts:6
- QueryObject (type) at src/query.ts:17
- QueryValue (type) at src/query.ts:8
- cleanDoubleSlashes (function) at src/utils.ts:268
- createURL (function) at src/url.ts:146
- decode (function) at src/encoding.ts:125
- decodePath (function) at src/encoding.ts:141
- decodeQueryKey (function) at src/encoding.ts:153
- decodeQueryValue (function) at src/encoding.ts:165
- encode (function) at src/encoding.ts:31
- encodeHash (function) at src/encoding.ts:43
- encodeHost (function) at src/encoding.ts:174
- encodeParam (function) at src/encoding.ts:112
- encodePath (function) at src/encoding.ts:93
- encodeQueryItem (function) at src/query.ts:94
- encodeQueryKey (function) at src/encoding.ts:81
- encodeQueryValue (function) at src/encoding.ts:59
- filterQuery (function) at src/utils.ts:366
- getQuery (function) at src/utils.ts:394
- hasLeadingSlash (function) at src/utils.ts:220
- hasProtocol (function) at src/utils.ts:71
- hasTrailingSlash (function) at src/utils.ts:127
- isEmptyURL (function) at src/utils.ts:405
- isEqual (function) at src/utils.ts:707
- isNonEmptyURL (function) at src/utils.ts:414
- isRelative (function) at src/utils.ts:28
- isSamePath (function) at src/utils.ts:675
- isScriptProtocol (function) at src/utils.ts:106
- joinRelativeURL (function) at src/utils.ts:456
- joinURL (function) at src/utils.ts:429
- normalizeURL (function) at src/utils.ts:597
- parseAuth (function) at src/parse.ts:133
- parseFilename (function) at src/parse.ts:220
- parseHost (function) at src/parse.ts:157
- parsePath (function) at src/parse.ts:112
- parseQuery (function) at src/query.ts:47
- parseURL (function) at src/parse.ts:51
- resolveURL (function) at src/utils.ts:618
- stringifyParsedURL (function) at src/parse.ts:182
- stringifyQuery (function) at src/query.ts:132
- withBase (function) at src/utils.ts:290
- withFragment (function) at src/utils.ts:736
- withHttp (function) at src/utils.ts:526
- withHttps (function) at src/utils.ts:541
- withLeadingSlash (function) at src/utils.ts:250
- withProtocol (function) at src/utils.ts:567
- withQuery (function) at src/utils.ts:348
- withTrailingSlash (function) at src/utils.ts:191
- withoutBase (function) at src/utils.ts:318
- withoutFragment (function) at src/utils.ts:757
- withoutHost (function) at src/utils.ts:772
- withoutLeadingSlash (function) at src/utils.ts:235
- withoutProtocol (function) at src/utils.ts:553
- withoutTrailingSlash (function) at src/utils.ts:152

## Boundary types (cite as `file#symbol`: the type each export takes and gives)

- src/url.ts#$URL: class { protocol: string; host: string; auth: string; pathname: string; query: QueryObject; hash: string }
- src/url.ts#$URL.constructor: new (input: string = "") => $URL
- src/url.ts#$URL.hostname: getter string
- src/url.ts#$URL.port: getter string
- src/url.ts#$URL.username: getter string
- src/url.ts#$URL.password: getter string
- src/url.ts#$URL.hasProtocol: getter number
- src/url.ts#$URL.isAbsolute: getter number | boolean
- src/url.ts#$URL.search: getter string
- src/url.ts#$URL.searchParams: getter URLSearchParams
- src/url.ts#$URL.origin: getter string
- src/url.ts#$URL.fullpath: getter string
- src/url.ts#$URL.encodedAuth: getter string
- src/url.ts#$URL.href: getter string
- src/url.ts#$URL.append: method returning void
- src/url.ts#$URL.toJSON: method returning string
- src/url.ts#$URL.toString: method returning string
- src/utils.ts#HasProtocolOptions: interface { acceptRelative?: boolean | undefined; strict?: boolean | undefined }
- src/parse.ts#ParsedAuth: interface { username: string; password: string }
- src/parse.ts#ParsedHost: interface { hostname: string; port: string }
- src/parse.ts#ParsedPath: type = Pick<ParsedURL, "pathname" | "hash" | "search">
- src/query.ts#ParsedQuery: type = Record<string, string | string[]>
- src/parse.ts#ParsedURL: interface { protocol?: string | undefined; host?: string | undefined; auth?: string | undefined; href?: string | undefined; pathname: string; hash: string; search: string; [protocolRelative]?: boolean | undefined }
- src/query.ts#QueryObject: type = Record<string, QueryValue | QueryValue[]>
- src/query.ts#QueryValue: type = | string | number | undefined | null | boolean | Array<QueryValue> | Record<string, any>
- src/utils.ts#cleanDoubleSlashes: (input: string = "") => string
- src/url.ts#createURL: (input: string) => $URL (deprecated)
- src/encoding.ts#decode: (text: string | number = "") => string
- src/encoding.ts#decodePath: (text: string) => string
- src/encoding.ts#decodeQueryKey: (text: string) => string
- src/encoding.ts#decodeQueryValue: (text: string) => string
- src/encoding.ts#encode: (text: string | number) => string
- src/encoding.ts#encodeHash: (text: string) => string
- src/encoding.ts#encodeHost: (name: string = "") => string
- src/encoding.ts#encodeParam: (text: string | number) => string
- src/encoding.ts#encodePath: (text: string | number) => string
- src/query.ts#encodeQueryItem: (key: string, value: QueryValue | QueryValue[]) => string
- src/encoding.ts#encodeQueryKey: (text: string | number) => string
- src/encoding.ts#encodeQueryValue: (input: QueryValue) => string
- src/utils.ts#filterQuery: (input: string, predicate: (key: string, value: string | string[]) => boolean) => string
- src/utils.ts#getQuery: <T extends ParsedQuery = ParsedQuery>(input: string) => T
- src/utils.ts#hasLeadingSlash: (input: string = "") => boolean
- src/utils.ts#hasProtocol: (inputString: string, opts?: HasProtocolOptions | undefined) => boolean
- src/utils.ts#hasProtocol: (inputString: string, acceptRelative: boolean) => boolean (deprecated)
- src/utils.ts#hasTrailingSlash: (input: string = "", respectQueryAndFragment?: boolean | undefined) => boolean
- src/utils.ts#isEmptyURL: (url: string) => boolean
- src/utils.ts#isEqual: (a: string, b: string, options: CompareURLOptions = {}) => boolean
- src/utils.ts#isNonEmptyURL: (url: string) => boolean | ""
- src/utils.ts#isRelative: (inputString: string) => boolean
- src/utils.ts#isSamePath: (p1: string, p2: string) => boolean
- src/utils.ts#isScriptProtocol: (protocol?: string | undefined) => boolean
- src/utils.ts#joinRelativeURL: (..._input: string[]) => string
- src/utils.ts#joinURL: (base: string, ...input: string[]) => string
- src/utils.ts#normalizeURL: (input: string) => string
- src/parse.ts#parseAuth: (input: string = "") => ParsedAuth
- src/parse.ts#parseFilename: (input: string = "", opts?: { strict?: boolean; } | undefined) => string | undefined
- src/parse.ts#parseHost: (input: string = "") => ParsedHost
- src/parse.ts#parsePath: (input: string = "") => ParsedPath
- src/query.ts#parseQuery: <T extends ParsedQuery = ParsedQuery>(parametersString: string = "") => T
- src/parse.ts#parseURL: (input: string = "", defaultProto?: string | undefined) => ParsedURL
- src/utils.ts#resolveURL: (base: string = "", ...inputs: string[]) => string
- src/parse.ts#stringifyParsedURL: (parsed: Partial<ParsedURL>) => string
- src/query.ts#stringifyQuery: (query: QueryObject) => string
- src/utils.ts#withBase: (input: string, base: string) => string
- src/utils.ts#withFragment: (input: string, hash: string) => string
- src/utils.ts#withHttp: (input: string) => string
- src/utils.ts#withHttps: (input: string) => string
- src/utils.ts#withLeadingSlash: (input: string = "") => string
- src/utils.ts#withProtocol: (input: string, protocol: string) => string
- src/utils.ts#withQuery: (input: string, query: QueryObject) => string
- src/utils.ts#withTrailingSlash: (input: string = "", respectQueryAndFragment?: boolean | undefined) => string
- src/utils.ts#withoutBase: (input: string, base: string) => string
- src/utils.ts#withoutFragment: (input: string) => string
- src/utils.ts#withoutHost: (input: string) => string
- src/utils.ts#withoutLeadingSlash: (input: string = "") => string
- src/utils.ts#withoutProtocol: (input: string) => string
- src/utils.ts#withoutTrailingSlash: (input: string = "", respectQueryAndFragment?: boolean | undefined) => string

## Call graph between the repository's own declarations (from → to, at)

- src/encoding.ts#decodePath → src/encoding.ts#decode at src/encoding.ts:142
- src/encoding.ts#decodeQueryKey → src/encoding.ts#decode at src/encoding.ts:154
- src/encoding.ts#decodeQueryValue → src/encoding.ts#decode at src/encoding.ts:166
- src/encoding.ts#encodeHash → src/encoding.ts#encode at src/encoding.ts:44
- src/encoding.ts#encodeHost → src/punycode.ts#toASCII at src/encoding.ts:175
- src/encoding.ts#encodeParam → src/encoding.ts#encodePath at src/encoding.ts:113
- src/encoding.ts#encodePath → src/encoding.ts#encode at src/encoding.ts:94
- src/encoding.ts#encodeQueryKey → src/encoding.ts#encodeQueryValue at src/encoding.ts:82
- src/encoding.ts#encodeQueryValue → src/encoding.ts#encode at src/encoding.ts:61
- src/parse.ts#parseAuth → src/encoding.ts#decode at src/parse.ts:136
- src/parse.ts#parseAuth → src/encoding.ts#decode at src/parse.ts:137
- src/parse.ts#parseFilename → src/parse.ts#parseURL at src/parse.ts:224
- src/parse.ts#parseHost → src/encoding.ts#decode at src/parse.ts:160
- src/parse.ts#parseURL → src/parse.ts#parsePath at src/parse.ts:69
- src/parse.ts#parseURL → src/parse.ts#parsePath at src/parse.ts:84
- src/parse.ts#parseURL → src/parse.ts#parseURL at src/parse.ts:69
- src/parse.ts#parseURL → src/utils.ts#hasProtocol at src/parse.ts:68
- src/punycode.ts#toASCII → src/punycode.ts#c at src/punycode.ts:89
- src/punycode.ts#toASCII → src/punycode.ts#c at src/punycode.ts:91
- src/punycode.ts#toASCII → src/punycode.ts#e at src/punycode.ts:76
- src/punycode.ts#toASCII → src/punycode.ts#e at src/punycode.ts:89
- src/punycode.ts#toASCII → src/punycode.ts#r at src/punycode.ts:66
- src/punycode.ts#toASCII → src/punycode.ts#r at src/punycode.ts:89
- src/punycode.ts#toASCII → src/punycode.ts#r at src/punycode.ts:91
- src/punycode.ts#toASCII → src/punycode.ts#s at src/punycode.ts:76
- src/punycode.ts#toASCII → src/punycode.ts#s at src/punycode.ts:80
- src/punycode.ts#toASCII → src/punycode.ts#t<Parameter:31> at src/punycode.ts:35
- src/punycode.ts#toASCII → src/punycode.ts#u at src/punycode.ts:91
- src/punycode.ts#u → src/punycode.ts#e at src/punycode.ts:21
- src/punycode.ts#u → src/punycode.ts#e at src/punycode.ts:21
- src/punycode.ts#u → src/punycode.ts#e at src/punycode.ts:22
- src/punycode.ts#u → src/punycode.ts#e at src/punycode.ts:24
- src/query.ts#encodeQueryItem → src/encoding.ts#encodeQueryKey at src/query.ts:102
- src/query.ts#encodeQueryItem → src/encoding.ts#encodeQueryKey at src/query.ts:109
- src/query.ts#encodeQueryItem → src/encoding.ts#encodeQueryKey at src/query.ts:114
- src/query.ts#encodeQueryItem → src/encoding.ts#encodeQueryValue at src/query.ts:109
- src/query.ts#encodeQueryItem → src/encoding.ts#encodeQueryValue at src/query.ts:114
- src/query.ts#parseQuery → src/encoding.ts#decodeQueryKey at src/query.ts:61
- src/query.ts#parseQuery → src/encoding.ts#decodeQueryValue at src/query.ts:65
- src/query.ts#stringifyQuery → src/query.ts#encodeQueryItem at src/query.ts:135
- src/url.ts#$URL.append → src/url.ts#$URL.hasProtocol at src/url.ts:118
- src/url.ts#$URL.append → src/utils.ts#withTrailingSlash at src/url.ts:126
- src/url.ts#$URL.append → src/utils.ts#withoutLeadingSlash at src/url.ts:126
- src/url.ts#$URL.constructor → src/encoding.ts#decode at src/url.ts:32
- src/url.ts#$URL.constructor → src/encoding.ts#decode at src/url.ts:33
- src/url.ts#$URL.constructor → src/encoding.ts#decode at src/url.ts:34
- src/url.ts#$URL.constructor → src/encoding.ts#decode at src/url.ts:37
- src/url.ts#$URL.constructor → src/encoding.ts#decodePath at src/url.ts:35
- src/url.ts#$URL.constructor → src/parse.ts#parseURL at src/url.ts:30
- src/url.ts#$URL.constructor → src/query.ts#parseQuery at src/url.ts:36
- src/url.ts#$URL.encodedAuth → src/parse.ts#parseAuth at src/url.ts:99
- src/url.ts#$URL.fullpath → src/encoding.ts#encodeHash at src/url.ts:92
- src/url.ts#$URL.fullpath → src/encoding.ts#encodePath at src/url.ts:92
- src/url.ts#$URL.fullpath → src/url.ts#$URL.search at src/url.ts:92
- src/url.ts#$URL.hostname → src/parse.ts#parseHost at src/url.ts:41
- src/url.ts#$URL.href → src/encoding.ts#encodeHost at src/url.ts:111
- src/url.ts#$URL.href → src/url.ts#$URL.encodedAuth at src/url.ts:107
- src/url.ts#$URL.href → src/url.ts#$URL.fullpath at src/url.ts:113
- src/url.ts#$URL.href → src/url.ts#$URL.fullpath at src/url.ts:114
- src/url.ts#$URL.href → src/url.ts#$URL.hasProtocol at src/url.ts:112
- src/url.ts#$URL.href → src/url.ts#$URL.isAbsolute at src/url.ts:112
- src/url.ts#$URL.isAbsolute → src/url.ts#$URL.hasProtocol at src/url.ts:61
- src/url.ts#$URL.origin → src/encoding.ts#encodeHost at src/url.ts:88
- src/url.ts#$URL.password → src/parse.ts#parseAuth at src/url.ts:53
- src/url.ts#$URL.port → src/parse.ts#parseHost at src/url.ts:45
- src/url.ts#$URL.search → src/query.ts#stringifyQuery at src/url.ts:65
- src/url.ts#$URL.toJSON → src/url.ts#$URL.href at src/url.ts:135
- src/url.ts#$URL.toString → src/url.ts#$URL.href at src/url.ts:139
- src/url.ts#$URL.username → src/parse.ts#parseAuth at src/url.ts:49
- src/url.ts#createURL → src/url.ts#$URL.constructor at src/url.ts:147
- src/utils.ts#filterQuery → src/parse.ts#parseURL at src/utils.ts:374
- src/utils.ts#filterQuery → src/parse.ts#stringifyParsedURL at src/utils.ts:380
- src/utils.ts#filterQuery → src/query.ts#parseQuery at src/utils.ts:375
- src/utils.ts#filterQuery → src/query.ts#stringifyQuery at src/utils.ts:379
- src/utils.ts#filterQuery → src/utils.ts#predicate<Parameter:368> at src/utils.ts:377
- src/utils.ts#getQuery → src/parse.ts#parseURL at src/utils.ts:397
- src/utils.ts#getQuery → src/query.ts#parseQuery at src/utils.ts:397
- src/utils.ts#isEqual → src/encoding.ts#decode at src/utils.ts:717
- src/utils.ts#isEqual → src/encoding.ts#decode at src/utils.ts:718
- src/utils.ts#isEqual → src/utils.ts#withLeadingSlash at src/utils.ts:713
- src/utils.ts#isEqual → src/utils.ts#withLeadingSlash at src/utils.ts:714
- src/utils.ts#isEqual → src/utils.ts#withTrailingSlash at src/utils.ts:709
- src/utils.ts#isEqual → src/utils.ts#withTrailingSlash at src/utils.ts:710
- src/utils.ts#isSamePath → src/encoding.ts#decode at src/utils.ts:676
- src/utils.ts#isSamePath → src/encoding.ts#decode at src/utils.ts:676
- src/utils.ts#isSamePath → src/utils.ts#withoutTrailingSlash at src/utils.ts:676
- src/utils.ts#isSamePath → src/utils.ts#withoutTrailingSlash at src/utils.ts:676
- src/utils.ts#joinRelativeURL → src/utils.ts#hasProtocol at src/utils.ts:475
- src/utils.ts#joinURL → src/utils.ts#isNonEmptyURL at src/utils.ts:432
- src/utils.ts#joinURL → src/utils.ts#withTrailingSlash at src/utils.ts:436
- src/utils.ts#normalizeURL → src/encoding.ts#decode at src/utils.ts:600
- src/utils.ts#normalizeURL → src/encoding.ts#decode at src/utils.ts:601
- src/utils.ts#normalizeURL → src/encoding.ts#decodePath at src/utils.ts:599
- src/utils.ts#normalizeURL → src/encoding.ts#encodeHash at src/utils.ts:600
- src/utils.ts#normalizeURL → src/encoding.ts#encodeHost at src/utils.ts:601
- src/utils.ts#normalizeURL → src/encoding.ts#encodePath at src/utils.ts:599
- src/utils.ts#normalizeURL → src/parse.ts#parseURL at src/utils.ts:598
- src/utils.ts#normalizeURL → src/parse.ts#stringifyParsedURL at src/utils.ts:603
- src/utils.ts#normalizeURL → src/query.ts#parseQuery at src/utils.ts:602
- src/utils.ts#normalizeURL → src/query.ts#stringifyQuery at src/utils.ts:602
- src/utils.ts#resolveURL → src/parse.ts#parseURL at src/utils.ts:631
- src/utils.ts#resolveURL → src/parse.ts#parseURL at src/utils.ts:634
- src/utils.ts#resolveURL → src/parse.ts#stringifyParsedURL at src/utils.ts:662
- src/utils.ts#resolveURL → src/query.ts#parseQuery at src/utils.ts:652
- src/utils.ts#resolveURL → src/query.ts#parseQuery at src/utils.ts:653
- src/utils.ts#resolveURL → src/query.ts#stringifyQuery at src/utils.ts:651
- src/utils.ts#resolveURL → src/utils.ts#isNonEmptyURL at src/utils.ts:625
- src/utils.ts#resolveURL → src/utils.ts#withTrailingSlash at src/utils.ts:639
- src/utils.ts#resolveURL → src/utils.ts#withoutLeadingSlash at src/utils.ts:640
- src/utils.ts#withBase → src/utils.ts#hasProtocol at src/utils.ts:291
- src/utils.ts#withBase → src/utils.ts#isEmptyURL at src/utils.ts:291
- src/utils.ts#withBase → src/utils.ts#joinURL at src/utils.ts:302
- src/utils.ts#withBase → src/utils.ts#withoutTrailingSlash at src/utils.ts:294
- src/utils.ts#withFragment → src/encoding.ts#encodeHash at src/utils.ts:741
- src/utils.ts#withFragment → src/parse.ts#parseURL at src/utils.ts:740
- src/utils.ts#withFragment → src/parse.ts#stringifyParsedURL at src/utils.ts:742
- src/utils.ts#withHttp → src/utils.ts#withProtocol at src/utils.ts:527
- src/utils.ts#withHttps → src/utils.ts#withProtocol at src/utils.ts:542
- src/utils.ts#withLeadingSlash → src/utils.ts#hasLeadingSlash at src/utils.ts:251
- src/utils.ts#withQuery → src/parse.ts#parseURL at src/utils.ts:349
- src/utils.ts#withQuery → src/parse.ts#stringifyParsedURL at src/utils.ts:352
- src/utils.ts#withQuery → src/query.ts#parseQuery at src/utils.ts:350
- src/utils.ts#withQuery → src/query.ts#stringifyQuery at src/utils.ts:351
- src/utils.ts#withTrailingSlash → src/utils.ts#hasTrailingSlash at src/utils.ts:198
- src/utils.ts#withoutBase → src/utils.ts#isEmptyURL at src/utils.ts:319
- src/utils.ts#withoutBase → src/utils.ts#withoutTrailingSlash at src/utils.ts:322
- src/utils.ts#withoutFragment → src/parse.ts#parseURL at src/utils.ts:758
- src/utils.ts#withoutFragment → src/parse.ts#stringifyParsedURL at src/utils.ts:758
- src/utils.ts#withoutHost → src/parse.ts#parseURL at src/utils.ts:773
- src/utils.ts#withoutLeadingSlash → src/utils.ts#hasLeadingSlash at src/utils.ts:236
- src/utils.ts#withoutProtocol → src/utils.ts#withProtocol at src/utils.ts:554
- src/utils.ts#withoutTrailingSlash → src/utils.ts#hasTrailingSlash at src/utils.ts:157
- src/utils.ts#withoutTrailingSlash → src/utils.ts#hasTrailingSlash at src/utils.ts:159

## Tests that ran: [result] full name — declarations it ran

### test/base.test.ts

- [passed] withBase › "/" + "/" — src/utils.ts#isEmptyURL, src/utils.ts#withBase
- [passed] withBase › "/foo" + "" — src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#isNonEmptyURL, src/utils.ts#joinURL, src/utils.ts#withBase, src/utils.ts#withoutTrailingSlash
- [passed] withBase › "/foo/" + "/" — src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#isNonEmptyURL, src/utils.ts#joinURL, src/utils.ts#withBase, src/utils.ts#withoutTrailingSlash
- [passed] withBase › "/foo" + "/bar" — src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#isNonEmptyURL, src/utils.ts#joinURL, src/utils.ts#withBase, src/utils.ts#withTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withBase › "/base/" + "/base" — src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withBase, src/utils.ts#withoutTrailingSlash
- [passed] withBase › "/base" + "/base/" — src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withBase, src/utils.ts#withoutTrailingSlash
- [passed] withBase › "/base" + "/base/a" — src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withBase, src/utils.ts#withoutTrailingSlash
- [passed] withBase › "/base/" + "/base/a" — src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withBase, src/utils.ts#withoutTrailingSlash
- [passed] withBase › "/base/" + "https://test.com" — src/utils.ts#hasProtocol, src/utils.ts#isEmptyURL, src/utils.ts#withBase
- [passed] withBase › "/" + "https://test.com" — src/utils.ts#isEmptyURL, src/utils.ts#withBase
- [passed] withBase › "/admin/" + "/admin-dashboard" — src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#isNonEmptyURL, src/utils.ts#joinURL, src/utils.ts#withBase, src/utils.ts#withTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withBase › "/admin/" + "/admin/admin-dashboard" — src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withBase, src/utils.ts#withoutTrailingSlash
- [passed] withBase › "/admin" + "/admin-dashboard" — src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#isNonEmptyURL, src/utils.ts#joinURL, src/utils.ts#withBase, src/utils.ts#withTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withBase › "/admin/" + "/admin/dashboard" — src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withBase, src/utils.ts#withoutTrailingSlash
- [passed] withoutBase › "/"-"/" — src/utils.ts#isEmptyURL, src/utils.ts#withoutBase
- [passed] withoutBase › "/"-"/foo" — src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withoutBase, src/utils.ts#withoutTrailingSlash
- [passed] withoutBase › "/"-"/foo/" — src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withoutBase, src/utils.ts#withoutTrailingSlash
- [passed] withoutBase › "/bar"-"/foo" — src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withoutBase, src/utils.ts#withoutTrailingSlash
- [passed] withoutBase › "/base"-"/base/" — src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withoutBase, src/utils.ts#withoutTrailingSlash
- [passed] withoutBase › "/base/"-"/base" — src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withoutBase, src/utils.ts#withoutTrailingSlash
- [passed] withoutBase › "/base/a"-"/base" — src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withoutBase, src/utils.ts#withoutTrailingSlash
- [passed] withoutBase › "/base/a"-"/base/" — src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withoutBase, src/utils.ts#withoutTrailingSlash
- [passed] withoutBase › "/base/a"-"/base/a/" — src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withoutBase, src/utils.ts#withoutTrailingSlash
- [passed] withoutBase › "/test/"-"/" — src/utils.ts#isEmptyURL, src/utils.ts#withoutBase
- [passed] withoutBase › "/?test"-"/" — src/utils.ts#isEmptyURL, src/utils.ts#withoutBase
- [passed] withoutBase › "/api?test"-"/api" — src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withoutBase, src/utils.ts#withoutTrailingSlash
- [passed] withoutBase › "https://test.com"-"/base/" — src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withoutBase, src/utils.ts#withoutTrailingSlash
- [passed] withoutBase › "https://test.com"-"/" — src/utils.ts#isEmptyURL, src/utils.ts#withoutBase
- [passed] withoutBase › "/admin-dashboard"-"/admin/" — src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withoutBase, src/utils.ts#withoutTrailingSlash
- [passed] withoutBase › "/admin/admin-dashboard"-"/admin/" — src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withoutBase, src/utils.ts#withoutTrailingSlash
- [passed] withoutBase › "/admin-dashboard"-"/admin" — src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withoutBase, src/utils.ts#withoutTrailingSlash
- [passed] withoutBase › "/admin/dashboard"-"/admin/" — src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withoutBase, src/utils.ts#withoutTrailingSlash
- [passed] withoutBase › "/legacy//evil.com"-"/legacy" — src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withoutBase, src/utils.ts#withoutTrailingSlash
- [passed] withoutBase › "/legacy//evil.com"-"/legacy/" — src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withoutBase, src/utils.ts#withoutTrailingSlash
- [passed] withoutBase › "/legacy///evil.com"-"/legacy" — src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withoutBase, src/utils.ts#withoutTrailingSlash
- [passed] withoutBase › "/legacy//"-"/legacy" — src/utils.ts#hasTrailingSlash, src/utils.ts#isEmptyURL, src/utils.ts#withoutBase, src/utils.ts#withoutTrailingSlash

### test/double-slash.test.ts

- [passed] cleanDoubleSlashes › //foo//bar// — src/utils.ts#cleanDoubleSlashes
- [passed] cleanDoubleSlashes › http://foo.com// — src/utils.ts#cleanDoubleSlashes
- [passed] cleanDoubleSlashes › http://foo.com/bar//foo/ — src/utils.ts#cleanDoubleSlashes
- [passed] cleanDoubleSlashes › http://example.com/analyze//http://localhost:3000// — src/utils.ts#cleanDoubleSlashes
- [passed] cleanDoubleSlashes › no input — src/utils.ts#cleanDoubleSlashes

### test/encoding.test.ts

- [passed] encode › https://www.example.com/path/to/file.html — src/encoding.ts#encode
- [passed] encode › https://www.example.com/path/to/file.html?foo=bar — src/encoding.ts#encode
- [passed] encode › https://www.example.com/path/to/file.html?foo=bar&baz=qux — src/encoding.ts#encode
- [passed] encode › https://www.example.com/path/to/file.html#section1 — src/encoding.ts#encode
- [passed] encode › https://www.example.com/path/to/file.html#section1&section2 — src/encoding.ts#encode
- [passed] encode › https://www.example.com/My Path/File.html — src/encoding.ts#encode
- [passed] encode › https://www.example.com/file.html?foo=bar|baz — src/encoding.ts#encode
- [passed] encode › https://www.example.com/file.html#section1|section2 — src/encoding.ts#encode
- [passed] encode › https://www.example.com/file.html?foo=bar&baz=qux|quux — src/encoding.ts#encode
- [passed] encode › https://www.example.com/file.html#section1&section2|section3 — src/encoding.ts#encode
- [passed] encodeHash ›  — src/encoding.ts#encode, src/encoding.ts#encodeHash
- [passed] encodeHash › hello — src/encoding.ts#encode, src/encoding.ts#encodeHash
- [passed] encodeHash › {}^ — src/encoding.ts#encode, src/encoding.ts#encodeHash
- [passed] encodeHash › !@#$%&*()-_=+[]{};:'",.<>/?`~ — src/encoding.ts#encode, src/encoding.ts#encodeHash
- [passed] encodeHash › +=& — src/encoding.ts#encode, src/encoding.ts#encodeHash
- [passed] encodeHash › abc{def}ghi^jkl — src/encoding.ts#encode, src/encoding.ts#encodeHash
- [passed] encodeQueryValue › hello world — src/encoding.ts#encode, src/encoding.ts#encodeQueryValue
- [passed] encodeQueryValue › hello+world — src/encoding.ts#encode, src/encoding.ts#encodeQueryValue
- [passed] encodeQueryValue › key=value — src/encoding.ts#encode, src/encoding.ts#encodeQueryValue
- [passed] encodeQueryValue › true — src/encoding.ts#encode, src/encoding.ts#encodeQueryValue
- [passed] encodeQueryValue › 42 — src/encoding.ts#encode, src/encoding.ts#encodeQueryValue
- [passed] encodeQueryValue › a=1&b=2 — src/encoding.ts#encode, src/encoding.ts#encodeQueryValue
- [passed] encodeQueryValue › apple,banana,cherry — src/encoding.ts#encode, src/encoding.ts#encodeQueryValue
- [passed] encodeQueryValue › !@#$%^&*()_+{}[]|\:;<>,./? — src/encoding.ts#encode, src/encoding.ts#encodeQueryValue
- [passed] encodeQueryKey › key — src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue
- [passed] encodeQueryKey › key=value — src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue
- [passed] encodeQueryKey › 123 — src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue
- [passed] encodeQueryKey › =value — src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue
- [passed] encodePath › path/to/resource — src/encoding.ts#encode, src/encoding.ts#encodePath
- [passed] encodePath › /path/to/resource — src/encoding.ts#encode, src/encoding.ts#encodePath
- [passed] encodePath › path?query=value — src/encoding.ts#encode, src/encoding.ts#encodePath
- [passed] encodePath › path#hash — src/encoding.ts#encode, src/encoding.ts#encodePath
- [passed] encodePath › path&param=value — src/encoding.ts#encode, src/encoding.ts#encodePath
- [passed] encodePath › path+to+resource — src/encoding.ts#encode, src/encoding.ts#encodePath
- [passed] encodePath › path/to/resource/ — src/encoding.ts#encode, src/encoding.ts#encodePath
- [passed] encodePath › path/to/re source — src/encoding.ts#encode, src/encoding.ts#encodePath
- [passed] encodePath › p@th — src/encoding.ts#encode, src/encoding.ts#encodePath
- [passed] encodePath › path/to/resource/file.txt — src/encoding.ts#encode, src/encoding.ts#encodePath
- [passed] encodeParam › hello world — src/encoding.ts#encode, src/encoding.ts#encodeParam, src/encoding.ts#encodePath
- [passed] encodeParam › a/b — src/encoding.ts#encode, src/encoding.ts#encodeParam, src/encoding.ts#encodePath
- [passed] encodeParam › 1+2=3 — src/encoding.ts#encode, src/encoding.ts#encodeParam, src/encoding.ts#encodePath
- [passed] encodeParam › áéíóú — src/encoding.ts#encode, src/encoding.ts#encodeParam, src/encoding.ts#encodePath
- [passed] encodeParam › !@#$%^&*()_-+=[]{}\|;:'",.<>/? — src/encoding.ts#encode, src/encoding.ts#encodeParam, src/encoding.ts#encodePath
- [passed] encodeParam › 123 — src/encoding.ts#encode, src/encoding.ts#encodeParam, src/encoding.ts#encodePath
- [passed] encodeParam › true — src/encoding.ts#encode, src/encoding.ts#encodeParam, src/encoding.ts#encodePath
- [passed] decode › %7B%7D%5E — src/encoding.ts#decode
- [passed] decode › %2B%3D%26 — src/encoding.ts#decode
- [passed] decode › !%40%23%24%25%26%2A%28%29-_%3D%2B%5B%5D%7B%7D%3B%3A%27%22%2C.%3C%3E%2F%3F%60%7C%5C%22 — src/encoding.ts#decode
- [passed] decode › hello%20world — src/encoding.ts#decode
- [passed] decode › %3Fkey%3Dvalue%26anotherKey%3DanotherValue — src/encoding.ts#decode
- [passed] decode › http%3A%2F%2Fexample.com%2Fpage%3Fid%3D123%23details — src/encoding.ts#decode
- [passed] decode › foo%2Bbar%2Bbaz — src/encoding.ts#decode
- [passed] decodeQueryKey › key — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey
- [passed] decodeQueryKey › key%3Dvalue — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey
- [passed] decodeQueryKey › 123 — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey
- [passed] decodeQueryKey › %3Dvalue — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey
- [passed] decodeQueryKey › key+with+space — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey
- [passed] decodeQueryKey › key%2bwith%2bplus — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey

### test/is-same.test.ts

- [passed] isSamePath › /foo == /foo — src/encoding.ts#decode, src/utils.ts#hasTrailingSlash, src/utils.ts#isSamePath, src/utils.ts#withoutTrailingSlash
- [passed] isSamePath › /foo == /foo/ — src/encoding.ts#decode, src/utils.ts#hasTrailingSlash, src/utils.ts#isSamePath, src/utils.ts#withoutTrailingSlash
- [passed] isSamePath › / ==  — src/encoding.ts#decode, src/utils.ts#hasTrailingSlash, src/utils.ts#isSamePath, src/utils.ts#withoutTrailingSlash
- [passed] isSamePath › /%D1%82%D0%B5%D1%81%D1%82 == /тест — src/encoding.ts#decode, src/utils.ts#hasTrailingSlash, src/utils.ts#isSamePath, src/utils.ts#withoutTrailingSlash
- [passed] isSamePath › /foo != /bar — src/encoding.ts#decode, src/utils.ts#hasTrailingSlash, src/utils.ts#isSamePath, src/utils.ts#withoutTrailingSlash

### test/join.test.ts

- [passed] joinURL › joinURL() === "" — src/utils.ts#joinURL
- [passed] joinURL › joinURL("/") === "/" — src/utils.ts#joinURL
- [passed] joinURL › joinURL(, "./") === "./" — src/utils.ts#isNonEmptyURL, src/utils.ts#joinURL
- [passed] joinURL › joinURL("./", "a") === "./a" — src/utils.ts#isNonEmptyURL, src/utils.ts#joinURL, src/utils.ts#withTrailingSlash
- [passed] joinURL › joinURL("./a", "./b") === "./a/b" — src/utils.ts#isNonEmptyURL, src/utils.ts#joinURL, src/utils.ts#withTrailingSlash
- [passed] joinURL › joinURL("/a") === "/a" — src/utils.ts#joinURL
- [passed] joinURL › joinURL("a", "b") === "a/b" — src/utils.ts#isNonEmptyURL, src/utils.ts#joinURL, src/utils.ts#withTrailingSlash
- [passed] joinURL › joinURL("/", "/b") === "/b" — src/utils.ts#isNonEmptyURL, src/utils.ts#joinURL, src/utils.ts#withTrailingSlash
- [passed] joinURL › joinURL("a", "b/", "c") === "a/b/c" — src/utils.ts#isNonEmptyURL, src/utils.ts#joinURL, src/utils.ts#withTrailingSlash
- [passed] joinURL › joinURL("a", "b/", "/c") === "a/b/c" — src/utils.ts#isNonEmptyURL, src/utils.ts#joinURL, src/utils.ts#withTrailingSlash
- [passed] joinURL › joinURL("/", "./") === "/" — src/utils.ts#isNonEmptyURL, src/utils.ts#joinURL, src/utils.ts#withTrailingSlash
- [passed] joinURL › joinURL("/", "./foo") === "/foo" — src/utils.ts#isNonEmptyURL, src/utils.ts#joinURL, src/utils.ts#withTrailingSlash
- [passed] joinURL › joinURL("/", "./foo/") === "/foo/" — src/utils.ts#isNonEmptyURL, src/utils.ts#joinURL, src/utils.ts#withTrailingSlash
- [passed] joinURL › joinURL("/", "./foo", "bar") === "/foo/bar" — src/utils.ts#isNonEmptyURL, src/utils.ts#joinURL, src/utils.ts#withTrailingSlash
- [passed] joinURL › joinURL("https://google.com/", "./foo", "/bar") === "https://google.com/foo/bar" — src/utils.ts#isNonEmptyURL, src/utils.ts#joinURL, src/utils.ts#withTrailingSlash
- [passed] joinURL › joinURL("//google.com/", "./foo", "/bar") === "//google.com/foo/bar" — src/utils.ts#isNonEmptyURL, src/utils.ts#joinURL, src/utils.ts#withTrailingSlash
- [passed] joinRelativeURL › joinRelativeURL() === "" — src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("/") === "/" — src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL(, "./") === "./" — src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("./", "a") === "./a" — src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("./a", "./b") === "./a/b" — src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("/a") === "/a" — src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("a", "b") === "a/b" — src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("/", "/b") === "/b" — src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("a", "b/", "c") === "a/b/c" — src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("a", "b/", "/c") === "a/b/c" — src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("/", "./") === "/" — src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("/", "./foo") === "/foo" — src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("/", "./foo/") === "/foo/" — src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("/", "./foo", "bar") === "/foo/bar" — src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("https://google.com/", "./foo", "/bar") === "https://google.com/foo/bar" — src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("//google.com/", "./foo", "/bar") === "//google.com/foo/bar" — src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("/a", "../b") === "/b" — src/utils.ts#hasProtocol, src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("/a/b/c", "../../d") === "/a/d" — src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("/a", "../../d") === "/d" — src/utils.ts#hasProtocol, src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("/a", ".././../d") === "/d" — src/utils.ts#hasProtocol, src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("/a", "../../../d") === "../d" — src/utils.ts#hasProtocol, src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("/a/b", "../../../d") === "/d" — src/utils.ts#hasProtocol, src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("../a", "../b") === "b" — src/utils.ts#hasProtocol, src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("../a", "./../b") === "b" — src/utils.ts#hasProtocol, src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("../a", "./../../b") === "../b" — src/utils.ts#hasProtocol, src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("../a", "../../../b") === "../../b" — src/utils.ts#hasProtocol, src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("../a", "../../../../b") === "../../../b" — src/utils.ts#hasProtocol, src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("../a/", "../b") === "b" — src/utils.ts#hasProtocol, src/utils.ts#joinRelativeURL
- [passed] joinRelativeURL › joinRelativeURL("https://google.com/", "../foo") === "https://google.com/foo" — src/utils.ts#hasProtocol, src/utils.ts#joinRelativeURL

### test/normalize.test.ts

- [passed] normalizeURL › http://foo.com — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › http://foo.com/bar — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › proto://path/to — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › /bar — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › bar — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › ./ — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › . — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL ›  — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › ./foo — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › .#hash — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › .?foo=123 — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › ./?foo=123#hash — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › /test?query=123#hash — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › test?query=123#hash — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › /%c — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › /% — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › /test%2Bfile.txt — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › http://foo.com/test?query=123#hash — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › http://localhost:3000 — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › http://my_email%40gmail.com:password@www.my_site.com — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › /test?query=123,123#hash, test — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › http://test.com/%C3%B6?foo=تست — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › /http:/ — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › http://[2001:db8:85a3:8d3:1319:8a2e:370:7348]/ — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › http://localhost/?redirect=http:%2F%2Fgoogle.com?q=test — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › http://localhost/?email=some+v1@email.com — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › http://localhost/?email=some%2Bv1%40email.com — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › http://localhost/abc/deg%2F%2Ftest?email=some+v1@email.com — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › http://localhost/abc/deg%2f%3f%26?email=some+v1@email.com&foo=bar — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › http://example.com/foo\bar — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL ›  http://google.com — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#normalizeURL
- [passed] normalizeURL › http://foo.com/blah_blah — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://foo.com/blah_blah/ — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://foo.com/blah_blah_(wikipedia) — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://foo.com/blah_blah_(wikipedia)_(again) — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://www.example.com/wpstyle/?p=364 — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › https://www.example.com/foo/?bar=baz&inga=42&quux — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://✪df.ws/123 — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#c, src/punycode.ts#toASCII, src/punycode.ts#u, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://userid:password@example.com:8080 — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://userid:password@example.com:8080/ — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://userid@example.com — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://userid@example.com/ — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://userid@example.com:8080 — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://userid@example.com:8080/ — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://userid:password@example.com — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://userid:password@example.com/ — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://142.42.1.1/ — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://142.42.1.1:8080/ — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://➡.ws/䨹 — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#c, src/punycode.ts#toASCII, src/punycode.ts#u, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://⌘.ws — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#c, src/punycode.ts#toASCII, src/punycode.ts#u, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://⌘.ws/ — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#c, src/punycode.ts#toASCII, src/punycode.ts#u, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://foo.com/blah_(wikipedia)#cite-1 — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://foo.com/blah_(wikipedia)_blah#cite-1 — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://foo.com/unicode_(✪)_in_parens — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://foo.com/(something)?after=parens — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://☺.damowmow.com/ — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#c, src/punycode.ts#toASCII, src/punycode.ts#u, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://code.google.com/events/#&product=browser — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://j.mp — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › ftp://foo.bar/baz — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://مثال.إختبار — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#c, src/punycode.ts#toASCII, src/punycode.ts#u, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://例子.测试 — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#c, src/punycode.ts#toASCII, src/punycode.ts#u, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://उदाहरण.परीक्षा — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#c, src/punycode.ts#toASCII, src/punycode.ts#u, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://1337.net — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://a.b-c.de — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash
- [passed] normalizeURL › http://223.255.255.254 — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/punycode.ts#toASCII, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#hasTrailingSlash, src/utils.ts#normalizeURL, src/utils.ts#withoutTrailingSlash

### test/parse.test.ts

- [passed] parseURL › //test — src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseURL › https://test.com — src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseURL › http://test.com?foo=bar — src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseURL › /test — src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseURL › file:///home/user — src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseURL › file:///C:/home/user — src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseURL › https://test.com/t:est — src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseURL › https://host.name\@foo.bar/meme3.php?url=http://0.0.0.0/2.svg — src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseURL › javascript:alert('hello') — src/parse.ts#parseURL
- [passed] parseURL ›  javascrIpt:alert('hello') — src/parse.ts#parseURL
- [passed] parseURL › https://domain.test:3000#owo — src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseURL › Https://domain.test:3000#owo — src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseURL › data:image/png;base64,aaa//bbbbbb/ccc — src/parse.ts#parseURL
- [passed] parseURL › blob:https://video_url — src/parse.ts#parseURL
- [passed] parseURL ›  https://invalid.com — src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseURL ›  javascript:alert('hello') — src/parse.ts#parseURL
- [passed] parseHost › localhost:3000 — src/encoding.ts#decode, src/parse.ts#parseHost
- [passed] parseHost › google.com — src/encoding.ts#decode, src/parse.ts#parseHost
- [passed] parseFilename › works — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › /path/to/filename.ext,false — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › /path/to/.hidden-file,false — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › /path/to/dir/,false — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › .,false — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › /,false — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › ,false — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › http://example.com/path/to/filename.ext,false — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › http://example.com/path/to/filename.ext?query=true,false — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › http://example.com/path/to/filename.ext#hash,false — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › http://example.com/path/to/filename.ext?query=true#hash,false — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › http://example.com/path/to/filename.ext/?query=true#hash,false — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › http://example.com/path/to/dir/,false — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › http://example.com/path/to/dir/?query=true#hash,false — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › http://example.com/path/to/dir/#hash,false — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › http://example.com,false — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › ftp://example.com/path/to/filename.ext,false — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › file:///path/to/filename.ext,false — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › /path/to/filename.ext,true — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › /path/to/.hidden-file,true — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › /path/to/dir/,true — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › .,true — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › /,true — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › ,true — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › http://example.com/path/to/filename.ext,true — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › http://example.com/path/to/filename.ext?query=true,true — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › http://example.com/path/to/filename.ext#hash,true — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › http://example.com/path/to/filename.ext?query=true#hash,true — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › http://example.com/path/to/filename.ext/?query=true#hash,true — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › http://example.com/path/to/dir/,true — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › http://example.com/path/to/dir/?query=true#hash,true — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › http://example.com/path/to/dir/#hash,true — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › http://example.com,true — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › ftp://example.com/path/to/filename.ext,true — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › file:///path/to/filename.ext,true — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › /path/to/filename.ext/,true — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › /path/to/dir/../filename.ext,true — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol
- [passed] parseFilename › /path/to/dir/../filename.ext/,true — src/parse.ts#parseFilename, src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol

### test/punycode.test.ts

- [passed] punycode (toASCII) › aa--: Label with hyphens in 3rd and 4th position — src/punycode.ts#toASCII
- [passed] punycode (toASCII) › a†-- — src/punycode.ts#c, src/punycode.ts#toASCII, src/punycode.ts#u
- [passed] punycode (toASCII) › ab--c — src/punycode.ts#toASCII
- [passed] punycode (toASCII) › -x: Label with leading hyphen — src/punycode.ts#toASCII
- [passed] punycode (toASCII) › -† — src/punycode.ts#c, src/punycode.ts#toASCII, src/punycode.ts#u
- [passed] punycode (toASCII) › -x.xn--nxa — src/punycode.ts#toASCII
- [passed] punycode (toASCII) › -x.β — src/punycode.ts#c, src/punycode.ts#toASCII, src/punycode.ts#u
- [passed] punycode (toASCII) › x-.xn--nxa: Label with trailing hyphen — src/punycode.ts#toASCII
- [passed] punycode (toASCII) › x-.β — src/punycode.ts#c, src/punycode.ts#toASCII, src/punycode.ts#u
- [passed] punycode (toASCII) › x..xn--nxa: Empty labels — src/punycode.ts#toASCII
- [passed] punycode (toASCII) › x..β — src/punycode.ts#c, src/punycode.ts#toASCII, src/punycode.ts#u
- [passed] punycode (toASCII) › xn--nxa.xn--nxa: Valid Punycode — src/punycode.ts#toASCII
- [passed] punycode (toASCII) › xn--nxa.β: Mixed — src/punycode.ts#c, src/punycode.ts#toASCII, src/punycode.ts#u
- [passed] punycode (toASCII) › ab--c.xn--nxa — src/punycode.ts#toASCII
- [passed] punycode (toASCII) › ab--c.β — src/punycode.ts#c, src/punycode.ts#toASCII, src/punycode.ts#u
- [passed] punycode (toASCII) › ශ්‍රී: processing_option is Nontransitional_Processing — src/punycode.ts#c, src/punycode.ts#toASCII, src/punycode.ts#u
- [passed] punycode (toASCII) › نامه‌ای — src/punycode.ts#c, src/punycode.ts#toASCII, src/punycode.ts#u
- [passed] punycode (toASCII) › x01234567890123456789012345678901234567890123456789012345678901x: Label longer than 63 code points — src/punycode.ts#toASCII
- [passed] punycode (toASCII) › x01234567890123456789012345678901234567890123456789012345678901† — src/punycode.ts#c, src/punycode.ts#toASCII, src/punycode.ts#u
- [passed] punycode (toASCII) › x01234567890123456789012345678901234567890123456789012345678901x.xn--nxa — src/punycode.ts#toASCII
- [passed] punycode (toASCII) › x01234567890123456789012345678901234567890123456789012345678901x.β — src/punycode.ts#c, src/punycode.ts#toASCII, src/punycode.ts#u
- [passed] punycode (toASCII) › 01234567890123456789012345678901234567890123456789.01234567890123456789012345678901234567890123456789.01234567890123456789012345678901234567890123456789.01234567890123456789012345678901234567890123456789.0123456789012345678901234567890123456789012345678.x: Domain excluding TLD longer than 253 code points — src/punycode.ts#toASCII
- [passed] punycode (toASCII) › 01234567890123456789012345678901234567890123456789.01234567890123456789012345678901234567890123456789.01234567890123456789012345678901234567890123456789.01234567890123456789012345678901234567890123456789.0123456789012345678901234567890123456789012345678.xn--nxa — src/punycode.ts#toASCII
- [passed] punycode (toASCII) › 01234567890123456789012345678901234567890123456789.01234567890123456789012345678901234567890123456789.01234567890123456789012345678901234567890123456789.01234567890123456789012345678901234567890123456789.0123456789012345678901234567890123456789012345678.β — src/punycode.ts#c, src/punycode.ts#toASCII, src/punycode.ts#u

### test/query.test.ts

- [passed] withQuery ›  with {} — src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › / with {} — src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › ?test with {} — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › /?test with {} — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › /?test with {"foo":"0"} — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › /?test with {"foo":0} — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › /?test with {"foo":1} — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › /?test with {} — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › /?foo=1 with {"foo":2} — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › /?foo=1 with {"foo":true,"bar":false} — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › /?foo=1 with {} — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › /?foo=1 with {"foo":null} — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › / with {"email":"some email.com"} — src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › / with {"key with space":"spaced value"} — src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › / with {"str":"&","str2":"%26"} — src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › /?x=1,2,3 with {"y":"1,2,3"} — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › http://a.com?v=1 with {"x":2} — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › / with {"json":"{\"test\":[\"content\"]}"} — src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › / with {"param":["3",""]} — src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › / with {"param":["","3"]} — src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › / with {"param":{"a":{"nested":{"object":123}}}} — src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › / with {"param":{"a":[{"obj":1},{"obj":2}]}} — src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › / with {"param":{"a":[{"obj":[1,2,3]}]}} — src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] withQuery › / with {"a":"X","b[]":[],"c":"Y"} — src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasProtocol, src/utils.ts#withQuery
- [passed] filterQuery › /foo filter "bar" — src/utils.ts#filterQuery
- [passed] filterQuery › /foo?bar=1 filter "bar" — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#filterQuery, src/utils.ts#hasProtocol
- [passed] filterQuery › /foo?bar=1&baz=2 filter "bar" — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#filterQuery, src/utils.ts#hasProtocol
- [passed] getQuery › http://foo.com/foo?test=123&unicode=%E5%A5%BD — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/query.ts#parseQuery, src/utils.ts#getQuery, src/utils.ts#hasProtocol
- [passed] getQuery › http://foo.com/?param=3&param= — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/query.ts#parseQuery, src/utils.ts#getQuery, src/utils.ts#hasProtocol
- [passed] getQuery › http://foo.com/?param=&param=3 — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/query.ts#parseQuery, src/utils.ts#getQuery, src/utils.ts#hasProtocol
- [passed] getQuery › http://foo.com/?param= — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/query.ts#parseQuery, src/utils.ts#getQuery, src/utils.ts#hasProtocol
- [passed] getQuery › http://foo.com/?param=&param=2&param=3 — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/query.ts#parseQuery, src/utils.ts#getQuery, src/utils.ts#hasProtocol
- [passed] getQuery › http://foo.com/?param=%7B%22a%22:%5B%7B%22obj%22:%5B1,2,3%5D%7D%5D%7D — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/query.ts#parseQuery, src/utils.ts#getQuery, src/utils.ts#hasProtocol
- [passed] getQuery › http://foo.com/?toString=foo — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/query.ts#parseQuery, src/utils.ts#getQuery, src/utils.ts#hasProtocol

### test/resolve.test.ts

- [passed] resolveURL › [] ->  — src/utils.ts#resolveURL
- [passed] resolveURL › [ '/' ] -> / — src/utils.ts#resolveURL
- [passed] resolveURL › [ '/a' ] -> /a — src/utils.ts#resolveURL
- [passed] resolveURL › [ 'a', 'b' ] -> a/b — src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/utils.ts#hasLeadingSlash, src/utils.ts#hasProtocol, src/utils.ts#isNonEmptyURL, src/utils.ts#resolveURL, src/utils.ts#withTrailingSlash, src/utils.ts#withoutLeadingSlash
- [passed] resolveURL › [ 'a', 'b/', 'c' ] -> a/b/c — src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/utils.ts#hasLeadingSlash, src/utils.ts#hasProtocol, src/utils.ts#isNonEmptyURL, src/utils.ts#resolveURL, src/utils.ts#withTrailingSlash, src/utils.ts#withoutLeadingSlash
- [passed] resolveURL › [ 'a', 'b/', '/c' ] -> a/b/c — src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/utils.ts#hasLeadingSlash, src/utils.ts#hasProtocol, src/utils.ts#isNonEmptyURL, src/utils.ts#resolveURL, src/utils.ts#withTrailingSlash, src/utils.ts#withoutLeadingSlash
- [passed] resolveURL › [ '/a?foo=bar#123', 'b/', 'c/' ] -> /a/b/c/?foo=bar#123 — src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/utils.ts#hasLeadingSlash, src/utils.ts#hasProtocol, src/utils.ts#isNonEmptyURL, src/utils.ts#resolveURL, src/utils.ts#withTrailingSlash, src/utils.ts#withoutLeadingSlash
- [passed] resolveURL › [ 'http://foo.com', 'a' ] -> http://foo.com/a — src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/utils.ts#hasLeadingSlash, src/utils.ts#hasProtocol, src/utils.ts#isNonEmptyURL, src/utils.ts#resolveURL, src/utils.ts#withTrailingSlash, src/utils.ts#withoutLeadingSlash
- [passed] resolveURL › [ 'a?x=1', 'b?y=2&y=3&z=4' ] -> a/b?x=1&y=2&y=3&z=4 — src/encoding.ts#decode, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/utils.ts#hasLeadingSlash, src/utils.ts#hasProtocol, src/utils.ts#isNonEmptyURL, src/utils.ts#resolveURL, src/utils.ts#withTrailingSlash, src/utils.ts#withoutLeadingSlash
- [passed] resolveURL › invalid URL (null) — src/utils.ts#resolveURL
- [passed] resolveURL › invalid URL (array) — src/utils.ts#resolveURL
- [passed] resolveURL › no arguments — src/utils.ts#resolveURL

### test/trailing-slash.test.ts

- [passed] withTrailingSlash, queryParams: false ›  — src/utils.ts#withTrailingSlash
- [passed] withTrailingSlash, queryParams: false › bar — src/utils.ts#withTrailingSlash
- [passed] withTrailingSlash, queryParams: false › bar#abc — src/utils.ts#withTrailingSlash
- [passed] withTrailingSlash, queryParams: false › bar/ — src/utils.ts#withTrailingSlash
- [passed] withTrailingSlash, queryParams: false › foo?123 — src/utils.ts#withTrailingSlash
- [passed] withTrailingSlash, queryParams: false › foo/?123 — src/utils.ts#withTrailingSlash
- [passed] withTrailingSlash, queryParams: false › foo/?123#abc — src/utils.ts#withTrailingSlash
- [passed] withTrailingSlash, queryParams: false › falsy value — src/utils.ts#withTrailingSlash
- [passed] withTrailingSlash, queryParams: true ›  — src/utils.ts#hasTrailingSlash, src/utils.ts#withTrailingSlash
- [passed] withTrailingSlash, queryParams: true › bar — src/utils.ts#hasTrailingSlash, src/utils.ts#withTrailingSlash
- [passed] withTrailingSlash, queryParams: true › bar/ — src/utils.ts#hasTrailingSlash, src/utils.ts#withTrailingSlash
- [passed] withTrailingSlash, queryParams: true › foo?123 — src/utils.ts#hasTrailingSlash, src/utils.ts#withTrailingSlash
- [passed] withTrailingSlash, queryParams: true › foo/?123 — src/utils.ts#hasTrailingSlash, src/utils.ts#withTrailingSlash
- [passed] withTrailingSlash, queryParams: true › foo?123#abc — src/utils.ts#hasTrailingSlash, src/utils.ts#withTrailingSlash
- [passed] withTrailingSlash, queryParams: true › /#abc — src/utils.ts#hasTrailingSlash, src/utils.ts#withTrailingSlash
- [passed] withTrailingSlash, queryParams: true › #abc — src/utils.ts#hasTrailingSlash, src/utils.ts#withTrailingSlash
- [passed] withTrailingSlash, queryParams: true › # — src/utils.ts#hasTrailingSlash, src/utils.ts#withTrailingSlash
- [passed] withTrailingSlash, queryParams: true › falsy value — src/utils.ts#withTrailingSlash
- [passed] withoutTrailingSlash, queryParams: false ›  — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: false › / — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: false › bar — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: false › bar#abc — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: false › bar/#abc — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: false › foo?123 — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: false › foo/?123 — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: false › foo/?123#abc — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: false › foo/?k=v — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: false › foo/?k=/ — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: false › falsy value — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: true ›  — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: true › / — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: true › bar — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: true › bar/ — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: true › bar#abc — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: true › bar/#abc — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: true › foo?123 — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: true › foo/?123 — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: true › foo/?123#abc — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: true › foo/?k=123 — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: true › foo?k=/ — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: true › foo/?k=/ — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: true › foo/?k=/&x=y#abc — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: true › /a/#abc — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: true › /#abc — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash
- [passed] withoutTrailingSlash, queryParams: true › falsy value — src/utils.ts#hasTrailingSlash, src/utils.ts#withoutTrailingSlash

### test/url.test.ts

- [passed] $URL › getters — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parseAuth, src/parse.ts#parseHost, src/parse.ts#parsePath, src/parse.ts#parseURL, src/punycode.ts#toASCII, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/url.ts#$URL.constructor, src/url.ts#$URL.encodedAuth, src/url.ts#$URL.fullpath, src/url.ts#$URL.hasProtocol, src/url.ts#$URL.hostname, src/url.ts#$URL.href, src/url.ts#$URL.isAbsolute, src/url.ts#$URL.origin, src/url.ts#$URL.password, src/url.ts#$URL.port, src/url.ts#$URL.search, src/url.ts#$URL.searchParams, src/url.ts#$URL.username, src/url.ts#$URL.toJSON, src/url.ts#$URL.toString, src/utils.ts#hasProtocol
- [passed] $URL › append — src/encoding.ts#decode, src/encoding.ts#decodePath, src/encoding.ts#decodeQueryKey, src/encoding.ts#decodeQueryValue, src/encoding.ts#encode, src/encoding.ts#encodeHash, src/encoding.ts#encodeHost, src/encoding.ts#encodePath, src/encoding.ts#encodeQueryKey, src/encoding.ts#encodeQueryValue, src/parse.ts#parseAuth, src/parse.ts#parsePath, src/parse.ts#parseURL, src/punycode.ts#toASCII, src/query.ts#encodeQueryItem, src/query.ts#parseQuery, src/query.ts#stringifyQuery, src/url.ts#$URL.constructor, src/url.ts#$URL.append, src/url.ts#$URL.encodedAuth, src/url.ts#$URL.fullpath, src/url.ts#$URL.hasProtocol, src/url.ts#$URL.href, src/url.ts#$URL.isAbsolute, src/url.ts#$URL.search, src/url.ts#$URL.toString, src/utils.ts#hasLeadingSlash, src/utils.ts#hasProtocol, src/utils.ts#withTrailingSlash, src/utils.ts#withoutLeadingSlash
- [passed] $URL › throws error if appending with another url with protocol — src/encoding.ts#decode, src/encoding.ts#decodePath, src/parse.ts#parsePath, src/parse.ts#parseURL, src/query.ts#parseQuery, src/url.ts#$URL.constructor, src/url.ts#$URL.append, src/url.ts#$URL.hasProtocol, src/utils.ts#hasProtocol
- [passed] $URL › constructor errors › null throw — src/url.ts#$URL.constructor
- [passed] $URL › constructor errors › 123 throw — src/url.ts#$URL.constructor
- [passed] $URL › constructor errors › [object Object] throw — src/url.ts#$URL.constructor

### test/utilities.test.ts

- [passed] hasProtocol › // — src/utils.ts#hasProtocol
- [passed] hasProtocol › /// — src/utils.ts#hasProtocol
- [passed] hasProtocol › C:/test — src/utils.ts#hasProtocol
- [passed] hasProtocol › /test — src/utils.ts#hasProtocol
- [passed] hasProtocol › custom:/ — src/utils.ts#hasProtocol
- [passed] hasProtocol › https:// — src/utils.ts#hasProtocol
- [passed] hasProtocol › https://test.com — src/utils.ts#hasProtocol
- [passed] hasProtocol › file:///home/user — src/utils.ts#hasProtocol
- [passed] hasProtocol › https:\/foo.com — src/utils.ts#hasProtocol
- [passed] hasProtocol › tel: — src/utils.ts#hasProtocol
- [passed] hasProtocol › javascript:alert(true) — src/utils.ts#hasProtocol
- [passed] hasProtocol ›  javascript:alert(true) — src/utils.ts#hasProtocol
- [passed] hasProtocol ›  javascript:alert(true) — src/utils.ts#hasProtocol
- [passed] hasProtocol ›  https:// — src/utils.ts#hasProtocol
- [passed] hasProtocol › tel:123456 — src/utils.ts#hasProtocol
- [passed] hasProtocol › mailto:support@example.com — src/utils.ts#hasProtocol
- [passed] hasProtocol › //test.com — src/utils.ts#hasProtocol
- [passed] hasProtocol › ///test.com — src/utils.ts#hasProtocol
- [passed] hasProtocol › /	//test.com — src/utils.ts#hasProtocol
- [passed] hasProtocol › /\/test.com — src/utils.ts#hasProtocol
- [passed] hasProtocol › /\localhost// — src/utils.ts#hasProtocol
- [passed] isScriptProtocol › blob: — src/utils.ts#isScriptProtocol
- [passed] isScriptProtocol › data: — src/utils.ts#isScriptProtocol
- [passed] isScriptProtocol › javascript: — src/utils.ts#isScriptProtocol
- [passed] isScriptProtocol › javaScript: — src/utils.ts#isScriptProtocol
- [passed] isScriptProtocol › vbscript: — src/utils.ts#isScriptProtocol
- [passed] isScriptProtocol ›  vbscript: — src/utils.ts#isScriptProtocol
- [passed] isRelative › / — src/utils.ts#isRelative
- [passed] isRelative › .// — src/utils.ts#isRelative
- [passed] isRelative › ../test — src/utils.ts#isRelative
- [passed] isRelative › https:// — src/utils.ts#isRelative
- [passed] stringifyParsedURL › .#hash — src/parse.ts#parsePath, src/parse.ts#stringifyParsedURL
- [passed] stringifyParsedURL › .?foo=123 — src/parse.ts#parsePath, src/parse.ts#stringifyParsedURL
- [passed] stringifyParsedURL › ./?foo=123#hash — src/parse.ts#parsePath, src/parse.ts#stringifyParsedURL
- [passed] stringifyParsedURL › /test?query=123#hash — src/parse.ts#parsePath, src/parse.ts#stringifyParsedURL
- [passed] stringifyParsedURL › test?query=123#hash — src/parse.ts#parsePath, src/parse.ts#stringifyParsedURL
- [passed] stringifyParsedURL › /%c — src/parse.ts#parsePath, src/parse.ts#stringifyParsedURL
- [passed] stringifyParsedURL › /% — src/parse.ts#parsePath, src/parse.ts#stringifyParsedURL
- [passed] stringifyParsedURL › //test.com — src/parse.ts#parsePath, src/parse.ts#stringifyParsedURL
- [passed] stringifyParsedURL › http://foo.com/test?query=123#hash — src/parse.ts#parsePath, src/parse.ts#stringifyParsedURL
- [passed] stringifyParsedURL › http://localhost:3000 — src/parse.ts#parsePath, src/parse.ts#stringifyParsedURL
- [passed] stringifyParsedURL › http://my_email%40gmail.com:password@www.my_site.com — src/parse.ts#parsePath, src/parse.ts#stringifyParsedURL
- [passed] stringifyParsedURL › /test?query=123,123#hash, test — src/parse.ts#parsePath, src/parse.ts#stringifyParsedURL
- [passed] stringifyParsedURL › [object Object] — src/parse.ts#stringifyParsedURL
- [passed] stringifyParsedURL › [object Object] — src/parse.ts#stringifyParsedURL
- [passed] withHttp › https://example.com — src/utils.ts#withHttp, src/utils.ts#withProtocol
- [passed] withHttp › ftp://example.com/test?foo — src/utils.ts#withHttp, src/utils.ts#withProtocol
- [passed] withHttp › https://foo.com/test?query=123#hash — src/utils.ts#withHttp, src/utils.ts#withProtocol
- [passed] withHttp › file:///home/user — src/utils.ts#withHttp, src/utils.ts#withProtocol
- [passed] withHttp › foo.bar.com — src/utils.ts#withHttp, src/utils.ts#withProtocol
- [passed] withHttps › http://example.com — src/utils.ts#withHttps, src/utils.ts#withProtocol
- [passed] withHttps › ftp://example.com/test?foo — src/utils.ts#withHttps, src/utils.ts#withProtocol
- [passed] withHttps › http://foo.com/test?query=123#hash — src/utils.ts#withHttps, src/utils.ts#withProtocol
- [passed] withHttps › file:///home/user — src/utils.ts#withHttps, src/utils.ts#withProtocol
- [passed] withHttps › foo.bar.com — src/utils.ts#withHttps, src/utils.ts#withProtocol
- [passed] withProtocol › example.com — src/utils.ts#withProtocol
- [passed] withProtocol › //example.com — src/utils.ts#withProtocol
- [passed] withProtocol › ://example.com — src/utils.ts#withProtocol
- [passed] withProtocol › http://example.com — src/utils.ts#withProtocol
- [passed] withProtocol › https://example.com — src/utils.ts#withProtocol
- [passed] withProtocol › ftp://example.com/test?foo — src/utils.ts#withProtocol
- [passed] withProtocol › http://foo.com/test?query=123#hash — src/utils.ts#withProtocol
- [passed] withProtocol › file:///home/user — src/utils.ts#withProtocol
- [passed] withProtocol › tel:1234567890 — src/utils.ts#withProtocol
- [passed] withProtocol › tel://+1234567890 — src/utils.ts#withProtocol
- [passed] withoutProtocol › http://example.com — src/utils.ts#withProtocol, src/utils.ts#withoutProtocol
- [passed] withoutProtocol › https://example.com — src/utils.ts#withProtocol, src/utils.ts#withoutProtocol
- [passed] withoutProtocol › ftp://example.com/test?foo — src/utils.ts#withProtocol, src/utils.ts#withoutProtocol
- [passed] withoutProtocol › http://foo.com/test?query=123#hash — src/utils.ts#withProtocol, src/utils.ts#withoutProtocol
- [passed] withoutProtocol › file:///home/user — src/utils.ts#withProtocol, src/utils.ts#withoutProtocol
- [passed] withoutProtocol › tel:1234567890 — src/utils.ts#withProtocol, src/utils.ts#withoutProtocol
- [passed] withoutProtocol › mailto:support@example.com — src/utils.ts#withProtocol, src/utils.ts#withoutProtocol
- [passed] withoutProtocol › skype:1234567890 — src/utils.ts#withProtocol, src/utils.ts#withoutProtocol
- [passed] withoutProtocol › callto://+1234567890 — src/utils.ts#withProtocol, src/utils.ts#withoutProtocol
- [passed] isEqual › /foo == /foo/  — src/encoding.ts#decode, src/utils.ts#hasLeadingSlash, src/utils.ts#isEqual, src/utils.ts#withLeadingSlash, src/utils.ts#withTrailingSlash
- [passed] isEqual › foo == /foo  — src/encoding.ts#decode, src/utils.ts#hasLeadingSlash, src/utils.ts#isEqual, src/utils.ts#withLeadingSlash, src/utils.ts#withTrailingSlash
- [passed] isEqual › foo == /foo/  — src/encoding.ts#decode, src/utils.ts#hasLeadingSlash, src/utils.ts#isEqual, src/utils.ts#withLeadingSlash, src/utils.ts#withTrailingSlash
- [passed] isEqual › /foo%20bar/ == /foo bar  — src/encoding.ts#decode, src/utils.ts#hasLeadingSlash, src/utils.ts#isEqual, src/utils.ts#withLeadingSlash, src/utils.ts#withTrailingSlash
- [passed] isEqual › foo == /foo {"leadingSlash":true} — src/encoding.ts#decode, src/utils.ts#isEqual, src/utils.ts#withTrailingSlash
- [passed] isEqual › foo == foo/ {"trailingSlash":true} — src/encoding.ts#decode, src/utils.ts#hasLeadingSlash, src/utils.ts#isEqual, src/utils.ts#withLeadingSlash
- [passed] isEqual › /foo%20bar/ == /foo bar {"encoding":true} — src/utils.ts#hasLeadingSlash, src/utils.ts#isEqual, src/utils.ts#withLeadingSlash, src/utils.ts#withTrailingSlash
- [passed] withFragment › "https://example.com" + "foo" — src/encoding.ts#encode, src/encoding.ts#encodeHash, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/utils.ts#hasProtocol, src/utils.ts#withFragment
- [passed] withFragment › "https://example.com#bar" + "foo" — src/encoding.ts#encode, src/encoding.ts#encodeHash, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/utils.ts#hasProtocol, src/utils.ts#withFragment
- [passed] withFragment › "https://example.com" + "" — src/utils.ts#withFragment
- [passed] withFragment › "https://example.com#bar" + "0" — src/encoding.ts#encode, src/encoding.ts#encodeHash, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/utils.ts#hasProtocol, src/utils.ts#withFragment
- [passed] withFragment › "https://example.com#bar" + "foo bar" — src/encoding.ts#encode, src/encoding.ts#encodeHash, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/utils.ts#hasProtocol, src/utils.ts#withFragment
- [passed] withFragment › "https://example.com#bar" + "foo/bar" — src/encoding.ts#encode, src/encoding.ts#encodeHash, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/utils.ts#hasProtocol, src/utils.ts#withFragment
- [passed] withFragment › "https://example.com?foo=bar" + "baz" — src/encoding.ts#encode, src/encoding.ts#encodeHash, src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/utils.ts#hasProtocol, src/utils.ts#withFragment
- [passed] withoutFragment › https://example.com#foo — src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/utils.ts#hasProtocol, src/utils.ts#withoutFragment
- [passed] withoutFragment › https://example.com — src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/utils.ts#hasProtocol, src/utils.ts#withoutFragment
- [passed] withoutFragment › /foo#bar — src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/utils.ts#hasProtocol, src/utils.ts#withoutFragment
- [passed] withoutFragment › /foo/#bar — src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/utils.ts#hasProtocol, src/utils.ts#withoutFragment
- [passed] withoutFragment › /foo?bar#baz — src/parse.ts#parsePath, src/parse.ts#parseURL, src/parse.ts#stringifyParsedURL, src/utils.ts#hasProtocol, src/utils.ts#withoutFragment
- [passed] withoutHost › https://example.com — src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol, src/utils.ts#withoutHost
- [passed] withoutHost › ?foo=123#hash — src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol, src/utils.ts#withoutHost
- [passed] withoutHost › ? — src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol, src/utils.ts#withoutHost
- [passed] withoutHost › https://example.com/test?foo=123#hash — src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol, src/utils.ts#withoutHost
- [passed] withoutHost › http://localhost:8000/media/search/movie?query=drive — src/parse.ts#parsePath, src/parse.ts#parseURL, src/utils.ts#hasProtocol, src/utils.ts#withoutHost

# 2. Source files

## src/encoding.ts

```ts
import { toASCII } from "./punycode";
import { QueryValue } from "./query";

// Utils used from https://github.com/vuejs/vue-router-next/blob/master/src/encoding.ts (Author @posva)

const HASH_RE = /#/g; // %23
const AMPERSAND_RE = /&/g; // %26
const SLASH_RE = /\//g; // %2F
const EQUAL_RE = /=/g; // %3D
const IM_RE = /\?/g; // %3F
const PLUS_RE = /\+/g; // %2B

const ENC_CARET_RE = /%5e/gi; // ^
const ENC_BACKTICK_RE = /%60/gi; // `
const ENC_CURLY_OPEN_RE = /%7b/gi; // {
const ENC_PIPE_RE = /%7c/gi; // |
const ENC_CURLY_CLOSE_RE = /%7d/gi; // }
const ENC_SPACE_RE = /%20/gi;
const ENC_SLASH_RE = /%2f/gi;
const ENC_ENC_SLASH_RE = /%252f/gi;

/**
 * Encodes characters that need to be encoded in the path, search and hash
 * sections of the URL.
 *
 * @group encoding_utils
 *
 * @param text - string to encode
 * @returns encoded string
 */
export function encode(text: string | number): string {
  return encodeURI("" + text).replace(ENC_PIPE_RE, "|");
}

/**
 * Encodes characters that need to be encoded in the hash section of the URL.
 *
 * @group encoding_utils
 *
 * @param text - string to encode
 * @returns encoded string
 */
export function encodeHash(text: string): string {
  return encode(text)
    .replace(ENC_CURLY_OPEN_RE, "{")
    .replace(ENC_CURLY_CLOSE_RE, "}")
    .replace(ENC_CARET_RE, "^");
}

/**
 * Encodes characters that need to be encoded for query values in the query
 * section of the URL.
 *
 * @group encoding_utils
 *
 * @param input - string to encode
 * @returns encoded string
 */
export function encodeQueryValue(input: QueryValue): string {
  return (
    encode(typeof input === "string" ? input : JSON.stringify(input))
      // Encodes the space as +, encode the + to differentiate it from the space
      .replace(PLUS_RE, "%2B")
      .replace(ENC_SPACE_RE, "+")
      .replace(HASH_RE, "%23")
      .replace(AMPERSAND_RE, "%26")
      .replace(ENC_BACKTICK_RE, "`")
      .replace(ENC_CARET_RE, "^")
      .replace(SLASH_RE, "%2F")
  );
}

/**
 * Encodes characters that need to be encoded for query values in the query
 * section of the URL and also encodes the `=` character.
 *
 * @group encoding_utils
 *
 * @param text - string to encode
 */
export function encodeQueryKey(text: string | number): string {
  return encodeQueryValue(text).replace(EQUAL_RE, "%3D");
}

/**
 * Encodes characters that need to be encoded in the path section of the URL.
 *
 * @group encoding_utils
 *
 * @param text - string to encode
 * @returns encoded string
 */
export function encodePath(text: string | number): string {
  return encode(text)
    .replace(HASH_RE, "%23")
    .replace(IM_RE, "%3F")
    .replace(ENC_ENC_SLASH_RE, "%2F")
    .replace(AMPERSAND_RE, "%26")
    .replace(PLUS_RE, "%2B");
}

/**
 * Encodes characters that need to be encoded in the path section of the URL as a
 * param. This function encodes everything `encodePath` does plus the
 * slash (`/`) character.
 *
 * @group encoding_utils
 *
 * @param text - string to encode
 * @returns encoded string
 */
export function encodeParam(text: string | number): string {
  return encodePath(text).replace(SLASH_RE, "%2F");
}

/**
 * Decodes text using `decodeURIComponent`. Returns the original text if it
 * fails.
 *
 * @group encoding_utils
 *
 * @param text - string to decode
 * @returns decoded string
 */
export function decode(text: string | number = ""): string {
  try {
    return decodeURIComponent("" + text);
  } catch {
    return "" + text;
  }
}

/**
 * Decodes path section of URL (consistent with encodePath for slash encoding).
 *
 * @group encoding_utils
 *
 * @param text - string to decode
 * @returns decoded string
 */
export function decodePath(text: string): string {
  return decode(text.replace(ENC_SLASH_RE, "%252F"));
}

/**
 * Decodes query key (consistent with `encodeQueryKey` for plus encoding).
 *
 * @group encoding_utils
 *
 * @param text - string to decode
 * @returns decoded string
 */
export function decodeQueryKey(text: string): string {
  return decode(text.replace(PLUS_RE, " "));
}

/**
 * Decodes query value (consistent with `encodeQueryValue` for plus encoding).
 *
 * @group encoding_utils
 *
 * @param text - string to decode
 * @returns decoded string
 */
export function decodeQueryValue(text: string): string {
  return decode(text.replace(PLUS_RE, " "));
}

/**
 * Encodes hostname with punycode encoding.
 *
 * @group encoding_utils
 */
export function encodeHost(name = "") {
  return toASCII(name);
}
```

## src/index.ts

```ts
export * from "./encoding";
export * from "./parse";
export * from "./query";
export * from "./url";
export * from "./utils";
```

## src/parse.ts

```ts
import { decode } from "./encoding";
import { hasProtocol } from "./utils";

const protocolRelative = Symbol.for("ufo:protocolRelative");

export interface ParsedURL {
  protocol?: string;
  host?: string;
  auth?: string;
  href?: string;
  pathname: string;
  hash: string;
  search: string;
  [protocolRelative]?: boolean;
}

export type ParsedPath = Pick<ParsedURL, "pathname" | "hash" | "search">;

export interface ParsedAuth {
  username: string;
  password: string;
}

export interface ParsedHost {
  hostname: string;
  port: string;
}

/**
 * Takes a URL string and returns an object with the URL's `protocol`, `auth`, `host`, `pathname`, `search`, and `hash`.
 *
 * @example
 *
 * ```js
 * parseURL("http://foo.com/foo?test=123#token");
 * // { protocol: 'http:', auth: '', host: 'foo.com', pathname: '/foo', search: '?test=123', hash: '#token' }
 *
 * parseURL("foo.com/foo?test=123#token");
 * // { pathname: 'foo.com/foo', search: '?test=123', hash: '#token' }
 *
 * parseURL("foo.com/foo?test=123#token", "https://");
 * // { protocol: 'https:', auth: '', host: 'foo.com', pathname: '/foo', search: '?test=123', hash: '#token' }
 * ```
 *
 * @group parsing_utils
 *
 * @param [input] - The URL to parse.
 * @param [defaultProto] - The default protocol to use if the input doesn't have one.
 * @returns A parsed URL object.
 */
export function parseURL(input = "", defaultProto?: string): ParsedURL {
  const _specialProtoMatch = input.match(
    /^[\s\0]*(blob:|data:|javascript:|vbscript:)(.*)/i,
  );
  if (_specialProtoMatch) {
    const [, _proto, _pathname = ""] = _specialProtoMatch;
    return {
      protocol: _proto.toLowerCase(),
      pathname: _pathname,
      href: _proto + _pathname,
      auth: "",
      host: "",
      search: "",
      hash: "",
    };
  }

  if (!hasProtocol(input, { acceptRelative: true })) {
    return defaultProto ? parseURL(defaultProto + input) : parsePath(input);
  }

  const [, protocol = "", auth, hostAndPath = ""] =
    input
      .replace(/\\/g, "/")
      .match(/^[\s\0]*([\w+.-]{2,}:)?\/\/([^/@]+@)?(.*)/) || [];

  // eslint-disable-next-line prefer-const
  let [, host = "", path = ""] = hostAndPath.match(/([^#/?]*)(.*)?/) || [];

  if (protocol === "file:") {
    path = path.replace(/\/(?=[A-Za-z]:)/, "");
  }

  const { pathname, search, hash } = parsePath(path);

  return {
    protocol: protocol.toLowerCase(),
    auth: auth ? auth.slice(0, Math.max(0, auth.length - 1)) : "",
    host,
    pathname,
    search,
    hash,
    [protocolRelative]: !protocol,
  };
}

/**
 * Splits the input string into three parts, and returns an object with those three parts.
 *
 * @example
 *
 * ```js
 * parsePath("http://foo.com/foo?test=123#token");
 * // { pathname: 'http://foo.com/foo', search: '?test=123', hash: '#token' }
 * ```
 *
 * @group parsing_utils
 *
 * @param [input] - The URL to parse.
 * @returns An object with three properties: `pathname`, `search`, and `hash`.
 */
export function parsePath(input = ""): ParsedPath {
  const [pathname = "", search = "", hash = ""] = (
    input.match(/([^#?]*)(\?[^#]*)?(#.*)?/) || []
  ).splice(1);

  return {
    pathname,
    search,
    hash,
  };
}

/**
 * Takes a string of the form `username:password` and returns an object with the username and
 * password decoded.
 *
 * @group parsing_utils
 *
 * @param [input] - The URL to parse.
 * @returns An object with two properties: username and password.
 */
export function parseAuth(input = ""): ParsedAuth {
  const [username, password] = input.split(":");
  return {
    username: decode(username),
    password: decode(password),
  };
}

/**
 * Takes a string, and returns an object with two properties: `hostname` and `port`.
 *
 * @example
 *
 * ```js
 * parseHost("foo.com:8080");
 * // { hostname: 'foo.com', port: '8080' }
 * ```
 *
 * @group parsing_utils
 *
 * @param [input] - The URL to parse.
 * @returns A function that takes a string and returns an object with two properties: `hostname` and
 * `port`.
 */
export function parseHost(input = ""): ParsedHost {
  const [hostname, port] = (input.match(/([^/:]*):?(\d+)?/) || []).splice(1);
  return {
    hostname: decode(hostname),
    port,
  };
}

/**
 * Takes a `ParsedURL` object and returns the stringified URL.
 *
 * @group parsing_utils
 *
 * @example
 *
 * ```js
 * const obj = parseURL("http://foo.com/foo?test=123#token");
 * obj.host = "bar.com";
 *
 * stringifyParsedURL(obj); // "http://bar.com/foo?test=123#token"
 * ```
 *
 * @param [parsed] - The parsed URL
 * @returns A stringified URL.
 */
export function stringifyParsedURL(parsed: Partial<ParsedURL>): string {
  const pathname = parsed.pathname || "";
  const search = parsed.search
    ? (parsed.search.startsWith("?") ? "" : "?") + parsed.search
    : "";
  const hash = parsed.hash || "";
  const auth = parsed.auth ? parsed.auth + "@" : "";
  const host = parsed.host || "";
  const proto =
    parsed.protocol || parsed[protocolRelative]
      ? (parsed.protocol || "") + "//"
      : "";
  return proto + auth + host + pathname + search + hash;
}

const FILENAME_STRICT_REGEX = /\/([^/]+\.[^/]+)$/;
const FILENAME_REGEX = /\/([^/]+)$/;

/**
 * Parses a URL and returns last segment in path as filename.
 *
 * If `{ strict: true }` is passed as the second argument, it will only return the last segment only if ending with an extension.
 *
 * @group parsing_utils
 *
 * @example
 *
 * ```js
 * // Result: filename.ext
 * parseFilename("http://example.com/path/to/filename.ext");
 *
 * // Result: undefined
 * parseFilename("/path/to/.hidden-file", { strict: true });
 * ```
 *
 * @param [input] - The URL to parse.
 * @param [opts]  - Options to use while parsing
 */
export function parseFilename(
  input = "",
  opts?: { strict?: boolean },
): string | undefined {
  const { pathname } = parseURL(input);
  const matches = opts?.strict
    ? pathname.match(FILENAME_STRICT_REGEX)
    : pathname.match(FILENAME_REGEX);
  return matches ? matches[1] : undefined;
}
```

## src/punycode.ts

```ts
/* eslint-disable */
// @ts-nocheck
// Tree-shaked + Minified version of punycode@2.1.1/punycode.es6.js#toASCII
const n = /[^\0-\x7E]/;
const t = /[\x2E\u3002\uFF0E\uFF61]/g;
const o = {
  overflow: "Overflow Error",
  "not-basic": "Illegal Input",
  "invalid-input": "Invalid Input",
};
const e = Math.floor;
const r = String.fromCharCode;
function s(n) {
  throw new RangeError(o[n]);
}
const c = function (n, t) {
  return n + 22 + 75 * (n < 26) - ((t != 0) << 5);
};
const u = function (n, t, o) {
  let r = 0;
  for (n = o ? e(n / 700) : n >> 1, n += e(n / t); n > 455; r += 36) {
    n = e(n / 35);
  }
  return e(r + (36 * n) / (n + 38));
};
export function toASCII(o) {
  return (function (n, o) {
    const e = n.split("@");
    let r = "";
    e.length > 1 && ((r = e[0] + "@"), (n = e[1]));
    const s = (function (n, t) {
      const o = [];
      let e = n.length;
      for (; e--; ) {
        o[e] = t(n[e]);
      }
      return o;
    })((n = n.replace(t, ".")).split("."), o).join(".");
    return r + s;
  })(o, function (t) {
    return n.test(t)
      ? "xn--" +
          (function (n) {
            const t = [];
            const o = (n = (function (n) {
              const t = [];
              let o = 0;
              const e = n.length;
              for (; o < e; ) {
                const r = n.charCodeAt(o++);
                if (r >= 55296 && r <= 56319 && o < e) {
                  const e = n.charCodeAt(o++);
                  (64512 & e) == 56320
                    ? t.push(((1023 & r) << 10) + (1023 & e) + 65536)
                    : (t.push(r), o--);
                } else {
                  t.push(r);
                }
              }
              return t;
            })(n)).length;
            let f = 128;
            let i = 0;
            let l = 72;
            for (const o of n) {
              o < 128 && t.push(r(o));
            }
            const h = t.length;
            let p = h;
            for (h && t.push("-"); p < o; ) {
              let o = 2147483647;
              for (const t of n) {
                t >= f && t < o && (o = t);
              }
              const a = p + 1;
              (o - f > e((2147483647 - i) / a) && s("overflow"),
                (i += (o - f) * a),
                (f = o));
              for (const o of n) {
                if ((o < f && ++i > 2147483647 && s("overflow"), o == f)) {
                  let n = i;
                  for (let o = 36; ; o += 36) {
                    const s = o <= l ? 1 : o >= l + 26 ? 26 : o - l;
                    if (n < s) {
                      break;
                    }
                    const u = n - s;
                    const f = 36 - s;
                    (t.push(r(c(s + (u % f), 0))), (n = e(u / f)));
                  }
                  (t.push(r(c(n, 0))), (l = u(i, a, p == h)), (i = 0), ++p);
                }
              }
              (++i, ++f);
            }
            return t.join("");
          })(t)
      : t;
  });
}
```

## src/query.ts

```ts
import {
  decodeQueryKey,
  decodeQueryValue,
  encodeQueryKey,
  encodeQueryValue,
} from "./encoding";

export type QueryValue =
  | string
  | number
  | undefined
  | null
  | boolean
  | Array<QueryValue>
  | Record<string, any>;

export type QueryObject = Record<string, QueryValue | QueryValue[]>;

export type ParsedQuery = Record<string, string | string[]>;

// const EmptyObject = /* @__PURE__ */ (() => {
//   const C = function () {};
//   C.prototype = Object.create(null);
//   return C;
// })() as unknown as { new (): any };

/**
 * Parses and decodes a query string into an object.
 *
 * The input can be a query string with or without the leading `?`.
 *
 * @example
 *
 * ```js
 * parseQuery("?foo=bar&baz=qux");
 * // { foo: "bar", baz: "qux" }
 *
 * parseQuery("tags=javascript&tags=web&tags=dev");
 * // { tags: ["javascript", "web", "dev"] }
 * ```
 *
 * @note
 * The `__proto__` and `constructor` keys are ignored to prevent prototype pollution.
 *
 * @group Query_utils
 */
export function parseQuery<T extends ParsedQuery = ParsedQuery>(
  parametersString = "",
): T {
  // TODO: Use new EmptyObject() instead of Object.create(null) for better performance in next major version
  // https://github.com/unjs/ufo/pull/290
  const object: ParsedQuery = Object.create(null);
  if (parametersString[0] === "?") {
    parametersString = parametersString.slice(1);
  }
  for (const parameter of parametersString.split("&")) {
    const s = parameter.match(/([^=]+)=?(.*)/) || [];
    if (s.length < 2) {
      continue;
    }
    const key = decodeQueryKey(s[1]);
    if (key === "__proto__" || key === "constructor") {
      continue;
    }
    const value = decodeQueryValue(s[2] || "");
    if (object[key] === undefined) {
      object[key] = value;
    } else if (Array.isArray(object[key])) {
      (object[key] as string[]).push(value);
    } else {
      object[key] = [object[key] as string, value];
    }
  }
  return object as T;
}

/**
 * Encodes a pair of key and value into a url query string value.
 *
 * If the value is an array, it will be encoded as multiple key-value pairs with the same key.
 *
 * @example
 *
 * ```js
 * encodeQueryItem('message', 'Hello World')
 * // 'message=Hello+World'
 *
 * encodeQueryItem('tags', ['javascript', 'web', 'dev'])
 * // 'tags=javascript&tags=web&tags=dev'
 * ```
 *
 * @group Query_utils
 */
export function encodeQueryItem(
  key: string,
  value: QueryValue | QueryValue[],
): string {
  if (typeof value === "number" || typeof value === "boolean") {
    value = String(value);
  }
  if (!value) {
    return encodeQueryKey(key);
  }

  if (Array.isArray(value)) {
    return value
      .map(
        (_value: QueryValue) =>
          `${encodeQueryKey(key)}=${encodeQueryValue(_value)}`,
      )
      .join("&");
  }

  return `${encodeQueryKey(key)}=${encodeQueryValue(value)}`;
}

/**
 * Stringfies and encodes a query object into a query string.
 *
 * @example
 *
 * ```js
 * stringifyQuery({ foo: 'bar', baz: 'qux' })
 * // 'foo=bar&baz=qux'
 *
 * stringifyQuery({ foo: 'bar', baz: undefined })
 * // 'foo=bar'
 * ```
 *
 * @group Query_utils
 */
export function stringifyQuery(query: QueryObject): string {
  return Object.keys(query)
    .filter((k) => query[k] !== undefined)
    .map((k) => encodeQueryItem(k, query[k]))
    .filter(Boolean)
    .join("&");
}
```

## src/url.ts

```ts
import { parseURL, parseAuth, parseHost } from "./parse";
import { QueryObject, parseQuery, stringifyQuery } from "./query";
import { withoutLeadingSlash, withTrailingSlash } from "./utils";
import {
  encodeHash,
  encodePath,
  decodePath,
  decode,
  encodeHost,
} from "./encoding";

/**
 * @deprecated use native URL with `new URL(input)` or `ufo.parseURL(input)`
 */
export class $URL implements URL {
  protocol: string;
  host: string;
  auth: string;
  pathname: string;
  query: QueryObject = {};
  hash: string;

  constructor(input = "") {
    if (typeof input !== "string") {
      throw new TypeError(
        `URL input should be string received ${typeof input} (${input})`,
      );
    }

    const parsed = parseURL(input);

    this.protocol = decode(parsed.protocol);
    this.host = decode(parsed.host);
    this.auth = decode(parsed.auth);
    this.pathname = decodePath(parsed.pathname);
    this.query = parseQuery(parsed.search);
    this.hash = decode(parsed.hash);
  }

  get hostname(): string {
    return parseHost(this.host).hostname;
  }

  get port(): string {
    return parseHost(this.host).port || "";
  }

  get username(): string {
    return parseAuth(this.auth).username;
  }

  get password(): string {
    return parseAuth(this.auth).password || "";
  }

  get hasProtocol() {
    return this.protocol.length;
  }

  get isAbsolute() {
    return this.hasProtocol || this.pathname[0] === "/";
  }

  get search(): string {
    const q = stringifyQuery(this.query);
    return q.length > 0 ? "?" + q : "";
  }

  get searchParams(): URLSearchParams {
    const p = new URLSearchParams();
    for (const name in this.query) {
      const value = this.query[name];
      if (Array.isArray(value)) {
        for (const v of value) {
          p.append(name, v);
        }
      } else {
        p.append(
          name,
          typeof value === "string" ? value : JSON.stringify(value),
        );
      }
    }
    return p;
  }

  get origin(): string {
    return (this.protocol ? this.protocol + "//" : "") + encodeHost(this.host);
  }

  get fullpath(): string {
    return encodePath(this.pathname) + this.search + encodeHash(this.hash);
  }

  get encodedAuth(): string {
    if (!this.auth) {
      return "";
    }
    const { username, password } = parseAuth(this.auth);
    return (
      encodeURIComponent(username) +
      (password ? ":" + encodeURIComponent(password) : "")
    );
  }

  get href(): string {
    const auth = this.encodedAuth;
    const originWithAuth =
      (this.protocol ? this.protocol + "//" : "") +
      (auth ? auth + "@" : "") +
      encodeHost(this.host);
    return this.hasProtocol && this.isAbsolute
      ? originWithAuth + this.fullpath
      : this.fullpath;
  }

  append(url: $URL) {
    if (url.hasProtocol) {
      throw new Error("Cannot append a URL with protocol");
    }

    Object.assign(this.query, url.query);

    if (url.pathname) {
      this.pathname =
        withTrailingSlash(this.pathname) + withoutLeadingSlash(url.pathname);
    }

    if (url.hash) {
      this.hash = url.hash;
    }
  }

  toJSON(): string {
    return this.href;
  }

  toString(): string {
    return this.href;
  }
}

/**
 * @deprecated use native URL with `new URL(input)` or `ufo.parseURL(input)`
 */
export function createURL(input: string): $URL {
  return new $URL(input);
}
```

## src/utils.ts

```ts
import { parseURL, stringifyParsedURL } from "./parse";
import { QueryObject, parseQuery, stringifyQuery, ParsedQuery } from "./query";
import {
  decode,
  decodePath,
  encodeHash,
  encodeHost,
  encodePath,
} from "./encoding";

const PROTOCOL_STRICT_REGEX = /^[\s\w\0+.-]{2,}:([/\\]{1,2})/;
const PROTOCOL_REGEX = /^[\s\w\0+.-]{2,}:([/\\]{2})?/;
const PROTOCOL_RELATIVE_REGEX = /^([/\\]\s*){2,}[^/\\]/;
const PROTOCOL_SCRIPT_RE = /^[\s\0]*(blob|data|javascript|vbscript):$/i;
const TRAILING_SLASH_RE = /\/$|\/\?|\/#/;
const JOIN_LEADING_SLASH_RE = /^\.?\//;

/**
 * Check if a path starts with `./` or `../`.
 *
 * @example
 * ```js
 * isRelative("./foo"); // true
 * ```
 *
 * @group utils
 */
export function isRelative(inputString: string) {
  return ["./", "../"].some((string_) => inputString.startsWith(string_));
}

export interface HasProtocolOptions {
  acceptRelative?: boolean;
  strict?: boolean;
}

export function hasProtocol(
  inputString: string,
  opts?: HasProtocolOptions,
): boolean;

/** @deprecated Same as { hasProtocol(inputString, { acceptRelative: true }) */
export function hasProtocol(
  inputString: string,
  acceptRelative: boolean,
): boolean;

/**
 * Checks if the input has a protocol.
 *
 * You can use `{ acceptRelative: true }` to accept relative URLs as valid protocol.
 *
 * @example
 *
 * ```js
 * hasProtocol('https://example.com'); // true
 *
 * hasProtocol("//example.com"); // false
 *
 * hasProtocol('//example.com', { acceptRelative: true });  // true
 *
 * hasProtocol("ftp://example.com"); // true
 *
 * hasProtocol('data:text/plain'); // true
 *
 * hasProtocol('data:text/plain', { strict: true }); // false
 * ```
 *
 * @group utils
 */
export function hasProtocol(
  inputString: string,
  opts: boolean | HasProtocolOptions = {},
): boolean {
  if (typeof opts === "boolean") {
    opts = { acceptRelative: opts };
  }
  if (opts.strict) {
    return PROTOCOL_STRICT_REGEX.test(inputString);
  }
  return (
    PROTOCOL_REGEX.test(inputString) ||
    (opts.acceptRelative ? PROTOCOL_RELATIVE_REGEX.test(inputString) : false)
  );
}

/**
 * Checks if the input protocol is any of the dangerous `blob:`, `data:`, `javascript`: or `vbscript:` protocols.
 *
 * @example
 *
 * ```js
 * isScriptProtocol("javascript:alert(1)"); // true
 *
 * isScriptProtocol("data:text/html,hello"); // true
 *
 * isScriptProtocol("blob:hello"); // true
 *
 * isScriptProtocol("vbscript:alert(1)"); // true
 *
 * isScriptProtocol("https://example.com"); // false
 * ```
 *
 * @group utils
 */
export function isScriptProtocol(protocol?: string) {
  return !!protocol && PROTOCOL_SCRIPT_RE.test(protocol);
}

/**
 * Checks if the input has a trailing slash.
 *
 * @example
 *
 * ```js
 * hasTrailingSlash("/foo/"); // true
 *
 * hasTrailingSlash("/foo"); // false
 *
 * hasTrailingSlash("/foo?query=true", true); // false
 *
 * hasTrailingSlash("/foo/?query=true", true); // true
 * ```
 *
 * @group utils
 */
export function hasTrailingSlash(
  input = "",
  respectQueryAndFragment?: boolean,
): boolean {
  if (!respectQueryAndFragment) {
    return input.endsWith("/");
  }
  return TRAILING_SLASH_RE.test(input);
}

/**
 * Removes the trailing slash from the URL or pathname.
 *
 * If second argument is `true`, it will only remove the trailing slash if it's not part of the query or fragment with cost of more expensive operations.
 *
 * @example
 *
 * ```js
 * withoutTrailingSlash("/foo/"); // "/foo"
 *
 * withoutTrailingSlash("/path/?query=true", true); // "/path?query=true"
 * ```
 *
 * @group utils
 */
export function withoutTrailingSlash(
  input = "",
  respectQueryAndFragment?: boolean,
): string {
  if (!respectQueryAndFragment) {
    return (hasTrailingSlash(input) ? input.slice(0, -1) : input) || "/";
  }
  if (!hasTrailingSlash(input, true)) {
    return input || "/";
  }
  let path = input;
  let fragment = "";
  const fragmentIndex = input.indexOf("#");
  if (fragmentIndex !== -1) {
    path = input.slice(0, fragmentIndex);
    fragment = input.slice(fragmentIndex);
  }
  const [s0, ...s] = path.split("?");
  const cleanPath = s0.endsWith("/") ? s0.slice(0, -1) : s0;
  return (
    (cleanPath || "/") + (s.length > 0 ? `?${s.join("?")}` : "") + fragment
  );
}

/**
 * Ensures the URL ends with a trailing slash.
 *
 * If second argument is `true`, it will only add the trailing slash if it's not part of the query or fragment with cost of more expensive operation.
 *
 * @example
 *
 * ```js
 * withTrailingSlash("/foo"); // "/foo/"
 *
 * withTrailingSlash("/path?query=true", true); // "/path/?query=true"
 * ```
 *
 * @group utils
 */
export function withTrailingSlash(
  input = "",
  respectQueryAndFragment?: boolean,
): string {
  if (!respectQueryAndFragment) {
    return input.endsWith("/") ? input : input + "/";
  }
  if (hasTrailingSlash(input, true)) {
    return input || "/";
  }
  let path = input;
  let fragment = "";
  const fragmentIndex = input.indexOf("#");
  if (fragmentIndex !== -1) {
    path = input.slice(0, fragmentIndex);
    fragment = input.slice(fragmentIndex);
    if (!path) {
      return fragment;
    }
  }
  const [s0, ...s] = path.split("?");
  return s0 + "/" + (s.length > 0 ? `?${s.join("?")}` : "") + fragment;
}

/**
 * Checks if the input has a leading slash (e.g. `/foo`).
 *
 * @group utils
 */
export function hasLeadingSlash(input = ""): boolean {
  return input.startsWith("/");
}

/**
 * Removes leading slash from the URL or pathname.
 *
 * @example
 *
 * ```js
 * withoutLeadingSlash("/foo"); // "foo"
 * ```
 *
 * @group utils
 */
export function withoutLeadingSlash(input = ""): string {
  return (hasLeadingSlash(input) ? input.slice(1) : input) || "/";
}

/**
 * Ensures the URL or pathname has a leading slash.
 *
 * @example
 *
 * ```js
 * withLeadingSlash("foo"); // "/foo"
 * ```
 *
 * @group utils
 */
export function withLeadingSlash(input = ""): string {
  return hasLeadingSlash(input) ? input : "/" + input;
}

/**
 * Removes double slashes from the URL.
 *
 * @example
 *
 * ```js
 * cleanDoubleSlashes("//foo//bar//"); // "/foo/bar/"
 *
 * cleanDoubleSlashes("http://example.com/analyze//http://localhost:3000//");
 * // Returns "http://example.com/analyze/http://localhost:3000/"
 * ```
 *
 * @group utils
 */
export function cleanDoubleSlashes(input = ""): string {
  return input
    .split("://")
    .map((string_) => string_.replace(/\/{2,}/g, "/"))
    .join("://");
}

/**
 * Ensures the URL or pathname starts with base.
 *
 * If input already starts with base, it will not be added again.
 *
 * @example
 *
 * ```js
 * withBase("/foo/bar", "/foo"); // "/foo/bar"
 *
 * withBase("/foo/bar", "/baz"); // "/baz/foo/bar"
 * ```
 *
 * @group utils
 */
export function withBase(input: string, base: string) {
  if (isEmptyURL(base) || hasProtocol(input)) {
    return input;
  }
  const _base = withoutTrailingSlash(base);
  if (input.startsWith(_base)) {
    const nextChar = input[_base.length];
    // Ensure '/admin-dashboard' is not considered as having base '/admin/'
    if (!nextChar || nextChar === "/" || nextChar === "?") {
      return input;
    }
  }
  return joinURL(_base, input);
}

/**
 * Removes the base from the URL or pathname.
 *
 * If input does not start with base, it will not be removed.
 *
 * @example
 *
 * ```js
 * withoutBase("/foo/bar", "/foo"); // "/bar"
 * ```
 *
 * @group utils
 */
export function withoutBase(input: string, base: string) {
  if (isEmptyURL(base)) {
    return input;
  }
  const _base = withoutTrailingSlash(base);
  if (!input.startsWith(_base)) {
    return input;
  }
  // Ensure '/admin-dashboard' is not considered as having base '/admin/'
  const nextChar = input[_base.length];
  if (nextChar && nextChar !== "/" && nextChar !== "?") {
    return input;
  }
  // Collapse leading slashes to prevent protocol-relative URL injection
  // e.g. withoutBase("/legacy//evil.com", "/legacy") must not return "//evil.com"
  const trimmed = input.slice(_base.length).replace(/^\/+/, "");
  return "/" + trimmed;
}

/**
 * Add/Replace the query section of the URL.
 *
 * @example
 *
 * ```js
 * withQuery("/foo?page=a", { token: "secret" }); // "/foo?page=a&token=secret"
 * ```
 *
 * @group utils
 */
export function withQuery(input: string, query: QueryObject): string {
  const parsed = parseURL(input);
  const mergedQuery = { ...parseQuery(parsed.search), ...query };
  parsed.search = stringifyQuery(mergedQuery);
  return stringifyParsedURL(parsed);
}

/**
 * Removes the query section of the URL.
 *
 * @example
 *
 * ```js
 * filterQuery("/foo?bar=1&baz=2", (key) => key !== "bar"); // "/foo?baz=2"
 * ```
 *
 * @group utils
 */
export function filterQuery(
  input: string,
  predicate: (key: string, value: string | string[]) => boolean,
): string {
  if (!input.includes("?")) {
    return input;
  }

  const parsed = parseURL(input);
  const query = parseQuery(parsed.search);
  const filteredQuery = Object.fromEntries(
    Object.entries(query).filter(([key, value]) => predicate(key, value)),
  );
  parsed.search = stringifyQuery(filteredQuery);
  return stringifyParsedURL(parsed);
}

/**
 * Parses and decodes the query object of an input URL into an object.
 *
 * @example
 *
 * ```js
 * getQuery("http://foo.com/foo?test=123&unicode=%E5%A5%BD");
 * // { test: "123", unicode: "好" }
 * ```
 * @group utils
 */
export function getQuery<T extends ParsedQuery = ParsedQuery>(
  input: string,
): T {
  return parseQuery<T>(parseURL(input).search);
}

/**
 * Checks if the input URL is empty or `/`.
 *
 * @group utils
 */
export function isEmptyURL(url: string) {
  return !url || url === "/";
}

/**
 * Checks if the input URL is neither empty nor `/`.
 *
 * @group utils
 */
export function isNonEmptyURL(url: string) {
  return url && url !== "/";
}

/**
 * Joins multiple URL segments into a single URL.
 *
 * @example
 *
 * ```js
 * joinURL("a", "/b", "/c"); // "a/b/c"
 * ```
 *
 * @group utils
 */
export function joinURL(base: string, ...input: string[]): string {
  let url = base || "";

  for (const segment of input.filter((url) => isNonEmptyURL(url))) {
    if (url) {
      // TODO: Handle .. when joining
      const _segment = segment.replace(JOIN_LEADING_SLASH_RE, "");
      url = withTrailingSlash(url) + _segment;
    } else {
      url = segment;
    }
  }

  return url;
}

/**
 * Joins multiple URL segments into a single URL and also handles relative paths with `./` and `../`.
 *
 * @example
 *
 * ```js
 * joinRelativeURL("/a", "../b", "./c"); // "/b/c"
 * ```
 *
 * @group utils
 */
export function joinRelativeURL(..._input: string[]): string {
  // Inlined regex to increase browser compatibility
  const JOIN_SEGMENT_SPLIT_RE = /\/(?!\/)/;

  const input = _input.filter(Boolean);

  const segments: string[] = [];

  let segmentsDepth = 0;

  for (const i of input) {
    if (!i || i === "/") {
      continue;
    }
    for (const [sindex, s] of i.split(JOIN_SEGMENT_SPLIT_RE).entries()) {
      if (!s || s === ".") {
        continue;
      }
      if (s === "..") {
        if (segments.length === 1 && hasProtocol(segments[0])) {
          continue;
        }
        segments.pop();
        segmentsDepth--;
        continue;
      }
      // eslint-disable-next-line unicorn/prefer-at
      if (sindex === 1 && segments[segments.length - 1]?.endsWith(":/")) {
        segments[segments.length - 1] += "/" + s;
        continue;
      }
      segments.push(s);
      segmentsDepth++;
    }
  }

  let url = segments.join("/");

  if (segmentsDepth >= 0) {
    // Preserve leading slash
    if (input[0]?.startsWith("/") && !url.startsWith("/")) {
      url = "/" + url;
    } else if (input[0]?.startsWith("./") && !url.startsWith("./")) {
      url = "./" + url;
    }
  } else {
    // Add relative prefix
    url = "../".repeat(-1 * segmentsDepth) + url;
  }

  // Preserve trailing slash
  // eslint-disable-next-line unicorn/prefer-at
  if (input[input.length - 1]?.endsWith("/") && !url.endsWith("/")) {
    url += "/";
  }

  return url;
}

/**
 * Adds or replaces the URL protocol to `http://`.
 *
 * @example
 *
 * ```js
 * withHttp("https://example.com"); // http://example.com
 * ```
 *
 * @group utils
 */
export function withHttp(input: string): string {
  return withProtocol(input, "http://");
}

/**
 * Adds or replaces the URL protocol to `https://`.
 *
 * @example
 *
 * ```js
 * withHttps("http://example.com"); // https://example.com
 * ```
 *
 * @group utils
 */
export function withHttps(input: string): string {
  return withProtocol(input, "https://");
}

/**
 * Removes the protocol from the input.
 *
 * @example
 * ```js
 * withoutProtocol("http://example.com"); // "example.com"
 * ```
 */
export function withoutProtocol(input: string): string {
  return withProtocol(input, "");
}

/**
 * Adds or replaces protocol of the input URL.
 *
 * @example
 * ```js
 * withProtocol("http://example.com", "ftp://"); // "ftp://example.com"
 * ```
 *
 * @group utils
 */
export function withProtocol(input: string, protocol: string): string {
  let match = input.match(PROTOCOL_REGEX);
  if (!match) {
    match = input.match(/^\/{2,}/);
  }
  if (!match) {
    return protocol + input;
  }
  return protocol + input.slice(match[0].length);
}

/**
 * Normalizes the input URL:
 *
 * - Ensures the URL is properly encoded
 * - Ensures pathname starts with a slash
 * - Preserves protocol/host if provided
 *
 * @example
 *
 * ```js
 * normalizeURL("test?query=123 123#hash, test");
 * // Returns "test?query=123%20123#hash,%20test"
 *
 * normalizeURL("http://localhost:3000");
 * // Returns "http://localhost:3000"
 * ```
 *
 * @group utils
 */
export function normalizeURL(input: string): string {
  const parsed = parseURL(input);
  parsed.pathname = encodePath(decodePath(parsed.pathname));
  parsed.hash = encodeHash(decode(parsed.hash));
  parsed.host = encodeHost(decode(parsed.host));
  parsed.search = stringifyQuery(parseQuery(parsed.search));
  return stringifyParsedURL(parsed);
}

/**
 * Resolves multiple URL segments into a single URL.
 *
 * @example
 *
 * ```js
 * resolveURL("http://foo.com/foo?test=123#token", "bar", "baz");
 * // Returns "http://foo.com/foo/bar/baz?test=123#token"
 * ```
 *
 * @group utils
 */
export function resolveURL(base = "", ...inputs: string[]): string {
  if (typeof base !== "string") {
    throw new TypeError(
      `URL input should be string received ${typeof base} (${base})`,
    );
  }

  const filteredInputs = inputs.filter((input) => isNonEmptyURL(input));

  if (filteredInputs.length === 0) {
    return base;
  }

  const url = parseURL(base);

  for (const inputSegment of filteredInputs) {
    const urlSegment = parseURL(inputSegment);

    // Append path
    if (urlSegment.pathname) {
      url.pathname =
        withTrailingSlash(url.pathname) +
        withoutLeadingSlash(urlSegment.pathname);
    }

    // Override hash
    if (urlSegment.hash && urlSegment.hash !== "#") {
      url.hash = urlSegment.hash;
    }

    // Append search
    if (urlSegment.search && urlSegment.search !== "?") {
      if (url.search && url.search !== "?") {
        const queryString = stringifyQuery({
          ...parseQuery(url.search),
          ...parseQuery(urlSegment.search),
        });
        url.search = queryString.length > 0 ? "?" + queryString : "";
      } else {
        url.search = urlSegment.search;
      }
    }
  }

  return stringifyParsedURL(url);
}

/**
 * Check if two paths are equal or not. Trailing slash and encoding are normalized before comparison.
 *
 * @example
 * ```js
 * isSamePath("/foo", "/foo/"); // true
 * ```
 *
 * @group utils
 */
export function isSamePath(p1: string, p2: string) {
  return decode(withoutTrailingSlash(p1)) === decode(withoutTrailingSlash(p2));
}

interface CompareURLOptions {
  trailingSlash?: boolean;
  leadingSlash?: boolean;
  encoding?: boolean;
}

/**
 *  Checks if two paths are equal regardless of encoding, trailing slash, and leading slash differences.
 *
 * You can make slash check strict by setting `{ trailingSlash: true, leadingSlash: true }` as options.
 *
 * You can make encoding check strict by setting `{ encoding: true }` as options.
 *
 * @example
 *
 * ```js
 * isEqual("/foo", "foo"); // true
 * isEqual("foo/", "foo"); // true
 * isEqual("/foo bar", "/foo%20bar"); // true
 *
 * // Strict compare
 * isEqual("/foo", "foo", { leadingSlash: true }); // false
 * isEqual("foo/", "foo", { trailingSlash: true }); // false
 * isEqual("/foo bar", "/foo%20bar", { encoding: true }); // false
 * ```
 *
 * @group utils
 */
export function isEqual(a: string, b: string, options: CompareURLOptions = {}) {
  if (!options.trailingSlash) {
    a = withTrailingSlash(a);
    b = withTrailingSlash(b);
  }
  if (!options.leadingSlash) {
    a = withLeadingSlash(a);
    b = withLeadingSlash(b);
  }
  if (!options.encoding) {
    a = decode(a);
    b = decode(b);
  }
  return a === b;
}

/**
 * Adds or replaces the fragment section of the URL.
 *
 * @example
 *
 * ```js
 * withFragment("/foo", "bar"); // "/foo#bar"
 * withFragment("/foo#bar", "baz"); // "/foo#baz"
 * withFragment("/foo#bar", ""); // "/foo"
 * ```
 *
 * @group utils
 */
export function withFragment(input: string, hash: string): string {
  if (!hash || hash === "#") {
    return input;
  }
  const parsed = parseURL(input);
  parsed.hash = hash === "" ? "" : "#" + encodeHash(hash);
  return stringifyParsedURL(parsed);
}

/**
 * Removes the fragment section from the URL.
 *
 * @example
 *
 * ```js
 * withoutFragment("http://example.com/foo?q=123#bar")
 * // Returns "http://example.com/foo?q=123"
 * ```
 *
 * @group utils
 */
export function withoutFragment(input: string): string {
  return stringifyParsedURL({ ...parseURL(input), hash: "" });
}

/**
 * Removes the host from the URL while preserving everything else.
 *
 * @example
 * ```js
 * withoutHost("http://example.com/foo?q=123#bar")
 * // Returns "/foo?q=123#bar"
 * ```
 *
 * @group utils
 */
export function withoutHost(input: string) {
  const parsed = parseURL(input);
  return (parsed.pathname || "/") + parsed.search + parsed.hash;
}
```

# 3. Test files

## test/base.test.ts

```ts
import { describe, expect, test } from "vitest";
import { withBase, withoutBase } from "../src";

describe("withBase", () => {
  const tests = [
    { base: "/", input: "/", out: "/" },
    { base: "/foo", input: "", out: "/foo" },
    { base: "/foo/", input: "/", out: "/foo" },
    { base: "/foo", input: "/bar", out: "/foo/bar" },
    { base: "/base/", input: "/base", out: "/base" },
    { base: "/base", input: "/base/", out: "/base/" },
    { base: "/base", input: "/base/a", out: "/base/a" },
    { base: "/base/", input: "/base/a", out: "/base/a" },
    { base: "/base/", input: "https://test.com", out: "https://test.com" },
    { base: "/", input: "https://test.com", out: "https://test.com" },
    {
      base: "/admin/",
      input: "/admin-dashboard",
      out: "/admin/admin-dashboard",
    },
    {
      base: "/admin/",
      input: "/admin/admin-dashboard",
      out: "/admin/admin-dashboard",
    },
    {
      base: "/admin",
      input: "/admin-dashboard",
      out: "/admin/admin-dashboard",
    },
    { base: "/admin/", input: "/admin/dashboard", out: "/admin/dashboard" },
  ];

  for (const t of tests) {
    test(JSON.stringify(t.base) + " + " + JSON.stringify(t.input), () => {
      expect(withBase(t.input, t.base)).toBe(t.out);
    });
  }
});

describe("withoutBase", () => {
  const tests = [
    { base: "/", input: "/", out: "/" },
    { base: "/foo", input: "/", out: "/" },
    { base: "/foo/", input: "/", out: "/" },
    { base: "/foo", input: "/bar", out: "/bar" },
    { base: "/base/", input: "/base", out: "/" },
    { base: "/base", input: "/base/", out: "/" },
    { base: "/base", input: "/base/a", out: "/a" },
    { base: "/base/", input: "/base/a", out: "/a" },
    { base: "/base/a/", input: "/base/a", out: "/" },
    { base: "/", input: "/test/", out: "/test/" },
    { base: "/", input: "/?test", out: "/?test" },
    { base: "/api", input: "/api?test", out: "/?test" },
    { base: "/base/", input: "https://test.com", out: "https://test.com" },
    { base: "/", input: "https://test.com", out: "https://test.com" },
    { base: "/admin/", input: "/admin-dashboard", out: "/admin-dashboard" },
    {
      base: "/admin/",
      input: "/admin/admin-dashboard",
      out: "/admin-dashboard",
    },
    { base: "/admin", input: "/admin-dashboard", out: "/admin-dashboard" },
    { base: "/admin/", input: "/admin/dashboard", out: "/dashboard" },
    // Collapse leading "//" to prevent protocol-relative URL injection
    { base: "/legacy", input: "/legacy//evil.com", out: "/evil.com" },
    { base: "/legacy/", input: "/legacy//evil.com", out: "/evil.com" },
    { base: "/legacy", input: "/legacy///evil.com", out: "/evil.com" },
    { base: "/legacy", input: "/legacy//", out: "/" },
  ];

  for (const t of tests) {
    test(JSON.stringify(t.input) + "-" + JSON.stringify(t.base), () => {
      expect(withoutBase(t.input, t.base)).toBe(t.out);
    });
  }
});
```

## test/double-slash.test.ts

```ts
import { describe, expect, test } from "vitest";
import { cleanDoubleSlashes } from "../src";

describe("cleanDoubleSlashes", () => {
  const tests = {
    "//foo//bar//": "/foo/bar/",
    "http://foo.com//": "http://foo.com/",
    "http://foo.com/bar//foo/": "http://foo.com/bar/foo/",
    "http://example.com/analyze//http://localhost:3000//":
      "http://example.com/analyze/http://localhost:3000/",
  };

  for (const input in tests) {
    test(input, () => {
      expect(cleanDoubleSlashes(input)).toBe(tests[input]);
    });
  }

  test("no input", () => {
    expect(cleanDoubleSlashes()).toBe("");
  });
});
```

## test/encoding.test.ts

```ts
import { describe, expect, test } from "vitest";
import {
  encode,
  encodeHash,
  encodeQueryValue,
  encodeQueryKey,
  encodePath,
  encodeParam,
  decode,
  decodeQueryKey,
} from "../src/";

describe("encode", () => {
  const tests = [
    {
      input: "https://www.example.com/path/to/file.html",
      out: "https://www.example.com/path/to/file.html",
    },
    {
      input: "https://www.example.com/path/to/file.html?foo=bar",
      out: "https://www.example.com/path/to/file.html?foo=bar",
    },
    {
      input: "https://www.example.com/path/to/file.html?foo=bar&baz=qux",
      out: "https://www.example.com/path/to/file.html?foo=bar&baz=qux",
    },
    {
      input: "https://www.example.com/path/to/file.html#section1",
      out: "https://www.example.com/path/to/file.html#section1",
    },
    {
      input: "https://www.example.com/path/to/file.html#section1&section2",
      out: "https://www.example.com/path/to/file.html#section1&section2",
    },
    {
      input: "https://www.example.com/My Path/File.html",
      out: "https://www.example.com/My%20Path/File.html",
    },
    {
      input: "https://www.example.com/file.html?foo=bar|baz",
      out: "https://www.example.com/file.html?foo=bar|baz",
    },
    {
      input: "https://www.example.com/file.html#section1|section2",
      out: "https://www.example.com/file.html#section1|section2",
    },
    {
      input: "https://www.example.com/file.html?foo=bar&baz=qux|quux",
      out: "https://www.example.com/file.html?foo=bar&baz=qux|quux",
    },
    {
      input: "https://www.example.com/file.html#section1&section2|section3",
      out: "https://www.example.com/file.html#section1&section2|section3",
    },
  ];

  for (const t of tests) {
    test(t.input, () => {
      expect(encode(t.input)).toStrictEqual(t.out);
    });
  }
});

describe("encodeHash", () => {
  const tests = [
    { input: "", output: "" },
    { input: "hello", output: "hello" },
    { input: "{}^", output: "{}^" },
    {
      input: "!@#$%&*()-_=+[]{};:'\",.<>/?`~",
      output: "!@#$%25&*()-_=+%5B%5D{};:'%22,.%3C%3E/?%60~",
    },
    { input: "+=&", output: "+=&" },
    { input: "abc{def}ghi^jkl", output: "abc{def}ghi^jkl" },
  ];

  for (const t of tests) {
    test(t.input.toString(), () => {
      expect(encodeHash(t.input)).toStrictEqual(t.output);
    });
  }
});

describe("encodeQueryValue", () => {
  const tests = [
    { input: "hello world", out: "hello+world" },
    { input: "hello+world", out: "hello%2Bworld" },
    { input: "key=value", out: "key=value" },
    { input: true, out: "true" },
    { input: 42, out: "42" },
    { input: "a=1&b=2", out: "a=1%26b=2" },
    {
      input: ["apple", "banana", "cherry"],
      out: "apple,banana,cherry",
    },
    {
      input: String.raw`!@#$%^&*()_+{}[]|\:;<>,./?`,
      out: "!@%23$%25^%26*()_%2B%7B%7D%5B%5D|%5C:;%3C%3E,.%2F?",
    },
  ];

  for (const t of tests) {
    test(t.input.toString(), () => {
      expect(encodeQueryValue(t.input.toString())).toStrictEqual(t.out);
    });
  }
});

describe("encodeQueryKey", () => {
  const tests = [
    { input: "key", out: "key" },
    { input: "key=value", out: "key%3Dvalue" },
    { input: 123, out: "123" },
    { input: "=value", out: "%3Dvalue" },
  ];

  for (const t of tests) {
    test(t.input.toString(), () => {
      expect(encodeQueryKey(t.input.toString())).toStrictEqual(t.out);
    });
  }
});

describe("encodePath", () => {
  const tests = [
    { input: "path/to/resource", out: "path/to/resource" },
    { input: "/path/to/resource", out: "/path/to/resource" },
    { input: "path?query=value", out: "path%3Fquery=value" },
    { input: "path#hash", out: "path%23hash" },
    { input: "path&param=value", out: "path%26param=value" },
    { input: "path+to+resource", out: "path%2Bto%2Bresource" },
    { input: "path/to/resource/", out: "path/to/resource/" },
    { input: "path/to/re source", out: "path/to/re%20source" },
    { input: "p@th", out: "p@th" },
    { input: "path/to/resource/file.txt", out: "path/to/resource/file.txt" },
  ];

  for (const t of tests) {
    test(t.input, () => {
      expect(encodePath(t.input)).toStrictEqual(t.out);
    });
  }
});

describe("encodeParam", () => {
  const tests = [
    { input: "hello world", out: "hello%20world" },
    { input: "a/b", out: "a%2Fb" },
    { input: "1+2=3", out: "1%2B2=3" },
    { input: "áéíóú", out: "%C3%A1%C3%A9%C3%AD%C3%B3%C3%BA" },
    {
      input: String.raw`!@#$%^&*()_-+=[]{}\|;:'",.<>/?`,
      out: "!@%23$%25%5E%26*()_-%2B=%5B%5D%7B%7D%5C|;:'%22,.%3C%3E%2F%3F",
    },
    { input: 123, out: "123" },
    { input: true, out: "true" },
  ];

  for (const t of tests) {
    test(t.input.toString(), () => {
      expect(encodeParam(t.input.toString())).toStrictEqual(t.out);
    });
  }
});

describe("decode", () => {
  const tests = [
    { input: "%7B%7D%5E", out: "{}^" },
    { input: "%2B%3D%26", out: "+=&" },
    {
      input:
        "!%40%23%24%25%26%2A%28%29-_%3D%2B%5B%5D%7B%7D%3B%3A%27%22%2C.%3C%3E%2F%3F%60%7C%5C%22",
      out: '!@#$%&*()-_=+[]{};:\'",.<>/?`|\\"',
    },
    { input: "hello%20world", out: "hello world" },
    {
      input: "%3Fkey%3Dvalue%26anotherKey%3DanotherValue",
      out: "?key=value&anotherKey=anotherValue",
    },
    {
      input: "http%3A%2F%2Fexample.com%2Fpage%3Fid%3D123%23details",
      out: "http://example.com/page?id=123#details",
    },
    { input: "foo%2Bbar%2Bbaz", out: "foo+bar+baz" },
  ];

  for (const t of tests) {
    test(t.input.toString(), () => {
      expect(decode(t.input.toString())).toStrictEqual(t.out);
    });
  }
});

describe("decodeQueryKey", () => {
  const tests = [
    { input: "key", out: "key" },
    { input: "key%3Dvalue", out: "key=value" },
    { input: "123", out: "123" },
    { input: "%3Dvalue", out: "=value" },
    { input: "key+with+space", out: "key with space" },
    { input: "key%2bwith%2bplus", out: "key+with+plus" },
  ];

  for (const t of tests) {
    test(t.input.toString(), () => {
      expect(decodeQueryKey(t.input.toString())).toStrictEqual(t.out);
    });
  }
});
```

## test/is-same.test.ts

```ts
import { describe, expect, test } from "vitest";
import { isSamePath } from "../src";

describe("isSamePath", () => {
  const samePaths = [
    ["/foo", "/foo"],
    ["/foo", "/foo/"],
    ["/", ""],
    ["/%D1%82%D0%B5%D1%81%D1%82", "/тест"],
  ];

  const notSamePaths = [["/foo", "/bar"]];

  for (const [u1, u2] of samePaths) {
    test(u1 + " == " + u2, () => {
      expect(isSamePath(u1, u2)).toBe(true);
    });
  }

  for (const [u1, u2] of notSamePaths) {
    test(u1 + " != " + u2, () => {
      expect(isSamePath(u1, u2)).toBe(false);
    });
  }
});
```

## test/join.test.ts

```ts
import { describe, expect, test } from "vitest";
import { joinURL, joinRelativeURL } from "../src";

const joinURLTests = [
  { input: [], out: "" },
  { input: ["/"], out: "/" },
  { input: [undefined, "./"], out: "./" },
  { input: ["./", "a"], out: "./a" },
  { input: ["./a", "./b"], out: "./a/b" },
  { input: ["/a"], out: "/a" },
  { input: ["a", "b"], out: "a/b" },
  { input: ["/", "/b"], out: "/b" },
  { input: ["a", "b/", "c"], out: "a/b/c" },
  { input: ["a", "b/", "/c"], out: "a/b/c" },
  { input: ["/", "./"], out: "/" },
  { input: ["/", "./foo"], out: "/foo" },
  { input: ["/", "./foo/"], out: "/foo/" },
  { input: ["/", "./foo", "bar"], out: "/foo/bar" },
  {
    input: ["https://google.com/", "./foo", "/bar"],
    out: "https://google.com/foo/bar",
  },
  {
    input: ["//google.com/", "./foo", "/bar"],
    out: "//google.com/foo/bar",
  },
] as const;

describe("joinURL", () => {
  for (const t of joinURLTests) {
    test(`joinURL(${t.input.map((i) => JSON.stringify(i)).join(", ")}) === ${JSON.stringify(t.out)}`, () => {
      expect(joinURL(...(t.input as any[]))).toBe(t.out);
    });
  }
});

describe("joinRelativeURL", () => {
  const relativeTests = [
    ...joinURLTests,
    // Relative with ../
    { input: ["/a", "../b"], out: "/b" },
    { input: ["/a/b/c", "../../d"], out: "/a/d" },
    { input: ["/a", "../../d"], out: "/d" },
    { input: ["/a", ".././../d"], out: "/d" },
    { input: ["/a", "../../../d"], out: "../d" },
    { input: ["/a/b", "../../../d"], out: "/d" },
    { input: ["../a", "../b"], out: "b" },
    { input: ["../a", "./../b"], out: "b" },
    { input: ["../a", "./../../b"], out: "../b" },
    { input: ["../a", "../../../b"], out: "../../b" },
    { input: ["../a", "../../../../b"], out: "../../../b" },
    { input: ["../a/", "../b"], out: "b" },
    {
      input: ["https://google.com/", "../foo"],
      out: "https://google.com/foo",
    },
  ];

  for (const t of relativeTests) {
    test(`joinRelativeURL(${t.input.map((i) => JSON.stringify(i)).join(", ")}) === ${JSON.stringify(t.out)}`, () => {
      expect(joinRelativeURL(...(t.input as string[]))).toBe(t.out);
    });
  }
});
```

## test/normalize.test.ts

```ts
import { describe, expect, test } from "vitest";
import { normalizeURL, withoutTrailingSlash } from "../src";

describe("normalizeURL", () => {
  const tests = {
    "http://foo.com": "http://foo.com",
    "http://foo.com/bar": "http://foo.com/bar",
    "proto://path/to": "proto://path/to",
    "/bar": "/bar",
    bar: "bar",
    "./": "./",
    ".": ".",
    "": "",
    "./foo": "./foo",
    ".#hash": ".#hash",
    ".?foo=123": ".?foo=123",
    "./?foo=123#hash": "./?foo=123#hash",
    "/test?query=123#hash": "/test?query=123#hash",
    "test?query=123#hash": "test?query=123#hash",
    "/%c": "/%25c",
    "/%": "/%25",
    "/test%2Bfile.txt": "/test%2Bfile.txt",
    "http://foo.com/test?query=123#hash": "http://foo.com/test?query=123#hash",
    "http://localhost:3000": "http://localhost:3000",
    "http://my_email%40gmail.com:password@www.my_site.com":
      "http://my_email%40gmail.com:password@www.my_site.com",
    "/test?query=123,123#hash, test": "/test?query=123,123#hash,%20test",
    "http://test.com/%C3%B6?foo=تست":
      "http://test.com/%C3%B6?foo=%D8%AA%D8%B3%D8%AA",
    "/http:/": "/http:/",
    "http://[2001:db8:85a3:8d3:1319:8a2e:370:7348]/":
      "http://[2001:db8:85a3:8d3:1319:8a2e:370:7348]/",
    "http://localhost/?redirect=http:%2F%2Fgoogle.com?q=test":
      "http://localhost/?redirect=http:%2F%2Fgoogle.com?q=test",
    "http://localhost/?email=some+v1@email.com":
      "http://localhost/?email=some+v1@email.com",
    "http://localhost/?email=some%2Bv1%40email.com":
      "http://localhost/?email=some%2Bv1@email.com",
    "http://localhost/abc/deg%2F%2Ftest?email=some+v1@email.com":
      "http://localhost/abc/deg%2F%2Ftest?email=some+v1@email.com",
    "http://localhost/abc/deg%2f%3f%26?email=some+v1@email.com&foo=bar":
      "http://localhost/abc/deg%2F%3F%26?email=some+v1@email.com&foo=bar",
    "http://example.com/foo\\bar": "http://example.com/foo/bar",
    "\0http://google.com": "http://google.com",
  };

  const validURLS = [
    "http://foo.com/blah_blah",
    "http://foo.com/blah_blah/",
    "http://foo.com/blah_blah_(wikipedia)",
    "http://foo.com/blah_blah_(wikipedia)_(again)",
    "http://www.example.com/wpstyle/?p=364",
    "https://www.example.com/foo/?bar=baz&inga=42&quux",
    "http://✪df.ws/123",
    "http://userid:password@example.com:8080",
    "http://userid:password@example.com:8080/",
    "http://userid@example.com",
    "http://userid@example.com/",
    "http://userid@example.com:8080",
    "http://userid@example.com:8080/",
    "http://userid:password@example.com",
    "http://userid:password@example.com/",
    "http://142.42.1.1/",
    "http://142.42.1.1:8080/",
    "http://➡.ws/䨹",
    "http://⌘.ws",
    "http://⌘.ws/",
    "http://foo.com/blah_(wikipedia)#cite-1",
    "http://foo.com/blah_(wikipedia)_blah#cite-1",
    "http://foo.com/unicode_(✪)_in_parens",
    "http://foo.com/(something)?after=parens",
    "http://☺.damowmow.com/",
    "http://code.google.com/events/#&product=browser",
    "http://j.mp",
    "ftp://foo.bar/baz",
    // 'http://foo.bar/?q=Tes +URL-encoded stuff#FOO bAR+BAZ',
    "http://مثال.إختبار",
    "http://例子.测试",
    "http://उदाहरण.परीक्षा",
    // 'http://-.~_!$&\'() * +,;=:% 40: 80 % 2f:::::: @example.com',
    "http://1337.net",
    "http://a.b-c.de",
    "http://223.255.255.254",
  ];

  for (const input in tests) {
    test(input, () => {
      expect(normalizeURL(input)).toBe(tests[input]);
    });
  }

  for (const input of validURLS) {
    test(input, () => {
      expect(withoutTrailingSlash(normalizeURL(input))).toBe(
        withoutTrailingSlash(new URL(input).href),
      );
    });
  }
});
```

## test/parse.test.ts

```ts
import { describe, expect, test } from "vitest";
import { parseURL, parseHost, parseFilename } from "../src";

describe("parseURL", () => {
  const tests = [
    {
      input: "//test",
      out: {
        auth: "",
        hash: "",
        host: "test",
        pathname: "",
        protocol: "",
        search: "",
      },
    },
    {
      input: "https://test.com",
      out: {
        auth: "",
        hash: "",
        host: "test.com",
        pathname: "",
        protocol: "https:",
        search: "",
      },
    },
    {
      input: "http://test.com?foo=bar",
      out: {
        auth: "",
        hash: "",
        host: "test.com",
        pathname: "",
        protocol: "http:",
        search: "?foo=bar",
      },
    },
    { input: "/test", out: { hash: "", pathname: "/test", search: "" } },
    {
      input: "file:///home/user",
      out: {
        auth: "",
        hash: "",
        host: "",
        pathname: "/home/user",
        protocol: "file:",
        search: "",
      },
    },
    {
      input: "file:///C:/home/user",
      out: {
        auth: "",
        hash: "",
        host: "",
        pathname: "C:/home/user",
        protocol: "file:",
        search: "",
      },
    },
    {
      input: "https://test.com/t:est",
      out: {
        auth: "",
        hash: "",
        host: "test.com",
        pathname: "/t:est",
        protocol: "https:",
        search: "",
      },
    },
    {
      input: String.raw`https://host.name\@foo.bar/meme3.php?url=http://0.0.0.0/2.svg`,
      out: {
        auth: "",
        hash: "",
        host: "host.name",
        pathname: "/@foo.bar/meme3.php",
        protocol: "https:",
        search: "?url=http://0.0.0.0/2.svg",
      },
    },
    {
      input: "javascript:alert('hello')",
      out: {
        protocol: "javascript:",
        auth: "",
        host: "",
        href: "javascript:alert('hello')",
        pathname: "alert('hello')",
        search: "",
        hash: "",
      },
    },
    {
      input: "\0javascrIpt:alert('hello')",
      out: {
        protocol: "javascript:",
        auth: "",
        host: "",
        href: "javascrIpt:alert('hello')",
        pathname: "alert('hello')",
        search: "",
        hash: "",
      },
    },
    {
      input: "https://domain.test:3000#owo",
      out: {
        protocol: "https:",
        auth: "",
        host: "domain.test:3000",
        pathname: "",
        search: "",
        hash: "#owo",
      },
    },
    {
      input: "Https://domain.test:3000#owo",
      out: {
        protocol: "https:",
        auth: "",
        host: "domain.test:3000",
        pathname: "",
        search: "",
        hash: "#owo",
      },
    },
    {
      input: "data:image/png;base64,aaa//bbbbbb/ccc",
      out: {
        protocol: "data:",
        auth: "",
        host: "",
        href: "data:image/png;base64,aaa//bbbbbb/ccc",
        pathname: "image/png;base64,aaa//bbbbbb/ccc",
        search: "",
        hash: "",
      },
    },
    {
      input: "blob:https://video_url",
      out: {
        protocol: "blob:",
        auth: "",
        host: "",
        href: "blob:https://video_url",
        pathname: "https://video_url",
        search: "",
        hash: "",
      },
    },
    {
      input: "\0https://invalid.com",
      out: {
        protocol: "https:",
        auth: "",
        host: "invalid.com",
        pathname: "",
        search: "",
        hash: "",
      },
    },
    {
      input: "\0javascript:alert('hello')",
      out: {
        protocol: "javascript:",
        auth: "",
        host: "",
        href: "javascript:alert('hello')",
        pathname: "alert('hello')",
        search: "",
        hash: "",
      },
    },
  ];

  for (const t of tests) {
    test(t.input.toString(), () => {
      expect(structuredClone(parseURL(t.input))).toEqual(t.out);
    });
  }
});

describe("parseHost", () => {
  const tests = [
    { input: "localhost:3000", out: { hostname: "localhost", port: "3000" } },
    { input: "google.com", out: { hostname: "google.com", port: undefined } },
  ];

  for (const t of tests) {
    test(t.input, () => {
      expect(parseHost(t.input)).toStrictEqual(t.out);
    });
  }
});

describe("parseFilename", () => {
  const tests = [
    { input: ["/path/to/filename.ext", false], out: "filename.ext" },
    { input: ["/path/to/.hidden-file", false], out: ".hidden-file" },
    { input: ["/path/to/dir/", false], out: undefined },
    { input: [".", false], out: undefined },
    { input: ["/", false], out: undefined },
    { input: ["", false], out: undefined },
    {
      input: ["http://example.com/path/to/filename.ext", false],
      out: "filename.ext",
    },
    {
      input: ["http://example.com/path/to/filename.ext?query=true", false],
      out: "filename.ext",
    },
    {
      input: ["http://example.com/path/to/filename.ext#hash", false],
      out: "filename.ext",
    },
    {
      input: ["http://example.com/path/to/filename.ext?query=true#hash", false],
      out: "filename.ext",
    },
    {
      input: [
        "http://example.com/path/to/filename.ext/?query=true#hash",
        false,
      ],
      out: undefined,
    },
    { input: ["http://example.com/path/to/dir/", false], out: undefined },
    {
      input: ["http://example.com/path/to/dir/?query=true#hash", false],
      out: undefined,
    },
    { input: ["http://example.com/path/to/dir/#hash", false], out: undefined },
    { input: ["http://example.com", false], out: undefined },
    {
      input: ["ftp://example.com/path/to/filename.ext", false],
      out: "filename.ext",
    },
    { input: ["file:///path/to/filename.ext", false], out: "filename.ext" },
    { input: ["/path/to/filename.ext", true], out: "filename.ext" },
    { input: ["/path/to/.hidden-file", true], out: undefined },
    { input: ["/path/to/dir/", true], out: undefined },
    { input: [".", true], out: undefined },
    { input: ["/", true], out: undefined },
    { input: ["", true], out: undefined },
    {
      input: ["http://example.com/path/to/filename.ext", true],
      out: "filename.ext",
    },
    {
      input: ["http://example.com/path/to/filename.ext?query=true", true],
      out: "filename.ext",
    },
    {
      input: ["http://example.com/path/to/filename.ext#hash", true],
      out: "filename.ext",
    },
    {
      input: ["http://example.com/path/to/filename.ext?query=true#hash", true],
      out: "filename.ext",
    },
    {
      input: ["http://example.com/path/to/filename.ext/?query=true#hash", true],
      out: undefined,
    },
    { input: ["http://example.com/path/to/dir/", true], out: undefined },
    {
      input: ["http://example.com/path/to/dir/?query=true#hash", true],
      out: undefined,
    },
    { input: ["http://example.com/path/to/dir/#hash", true], out: undefined },
    { input: ["http://example.com", true], out: undefined },
    {
      input: ["ftp://example.com/path/to/filename.ext", true],
      out: "filename.ext",
    },
    { input: ["file:///path/to/filename.ext", true], out: "filename.ext" },
    { input: ["/path/to/filename.ext/", true], out: undefined },
    { input: ["/path/to/dir/../filename.ext", true], out: "filename.ext" },
    { input: ["/path/to/dir/../filename.ext/", true], out: undefined },
  ] as const;

  test("works", () => {
    expect(parseFilename("/path/to/filename.ext")).toEqual("filename.ext");
  });

  for (const t of tests) {
    test(t.input.toString(), () => {
      expect(
        parseFilename(t.input[0].toString(), { strict: t.input[1] }),
      ).toStrictEqual(t.out);
    });
  }
});
```

## test/punycode.test.ts

```ts
import { describe, expect, test } from "vitest";
import { toASCII } from "../src/punycode";
import toAsciiTests from "./fixture/toascii.json";

const ignoredTests = new Set(["a­b", "a%C2%ADb"]);

describe("punycode (toASCII)", () => {
  const tests = toAsciiTests
    .splice(1)
    .filter((t) => t.output && !ignoredTests.has(t.input));

  for (const t of tests) {
    test(t.input + (t.comment ? ": " + t.comment : ""), () => {
      expect(toASCII(t.input)).toBe(t.output);
    });
  }
});
```

## test/query.test.ts

```ts
import { describe, expect, test } from "vitest";
import { filterQuery, getQuery, withQuery } from "../src";

describe("withQuery", () => {
  const tests = [
    { input: "", query: {}, out: "" },
    { input: "/", query: {}, out: "/" },
    { input: "?test", query: {}, out: "?test" },
    { input: "/?test", query: {}, out: "/?test" },
    { input: "/?test", query: { foo: "0" }, out: "/?test&foo=0" },
    { input: "/?test", query: { foo: 0 }, out: "/?test&foo=0" },
    { input: "/?test", query: { foo: 1 }, out: "/?test&foo=1" },
    { input: "/?test", query: { test: undefined }, out: "/" },
    { input: "/?foo=1", query: { foo: 2 }, out: "/?foo=2" },
    {
      input: "/?foo=1",
      query: { foo: true, bar: false },
      out: "/?foo=true&bar=false",
    },
    { input: "/?foo=1", query: { foo: undefined }, out: "/" },
    { input: "/?foo=1", query: { foo: null }, out: "/?foo" },
    {
      input: "/",
      query: { email: "some email.com" },
      out: "/?email=some+email.com",
    },
    {
      input: "/",
      query: { "key with space": "spaced value" },
      out: "/?key+with+space=spaced+value",
    },
    {
      input: "/",
      query: { str: "&", str2: "%26" },
      out: "/?str=%26&str2=%2526",
    },
    { input: "/?x=1,2,3", query: { y: "1,2,3" }, out: "/?x=1,2,3&y=1,2,3" },
    { input: "http://a.com?v=1", query: { x: 2 }, out: "http://a.com?v=1&x=2" },
    {
      input: "/",
      query: { json: '{"test":["content"]}' },
      out: "/?json=%7B%22test%22:%5B%22content%22%5D%7D",
    },
    { input: "/", query: { param: ["3", ""] }, out: "/?param=3&param=" },
    { input: "/", query: { param: ["", "3"] }, out: "/?param=&param=3" },
    {
      input: "/",
      query: { param: { a: { nested: { object: 123 } } } },
      out: "/?param=%7B%22a%22:%7B%22nested%22:%7B%22object%22:123%7D%7D%7D",
    },
    {
      input: "/",
      query: { param: { a: [{ obj: 1 }, { obj: 2 }] } },
      out: "/?param=%7B%22a%22:%5B%7B%22obj%22:1%7D,%7B%22obj%22:2%7D%5D%7D", // {"a":[{"obj":1},{"obj":2}]}
    },
    {
      input: "/",
      query: { param: { a: [{ obj: [1, 2, 3] }] } },
      out: "/?param=%7B%22a%22:%5B%7B%22obj%22:%5B1,2,3%5D%7D%5D%7D", // {"a":[{"obj":[1,2,3]}]}
    },
    {
      input: "/",
      query: { a: "X", "b[]": [], c: "Y" },
      out: "/?a=X&c=Y",
    },
  ];

  for (const t of tests) {
    test(t.input.toString() + " with " + JSON.stringify(t.query), () => {
      expect(withQuery(t.input, t.query)).toBe(t.out);
    });
  }
});

describe("filterQuery", () => {
  const tests = [
    { input: "/foo", out: "/foo" },
    { input: "/foo?bar=1", out: "/foo" },
    { input: "/foo?bar=1&baz=2", out: "/foo?baz=2" },
  ];
  const predicate = (key: string) => key !== "bar";

  for (const t of tests) {
    test(t.input.toString() + ' filter "bar"', () => {
      expect(filterQuery(t.input, predicate)).toBe(t.out);
    });
  }
});

describe("getQuery", () => {
  const tests = {
    "http://foo.com/foo?test=123&unicode=%E5%A5%BD": {
      test: "123",
      unicode: "好",
    },
    "http://foo.com/?param=3&param=": { param: ["3", ""] },
    "http://foo.com/?param=&param=3": { param: ["", "3"] },
    "http://foo.com/?param=": { param: "" },
    "http://foo.com/?param=&param=2&param=3": { param: ["", "2", "3"] },
    "http://foo.com/?param=%7B%22a%22:%5B%7B%22obj%22:%5B1,2,3%5D%7D%5D%7D": {
      param: '{"a":[{"obj":[1,2,3]}]}',
    },
    "http://foo.com/?toString=foo": { toString: "foo" },
  };

  for (const t in tests) {
    test(t, () => {
      expect(getQuery(t)).toMatchObject(tests[t]);
    });
  }
});
```

## test/resolve.test.ts

```ts
import { describe, expect, test } from "vitest";
import { resolveURL } from "../src";

describe("resolveURL", () => {
  test.each([
    { input: [], out: "" },
    { input: ["/"], out: "/" },
    { input: ["/a"], out: "/a" },
    { input: ["a", "b"], out: "a/b" },
    { input: ["a", "b/", "c"], out: "a/b/c" },
    { input: ["a", "b/", "/c"], out: "a/b/c" },
    { input: ["/a?foo=bar#123", "b/", "c/"], out: "/a/b/c/?foo=bar#123" },
    { input: ["http://foo.com", "a"], out: "http://foo.com/a" },
    { input: ["a?x=1", "b?y=2&y=3&z=4"], out: "a/b?x=1&y=2&y=3&z=4" },
  ])("$input -> $out", (t) => {
    expect(resolveURL(...t.input)).toBe(t.out);
  });

  test("invalid URL (null)", () => {
    expect(() => resolveURL(null as any)).toThrow(
      "URL input should be string received object (null)",
    );
  });

  test("invalid URL (array)", () => {
    expect(() => resolveURL([])).toThrow(
      "URL input should be string received object ()",
    );
  });

  test("no arguments", () => {
    expect(resolveURL()).toBe("");
  });
});
```

## test/trailing-slash.test.ts

```ts
import { describe, expect, test } from "vitest";
import { withTrailingSlash, withoutTrailingSlash } from "../src";

describe("withTrailingSlash, queryParams: false", () => {
  const tests = {
    "": "/",
    bar: "bar/",
    "bar#abc": "bar#abc/",
    "bar/": "bar/",
    "foo?123": "foo?123/",
    "foo/?123": "foo/?123/",
    "foo/?123#abc": "foo/?123#abc/",
  };

  for (const input in tests) {
    test(input, () => {
      expect(withTrailingSlash(input)).toBe(tests[input]);
    });
  }

  test("falsy value", () => {
    expect(withTrailingSlash()).toBe("/");
  });
});

describe("withTrailingSlash, queryParams: true", () => {
  const tests = {
    "": "/",
    bar: "bar/",
    "bar/": "bar/",
    "foo?123": "foo/?123",
    "foo/?123": "foo/?123",
    "foo?123#abc": "foo/?123#abc",
    "/#abc": "/#abc",
    "#abc": "#abc",
    "#": "#",
  };

  for (const input in tests) {
    test(input, () => {
      expect(withTrailingSlash(input, true)).toBe(tests[input]);
    });
  }

  test("falsy value", () => {
    expect(withTrailingSlash()).toBe("/");
  });
});

describe("withoutTrailingSlash, queryParams: false", () => {
  const tests = {
    "": "/",
    "/": "/",
    bar: "bar",
    "bar#abc": "bar#abc",
    "bar/#abc": "bar/#abc",
    "foo?123": "foo?123",
    "foo/?123": "foo/?123",
    "foo/?123#abc": "foo/?123#abc",
    "foo/?k=v": "foo/?k=v",
    "foo/?k=/": "foo/?k=",
  };

  for (const input in tests) {
    test(input, () => {
      expect(withoutTrailingSlash(input)).toBe(tests[input]);
    });
  }

  test("falsy value", () => {
    expect(withoutTrailingSlash()).toBe("/");
  });
});

describe("withoutTrailingSlash, queryParams: true", () => {
  const tests = {
    "": "/",
    "/": "/",
    bar: "bar",
    "bar/": "bar",
    "bar#abc": "bar#abc",
    "bar/#abc": "bar#abc",
    "foo?123": "foo?123",
    "foo/?123": "foo?123",
    "foo/?123#abc": "foo?123#abc",
    "foo/?k=123": "foo?k=123",
    "foo?k=/": "foo?k=/",
    "foo/?k=/": "foo?k=/",
    "foo/?k=/&x=y#abc": "foo?k=/&x=y#abc",
    "/a/#abc": "/a#abc",
    "/#abc": "/#abc",
  };

  for (const input in tests) {
    test(input, () => {
      expect(withoutTrailingSlash(input, true)).toBe(tests[input]);
    });
  }

  test("falsy value", () => {
    expect(withoutTrailingSlash()).toBe("/");
  });
});
```

## test/types.test-d.ts

```ts
import { describe, expectTypeOf, test } from "vitest";
import { getQuery, parseQuery } from "../src";

describe("query", () => {
  test("getQuery generic type support", () => {
    const result = getQuery<{ foo: string }>("http://foo.com/?foo=bar");
    expectTypeOf(result).toEqualTypeOf<{ foo: string }>();
  });

  test("parseQuery generic type support", () => {
    const result = parseQuery<{ foo: string }>("http://foo.com/?foo=bar");
    expectTypeOf(result).toEqualTypeOf<{ foo: string }>();
  });
});
```

## test/url.test.ts

```ts
import { describe, expect, test } from "vitest";
import { $URL } from "../src";

describe("$URL", () => {
  test("getters", () => {
    const inputURL =
      "https://john:doe@example.com:1080/path?query=value&v=1&v=2#hash";
    const url = new $URL(inputURL);

    expect(url.href).toEqual(inputURL);
    expect(url.toString()).toEqual(url.href);
    expect(url.toJSON()).toEqual(url.href);

    expect(url.searchParams.toString()).toEqual("query=value&v=1&v=2");
    expect(url.query).toMatchObject({ query: "value", v: ["1", "2"] });

    expect(url).toMatchObject({
      protocol: "https:",
      host: "example.com:1080",
      auth: "john:doe",
      pathname: "/path",
      hash: "#hash",
      hostname: "example.com",
      port: "1080",
      username: "john",
      password: "doe",
      hasProtocol: 6,
      isAbsolute: 6,
      search: "?query=value&v=1&v=2",
      origin: "https://example.com:1080",
      fullpath: "/path?query=value&v=1&v=2#hash",
      encodedAuth: "john:doe",
    });
  });

  test("append", () => {
    const url = new $URL(
      "https://john:doe@example.com:1080/path?query=value#hash",
    );
    const path = new $URL("/newpath?newquery=newvalue#newhash");

    url.append(path);

    expect(url.toString()).toEqual(
      "https://john:doe@example.com:1080/path/newpath?query=value&newquery=newvalue#newhash",
    );
  });

  test("throws error if appending with another url with protocol", () => {
    const url = new $URL("https://example.com/path");
    expect(() => url.append(url)).toThrow("Cannot append a URL with protocol");
  });

  describe("constructor errors", () => {
    const tests = [
      {
        input: null,
        out: "URL input should be string received object (null)",
      },
      {
        input: 123,
        out: "URL input should be string received number (123)",
      },
      {
        input: {},
        out: "URL input should be string received object ([object Object])",
      },
    ];

    for (const t of tests) {
      test(t.input + " throw", () => {
        expect(() => new $URL(t.input as any)).toThrow(new TypeError(t.out));
      });
    }
  });
});
```

## test/utilities.test.ts

```ts
import { describe, expect, test } from "vitest";
import {
  hasProtocol,
  isEqual,
  isRelative,
  parsePath,
  stringifyParsedURL,
  withHttp,
  withHttps,
  withoutProtocol,
  withProtocol,
  isScriptProtocol,
  withFragment,
  withoutFragment,
  withoutHost,
} from "../src";

describe("hasProtocol", () => {
  const tests = [
    // No protocol
    { input: "//", out: [false, false, false] },
    { input: "///", out: [false, false, false] },
    { input: "C:/test", out: [false, false, false] },
    { input: "/test", out: [false, false, false] },

    // Has protocol (strict)
    { input: "custom:/", out: [true, true, true] },
    { input: "https://", out: [true, true, true] },
    { input: "https://test.com", out: [true, true, true] },
    { input: "file:///home/user", out: [true, true, true] },
    { input: String.raw`https:\/foo.com`, out: [true, true, true] },

    // Has protocol (non strict)
    { input: "tel:", out: [true, false, true] },
    { input: "javascript:alert(true)", out: [true, false, true] },
    { input: " javascript:alert(true)", out: [true, false, true] },
    { input: "\0javascript:alert(true)", out: [true, false, true] },
    { input: "\0https://", out: [true, true, true] },
    { input: "tel:123456", out: [true, false, true] },
    { input: "mailto:support@example.com", out: [true, false, true] },

    // Relative
    { input: "//test.com", out: [false, false, true] },
    { input: "///test.com", out: [false, false, true] },
    { input: "/\t//test.com", out: [false, false, true] },
    { input: String.raw`/\/test.com`, out: [false, false, true] },
    { input: String.raw`/\localhost//`, out: [false, false, true] },
  ];

  for (const t of tests) {
    test(t.input.toString(), () => {
      const [withDefault, withStrict, withAcceptRelative] = t.out;
      expect(hasProtocol(t.input)).toBe(withDefault);
      expect(hasProtocol(t.input, { strict: true })).toBe(withStrict);
      expect(hasProtocol(t.input, { acceptRelative: true })).toBe(
        withAcceptRelative,
      );
      expect(hasProtocol(t.input, true)).toBe(withAcceptRelative);
    });
  }
});

describe("isScriptProtocol", () => {
  const tests = [
    { input: "blob:", out: true },
    { input: "data:", out: true },
    { input: "javascript:", out: true },
    { input: "javaScript:", out: true },
    { input: "vbscript:", out: true },
    { input: "\0vbscript:", out: true },
  ];
  for (const t of tests) {
    test(t.input.toString(), () => {
      expect(isScriptProtocol(t.input)).toBe(t.out);
    });
  }
});

describe("isRelative", () => {
  const tests = [
    { input: "/", out: false },
    { input: ".//", out: true },
    { input: "../test", out: true },
    { input: "https://", out: false },
  ];

  for (const t of tests) {
    test(t.input.toString(), () => {
      expect(isRelative(t.input)).toBe(t.out);
    });
  }
});

describe("stringifyParsedURL", () => {
  const tests = [
    { input: ".#hash", out: ".#hash" },
    { input: ".?foo=123", out: ".?foo=123" },
    { input: "./?foo=123#hash", out: "./?foo=123#hash" },
    { input: "/test?query=123#hash", out: "/test?query=123#hash" },
    { input: "test?query=123#hash", out: "test?query=123#hash" },
    { input: "/%c", out: "/%c" },
    { input: "/%", out: "/%" },
    { input: "//test.com", out: "//test.com" },
    {
      input: "http://foo.com/test?query=123#hash",
      out: "http://foo.com/test?query=123#hash",
    },
    { input: "http://localhost:3000", out: "http://localhost:3000" },
    {
      input: "http://my_email%40gmail.com:password@www.my_site.com",
      out: "http://my_email%40gmail.com:password@www.my_site.com",
    },
    {
      input: "/test?query=123,123#hash, test",
      out: "/test?query=123,123#hash, test",
    },
    {
      input: { host: "google.com" },
      out: "google.com",
    },
    {
      input: { protocol: "https:", host: "google.com" },
      out: "https://google.com",
    },
  ];

  for (const t of tests) {
    test(t.input.toString(), () => {
      expect(
        stringifyParsedURL(
          typeof t.input === "string" ? parsePath(t.input) : t.input,
        ),
      ).toBe(t.out);
    });
  }
});

describe("withHttp", () => {
  const tests = [
    { input: "https://example.com", out: "http://example.com" },
    { input: "ftp://example.com/test?foo", out: "http://example.com/test?foo" },
    {
      input: "https://foo.com/test?query=123#hash",
      out: "http://foo.com/test?query=123#hash",
    },
    { input: "file:///home/user", out: "http:///home/user" },
    { input: "foo.bar.com", out: "http://foo.bar.com" },
  ];

  for (const t of tests) {
    test(t.input.toString(), () => {
      expect(withHttp(t.input)).toBe(t.out);
    });
  }
});

describe("withHttps", () => {
  const tests = [
    { input: "http://example.com", out: "https://example.com" },
    {
      input: "ftp://example.com/test?foo",
      out: "https://example.com/test?foo",
    },
    {
      input: "http://foo.com/test?query=123#hash",
      out: "https://foo.com/test?query=123#hash",
    },
    { input: "file:///home/user", out: "https:///home/user" },
    { input: "foo.bar.com", out: "https://foo.bar.com" },
  ];

  for (const t of tests) {
    test(t.input.toString(), () => {
      expect(withHttps(t.input)).toBe(t.out);
    });
  }
});

describe("withProtocol", () => {
  const tests = [
    {
      input: "example.com",
      protocol: "https://",
      out: "https://example.com",
    },
    {
      input: "//example.com",
      protocol: "https://",
      out: "https://example.com",
    },
    {
      input: "://example.com", // Malformed URL is considered without protocol
      protocol: "https://",
      out: "https://://example.com",
    },
    {
      input: "http://example.com",
      protocol: "https://",
      out: "https://example.com",
    },
    {
      input: "https://example.com",
      protocol: "http://",
      out: "http://example.com",
    },
    {
      input: "ftp://example.com/test?foo",
      protocol: "http://",
      out: "http://example.com/test?foo",
    },
    {
      input: "http://foo.com/test?query=123#hash",
      protocol: "ftp://",
      out: "ftp://foo.com/test?query=123#hash",
    },
    {
      input: "file:///home/user",
      protocol: "https://",
      out: "https:///home/user",
    },
    { input: "tel:1234567890", protocol: "skype:", out: "skype:1234567890" },
    {
      input: "tel://+1234567890",
      protocol: "callto://",
      out: "callto://+1234567890",
    },
  ];

  for (const t of tests) {
    test(t.input.toString(), () => {
      expect(withProtocol(t.input, t.protocol)).toBe(t.out);
    });
  }
});

describe("withoutProtocol", () => {
  const tests = [
    { input: "http://example.com", out: "example.com" },
    { input: "https://example.com", out: "example.com" },
    { input: "ftp://example.com/test?foo", out: "example.com/test?foo" },
    {
      input: "http://foo.com/test?query=123#hash",
      out: "foo.com/test?query=123#hash",
    },
    { input: "file:///home/user", out: "/home/user" },
    { input: "tel:1234567890", out: "1234567890" },
    { input: "mailto:support@example.com", out: "support@example.com" },
    { input: "skype:1234567890", out: "1234567890" },
    { input: "callto://+1234567890", out: "+1234567890" },
  ];

  for (const t of tests) {
    test(t.input.toString(), () => {
      expect(withoutProtocol(t.input)).toBe(t.out);
    });
  }
});

describe("isEqual", () => {
  const tests: { input: [string, string, any?]; out: boolean }[] = [
    { input: ["/foo", "/foo/"], out: true },
    { input: ["foo", "/foo"], out: true },
    { input: ["foo", "/foo/"], out: true },
    { input: ["/foo%20bar/", "/foo bar"], out: true },
    { input: ["foo", "/foo", { leadingSlash: true }], out: false },
    { input: ["foo", "foo/", { trailingSlash: true }], out: false },
    { input: ["/foo%20bar/", "/foo bar", { encoding: true }], out: false },
  ];

  for (const t of tests) {
    test(`${t.input[0]} == ${t.input[1]} ${
      t.input[2] ? JSON.stringify(t.input[2]) : ""
    }`, () => {
      expect(isEqual(t.input[0], t.input[1], t.input[2])).toBe(t.out);
    });
  }
});

describe("withFragment", () => {
  const tests = [
    {
      input: "https://example.com",
      fragment: "foo",
      out: "https://example.com#foo",
    },
    {
      input: "https://example.com#bar",
      fragment: "foo",
      out: "https://example.com#foo",
    },
    { input: "https://example.com", fragment: "", out: "https://example.com" },
    {
      input: "https://example.com#bar",
      fragment: "0",
      out: "https://example.com#0",
    },
    {
      input: "https://example.com#bar",
      fragment: "foo bar",
      out: "https://example.com#foo%20bar",
    },
    {
      input: "https://example.com#bar",
      fragment: "foo/bar",
      out: "https://example.com#foo/bar",
    },
    {
      input: "https://example.com?foo=bar",
      fragment: "baz",
      out: "https://example.com?foo=bar#baz",
    },
  ];

  for (const t of tests) {
    test(`${JSON.stringify(t.input)} + ${JSON.stringify(t.fragment)}`, () => {
      expect(withFragment(t.input, t.fragment)).toBe(t.out);
    });
  }
});

describe("withoutFragment", () => {
  const tests = [
    {
      input: "https://example.com#foo",
      out: "https://example.com",
    },
    {
      input: "https://example.com",
      out: "https://example.com",
    },
    {
      input: "/foo#bar",
      out: "/foo",
    },
    {
      input: "/foo/#bar",
      out: "/foo/",
    },
    {
      input: "/foo?bar#baz",
      out: "/foo?bar",
    },
  ];

  for (const t of tests) {
    test(`${t.input}`, () => {
      expect(withoutFragment(t.input)).toBe(t.out);
    });
  }
});

describe("withoutHost", () => {
  const tests = [
    {
      input: "https://example.com",
      out: "/",
    },
    {
      input: "?foo=123#hash",
      out: "/?foo=123#hash",
    },
    {
      input: "?",
      out: "/?",
    },
    {
      input: "https://example.com/test?foo=123#hash",
      out: "/test?foo=123#hash",
    },
    {
      input: "http://localhost:8000/media/search/movie?query=drive",
      out: "/media/search/movie?query=drive",
    },
  ];

  for (const t of tests) {
    test(`${t.input}`, () => {
      expect(withoutHost(t.input)).toBe(t.out);
    });
  }
});
```
