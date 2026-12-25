# Hand-check sheet

- repo: unjs/ufo
- commit: f06c800d0c59f2a4a1b9ba65eb6cb61a84419be6
- model: claude-opus-5-6
- seed: 1
- size: 50
- map.yaml sha256: bb8809b9e99b35748d9d8a6a649738cbe59eb9bb08ef1d2601631526690e0ab2
- behaviours on this sheet: 50 of 85

For each behaviour mark one of right, wrong or invented by putting an x in its box. For an unverified one, also mark `real gap` if the missing test is a real gap. Write any note after `Notes:`.

### encoding-and-decoding/decodes-a-path-while-keeping-encoded-slashes

Claim: Decodes a path while keeping encoded slashes encoded, by rewriting them to `%252F` before decoding, so they are not mistaken for path separators.

Status: verified

Code:

- `src/encoding.ts:141-143`

```ts
export function decodePath(text: string): string {
  return decode(text.replace(ENC_SLASH_RE, "%252F"));
}
```

Tests:

- test/normalize.test.ts::normalizeURL › http://localhost/abc/deg%2F%2Ftest?email=some+v1@email.com

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### encoding-and-decoding/decodes-a-query-value-the-same-way-becomes-a

Claim: Decodes a query value the same way: `+` becomes a space, then the text is percent-decoded.

Status: verified

Code:

- `src/encoding.ts:165-167`

```ts
export function decodeQueryValue(text: string): string {
  return decode(text.replace(PLUS_RE, " "));
}
```

Tests:

- test/normalize.test.ts::normalizeURL › http://localhost/?email=some+v1@email.com
- test/query.test.ts::getQuery › http://foo.com/foo?test=123&unicode=%E5%A5%BD

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### encoding-and-decoding/encodes-a-hash-with-the-base-encoding-then

Claim: Encodes a hash with the base encoding, then restores `{`, `}` and `^` to literal characters.

Status: verified

Code:

- `src/encoding.ts:43-48`

```ts
export function encodeHash(text: string): string {
  return encode(text)
    .replace(ENC_CURLY_OPEN_RE, "{")
    .replace(ENC_CURLY_CLOSE_RE, "}")
    .replace(ENC_CARET_RE, "^");
}
```

Tests:

- test/encoding.test.ts::encodeHash › *

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### encoding-and-decoding/encodes-a-host-name-with-punycode-by-passing-it

Claim: Encodes a host name with punycode by passing it to toASCII; a missing name is treated as an empty string.

Status: verified

Code:

- `src/encoding.ts:174-176`

```ts
export function encodeHost(name = "") {
  return toASCII(name);
}
```

Tests:

- test/normalize.test.ts::normalizeURL › http://✪df.ws/123
- test/normalize.test.ts::normalizeURL › http://例子.测试

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### encoding-and-decoding/encodes-a-path-by-applying-the-base-encoding-and

Claim: Encodes a path by applying the base encoding and also escaping `#`, `?`, `&` and `+`, while leaving `/` separators as they are.

Status: verified

Code:

- `src/encoding.ts:93-100`

```ts
export function encodePath(text: string | number): string {
  return encode(text)
    .replace(HASH_RE, "%23")
    .replace(IM_RE, "%3F")
    .replace(ENC_ENC_SLASH_RE, "%2F")
    .replace(AMPERSAND_RE, "%26")
    .replace(PLUS_RE, "%2B");
}
```

Tests:

- test/encoding.test.ts::encodePath › *

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### encoding-and-decoding/encodes-a-query-key-like-a-query-value-and

Claim: Encodes a query key like a query value, and additionally escapes `=` as `%3D`.

Status: verified

Code:

- `src/encoding.ts:81-83`

```ts
export function encodeQueryKey(text: string | number): string {
  return encodeQueryValue(text).replace(EQUAL_RE, "%3D");
}
```

Tests:

- test/encoding.test.ts::encodeQueryKey › *

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### encoding-and-decoding/encodes-a-query-value-so-that-a-space-becomes

