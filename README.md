# KAKUNIN CSV Reconcile

[![Check](https://github.com/kotokotokanato/kakunin-csv-reconcile/actions/workflows/check.yml/badge.svg)](https://github.com/kotokotokanato/kakunin-csv-reconcile/actions/workflows/check.yml)

Check whether a CSV update matches its instructions, while keeping protected columns unchanged.

Dependency-free JavaScript for Node.js 22+ and modern browsers. Includes ESM, CommonJS, TypeScript declarations, and a browser classic-script entry. No AI service, server, telemetry, or network access is required.

[日本語](README.ja.md)

**Version 0.1.0:** source available on [GitHub](https://github.com/kotokotokanato/kakunin-csv-reconcile) under the MIT license. This package is not published to npm; `private: true` deliberately blocks npm publication. The npm package name has not been reserved.

## Try locally

```sh
npm ci --ignore-scripts
npm run check
```

To use a local package in another project:

```sh
npm pack --ignore-scripts
# Run in your consuming project, replacing this path:
npm install /path/to/kakunin-csv-reconcile-0.1.0.tgz
```

## Compare an update

```js
import { parseCSV, compare } from 'kakunin-csv-reconcile';

const before = parseCSV('sku,quantity,price\n001,2,100.00\n002,4,250').rows;
const expected = parseCSV('sku,quantity,price\n001,3,100').rows;
const actual = parseCSV('sku,quantity,price\n001,3,100.0\n002,4,250').rows;

const result = compare({
  before, expected, actual,
  config: {
    scope: 'ledger',
    keyFields: ['sku'],
    fields: [
      { key: 'quantity', type: 'decimal', required: true },
      { key: 'price', type: 'decimal', required: true },
    ],
    protectedFields: ['price'],
    scopeConfirmed: true,
    timeConfirmed: true,
  },
});

console.log(result.status); // MATCH
```

`expected` is the set of rows to add or update, not necessarily the entire ledger. In `ledger` scope the intended result is the baseline (`before`) plus those additions/updates. All configured fields must exist in each supplied row. The engine checks data; it never writes back to a CSV or source system.

Run `npm run example` for a correct update followed by an unintended change to a protected price.

## API

### `parseCSV(text)`

Returns `{ headers, rows, delimiter }`. Values remain strings, including leading zeros. Supports an initial BOM, comma or tab delimiter detection from the first nonblank record, quoted separators/newlines, and doubled quotes. Blank physical records are skipped; quoted empty fields are not. Headers must be nonblank and unique, and every row must have the same width. Headers and values are not automatically trimmed.

Throws Japanese `Error` messages for invalid input. Limits: 5,000 data records and 5,000,000 JavaScript string code units per call. These are parser limits; programmatically supplied row arrays are not subject to those limits. Character-set decoding (such as Shift_JIS) belongs to the caller. Returned row objects have a null prototype.

### `mapRows(parsed, mapping)`

Map internal keys to source header names:

```js
import { parseCSV, mapRows } from 'kakunin-csv-reconcile';
const rows = mapRows(parseCSV('商品コード,価格\n001,100'), {
  sku: '商品コード', price: '価格',
});
// rows[0]: { sku: '001', price: '100', _row: 2 } (null prototype)
```

Null, undefined, or empty mappings are skipped. A nonexistent source header throws. `_row` is reserved for logical record numbering, starting at 2 after the header; do not use it as an internal column name. It is not the physical line number for quoted multiline fields or skipped blank records.

### `compare({ expected, actual, before?, config })`

Rows may contain strings, numbers, bigints or booleans; values are compared after conversion to strings. For identifiers and exact decimals, supply strings to avoid precision loss before calling this package. Input rows and configuration are not mutated.

| Config | Meaning |
| --- | --- |
| `scope` | `targets`: check expected keys only; `ledger`: also preserve baseline rows and reject unexpected rows |
| `keyFields` | Nonempty list of unique column names forming a composite identifier |
| `fields` | Columns to compare, each with `key`, `type`, optional `label` and `required` |
| `protectedFields` | Columns to preserve on baseline rows that still exist, including rows outside `targets` |
| `trimText` | Trim keys and comparison values when true; default false |
| `scopeConfirmed` | Caller explicitly confirms that input scope is aligned |
| `timeConfirmed` | Caller explicitly confirms that the update completed and exports are aligned |

The two confirmation flags are caller-provided evidence markers; the library does not verify those facts. Baseline data is required for `ledger` scope or any protected columns. In `targets` scope, deletion of a nontarget baseline row is not reported, even if protected columns are specified; use `ledger` for that check. Deletion is not an update operation in this release.

Field types:

- `text`: exact string equality, with optional trimming.
- `decimal`: unsigned digits with an optional nonempty fractional part. No signs, exponent, grouping separators, or currency symbols. Comparison normalizes leading integer zeros and trailing fractional zeros as strings (`100.00` equals `100`), without floating-point arithmetic.
- `date`: real Gregorian `YYYY-MM-DD` dates, years 0001–9999. Empty values are allowed unless `required: true`.

`required: false` allows empty text/date cells but still requires the column to exist. Empty decimals are invalid. Protected columns absent from `fields` use legacy defaults: `quantity` and `unitPrice` are decimal, `deliveryDate` is date, other names are text. Define protected columns in `fields` when you need explicit typing. Duplicate keys or malformed configured data produce `INVALID`.

| Status | Meaning |
| --- | --- |
| `MATCH` | All configured checks match and required evidence flags are true |
| `MISMATCH` | Differences were found; `errors` may also describe missing confirmations |
| `INVALID` | Invalid configuration/data, or instructions conflict with protected values |
| `INSUFFICIENT` | No detected mismatch, but baseline data or confirmation is missing |

Only treat `MATCH` as a successful result. Inspect both `issues` and `errors`. Invalid data takes precedence; otherwise a detected mismatch takes precedence over incomplete evidence.

Results include `issues`, `errors`, `stats`, and a Japanese scope description. Issue kinds are `missing`, `mismatch`, `protected-change`, `deleted-row`, `unexpected-change`, and `unexpected-row`. Each issue includes a deterministic `id`, key values, column, values, and a logical record number. The record number can refer to the expected/baseline data for missing rows and to actual data for existing rows. Human-facing labels/messages are currently Japanese; exact message wording is not a machine-readable contract.

### `toCSV(headers, rows)`

Accepts ordered arrays or row objects. Emits comma-separated CSV with UTF-8 BOM and CRLF. Quotes delimiters, quotes, and newlines. Strings beginning with `=`, `+`, `-`, `@`, tab, CR or LF receive a leading apostrophe to mitigate spreadsheet formula execution. This changes values and is not a lossless round trip. Numeric values, including negative numbers, are emitted as numbers. This is not a complete spreadsheet sanitization guarantee; verify behavior in the application where you open exports.

## Module formats

```js
// CommonJS
const { compare } = require('kakunin-csv-reconcile');
```

For a browser, serve `lib/core.cjs` as a JavaScript resource (for example, copy it to `vendor/kakunin-csv.js` and serve it with a JavaScript MIME type). Load it as a classic script, then use `globalThis.KakuCore`. This preserves the original global name. Browser behavior is checked in an isolated VM; a real-browser compatibility matrix has not been run for this extracted package.

## Scope and provenance

This checks supplied data and configured fields. It does not establish that the source data is correct, check unconfigured columns, authorize billing, certify a migration, or prove customer acceptance. It is an early extraction with no demonstrated third-party adoption yet.

The core and its original regression cases were extracted from the author's existing private application. Runtime source is unchanged. See [PROVENANCE.md](PROVENANCE.md) for the source fingerprint and [CONTRIBUTING.md](CONTRIBUTING.md) for development.

Released under the [MIT license](LICENSE).
