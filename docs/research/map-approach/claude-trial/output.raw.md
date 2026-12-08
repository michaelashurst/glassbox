```json
{
  "components": [
    {
      "name": "Text encoding and decoding",
      "purpose": "Percent-encodes and decodes text for each part of a URL, and converts international host names to their ASCII form.",
      "files": ["src/encoding.ts", "src/punycode.ts"],
      "symbols": [
        "src/encoding.ts#encode",
        "src/encoding.ts#encodeHash",
        "src/encoding.ts#encodeQueryValue",
        "src/encoding.ts#encodeQueryKey",
        "src/encoding.ts#encodePath",
        "src/encoding.ts#encodeParam",
        "src/encoding.ts#decode",
        "src/encoding.ts#decodePath",
        "src/encoding.ts#decodeQueryKey",
        "src/encoding.ts#decodeQueryValue",
        "src/encoding.ts#encodeHost",
        "src/punycode.ts#toASCII",
        "src/punycode.ts#c",
        "src/punycode.ts#u",
        "src/punycode.ts#s"
      ],
      "behaviours": [
        {
          "text": "Escapes unsafe characters such as spaces in a whole URL, but leaves the pipe character readable.",
          "status": "verified",
          "tests": [{ "file": "test/encoding.test.ts", "group": "encode" }],
          "code": []
        },
        {
          "text": "Escapes fragment text but leaves curly braces and the caret readable.",
          "status": "verified",
          "tests": [{ "file": "test/encoding.test.ts", "group": "encodeHash" }],
          "code": []
        },
        {
          "text": "Escapes query values: a space becomes a plus sign, and a literal plus, ampersand, hash or slash is escaped.",
          "status": "verified",
          "tests": [{ "file": "test/encoding.test.ts", "group": "encodeQueryValue" }],
          "code": []
        },
        {
          "text": "Escapes query keys the same way as values, and also escapes the equals sign.",
          "status": "verified",
          "tests": [{ "file": "test/encoding.test.ts", "group": "encodeQueryKey" }],
          "code": []
        },
        {
          "text": "Escapes path text, including question marks, hashes, ampersands and plus signs, while keeping slashes.",
          "status": "verified",
          "tests": [{ "file": "test/encoding.test.ts", "group": "encodePath" }],
          "code": []
        },
        {
          "text": "Escapes a single path parameter, slashes included, so it cannot split into several path segments.",
          "status": "verified",
          "tests": [{ "file": "test/encoding.test.ts", "group": "encodeParam" }],
          "code": []
        },
        {
          "text": "Decodes percent-encoded text back to plain characters.",
          "status": "verified",
          "tests": [{ "file": "test/encoding.test.ts", "group": "decode" }],
          "code": []
        },
        {
          "text": "If text contains a malformed escape, decoding returns it unchanged instead of failing.",
          "status": "verified",
          "tests": [
            { "file": "test/normalize.test.ts", "test": "normalizeURL › /%c" },
            { "file": "test/normalize.test.ts", "test": "normalizeURL › /%" }
          ],
          "code": ["src/encoding.ts#decode"]
        },
        {
          "text": "Decodes query keys and turns plus signs into spaces.",
          "status": "verified",
          "tests": [{ "file": "test/encoding.test.ts", "group": "decodeQueryKey" }],
          "code": []
        },
        {
          "text": "Decodes query values and turns plus signs into spaces.",
          "status": "unverified",
          "tests": [],
          "code": ["src/encoding.ts#decodeQueryValue"]
        },
        {
          "text": "When decoding a path, an encoded slash stays encoded so the path structure does not change.",
          "status": "verified",
          "tests": [
            { "file": "test/normalize.test.ts", "test": "normalizeURL › http://localhost/abc/deg%2F%2Ftest?email=some+v1@email.com" },
            { "file": "test/normalize.test.ts", "test": "normalizeURL › http://localhost/abc/deg%2f%3f%26?email=some+v1@email.com&foo=bar" }
          ],
          "code": ["src/encoding.ts#decodePath"]
        },
        {
          "text": "Converts host names with non-ASCII labels to their ASCII 'xn--' form and leaves ASCII labels unchanged.",
          "status": "verified",
          "tests": [{ "file": "test/punycode.test.ts", "group": "punycode (toASCII)" }],
          "code": []
        }
      ]
    },
    {
      "name": "URL parsing",
      "purpose": "Splits URL strings into their parts and puts the parts back together.",
      "files": ["src/parse.ts"],
      "symbols": [
        "src/parse.ts#parseURL",
        "src/parse.ts#parsePath",
        "src/parse.ts#parseAuth",
        "src/parse.ts#parseHost",
        "src/parse.ts#stringifyParsedURL",
        "src/parse.ts#parseFilename",
        "src/parse.ts#ParsedURL",
        "src/parse.ts#ParsedPath",
        "src/parse.ts#ParsedAuth",
        "src/parse.ts#ParsedHost"
      ],
      "behaviours": [
        {
          "text": "Splits a URL into protocol, credentials, host, path, query and fragment.",
          "status": "verified",
          "tests": [{ "file": "test/parse.test.ts", "group": "parseURL" }],
          "code": []
        },
        {
          "text": "A URL that starts with two slashes is read as having a host but no protocol.",
          "status": "verified",
          "tests": [{ "file": "test/parse.test.ts", "test": "parseURL › //test" }],
          "code": []
        },
        {
          "text": "Input without a protocol is treated as a path with an optional query and fragment.",
          "status": "verified",
          "tests": [{ "file": "test/parse.test.ts", "test": "parseURL › /test" }],
          "code": []
        },
        {
          "text": "Lowercases the protocol name.",
          "status": "verified",
          "tests": [{ "file": "test/parse.test.ts", "test": "parseURL › Https://domain.test:3000#owo" }],
          "code": []
        },
        {
          "text": "File URLs have no host, and a Windows drive letter starts the path.",
          "status": "verified",
          "tests": [
            { "file": "test/parse.test.ts", "test": "parseURL › file:///home/user" },
            { "file": "test/parse.test.ts", "test": "parseURL › file:///C:/home/user" }
          ],
          "code": []
        },
        {
          "text": "Script-capable URLs (javascript, data, blob) are not split up: everything after the protocol is kept as the path.",
          "status": "verified",
          "tests": [
            { "file": "test/parse.test.ts", "test": "parseURL › javascript:alert('hello')" },
            { "file": "test/parse.test.ts", "test": "parseURL › data:image/png;base64,aaa//bbbbbb/ccc" },
            { "file": "test/parse.test.ts", "test": "parseURL › blob:https://video_url" }
          ],
          "code": []
        },
        {
          "text": "A protocol to use when the input has none can be supplied.",
          "status": "unverified",
          "tests": [],
          "code": ["src/parse.ts#parseURL"]
        },
        {
          "text": "Splits a host into host name and port.",
          "status": "verified",
          "tests": [{ "file": "test/parse.test.ts", "group": "parseHost" }],
          "code": []
        },
        {
          "text": "Splits credentials into a decoded user name and password.",
          "status": "verified",
          "tests": [{ "file": "test/url.test.ts", "test": "$URL › getters" }],
          "code": ["src/parse.ts#parseAuth"]
        },
        {
          "text": "Returns the last path segment as a file name, ignoring query and fragment; a path ending in a slash has none.",
          "status": "verified",
          "tests": [{ "file": "test/parse.test.ts", "group": "parseFilename" }],
          "code": []
        },
        {
          "text": "In strict mode, a file name is returned only if it has an extension, so hidden dot-files are not file names.",
          "status": "verified",
          "tests": [
            { "file": "test/parse.test.ts", "test": "parseFilename › /path/to/.hidden-file,true" },
            { "file": "test/parse.test.ts", "test": "parseFilename › /path/to/filename.ext,true" }
          ],
          "code": []
        },
        {
          "text": "Rebuilds a URL string from its parts without changing them.",
          "status": "verified",
          "tests": [{ "file": "test/utilities.test.ts", "group": "stringifyParsedURL" }],
          "code": []
        }
      ]
    },
    {
      "name": "Query strings",
      "purpose": "Converts between query strings and key-value objects.",
      "files": ["src/query.ts"],
      "symbols": [
        "src/query.ts#parseQuery",
        "src/query.ts#encodeQueryItem",
        "src/query.ts#stringifyQuery",
        "src/query.ts#QueryValue",
        "src/query.ts#QueryObject",
        "src/query.ts#ParsedQuery"
      ],
      "behaviours": [
        {
          "text": "Reads a query string into an object; a key that repeats becomes a list of values, empty values included.",
          "status": "verified",
          "tests": [
            { "file": "test/query.test.ts", "test": "getQuery › http://foo.com/?param=3&param=" },
            { "file": "test/query.test.ts", "test": "getQuery › http://foo.com/?param=&param=3" },
            { "file": "test/query.test.ts", "test": "getQuery › http://foo.com/?param=&param=2&param=3" },
            { "file": "test/query.test.ts", "test": "getQuery › http://foo.com/?param=" }
          ],
          "code": ["src/query.ts#parseQuery"]
        },
        {
          "text": "Keys that share a name with built-in object properties, such as toString, are stored as ordinary entries.",
          "status": "verified",
          "tests": [{ "file": "test/query.test.ts", "test": "getQuery › http://foo.com/?toString=foo" }],
          "code": []
        },
        {
          "text": "Drops the special keys '__proto__' and 'constructor' to prevent prototype pollution.",
          "status": "unverified",
          "tests": [],
          "code": ["src/query.ts#parseQuery"]
        },
        {
          "text": "Writes a list value as the same key repeated once for each item.",
          "status": "verified",
          "tests": [
            { "file": "test/query.test.ts", "test": "withQuery › / with {\"param\":[\"3\",\"\"]}" },
            { "file": "test/query.test.ts", "test": "withQuery › / with {\"param\":[\"\",\"3\"]}" }
          ],
          "code": ["src/query.ts#encodeQueryItem"]
        },
        {
          "text": "When writing a query, numbers and booleans become text, nested objects become encoded JSON, and empty lists are left out.",
          "status": "verified",
          "tests": [
            { "file": "test/query.test.ts", "test": "withQuery › /?foo=1 with {\"foo\":true,\"bar\":false}" },
            { "file": "test/query.test.ts", "test": "withQuery › /?test with {\"foo\":0}" },
            { "file": "test/query.test.ts", "test": "withQuery › / with {\"param\":{\"a\":{\"nested\":{\"object\":123}}}}" },
            { "file": "test/query.test.ts", "test": "withQuery › / with {\"a\":\"X\",\"b[]\":[],\"c\":\"Y\"}" }
          ],
          "code": ["src/query.ts#encodeQueryItem", "src/query.ts#stringifyQuery"]
        },
        {
          "text": "Keys with no value are written as a bare key, and keys with an undefined value are left out.",
          "status": "verified",
          "tests": [
            { "file": "test/query.test.ts", "test": "withQuery › /?foo=1 with {\"foo\":null}" },
            { "file": "test/query.test.ts", "test": "withQuery › /?foo=1 with {}" }
          ],
          "code": ["src/query.ts#stringifyQuery"]
        }
      ]
    },
    {
      "name": "URL object (deprecated)",
      "purpose": "A legacy object that holds a parsed URL, exposes its parts and can be extended with a relative URL.",
      "files": ["src/url.ts"],
      "symbols": [
        "src/url.ts#$URL",
        "src/url.ts#$URL.constructor",
        "src/url.ts#$URL.append",
        "src/url.ts#$URL.href",
        "src/url.ts#$URL.origin",
        "src/url.ts#$URL.fullpath",
        "src/url.ts#$URL.search",
        "src/url.ts#$URL.searchParams",
        "src/url.ts#$URL.encodedAuth",
        "src/url.ts#$URL.hostname",
        "src/url.ts#$URL.port",
        "src/url.ts#$URL.username",
        "src/url.ts#$URL.password",
        "src/url.ts#$URL.hasProtocol",
        "src/url.ts#$URL.isAbsolute",
        "src/url.ts#$URL.toJSON",
        "src/url.ts#$URL.toString",
        "src/url.ts#createURL"
      ],
      "behaviours": [
        {
          "text": "Exposes every part of a URL, including host name, port, user, password, origin, query and full path, and turns back into the same URL string.",
          "status": "verified",
          "tests": [{ "file": "test/url.test.ts", "test": "$URL › getters" }],
          "code": []
        },
        {
          "text": "Appending a relative URL adds to the path, merges the query and takes the new fragment.",
          "status": "verified",
          "tests": [{ "file": "test/url.test.ts", "test": "$URL › append" }],
          "code": []
        },
        {
          "text": "Refuses to append a URL that has its own protocol.",
          "status": "verified",
          "tests": [{ "file": "test/url.test.ts", "test": "$URL › throws error if appending with another url with protocol" }],
          "code": []
        },
        {
          "text": "Rejects input that is not text, with a clear error.",
          "status": "verified",
          "tests": [{ "file": "test/url.test.ts", "group": "$URL › constructor errors" }],
          "code": []
        },
        {
          "text": "Provides a shortcut function that creates the object.",
          "status": "unverified",
          "tests": [],
          "code": ["src/url.ts#createURL"]
        }
      ]
    },
    {
      "name": "URL manipulation helpers",
      "purpose": "Inspects, joins, resolves, normalizes, compares and edits URLs and paths: protocol, slashes, base path, query and fragment.",
      "files": ["src/utils.ts"],
      "symbols": [
        "src/utils.ts#isRelative",
        "src/utils.ts#HasProtocolOptions",
        "src/utils.ts#hasProtocol",
        "src/utils.ts#isScriptProtocol",
        "src/utils.ts#hasTrailingSlash",
        "src/utils.ts#withoutTrailingSlash",
        "src/utils.ts#withTrailingSlash",
        "src/utils.ts#hasLeadingSlash",
        "src/utils.ts#withoutLeadingSlash",
        "src/utils.ts#withLeadingSlash",
        "src/utils.ts#cleanDoubleSlashes",
        "src/utils.ts#withBase",
        "src/utils.ts#withoutBase",
        "src/utils.ts#withQuery",
        "src/utils.ts#filterQuery",
        "src/utils.ts#getQuery",
        "src/utils.ts#isEmptyURL",
        "src/utils.ts#isNonEmptyURL",
        "src/utils.ts#joinURL",
        "src/utils.ts#joinRelativeURL",
        "src/utils.ts#withHttp",
        "src/utils.ts#withHttps",
        "src/utils.ts#withoutProtocol",
        "src/utils.ts#withProtocol",
        "src/utils.ts#normalizeURL",
        "src/utils.ts#resolveURL",
        "src/utils.ts#isSamePath",
        "src/utils.ts#isEqual",
        "src/utils.ts#withFragment",
        "src/utils.ts#withoutFragment",
        "src/utils.ts#withoutHost"
      ],
      "behaviours": [
        {
          "text": "Tells whether a URL has a protocol, with an optional strict mode and an option to count '//host' URLs as having one.",
          "status": "verified",
          "tests": [{ "file": "test/utilities.test.ts", "group": "hasProtocol" }],
          "code": []
        },
        {
          "text": "Recognises dangerous script-capable protocols (blob, data, javascript, vbscript) regardless of letter case.",
          "status": "verified",
          "tests": [{ "file": "test/utilities.test.ts", "group": "isScriptProtocol" }],
          "code": []
        },
        {
          "text": "Tells whether a path starts with './' or '../'.",
          "status": "verified",
          "tests": [{ "file": "test/utilities.test.ts", "group": "isRelative" }],
          "code": []
        },
        {
          "text": "Adds a trailing slash at the very end of the input, or, on request, before the query and fragment.",
          "status": "verified",
          "tests": [
            { "file": "test/trailing-slash.test.ts", "group": "withTrailingSlash, queryParams: false" },
            { "file": "test/trailing-slash.test.ts", "group": "withTrailingSlash, queryParams: true" }
          ],
          "code": []
        },
        {
          "text": "Removes a trailing slash from the very end of the input, or, on request, from the path before the query and fragment; an empty result becomes '/'.",
          "status": "verified",
          "tests": [
            { "file": "test/trailing-slash.test.ts", "group": "withoutTrailingSlash, queryParams: false" },
            { "file": "test/trailing-slash.test.ts", "group": "withoutTrailingSlash, queryParams: true" }
          ],
          "code": []
        },
        {
          "text": "Adds or removes a leading slash on a path.",
          "status": "unverified",
          "tests": [],
          "code": ["src/utils.ts#withLeadingSlash", "src/utils.ts#withoutLeadingSlash", "src/utils.ts#hasLeadingSlash"]
        },
        {
          "text": "Collapses repeated slashes, but keeps the double slash that follows a protocol.",
          "status": "verified",
          "tests": [{ "file": "test/double-slash.test.ts", "group": "cleanDoubleSlashes" }],
          "code": []
        },
        {
          "text": "Puts a base path in front of a path unless the path already starts with it; full URLs with a protocol are left unchanged.",
          "status": "verified",
          "tests": [{ "file": "test/base.test.ts", "group": "withBase" }],
          "code": []
        },
        {
          "text": "Removes a base path from the front of a path; a path that merely starts with the same letters, such as '/admin-dashboard' under '/admin', is left unchanged.",
          "status": "verified",
          "tests": [{ "file": "test/base.test.ts", "group": "withoutBase" }],
          "code": []
        },
        {
          "text": "After removing a base path, extra leading slashes are collapsed so the result cannot become a link to another host.",
          "status": "verified",
          "tests": [
            { "file": "test/base.test.ts", "test": "withoutBase › \"/legacy//evil.com\"-\"/legacy\"" },
            { "file": "test/base.test.ts", "test": "withoutBase › \"/legacy//evil.com\"-\"/legacy/\"" },
            { "file": "test/base.test.ts", "test": "withoutBase › \"/legacy///evil.com\"-\"/legacy\"" },
            { "file": "test/base.test.ts", "test": "withoutBase › \"/legacy//\"-\"/legacy\"" }
          ],
          "code": []
        },
        {
          "text": "Adds or replaces query parameters on a URL and keeps the parameters already there.",
          "status": "verified",
          "tests": [{ "file": "test/query.test.ts", "group": "withQuery" }],
          "code": []
        },
        {
          "text": "Removes query parameters that do not pass a given test.",
          "status": "verified",
          "tests": [{ "file": "test/query.test.ts", "group": "filterQuery" }],
          "code": []
        },
        {
          "text": "Reads the query of a full URL as a decoded object.",
          "status": "verified",
          "tests": [{ "file": "test/query.test.ts", "group": "getQuery" }],
          "code": []
        },
        {
          "text": "Joins URL segments with exactly one slash between them, skipping empty segments and leading './'.",
          "status": "verified",
          "tests": [{ "file": "test/join.test.ts", "group": "joinURL" }],
          "code": []
        },
        {
          "text": "Joins URL segments and resolves '..' steps; when the steps go above the start it keeps '../', and it never climbs above a protocol and host.",
          "status": "verified",
          "tests": [{ "file": "test/join.test.ts", "group": "joinRelativeURL" }],
          "code": []
        },
        {
          "text": "Sets, replaces or removes the protocol of a URL, with shortcuts for http and https.",
          "status": "verified",
          "tests": [
            { "file": "test/utilities.test.ts", "group": "withProtocol" },
            { "file": "test/utilities.test.ts", "group": "withHttp" },
            { "file": "test/utilities.test.ts", "group": "withHttps" },
            { "file": "test/utilities.test.ts", "group": "withoutProtocol" }
          ],
          "code": []
        },
        {
          "text": "Normalizes a URL by re-encoding path, query, fragment and host consistently; for valid URLs the result matches the browser's URL parser.",
          "status": "verified",
          "tests": [{ "file": "test/normalize.test.ts", "group": "normalizeURL" }],
          "code": []
        },
        {
          "text": "Resolves path segments onto a base URL and keeps the base's protocol and host.",
          "status": "verified",
          "tests": [
            { "file": "test/resolve.test.ts", "test": "resolveURL › [] -> " },
            { "file": "test/resolve.test.ts", "test": "resolveURL › [ '/' ] -> /" },
            { "file": "test/resolve.test.ts", "test": "resolveURL › [ '/a' ] -> /a" },
            { "file": "test/resolve.test.ts", "test": "resolveURL › [ 'a', 'b' ] -> a/b" },
            { "file": "test/resolve.test.ts", "test": "resolveURL › [ 'a', 'b/', 'c' ] -> a/b/c" },
            { "file": "test/resolve.test.ts", "test": "resolveURL › [ 'a', 'b/', '/c' ] -> a/b/c" },
            { "file": "test/resolve.test.ts", "test": "resolveURL › [ 'http://foo.com', 'a' ] -> http://foo.com/a" },
            { "file": "test/resolve.test.ts", "test": "resolveURL › no arguments" }
          ],
          "code": []
        },
        {
          "text": "When resolving, merges the query parameters of all segments and keeps the fragment.",
          "status": "verified",
          "tests": [
            { "file": "test/resolve.test.ts", "test": "resolveURL › [ '/a?foo=bar#123', 'b/', 'c/' ] -> /a/b/c/?foo=bar#123" },
            { "file": "test/resolve.test.ts", "test": "resolveURL › [ 'a?x=1', 'b?y=2&y=3&z=4' ] -> a/b?x=1&y=2&y=3&z=4" }
          ],
          "code": []
        },
        {
          "text": "Rejects a base that is not text, with a clear error.",
          "status": "verified",
          "tests": [
            { "file": "test/resolve.test.ts", "test": "resolveURL › invalid URL (null)" },
            { "file": "test/resolve.test.ts", "test": "resolveURL › invalid URL (array)" }
          ],
          "code": []
        },
        {
          "text": "Treats two paths as the same when they differ only in a trailing slash or in encoding.",
          "status": "verified",
          "tests": [{ "file": "test/is-same.test.ts", "group": "isSamePath" }],
          "code": []
        },
        {
          "text": "Compares two paths ignoring leading slash, trailing slash and encoding differences; each of the three can be made strict.",
          "status": "verified",
          "tests": [{ "file": "test/utilities.test.ts", "group": "isEqual" }],
          "code": []
        },
        {
          "text": "Sets or replaces the encoded fragment of a URL; an empty fragment leaves the URL unchanged.",
          "status": "verified",
          "tests": [{ "file": "test/utilities.test.ts", "group": "withFragment" }],
          "code": []
        },
        {
          "text": "Removes the fragment from a URL.",
          "status": "verified",
          "tests": [{ "file": "test/utilities.test.ts", "group": "withoutFragment" }],
          "code": []
        },
        {
          "text": "Removes protocol and host and keeps path, query and fragment; the path is at least '/'.",
          "status": "verified",
          "tests": [{ "file": "test/utilities.test.ts", "group": "withoutHost" }],
          "code": []
        },
        {
          "text": "Treats an empty URL or '/' as empty.",
          "status": "unverified",
          "tests": [],
          "code": ["src/utils.ts#isEmptyURL", "src/utils.ts#isNonEmptyURL"]
        }
      ]
    }
  ],
  "unassigned": [
    {
      "file": "src/index.ts",
      "why": "Package entry point that only re-exports the other modules; it has no logic or symbols of its own."
    }
  ],
  "unlinkedTests": [],
  "gaps": [
    "test/types.test-d.ts (type-level checks that getQuery and parseQuery accept a generic result type) does not appear among the tests that ran, so its outcome is unknown.",
    "Nothing tests the guard that drops '__proto__' and 'constructor' query keys; the prototype-pollution protection is read from code only.",
    "Nothing tests parsing a URL with a default protocol supplied.",
    "Converting an international host name to ASCII is checked only on host names alone and through normalizeURL; the $URL origin/href path is checked only with ASCII hosts.",
    "parseURL tests with a leading null byte or whitespace are covered only through the parseURL group, because their names contain control characters; no separate behaviour is claimed for stripping that prefix.",
    "hasTrailingSlash is never called directly by a test; it is exercised only through the add/remove trailing-slash helpers."
  ]
}
```