Claim: Encodes a query value so that a space becomes `+` and a literal `+` becomes `%2B`; also escapes `#`, `&` and `/`, and keeps backtick and `^` literal.

Status: verified

Code:

- `src/encoding.ts:59-71`

```ts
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
```

Tests:

- test/encoding.test.ts::encodeQueryValue › *

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### public-api/does-not-re-export-punycode-so-that-module-s

Claim: Does not re-export ./punycode, so that module's toASCII function is not available from the package entry point.

Status: unverified

Code:

- `src/index.ts:1-5`

```ts
export * from "./encoding";
export * from "./parse";
export * from "./query";
export * from "./url";
export * from "./utils";
```

Tests:

- (none)

- [x] right
- [ ] wrong
- [ ] invented
- [ ] real gap

Notes:

### public-api/re-exports-everything-exported-by-encoding

Claim: Re-exports everything exported by ./encoding: encode, encodeHash, encodeHost, encodeParam, encodePath, encodeQueryKey, encodeQueryValue, decode, decodePath, decodeQueryKey and decodeQueryValue.

Status: unverified

Code:

- `src/index.ts:1-5`

```ts
export * from "./encoding";
export * from "./parse";
export * from "./query";
export * from "./url";
export * from "./utils";
```

Tests:

- (none)

- [x] right
- [ ] wrong
- [ ] invented
- [ ] real gap

Notes:

### public-api/re-exports-everything-exported-by-parse-parseurl

Claim: Re-exports everything exported by ./parse: parseURL, parseAuth, parseHost, parsePath, parseFilename and stringifyParsedURL, plus the types ParsedURL, ParsedAuth, ParsedHost and ParsedPath.

Status: unverified

Code:

- `src/index.ts:1-5`

```ts
export * from "./encoding";
export * from "./parse";
export * from "./query";
export * from "./url";
export * from "./utils";
```

Tests:

- (none)

- [x] right
- [ ] wrong
- [ ] invented
- [ ] real gap

Notes:

### public-api/re-exports-everything-exported-by-query

Claim: Re-exports everything exported by ./query: parseQuery, stringifyQuery and encodeQueryItem, plus the types ParsedQuery, QueryObject and QueryValue.

Status: unverified

Code:

- `src/index.ts:1-5`

```ts
export * from "./encoding";
export * from "./parse";
export * from "./query";
export * from "./url";
export * from "./utils";
```

Tests:

- (none)

- [x] right
- [ ] wrong
- [ ] invented
- [ ] real gap

Notes:

### punycode-host-conversion/combines-utf-16-surrogate-pairs-into-single-code

Claim: Combines UTF-16 surrogate pairs into single code points before encoding; an unpaired high surrogate is kept as its own value.

Status: unverified

Code:

- `src/punycode.ts:26-100`

```ts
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

Tests:

- (none)

- [x] right
- [ ] wrong
- [ ] invented
- [ ] real gap

Notes:

### punycode-host-conversion/encodes-each-label-that-matches-its-detection

Claim: Encodes each label that matches its detection pattern as punycode with an "xn--" prefix: the label's ASCII characters come first, then a "-" delimiter if there were any, then the encoded remaining code points.

Status: verified

Code:

- `src/punycode.ts:26-100`

```ts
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

Tests:

- test/normalize.test.ts::normalizeURL › http://例子.测试
- test/punycode.test.ts::punycode (toASCII) › -†
- test/punycode.test.ts::punycode (toASCII) › a†--

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### punycode-host-conversion/performs-no-label-or-domain-length-check-in-the

Claim: Performs no label or domain length check in the conversion code, so over-long names are converted rather than rejected.

Status: verified

Code:

- `src/punycode.ts:26-100`

