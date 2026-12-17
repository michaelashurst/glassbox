# Hand-check sheet: ufo, Claude per component

The map from `glassbox map --claude .trial/ufo` (ufo at f06c800): 7 components, 71 behaviours. Read each against the ufo source (`.trial/ufo/src/`) and put an `x` in one column:

- **Right**: the text says what the code does.
- **Wrong**: the code exists, but the text says something untrue about it.
- **Invented**: the text describes something that is not in the code.

Behaviour ids are the ones in `map.yaml`, with the component prefix left off. "V" is the map's own status: v = verified by a passing test, u = unverified (no test runs it). Write any notes in the last column.

## Components

| # | Component | Right | Wrong | Invented | Notes |
|---|---|:-:|:-:|:-:|---|
| 1 | Percent encoding & decoding | | | | |
| 2 | Public API barrel | | | | |
| 3 | Punycode host conversion | | | | |
| 4 | Query string handling | | | | |
| 5 | $URL object model | | | | |
| 6 | URL parsing & serialization | | | | |
| 7 | URL string utilities | | | | |

## Behaviours

### 1. Percent encoding & decoding

| # | Behaviour | V | Right | Wrong | Invented | Notes |
|---|---|:-:|:-:|:-:|:-:|---|
| 1.1 | base-encoding-turns-the-input-into-a-string-runs | u | | | | |
| 1.2 | decoding-runs-the-string-coerced-input-default | v | | | | |
| 1.3 | hash-encoding-applies-the-base-encoding-then | u | | | | |
| 1.4 | host-encoding-passes-the-host-name-default-to | v | | | | |
| 1.5 | param-encoding-is-path-encoding-plus-escaping-as | v | | | | |
| 1.6 | path-decoding-first-rewrites-encoded-slashes-enc | v | | | | |
| 1.7 | path-encoding-applies-the-base-encoding-and-then | u | | | | |
| 1.8 | query-key-and-value-decoding-replace-with-a | v | | | | |
| 1.9 | query-key-encoding-is-query-value-encoding-plus | v | | | | |
| 1.10 | query-value-encoding-json-stringifies-any-input | u | | | | |

### 2. Public API barrel

| # | Behaviour | V | Right | Wrong | Invented | Notes |
|---|---|:-:|:-:|:-:|:-:|---|
| 2.1 | has-no-logic-of-its-own-the-file-is-only-five | u | | | | |
| 2.2 | re-exports-every-public-export-of-parse-parseurl | u | | | | |
| 2.3 | re-exports-every-public-export-of-query | u | | | | |
| 2.4 | re-exports-every-public-export-of-url-the-url | u | | | | |
| 2.5 | re-exports-every-public-export-of-utils-these | u | | | | |
| 2.6 | uses-export-to-re-export-every-public-export-of | u | | | | |

### 3. Punycode host conversion

| # | Behaviour | V | Right | Wrong | Invented | Notes |
|---|---|:-:|:-:|:-:|:-:|---|
| 3.1 | a-label-that-matches-a-module-level-regex-n | v | | | | |
| 3.2 | before-splitting-on-it-replaces-matches-of-a | u | | | | |
| 3.3 | between-code-points-it-adapts-the-bias-using | u | | | | |
| 3.4 | each-digit-value-0-35-is-mapped-to-a-base-36 | u | | | | |
| 3.5 | if-the-delta-arithmetic-would-go-past-2147483647 | u | | | | |
| 3.6 | if-the-input-contains-the-part-before-the-first | u | | | | |
| 3.7 | it-does-not-reject-labels-that-are-invalid-under | v | | | | |
| 3.8 | the-encoder-first-decodes-utf-16-surrogate-pairs | v | | | | |

### 4. Query string handling

| # | Behaviour | V | Right | Wrong | Invented | Notes |
|---|---|:-:|:-:|:-:|:-:|---|
| 4.1 | each-parameter-is-matched-as-key-value-or-as-a | v | | | | |
| 4.2 | encodequeryitem-turns-number-and-boolean-values | v | | | | |
| 4.3 | encodequeryitem-writes-an-array-value-as | v | | | | |
| 4.4 | parsequery-accepts-a-query-string-with-or | v | | | | |
| 4.5 | parsequery-protects-against-prototype-pollution | v | | | | |
| 4.6 | stringifyquery-serialises-a-whole-query-object | v | | | | |
| 4.7 | when-a-key-appears-more-than-once-its-values-are | v | | | | |

