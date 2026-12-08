// The worked example in docs/recommendation/map-file.md §3 (ufo's Query strings component at
// f06c800) as a map, with hashes on its refs. Every declaration's hash is the one glassbox's crawl
// of ufo gives (docs/research/map-approach/clusters/clusters.json). The three type aliases are not
// declarations in facts.json, and ufo is not cloned here, so their hashes are of their text as
// boundary.json gives it, written out as ufo declares them; a real crawl may differ.
import type { GlassboxMap } from "../../../src/map/map.ts";
import { contentHash } from "../../../src/refs.ts";

const typeRef = (name: string, text: string): string => `src/query.ts#${name}@${contentHash(text)}`;
const ParsedQuery = typeRef("ParsedQuery", "export type ParsedQuery = Record<string, string | string[]>;");
const QueryObject = typeRef("QueryObject", "export type QueryObject = Record<string, QueryValue | QueryValue[]>;");
const QueryValue = typeRef(
  "QueryValue",
  "export type QueryValue = | string | number | undefined | null | boolean | Array<QueryValue> | Record<string, any>;",
);

const parseQuery = "src/query.ts#parseQuery@0331a7";
const encodeQueryItem = "src/query.ts#encodeQueryItem@eb7a9b";
const stringifyQuery = "src/query.ts#stringifyQuery@3d1a9c";