```ts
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

Tests:

- test/punycode.test.ts::punycode (toASCII) › x01234567890123456789012345678901234567890123456789012345678901x: Label longer than 63 code points
- test/punycode.test.ts::punycode (toASCII) › x01234567890123456789012345678901234567890123456789012345678901†

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### punycode-host-conversion/throws-a-rangeerror-if-the-delta-calculation

Claim: Throws a RangeError if the delta calculation would exceed 2147483647.

Status: unverified

Code:

- `src/punycode.ts:13-15`

```ts
function s(n) {
  throw new RangeError(o[n]);
}
```

- `src/punycode.ts:26-100`

```ts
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

Tests:

- (none)

- [x] right
- [ ] wrong
- [ ] invented
- [ ] real gap

Notes:

### punycode-host-conversion/when-the-input-contains-keeps-the-part-before

Claim: When the input contains "@", keeps the part before the first "@" unconverted and converts only the part after it; anything after a second "@" is dropped.

Status: unverified

Code:

- `src/punycode.ts:26-100`

```ts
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

Tests:

- (none)

- [x] right
- [ ] wrong
- [ ] invented
- [ ] real gap

Notes:

### query-strings/collects-the-values-of-a-repeated-key-into-an

Claim: Collects the values of a repeated key into an array, in order of appearance and including empty values.

Status: verified

Code:

- `src/query.ts:47-75`

```ts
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
```

Tests:

- test/query.test.ts::getQuery › http://foo.com/?param=&param=2&param=3
- test/query.test.ts::getQuery › http://foo.com/?param=&param=3
- test/query.test.ts::getQuery › http://foo.com/?param=3&param=

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### query-strings/converts-top-level-number-and-boolean-values-to

Claim: Converts top-level number and boolean values to strings first, so 0 and false are written as values.

Status: verified

Code:

- `src/query.ts:94-115`

```ts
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
```

Tests:

- test/query.test.ts::withQuery › /?foo=1 with {"foo":true,"bar":false}
- test/query.test.ts::withQuery › /?test with {"foo":0}

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### query-strings/gives-a-parameter-an-empty-string-value-when-it

Claim: Gives a parameter an empty string value when it has no value or no "=" sign.

Status: verified

Code:

- `src/query.ts:47-75`

```ts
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
```

Tests:

- test/query.test.ts::getQuery › http://foo.com/?param=

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### query-strings/parses-a-query-string-into-an-object-by

Claim: Parses a query string into an object by splitting it on "&" and decoding each key and value.

Status: verified

Code:

- `src/query.ts:47-75`

```ts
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
```

Tests:

- test/query.test.ts::getQuery › http://foo.com/foo?test=123&unicode=%E5%A5%BD

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-manipulation/adds-or-replaces-a-url-s-fragment-encoding-the

Claim: Adds or replaces a URL's fragment, encoding the new value, or removes the fragment. An empty or `#` value leaves the URL unchanged.

Status: verified

Code:

- `src/utils.ts:736-743`

```ts
export function withFragment(input: string, hash: string): string {
  if (!hash || hash === "#") {
    return input;
  }
  const parsed = parseURL(input);
  parsed.hash = hash === "" ? "" : "#" + encodeHash(hash);
  return stringifyParsedURL(parsed);
}
```

- `src/utils.ts:757-759`

```ts
export function withoutFragment(input: string): string {
  return stringifyParsedURL({ ...parseURL(input), hash: "" });
}
```

Tests:

- test/utilities.test.ts::withFragment › *
- test/utilities.test.ts::withoutFragment › *

- [ ] right
- [x] wrong
- [ ] invented

Notes: Claim says it can remove the fragment, but withFragment returns the input unchanged for an empty hash (src/utils.ts:387-389), so the `hash === ""` branch at src/utils.ts:391 can never run; removal is withoutFragment (src/utils.ts:395-397).

### url-manipulation/collapses-runs-of-slashes-into-one-while-leaving

Claim: Collapses runs of slashes into one while leaving every `://` separator intact.

Status: verified

Code:

- `src/utils.ts:268-273`