### 5. $URL object model

| # | Behaviour | V | Right | Wrong | Invented | Notes |
|---|---|:-:|:-:|:-:|:-:|---|
| 5.1 | append-changes-this-url-in-place-using-another | v | | | | |
| 5.2 | createurl-is-a-factory-that-returns-new-url | u | | | | |
| 5.3 | encodedauth-is-an-empty-string-when-there-is-no | u | | | | |
| 5.4 | fullpath-is-the-pathname-encoded-with-encodepath | u | | | | |
| 5.5 | hasprotocol-is-the-length-of-the-protocol-string | u | | | | |
| 5.6 | hostname-and-port-come-from-running-parsehost-on | u | | | | |
| 5.7 | href-is-protocol-then-auth-then-the-encoded-host | v | | | | |
| 5.8 | origin-is-the-protocol-followed-by-when-there-is | u | | | | |
| 5.9 | search-turns-the-query-object-into-a-string-with | u | | | | |
| 5.10 | searchparams-builds-a-new-urlsearchparams-from | u | | | | |
| 5.11 | the-constructor-runs-parseurl-on-the-input-it | v | | | | |
| 5.12 | the-constructor-throws-a-typeerror-when-the | v | | | | |
| 5.13 | tojson-returns-href-according-to-the-call-graph | u | | | | |
| 5.14 | username-comes-from-running-parseauth-on-the | u | | | | |

### 6. URL parsing & serialization

| # | Behaviour | V | Right | Wrong | Invented | Notes |
|---|---|:-:|:-:|:-:|:-:|---|
| 6.1 | before-matching-backslashes-are-turned-into | v | | | | |
| 6.2 | blob-data-javascript-and-vbscript-urls-are | v | | | | |
| 6.3 | for-file-urls-the-slash-before-a-windows-drive | v | | | | |
| 6.4 | if-the-input-has-no-protocol-parseurl-calls | v | | | | |
| 6.5 | parseauth-splits-an-auth-string-on-into-username | v | | | | |
| 6.6 | parsefilename-gets-the-last-filename-from-the | v | | | | |
| 6.7 | parsehost-splits-a-host-string-into-a-decoded | v | | | | |
| 6.8 | parsepath-uses-a-regex-to-split-a-path-string | u | | | | |
| 6.9 | parseurl-marks-urls-that-have-no-protocol-with-a | v | | | | |
| 6.10 | parseurl-splits-an-absolute-or-protocol-relative | v | | | | |
| 6.11 | stringifyparsedurl-joins-protocol-auth-host | v | | | | |

### 7. URL string utilities

| # | Behaviour | V | Right | Wrong | Invented | Notes |
|---|---|:-:|:-:|:-:|:-:|---|
| 7.1 | cleandoubleslashes-turns-each-run-of-two-or-more | u | | | | |
| 7.2 | filterquery-keeps-only-the-query-entries-for | u | | | | |
| 7.3 | hasprotocol-checks-the-input-against-a-protocol | u | | | | |
| 7.4 | isequal-compares-two-urls-by-default-it-ignores | u | | | | |
| 7.5 | isscriptprotocol-returns-true-only-when-it-is | u | | | | |
| 7.6 | joinurl-skips-empty-segments-for-each-remaining | u | | | | |
| 7.7 | normalizeurl-decodes-and-re-encodes-the-path | u | | | | |
| 7.8 | resolveurl-throws-a-typeerror-if-the-base-is-not | u | | | | |
| 7.9 | withbase-returns-the-input-unchanged-when-the | u | | | | |
| 7.10 | withleadingslash-adds-a-at-the-start-of-the | u | | | | |
| 7.11 | withoutbase-removes-a-matching-base-prefix-using | v | | | | |
| 7.12 | withouthost-returns-only-the-path-or-if-there-is | u | | | | |
| 7.13 | withouttrailingslash-removes-one-trailing-and | u | | | | |
| 7.14 | withprotocol-replaces-an-existing-protocol-or-a | v | | | | |
| 7.15 | withquery-parses-the-url-merges-the-given-query | u | | | | |

## Totals

| | Right | Wrong | Invented |
|---|---:|---:|---:|
| Behaviours (of 71) | | | |
