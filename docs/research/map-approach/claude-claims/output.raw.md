```json
{
  "components": [
    {
      "name": "URL encoding",
      "purpose": "Percent-encodes and decodes each part of a URL by that part's rules, and converts international host names to ASCII.",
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
        "src/punycode.ts#s",
        "src/punycode.ts#e",
        "src/punycode.ts#r"
      ],
      "inputs": [
        { "name": "text to encode", "type": "string | number", "evidence": ["src/encoding.ts#encode", "src/encoding.ts#encodePath", "src/encoding.ts#encodeParam", "src/encoding.ts#encodeQueryKey"] },
        { "name": "query value to encode", "type": "QueryValue", "evidence": ["src/encoding.ts#encodeQueryValue"] },
        { "name": "encoded text to decode", "type": "string", "evidence": ["src/encoding.ts#decodePath", "src/encoding.ts#decodeQueryKey", "src/encoding.ts#decodeQueryValue"] },
        { "name": "host name", "type": "string", "evidence": ["src/encoding.ts#encodeHost"] }
      ],
      "outputs": [
        { "name": "encoded or decoded text", "type": "string", "evidence": ["src/encoding.ts#encode", "src/encoding.ts#encodeHash", "src/encoding.ts#decode", "src/encoding.ts#decodePath", "src/encoding.ts#encodeHost"] }
      ],
      "behaviours": [
        {
          "text": "Encodes general URL text and leaves pipe characters readable.",
          "status": "verified",
          "tests": [{ "file": "test/encoding.test.ts", "group": "encode" }],
          "code": []
        },
        {
          "text": "Encodes fragment text and leaves curly braces and the caret readable.",
          "status": "verified",
          "tests": [{ "file": "test/encoding.test.ts", "group": "encodeHash" }],
          "code": []
        },
        {
          "text": "Encodes query values: spaces become plus signs, and literal plus, ampersand, hash and slash characters are escaped.",
          "status": "verified",
          "tests": [{ "file": "test/encoding.test.ts", "group": "encodeQueryValue" }],
          "code": []
        },
        {
          "text": "Encodes query keys like query values and also escapes the equals sign.",
          "status": "verified",
          "tests": [{ "file": "test/encoding.test.ts", "group": "encodeQueryKey" }],
          "code": []
        },
        {
          "text": "Encodes path text and escapes question marks, hashes, ampersands and plus signs.",
          "status": "verified",
          "tests": [{ "file": "test/encoding.test.ts", "group": "encodePath" }],
          "code": []
        },
        {
          "text": "Encodes a single path parameter and also escapes slashes.",
          "status": "verified",
          "tests": [{ "file": "test/encoding.test.ts", "group": "encodeParam" }],
          "code": []
        },
        {
          "text": "Decodes percent-encoded text.",
          "status": "verified",
          "tests": [{ "file": "test/encoding.test.ts", "group": "decode" }],
          "code": []
        },
        {
          "text": "Returns the original text unchanged if decoding fails.",
          "status": "unverified",
          "tests": [],
          "code": ["src/encoding.ts#decode"]
        },
        {
          "text": "Decodes query keys and reads plus signs as spaces.",
          "status": "verified",
          "tests": [{ "file": "test/encoding.test.ts", "group": "decodeQueryKey" }],
          "code": []
        },
        {
          "text": "Decodes query values and reads plus signs as spaces.",
          "status": "unverified",
          "tests": [],
          "code": ["src/encoding.ts#decodeQueryValue"]
        },
        {
          "text": "Decodes paths but keeps encoded slashes encoded.",
          "status": "unverified",
          "tests": [],
          "code": ["src/encoding.ts#decodePath"]
        },
        {
          "text": "Converts international domain names to their ASCII (punycode) form one label at a time and leaves plain ASCII labels as they are.",
          "status": "verified",
          "tests": [{ "file": "test/punycode.test.ts", "group": "punycode (toASCII)" }],
          "code": []
        }
      ]
    },
    {
      "name": "URL parsing",
      "purpose": "Splits URL strings into their parts (protocol, credentials, host, path, query, fragment) and joins the parts back into a string.",
      "files": ["src/parse.ts"],
      "symbols": [
        "src/parse.ts#ParsedURL",
        "src/parse.ts#ParsedPath",
        "src/parse.ts#ParsedAuth",
        "src/parse.ts#ParsedHost",
        "src/parse.ts#parseURL",
        "src/parse.ts#parsePath",
        "src/parse.ts#parseAuth",
        "src/parse.ts#parseHost",
        "src/parse.ts#stringifyParsedURL",
        "src/parse.ts#parseFilename"
      ],
      "inputs": [
        { "name": "URL string", "type": "string", "evidence": ["src/parse.ts#parseURL", "src/parse.ts#parsePath", "src/parse.ts#parseAuth", "src/parse.ts#parseHost", "src/parse.ts#parseFilename"] },
        { "name": "URL parts to join", "type": "Partial<ParsedURL>", "evidence": ["src/parse.ts#stringifyParsedURL"] }
      ],
      "outputs": [
        { "name": "parsed URL parts", "type": "ParsedURL", "evidence": ["src/parse.ts#parseURL"] },
        { "name": "path, query and fragment", "type": "ParsedPath", "evidence": ["src/parse.ts#parsePath"] },
        { "name": "username and password", "type": "ParsedAuth", "evidence": ["src/parse.ts#parseAuth"] },
        { "name": "host name and port", "type": "ParsedHost", "evidence": ["src/parse.ts#parseHost"] },
        { "name": "joined URL string", "type": "string", "evidence": ["src/parse.ts#stringifyParsedURL"] },
        { "name": "file name", "type": "string | undefined", "evidence": ["src/parse.ts#parseFilename"] }
      ],
      "behaviours": [
        {
          "text": "Splits a URL into protocol, credentials, host, path, query and fragment, including protocol-relative and path-only inputs.",
          "status": "verified",
          "tests": [{ "file": "test/parse.test.ts", "group": "parseURL" }],
          "code": []
        },
        {
          "text": "For javascript, data and blob URLs, keeps everything after the protocol as the path and does not look for a host.",
          "status": "verified",
          "tests": [
            { "file": "test/parse.test.ts", "test": "parseURL › javascript:alert('hello')" },
            { "file": "test/parse.test.ts", "test": "parseURL › data:image/png;base64,aaa//bbbbbb/ccc" },
            { "file": "test/parse.test.ts", "test": "parseURL › blob:https://video_url" }
          ],
          "code": []
        },
        {
          "text": "Converts the protocol to lower case.",
          "status": "verified",
          "tests": [{ "file": "test/parse.test.ts", "test": "parseURL › Https://domain.test:3000#owo" }],
          "code": []
        },
        {
          "text": "In file URLs, removes the slash before a Windows drive letter.",
          "status": "verified",
          "tests": [{ "file": "test/parse.test.ts", "test": "parseURL › file:///C:/home/user" }],
          "code": []
        },
        {
          "text": "Treats backslashes as forward slashes, so a host cannot be hidden behind a backslash.",
          "status": "verified",
          "tests": [{ "file": "test/parse.test.ts", "test": "parseURL › https://host.name\\@foo.bar/meme3.php?url=http://0.0.0.0/2.svg" }],
          "code": []
        },
        {
          "text": "If the input has no protocol, adds a default protocol when one is given.",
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
          "text": "Splits credentials into a decoded username and password.",
          "status": "unverified",
          "tests": [],
          "code": ["src/parse.ts#parseAuth"]
        },
        {
          "text": "Returns the last path segment as a file name; in strict mode, only if the segment has an extension.",
          "status": "verified",
          "tests": [{ "file": "test/parse.test.ts", "group": "parseFilename" }],
          "code": []
        },
        {
          "text": "Joins URL parts back into a URL string.",
          "status": "verified",
          "tests": [{ "file": "test/utilities.test.ts", "group": "stringifyParsedURL" }],
          "code": []
        }
      ]
    },
    {
      "name": "Query strings",
      "purpose": "Turns query strings into key/value objects and turns key/value objects back into encoded query strings.",
      "files": ["src/query.ts"],
      "symbols": [
        "src/query.ts#QueryValue",
        "src/query.ts#QueryObject",
        "src/query.ts#ParsedQuery",
        "src/query.ts#parseQuery",
        "src/query.ts#encodeQueryItem",
        "src/query.ts#stringifyQuery"
      ],
      "inputs": [
        { "name": "query string", "type": "string", "evidence": ["src/query.ts#parseQuery"] },
        { "name": "query object", "type": "QueryObject", "evidence": ["src/query.ts#stringifyQuery"] },
        { "name": "one key and its value", "type": "QueryValue | QueryValue[]", "evidence": ["src/query.ts#encodeQueryItem"] }
      ],
      "outputs": [
        { "name": "parsed query", "type": "ParsedQuery", "evidence": ["src/query.ts#parseQuery"] },
        { "name": "encoded query string", "type": "string", "evidence": ["src/query.ts#stringifyQuery", "src/query.ts#encodeQueryItem"] }
      ],
      "behaviours": [
        {
          "text": "Collects the values of a repeated query key into a list.",
          "status": "verified",
          "tests": [
            { "file": "test/query.test.ts", "test": "getQuery › http://foo.com/?param=&param=2&param=3" },
            { "file": "test/query.test.ts", "test": "getQuery › http://foo.com/?param=3&param=" }
          ],
          "code": []
        },
        {
          "text": "Ignores the keys __proto__ and constructor, which blocks prototype pollution.",
          "status": "unverified",
          "tests": [],
          "code": ["src/query.ts#parseQuery"]
        },
        {
          "text": "Writes a list value as the same key repeated once per item.",
          "status": "verified",
          "tests": [
            { "file": "test/query.test.ts", "test": "withQuery › / with {\"param\":[\"3\",\"\"]}" },
            { "file": "test/query.test.ts", "test": "withQuery › / with {\"param\":[\"\",\"3\"]}" }
          ],
          "code": []
        },
        {
          "text": "Writes object values as encoded JSON.",
          "status": "verified",
          "tests": [
            { "file": "test/query.test.ts", "test": "withQuery › / with {\"param\":{\"a\":{\"nested\":{\"object\":123}}}}" },
            { "file": "test/query.test.ts", "test": "withQuery › / with {\"param\":{\"a\":[{\"obj\":1},{\"obj\":2}]}}" }
          ],
          "code": []
        },
        {
          "text": "Leaves out undefined values and empty lists, and writes a null value as the bare key.",
          "status": "verified",
          "tests": [
            { "file": "test/query.test.ts", "test": "withQuery › /?foo=1 with {}" },
            { "file": "test/query.test.ts", "test": "withQuery › /?foo=1 with {\"foo\":null}" },
            { "file": "test/query.test.ts", "test": "withQuery › / with {\"a\":\"X\",\"b[]\":[],\"c\":\"Y\"}" }
          ],
          "code": []
        }
      ]
    },
    {
      "name": "URL object",
      "purpose": "A deprecated mutable URL object that parses a string and exposes its parts, rebuilt values and append behaviour.",
      "files": ["src/url.ts"],
      "symbols": [
        "src/url.ts#$URL",
        "src/url.ts#$URL.constructor",
        "src/url.ts#$URL.hostname",
        "src/url.ts#$URL.port",
        "src/url.ts#$URL.username",
        "src/url.ts#$URL.password",
        "src/url.ts#$URL.hasProtocol",
        "src/url.ts#$URL.isAbsolute",
        "src/url.ts#$URL.search",
        "src/url.ts#$URL.searchParams",
        "src/url.ts#$URL.origin",
        "src/url.ts#$URL.fullpath",
        "src/url.ts#$URL.encodedAuth",
        "src/url.ts#$URL.href",
        "src/url.ts#$URL.append",
        "src/url.ts#$URL.toJSON",
        "src/url.ts#$URL.toString",
        "src/url.ts#createURL"
      ],
      "inputs": [
        { "name": "URL string", "type": "string", "evidence": ["src/url.ts#$URL.constructor", "src/url.ts#createURL"] }
      ],
      "outputs": [
        { "name": "URL object", "type": "$URL", "evidence": ["src/url.ts#createURL", "src/url.ts#$URL.constructor"] },
        { "name": "rebuilt URL text", "type": "string", "evidence": ["src/url.ts#$URL.href", "src/url.ts#$URL.origin", "src/url.ts#$URL.fullpath", "src/url.ts#$URL.toString"] },
        { "name": "search parameters", "type": "URLSearchParams", "evidence": ["src/url.ts#$URL.searchParams"] }
      ],
      "behaviours": [
        {
          "text": "Exposes protocol, host, host name, port, username, password, path, query and fragment of the given URL.",
          "status": "verified",
          "tests": [{ "file": "test/url.test.ts", "test": "$URL › getters" }],
          "code": []
        },
        {
          "text": "Rebuilds the full URL, origin, full path and search parameters, and returns the full URL when converted to a string or JSON.",
          "status": "verified",
          "tests": [{ "file": "test/url.test.ts", "test": "$URL › getters" }],
          "code": []
        },
        {
          "text": "Appending a relative URL adds its path to the end, merges its query and takes its fragment.",
          "status": "verified",
          "tests": [{ "file": "test/url.test.ts", "test": "$URL › append" }],
          "code": []
        },
        {
          "text": "Refuses to append a URL that has a protocol.",
          "status": "verified",
          "tests": [{ "file": "test/url.test.ts", "test": "$URL › throws error if appending with another url with protocol" }],
          "code": []
        },
        {
          "text": "Throws a type error when the input is not a string.",
          "status": "verified",
          "tests": [{ "file": "test/url.test.ts", "group": "$URL › constructor errors" }],
          "code": []
        },
        {
          "text": "Offers a factory function that creates the same object.",
          "status": "unverified",
          "tests": [],
          "code": ["src/url.ts#createURL"]
        }
      ]
    },
    {
      "name": "URL helpers",
      "purpose": "Functions that check, compare, join, resolve, normalize and edit URL strings: protocol, slashes, base, query, fragment and host.",
      "files": ["src/utils.ts"],
      "symbols": [
        "src/utils.ts#HasProtocolOptions",
        "src/utils.ts#isRelative",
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
      "inputs": [
        { "name": "URL or path string", "type": "string", "evidence": ["src/utils.ts#withBase", "src/utils.ts#withoutBase", "src/utils.ts#normalizeURL", "src/utils.ts#withProtocol", "src/utils.ts#withFragment", "src/utils.ts#withoutHost"] },
        { "name": "URL segments to join", "type": "string[]", "evidence": ["src/utils.ts#joinURL", "src/utils.ts#joinRelativeURL", "src/utils.ts#resolveURL"] },
        { "name": "query to add", "type": "QueryObject", "evidence": ["src/utils.ts#withQuery"] },
        { "name": "query filter", "type": "(key: string, value: string | string[]) => boolean", "evidence": ["src/utils.ts#filterQuery"] },
        { "name": "protocol check options", "type": "HasProtocolOptions", "evidence": ["src/utils.ts#hasProtocol", "src/utils.ts#HasProtocolOptions"] }
      ],
      "outputs": [
        { "name": "edited URL string", "type": "string", "evidence": ["src/utils.ts#withBase", "src/utils.ts#joinURL", "src/utils.ts#normalizeURL", "src/utils.ts#resolveURL", "src/utils.ts#withQuery", "src/utils.ts#withTrailingSlash"] },
        { "name": "check or comparison result", "type": "boolean", "evidence": ["src/utils.ts#hasProtocol", "src/utils.ts#hasTrailingSlash", "src/utils.ts#isSamePath", "src/utils.ts#isEqual", "src/utils.ts#isRelative"] },
        { "name": "query of a URL", "type": "ParsedQuery", "evidence": ["src/utils.ts#getQuery"] }
      ],
      "behaviours": [
        {
          "text": "Detects whether a URL has a protocol; options make the check strict or accept protocol-relative URLs.",
          "status": "verified",
          "tests": [{ "file": "test/utilities.test.ts", "group": "hasProtocol" }],
          "code": []
        },
        {
          "text": "Flags blob, data, javascript and vbscript as dangerous script protocols.",
          "status": "verified",
          "tests": [{ "file": "test/utilities.test.ts", "group": "isScriptProtocol" }],
          "code": []
        },
        {
          "text": "Detects paths that start with ./ or ../.",
          "status": "verified",
          "tests": [{ "file": "test/utilities.test.ts", "group": "isRelative" }],
          "code": []
        },
        {
          "text": "Adds a trailing slash; can optionally put it before the query and fragment.",
          "status": "verified",
          "tests": [
            { "file": "test/trailing-slash.test.ts", "group": "withTrailingSlash, queryParams: false" },
            { "file": "test/trailing-slash.test.ts", "group": "withTrailingSlash, queryParams: true" }
          ],
          "code": []
        },
        {
          "text": "Removes a trailing slash, falling back to a single slash; can optionally remove it from before the query and fragment.",
          "status": "verified",
          "tests": [
            { "file": "test/trailing-slash.test.ts", "group": "withoutTrailingSlash, queryParams: false" },
            { "file": "test/trailing-slash.test.ts", "group": "withoutTrailingSlash, queryParams: true" }
          ],
          "code": []
        },
        {
          "text": "Adds or removes a leading slash.",
          "status": "unverified",
          "tests": [],
          "code": ["src/utils.ts#withLeadingSlash", "src/utils.ts#withoutLeadingSlash", "src/utils.ts#hasLeadingSlash"]
        },
        {
          "text": "Collapses repeated slashes but keeps the double slash after a protocol.",
          "status": "verified",
          "tests": [{ "file": "test/double-slash.test.ts", "group": "cleanDoubleSlashes" }],
          "code": []
        },
        {
          "text": "Adds a base path unless the URL already starts with it or has a protocol; '/admin-dashboard' does not count as starting with '/admin'.",
          "status": "verified",
          "tests": [{ "file": "test/base.test.ts", "group": "withBase" }],
          "code": []
        },
        {
          "text": "Removes a base path only when it is a whole leading segment, and leaves other URLs unchanged.",
          "status": "verified",
          "tests": [{ "file": "test/base.test.ts", "group": "withoutBase" }],
          "code": []
        },
        {
          "text": "After removing a base, collapses leading slashes so the result cannot become a protocol-relative link to another site.",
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
          "text": "Merges new query values into a URL's existing query, with new values replacing old ones.",
          "status": "verified",
          "tests": [{ "file": "test/query.test.ts", "group": "withQuery" }],
          "code": []
        },
        {
          "text": "Keeps only the query entries that pass a given test.",
          "status": "verified",
          "tests": [{ "file": "test/query.test.ts", "group": "filterQuery" }],
          "code": []
        },
        {
          "text": "Reads a URL's query as a decoded key/value object.",
          "status": "verified",
          "tests": [{ "file": "test/query.test.ts", "group": "getQuery" }],
          "code": []
        },
        {
          "text": "Joins URL segments with single slashes and skips empty segments.",
          "status": "verified",
          "tests": [{ "file": "test/join.test.ts", "group": "joinURL" }],
          "code": []
        },
        {
          "text": "Joins URL segments and resolves ./ and ../ steps, keeping leading and trailing slashes.",
          "status": "verified",
          "tests": [{ "file": "test/join.test.ts", "group": "joinRelativeURL" }],
          "code": []
        },
        {
          "text": "Sets the protocol to http or https, or to any given protocol, replacing an existing one.",
          "status": "verified",
          "tests": [
            { "file": "test/utilities.test.ts", "group": "withHttp" },
            { "file": "test/utilities.test.ts", "group": "withHttps" },
            { "file": "test/utilities.test.ts", "group": "withProtocol" }
          ],
          "code": []
        },
        {
          "text": "Removes the protocol from a URL.",
          "status": "verified",
          "tests": [{ "file": "test/utilities.test.ts", "group": "withoutProtocol" }],
          "code": []
        },
        {
          "text": "Normalizes a URL so path, query, fragment and host are encoded consistently, giving the same result as the platform URL parser for valid URLs.",
          "status": "verified",
          "tests": [{ "file": "test/normalize.test.ts", "group": "normalizeURL" }],
          "code": []
        },
        {
          "text": "Resolves a base URL with further segments: paths are appended, queries merged and the last fragment wins; throws if the base is not a string.",
          "status": "verified",
          "tests": [{ "file": "test/resolve.test.ts", "group": "resolveURL" }],
          "code": []
        },
        {
          "text": "Treats two paths as the same when they differ only in a trailing slash or in encoding.",
          "status": "verified",
          "tests": [{ "file": "test/is-same.test.ts", "group": "isSamePath" }],
          "code": []
        },
        {
          "text": "Compares two URLs ignoring leading slashes, trailing slashes and encoding; each can be made strict.",
          "status": "verified",
          "tests": [{ "file": "test/utilities.test.ts", "group": "isEqual" }],
          "code": []
        },
        {
          "text": "Sets or replaces a URL's encoded fragment, or removes the fragment.",
          "status": "verified",
          "tests": [
            { "file": "test/utilities.test.ts", "group": "withFragment" },
            { "file": "test/utilities.test.ts", "group": "withoutFragment" }
          ],
          "code": []
        },
        {
          "text": "Removes protocol and host and keeps path, query and fragment.",
          "status": "verified",
          "tests": [{ "file": "test/utilities.test.ts", "group": "withoutHost" }],
          "code": []
        },
        {
          "text": "Treats an empty string or a single slash as an empty URL.",
          "status": "unverified",
          "tests": [],
          "code": ["src/utils.ts#isEmptyURL", "src/utils.ts#isNonEmptyURL"]
        }
      ]
    }
  ],
  "connections": [
    { "from": "URL parsing", "to": "URL encoding", "carries": "credentials and host names to decode", "type": "string", "kind": "call", "evidence": ["src/parse.ts#parseAuth", "src/parse.ts#parseHost", "src/encoding.ts#decode"] },
    { "from": "URL parsing", "to": "URL helpers", "carries": "a check for whether the input has a protocol", "type": "boolean", "kind": "call", "evidence": ["src/parse.ts#parseURL", "src/utils.ts#hasProtocol"] },
    { "from": "Query strings", "to": "URL encoding", "carries": "query keys and values to encode or decode", "type": "string", "kind": "call", "evidence": ["src/query.ts#encodeQueryItem", "src/encoding.ts#encodeQueryKey", "src/encoding.ts#encodeQueryValue", "src/query.ts#parseQuery", "src/encoding.ts#decodeQueryKey", "src/encoding.ts#decodeQueryValue"] },
    { "from": "URL object", "to": "URL encoding", "carries": "URL parts to decode on construction and to encode when rebuilding", "type": "string", "kind": "call", "evidence": ["src/url.ts#$URL.constructor", "src/encoding.ts#decode", "src/encoding.ts#decodePath", "src/url.ts#$URL.fullpath", "src/encoding.ts#encodePath", "src/encoding.ts#encodeHash", "src/url.ts#$URL.href", "src/url.ts#$URL.origin", "src/encoding.ts#encodeHost"] },
    { "from": "URL object", "to": "URL parsing", "carries": "the input string, credentials and host to split into parts", "type": "ParsedURL", "kind": "call", "evidence": ["src/url.ts#$URL.constructor", "src/parse.ts#parseURL", "src/url.ts#$URL.username", "src/url.ts#$URL.password", "src/url.ts#$URL.encodedAuth", "src/parse.ts#parseAuth", "src/url.ts#$URL.hostname", "src/url.ts#$URL.port", "src/parse.ts#parseHost"] },
    { "from": "URL object", "to": "Query strings", "carries": "the query, parsed into an object and written back to a string", "type": "QueryObject", "kind": "call", "evidence": ["src/url.ts#$URL.constructor", "src/query.ts#parseQuery", "src/url.ts#$URL.search", "src/query.ts#stringifyQuery"] },
    { "from": "URL object", "to": "URL helpers", "carries": "paths to join with slashes when appending", "type": "string", "kind": "call", "evidence": ["src/url.ts#$URL.append", "src/utils.ts#withTrailingSlash", "src/utils.ts#withoutLeadingSlash"] },
    { "from": "URL helpers", "to": "URL parsing", "carries": "URLs split into parts and edited parts joined back into strings", "type": "ParsedURL", "kind": "call", "evidence": ["src/utils.ts#filterQuery", "src/utils.ts#getQuery", "src/utils.ts#normalizeURL", "src/utils.ts#resolveURL", "src/utils.ts#withFragment", "src/utils.ts#withoutFragment", "src/utils.ts#withQuery", "src/utils.ts#withoutHost", "src/parse.ts#parseURL", "src/parse.ts#stringifyParsedURL"] },
    { "from": "URL helpers", "to": "Query strings", "carries": "query strings parsed to objects and objects written back to strings", "type": "QueryObject", "kind": "call", "evidence": ["src/utils.ts#filterQuery", "src/utils.ts#getQuery", "src/utils.ts#normalizeURL", "src/utils.ts#resolveURL", "src/utils.ts#withQuery", "src/query.ts#parseQuery", "src/query.ts#stringifyQuery"] },
    { "from": "URL helpers", "to": "URL encoding", "carries": "paths, fragments and hosts to decode or encode for normalizing and comparing", "type": "string", "kind": "call", "evidence": ["src/utils.ts#isEqual", "src/utils.ts#isSamePath", "src/utils.ts#normalizeURL", "src/utils.ts#withFragment", "src/encoding.ts#decode", "src/encoding.ts#decodePath", "src/encoding.ts#encodeHash", "src/encoding.ts#encodeHost", "src/encoding.ts#encodePath"] }
  ],
  "unassigned": [
    { "file": "src/index.ts", "why": "Entry point that only re-exports the other modules; it declares nothing of its own." }
  ],
  "unlinkedTests": [],
  "gaps": [
    "test/types.test-d.ts (group 'query': generic type support for getQuery and parseQuery) is not in the list of tests that ran, so it cannot be cited.",
    "No test calls parseQuery directly; its behaviours are cited through getQuery and withQuery tests, and its rule that drops the __proto__ and constructor keys is untested.",
    "The boundary types do not give the type of the parameter that $URL.append takes, so it is not listed as an input of the URL object.",
    "The options type isEqual takes (CompareURLOptions) is not exported and not in the boundary types, so it is not listed as an input.",
    "The punycode helpers are not exported and have no boundary types; they are grouped under URL encoding, which reaches them only through encodeHost.",
    "Two withQuery tests share the name 'withQuery › /?test with {}', so they can only be cited through the withQuery group."
  ]
}
```