```ts
export function cleanDoubleSlashes(input = ""): string {
  return input
    .split("://")
    .map((string_) => string_.replace(/\/{2,}/g, "/"))
    .join("://");
}
```

Tests:

- test/double-slash.test.ts::cleanDoubleSlashes › *

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-manipulation/compares-two-urls-while-ignoring-trailing-slash

Claim: Compares two URLs while ignoring trailing slash, leading slash and encoding differences by default; setting an option to true makes that difference count.

Status: verified

Code:

- `src/utils.ts:707-721`

```ts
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
```

Tests:

- test/utilities.test.ts::isEqual › *

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-manipulation/detects-whether-a-string-has-a-protocol-with-a

Claim: Detects whether a string has a protocol, with a `strict` option for a stricter pattern and an `acceptRelative` option that also accepts protocol-relative URLs such as `//example.com`.

Status: verified

Code:

- `src/utils.ts:37-85`

````ts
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
````

Tests:

- test/utilities.test.ts::hasProtocol › *

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-manipulation/drops-the-protocol-and-host-from-a-url-returning

Claim: Drops the protocol and host from a URL, returning its path (or `/`), query and fragment.

Status: verified

Code:

- `src/utils.ts:772-775`

```ts
export function withoutHost(input: string) {
  const parsed = parseURL(input);
  return (parsed.pathname || "/") + parsed.search + parsed.hash;
}
```

Tests:

- test/utilities.test.ts::withoutHost › *

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-manipulation/joins-segments-while-resolving-and-a-does-not

Claim: Joins segments while resolving `.` and `..`. A `..` does not remove a sole remaining segment that has a protocol, and the last input's trailing slash is preserved.

Status: verified

Code:

- `src/utils.ts:456-513`

```ts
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
```

Tests:

- test/join.test.ts::joinRelativeURL › *

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-manipulation/keeps-only-the-query-parameters-for-which-a

Claim: Keeps only the query parameters for which a caller's predicate returns true; a URL without `?` is returned untouched.

Status: verified

Code:

- `src/utils.ts:366-381`

```ts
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
```

Tests:

- test/query.test.ts::filterQuery › *

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-manipulation/merges-a-query-object-into-a-url-s-existing

Claim: Merges a query object into a URL's existing query, with the new values overriding existing keys.

Status: verified

Code:

- `src/utils.ts:348-353`

```ts
export function withQuery(input: string, query: QueryObject): string {
  const parsed = parseURL(input);
  const mergedQuery = { ...parseQuery(parsed.search), ...query };
  parsed.search = stringifyQuery(mergedQuery);
  return stringifyParsedURL(parsed);
}
```

Tests:

- test/query.test.ts::withQuery › *

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-manipulation/parses-and-decodes-a-url-s-query-into-an-object

Claim: Parses and decodes a URL's query into an object.

Status: verified

Code:

- `src/utils.ts:394-398`

```ts
export function getQuery<T extends ParsedQuery = ParsedQuery>(
  input: string,
): T {
  return parseQuery<T>(parseURL(input).search);
}
```

Tests:

- test/query.test.ts::getQuery › *

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-manipulation/prefixes-a-path-with-a-base-but-returns-the

Claim: Prefixes a path with a base, but returns the input unchanged when the base is empty or `/`, the input has a protocol, or the input already has that base. A base matches only at a path boundary, so `/admin-dashboard` does not count as being under `/admin`.

Status: verified

Code:

- `src/utils.ts:290-303`

```ts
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
```

Tests:

- test/base.test.ts::withBase › *

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-manipulation/strips-a-matching-base-from-a-path-and-collapses

Claim: Strips a matching base from a path and collapses the remaining leading slashes to one, so the result cannot become a protocol-relative URL such as `//evil.com`. Inputs that do not have the base are returned unchanged.

Status: verified

Code:

- `src/utils.ts:318-335`

```ts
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
```

Tests:

- test/base.test.ts::withoutBase › "/legacy//evil.com"-"/legacy"
- test/base.test.ts::withoutBase › *

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-manipulation/tells-whether-a-path-is-relative-meaning-it