/** The §3 example. Lists are in no particular order here: the writer sorts them. */
export const ufoQueryStrings: GlassboxMap = {
  glassbox: 1,
  repo: "unjs/ufo",
  commit: "f06c800d0c59f2a4a1b9ba65eb6cb61a84419be6",
  generator: {
    crawler: "tools/crawler-trial (ts-morph 28.0.0, vitest 5.1.2)",
    model: "claude-opus-5-5",
    prompt: "5f137275d5287f28",
  },
  components: [
    {
      id: "query-strings",
      name: "Query strings",
      summary: "Converts between query strings and key-value objects.",
      code: [ParsedQuery, QueryObject, QueryValue, encodeQueryItem, parseQuery, stringifyQuery],
      inputs: [
        { id: "query-object", name: "Query object", type: "QueryObject = Record<string, QueryValue | QueryValue[]>", evidence: [QueryObject, stringifyQuery] },
        { id: "query-string", name: "Query string", type: 'string (optional, default "")', evidence: [parseQuery] },
      ],
      outputs: [
        {
          id: "parsed-query",
          name: "Query values by key",
          type: "T extends ParsedQuery = Record<string, string | string[]>",
          evidence: [ParsedQuery, parseQuery],
        },
        { id: "query-text", name: "Encoded query string", type: "string", evidence: [stringifyQuery] },
      ],
      behaviours: [
        {
          id: "query-strings/writes-values-as-text",
          text: "When writing a query, numbers and booleans become text, nested objects become encoded JSON, and empty lists are left out.",
          evidence: [stringifyQuery, encodeQueryItem],
          verified_by: [
            'test/query.test.ts::withQuery › / with {"a":"X","b[]":[],"c":"Y"}',
            'test/query.test.ts::withQuery › / with {"param":{"a":{"nested":{"object":123}}}}',
            'test/query.test.ts::withQuery › /?foo=1 with {"foo":true,"bar":false}',
            'test/query.test.ts::withQuery › /?test with {"foo":0}',
          ],
          status: "verified",
        },
        {
          id: "query-strings/bare-key-and-undefined-values",
          text: "Keys with no value are written as a bare key, and keys with an undefined value are left out.",
          evidence: [stringifyQuery],
          verified_by: ["test/query.test.ts::withQuery › /?foo=1 with {}", 'test/query.test.ts::withQuery › /?foo=1 with {"foo":null}'],
          status: "verified",
        },
        {
          id: "query-strings/builtin-names-are-plain-keys",
          text: "Keys that share a name with built-in object properties, such as toString, are stored as ordinary entries.",
          evidence: [parseQuery],
          verified_by: ["test/query.test.ts::getQuery › http://foo.com/?toString=foo"],
          status: "verified",
          fromCoverage: [parseQuery],
        },
        {
          id: "query-strings/drops-prototype-keys",
          text: "Drops the special keys '__proto__' and 'constructor' to prevent prototype pollution.",
          evidence: [parseQuery],
          verified_by: [],
          status: "unverified",
        },
        {
          id: "query-strings/list-value-repeats-key",
          text: "Writes a list value as the same key repeated once for each item.",
          evidence: [encodeQueryItem],
          verified_by: [
            'test/query.test.ts::withQuery › / with {"param":["3",""]}',
            'test/query.test.ts::withQuery › / with {"param":["","3"]}',
          ],
          status: "verified",
        },
        {
          id: "query-strings/repeated-key-becomes-list",
          text: "Reads a query string into an object; a key that repeats becomes a list of values, empty values included.",
          evidence: [parseQuery],
          verified_by: [
            "test/query.test.ts::getQuery › http://foo.com/?param=",
            "test/query.test.ts::getQuery › http://foo.com/?param=&param=2&param=3",
            "test/query.test.ts::getQuery › http://foo.com/?param=&param=3",
            "test/query.test.ts::getQuery › http://foo.com/?param=3&param=",
          ],
          status: "verified",
        },
      ],
    },
  ],
  connections: [
    {
      id: "url-object--query-strings--read-write",
      from: "url-object",
      to: "query-strings",
      carries: "The URL's query, read when the object is made and written back for its search text",
      type: "string → ParsedQuery; QueryObject → string",
      kind: "call",
      evidence: ["src/url.ts#$URL.constructor@1862e8", "src/url.ts#$URL.search@f51190"],
    },
    {
      id: "query-strings--text-encoding--decode",
      from: "query-strings",
      to: "text-encoding",
      carries: "Each query key and value to be decoded",
      type: "string",
      kind: "call",
      evidence: [parseQuery, "src/encoding.ts#decodeQueryKey@42288e", "src/encoding.ts#decodeQueryValue@ef0fc6"],
    },
    {
      id: "url-helpers--query-strings--read-write",
      from: "url-helpers",
      to: "query-strings",
      carries: "A URL's query to read as an object, and an object to write back as a query",
      type: "string → ParsedQuery; QueryObject → string",
      kind: "call",
      evidence: [
        "src/utils.ts#withQuery@82a7de",
        "src/utils.ts#filterQuery@b6d1ee",
        "src/utils.ts#getQuery@9d790f",
        "src/utils.ts#normalizeURL@edbd3b",
        "src/utils.ts#resolveURL@75aa73",
      ],
    },
    {
      id: "query-strings--text-encoding--encode",
      from: "query-strings",
      to: "text-encoding",
      carries: "Each query key and value to be escaped",
      type: "string",
      kind: "call",
      evidence: [encodeQueryItem, "src/encoding.ts#encodeQueryKey@c35cab", "src/encoding.ts#encodeQueryValue@1110bd"],
    },
  ],
  tests: [
    {
      id: "test/query.test.ts::withQuery › /?foo=1 with {}",
      file: "test/query.test.ts",
      name: "withQuery › /?foo=1 with {}",
      status: "passed",
      verifies: ["query-strings/bare-key-and-undefined-values"],
      covers: [
        "src/encoding.ts#decode@a503c3",
        "src/encoding.ts#decodeQueryKey@42288e",
        "src/encoding.ts#decodeQueryValue@ef0fc6",
        "src/parse.ts#parsePath@e2110f",
        "src/parse.ts#parseURL@524bab",
        "src/parse.ts#stringifyParsedURL@314e49",
        parseQuery,
        stringifyQuery,
        "src/utils.ts#hasProtocol@af8de3",
        "src/utils.ts#withQuery@82a7de",
      ],
    },
    {
      id: "test/query.test.ts::getQuery › http://foo.com/?toString=foo",
      file: "test/query.test.ts",
      name: "getQuery › http://foo.com/?toString=foo",
      status: "passed",
      verifies: ["query-strings/builtin-names-are-plain-keys"],
      covers: [
        "src/encoding.ts#decode@a503c3",
        "src/encoding.ts#decodeQueryKey@42288e",
        "src/encoding.ts#decodeQueryValue@ef0fc6",
        "src/parse.ts#parsePath@e2110f",
        "src/parse.ts#parseURL@524bab",
        parseQuery,
        "src/utils.ts#getQuery@9d790f",
        "src/utils.ts#hasProtocol@af8de3",
      ],
    },
  ],
  unassigned: [
    { file: "src/index.ts", why: "Package entry point that only re-exports the other modules; it has no logic or symbols of its own." },
  ],
  gaps: [
    {
      kind: "unverified-behaviour",
      ref: "query-strings/drops-prototype-keys",
      note: "Nothing tests the guard that drops '__proto__' and 'constructor' query keys; the prototype-pollution protection is read from code only.",
    },
    {
      kind: "open-question",
      ref: "test/types.test-d.ts",
      note: "Type-level checks that getQuery and parseQuery accept a generic result type do not appear among the tests that ran, so their outcome is unknown.",
    },
  ],
};