Claim: Tells whether a path is relative, meaning it starts with `./` or `../`.

Status: verified

Code:

- `src/utils.ts:28-30`

```ts
export function isRelative(inputString: string) {
  return ["./", "../"].some((string_) => inputString.startsWith(string_));
}
```

Tests:

- test/utilities.test.ts::isRelative › *

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-object/append-changes-the-instance-in-place-it-merges

Claim: append changes the instance in place: it merges the other URL's query over its own, joins a non-empty pathname with a slash, and replaces the hash if the other URL has one.

Status: verified

Code:

- `src/url.ts:117-132`

```ts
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
```

Tests:

- test/url.test.ts::$URL › append

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-object/append-throws-an-error-when-the-url-to-append

Claim: append throws an Error when the URL to append has a protocol.

Status: verified

Code:

- `src/url.ts:117-132`

```ts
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
```

Tests:

- test/url.test.ts::$URL › throws error if appending with another url with protocol

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-object/builds-a-new-urlsearchparams-on-each-access

Claim: Builds a new URLSearchParams on each access, adding one entry per array item and JSON-stringifying non-array values that are not strings.

Status: verified

Code:

- `src/url.ts:69-85`

```ts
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
```

Tests:

- test/url.test.ts::$URL › getters

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-object/builds-fullpath-by-joining-the-encoded-pathname

Claim: Builds fullpath by joining the encoded pathname, the search string and the encoded hash.

Status: verified

Code:

- `src/url.ts:91-93`

```ts
  get fullpath(): string {
    return encodePath(this.pathname) + this.search + encodeHash(this.hash);
  }
```

Tests:

- test/url.test.ts::$URL › getters

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-object/builds-origin-from-the-protocol-if-any-and-the

Claim: Builds origin from the protocol, if any, and the encoded host, leaving out credentials.

Status: verified

Code:

- `src/url.ts:87-89`

```ts
  get origin(): string {
    return (this.protocol ? this.protocol + "//" : "") + encodeHost(this.host);
  }
```

Tests:

- test/url.test.ts::$URL › getters

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-object/createurl-returns-a-new-url-for-the-given-string

Claim: createURL returns a new $URL for the given string; it is marked deprecated in favour of native URL or parseURL.

Status: unverified

Code:

- `src/url.ts:146-148`

```ts
export function createURL(input: string): $URL {
  return new $URL(input);
}
```

Tests:

- (none)

- [x] right
- [ ] wrong
- [ ] invented
- [x] real gap

Notes: Claim matches src/url.ts:143-148. No test in test/ calls createURL.

### url-object/derives-hostname-and-port-from-the-stored-host

Claim: Derives hostname and port from the stored host, giving an empty string when there is no port.

Status: verified

Code:

- `src/url.ts:40-42`

```ts
  get hostname(): string {
    return parseHost(this.host).hostname;
  }
```

- `src/url.ts:44-46`

```ts
  get port(): string {
    return parseHost(this.host).port || "";
  }
```

Tests:

- test/url.test.ts::$URL › getters

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-object/href-returns-protocol-credentials-encoded-host

Claim: href returns protocol, credentials, encoded host and full path when a protocol is present; without a protocol it returns only the full path.

Status: verified

Code:

- `src/url.ts:106-115`

```ts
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
```

Tests:

- test/url.test.ts::$URL › getters

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-object/parses-the-input-string-and-stores-decoded

Claim: Parses the input string and stores decoded protocol, host, auth, pathname and hash, plus the query as a parsed object; the input defaults to an empty string.

Status: verified

Code:

- `src/url.ts:23-38`

```ts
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
```

Tests:

- test/url.test.ts::$URL › getters

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-object/serialises-the-query-object-to-a-search-string

Claim: Serialises the query object to a search string with a leading question mark, or an empty string when the result is empty.

Status: verified

Code:

- `src/url.ts:64-67`

```ts
  get search(): string {
    const q = stringifyQuery(this.query);
    return q.length > 0 ? "?" + q : "";
  }
```

Tests:

- test/url.test.ts::$URL › getters

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-parsing/converts-backslashes-to-forward-slashes-before

Claim: Converts backslashes to forward slashes before splitting a URL with a protocol or leading `//`, so a backslash ends the host.

Status: verified

Code:

- `src/parse.ts:51-95`

```ts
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
```

Tests:

- test/parse.test.ts::parseURL › https://host.name\@foo.bar/meme3.php?url=http://0.0.0.0/2.svg

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-parsing/for-file-urls-removes-the-slash-before-a-drive

Claim: For `file:` URLs, removes the slash before a drive letter in the path, so `/C:/home/user` becomes `C:/home/user`.

Status: verified

Code:

- `src/parse.ts:51-95`

```ts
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
```

Tests:

- test/parse.test.ts::parseURL › file:///C:/home/user

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-parsing/handles-blob-data-javascript-and-vbscript-inputs

Claim: Handles `blob:`, `data:`, `javascript:` and `vbscript:` inputs separately, ignoring case and leading whitespace or null characters: everything after the protocol becomes the pathname, `href` is set, and auth, host, search and hash are empty.

Status: verified

Code:

- `src/parse.ts:51-95`

```ts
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
```

Tests:

- test/parse.test.ts::parseURL › blob:https://video_url
- test/parse.test.ts::parseURL › data:image/png;base64,aaa//bbbbbb/ccc
- test/parse.test.ts::parseURL › javascript:alert('hello')

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-parsing/marks-a-url-without-an-explicit-protocol-such-as

Claim: Marks a URL without an explicit protocol, such as `//test`, as protocol-relative through a `protocolRelative` keyed flag on the result.

Status: verified

Code:

- `src/parse.ts:6-15`

```ts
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
```

- `src/parse.ts:51-95`

```ts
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
```

Tests:

- test/parse.test.ts::parseURL › //test

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-parsing/splits-a-path-string-into-pathname-search-and

Claim: Splits a path string into pathname, search and hash, keeping the leading `?` and `#` and using empty strings for missing parts.

Status: unverified

Code:

- `src/parse.ts:112-122`

```ts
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
```

Tests:

- (none)

- [x] right
- [ ] wrong
- [ ] invented
- [ ] real gap

Notes:

### url-parsing/splits-a-url-that-has-a-protocol-or-starts-with

Claim: Splits a URL that has a protocol, or starts with `//`, into protocol, auth, host, pathname, search and hash. The protocol is lowercased and the trailing `@` is dropped from auth.

Status: verified

Code:

- `src/parse.ts:51-95`

```ts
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
```

Tests:

- test/parse.test.ts::parseURL › Https://domain.test:3000#owo
- test/parse.test.ts::parseURL › http://test.com?foo=bar
- test/parse.test.ts::parseURL › https://test.com

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-parsing/splits-a-username-password-string-at-colons-and

Claim: Splits a `username:password` string at colons and decodes the first two pieces as username and password.

Status: verified

Code:

- `src/parse.ts:133-139`

```ts
export function parseAuth(input = ""): ParsedAuth {
  const [username, password] = input.split(":");
  return {
    username: decode(username),
    password: decode(password),
  };
}
```

Tests:

- test/url.test.ts::$URL › getters

- [x] right
- [ ] wrong
- [ ] invented

Notes:

### url-parsing/when-the-input-has-no-protocol-prepends

Claim: When the input has no protocol, prepends `defaultProto` and parses again if one was given; otherwise parses the input as a path only, returning just pathname, search and hash.

Status: verified

Code:

- `src/parse.ts:112-122`

```ts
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
```

- `src/parse.ts:51-95`

```ts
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
```

Tests:

- test/parse.test.ts::parseURL › /test

- [x] right
- [ ] wrong
- [ ] invented

Notes:
