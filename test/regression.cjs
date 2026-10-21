'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const core = require('../lib/core.cjs');
let passed = 0;
function test(name, run) {
  try { run(); passed++; }
  catch (error) { console.error('FAIL:', name); throw error; }
}
const row = (changes = {}) => ({ orderId: 'A001', lineId: '01', sku: 'SKU01', quantity: '2', unit: '個', unitPrice: '100.00', deliveryDate: '2026-10-10', ...changes });
const target = row();
const addition = row({ orderId: 'B002', lineId: '02', sku: 'SKU02', quantity: '3', unitPrice: '200', deliveryDate: '' });
const existing = row({ orderId: 'C003', lineId: '01', sku: 'SKU03', quantity: '9', unitPrice: '50' });
const original = row({ quantity: '1' });
const config = (changes = {}) => ({ scope: 'targets', keyFields: ['orderId', 'lineId'], fields: [
  { key: 'sku', type: 'text', label: '商品コード', required: true },
  { key: 'quantity', type: 'decimal', label: '数量', required: true },
  { key: 'unit', type: 'text', label: '単位', required: true },
  { key: 'unitPrice', type: 'decimal', label: '単価', required: true },
  { key: 'deliveryDate', type: 'date', label: '納期' }
], protectedFields: ['unitPrice'], trimText: false, scopeConfirmed: true, timeConfirmed: true, ...changes });
function compare(changes = {}) {
  return core.compare({ expected: [target, addition], actual: [existing, addition, target], before: [original, existing], config: config(), ...changes });
}
function kinds(result) { return result.issues.map(issue => issue.kind).sort(); }
function freeze(value) {
  if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
  return value;
}

test('targets: existing and new targets; outside rows excluded', () => {
  const result = compare();
  assert.equal(result.status, 'MATCH');
  assert.deepEqual(result.stats, { expectedCount: 2, actualCount: 3, beforeCount: 2, checkedCount: 2, issueCount: 0 });
  assert.match(result.scope, /対象外/);
  assert.equal(compare({ actual: [row({ orderId: 'OTHER', quantity: '500' }), addition, target] }).status, 'MATCH');
});
test('ledger: before plus authorized update and addition', () => {
  const result = compare({ config: config({ scope: 'ledger' }) });
  assert.equal(result.status, 'MATCH'); assert.equal(result.stats.checkedCount, 3);
});
test('row order does not affect issue IDs', () => {
  const actual = [existing, row({ quantity: '4' }), row({ ...addition, sku: 'WRONG' })];
  const left = compare({ actual });
  const right = compare({ actual: actual.slice().reverse(), expected: [addition, target] });
  assert.equal(left.status, 'MISMATCH');
  assert.deepEqual(left.issues.map(issue => issue.id), right.issues.map(issue => issue.id));
});
test('partial and all-empty actual detect missing target rows', () => {
  assert.deepEqual(kinds(compare({ actual: [target] })), ['missing']);
  const result = compare({ actual: [] });
  assert.equal(result.status, 'MISMATCH'); assert.deepEqual(kinds(result), ['missing', 'missing']);
  assert.equal(result.stats.checkedCount, 2);
});
test('empty expected is invalid even when actual is empty', () => {
  assert.equal(compare({ expected: [], actual: [] }).status, 'INVALID');
});
test('leading-zero identifiers remain strict', () => {
  const result = compare({ actual: [existing, addition, row({ orderId: 'A1' })] });
  assert.deepEqual(kinds(result), ['missing']);
  assert.equal(compare({ expected: [row({ orderId: '001' })], actual: [row({ orderId: '1' })], before: null, config: config({ protectedFields: [] }) }).status, 'MISMATCH');
});
test('composite keys have no separator ambiguity', () => {
  const a = row({ orderId: 'a|b', lineId: 'c' });
  const b = row({ orderId: 'a', lineId: 'b|c' });
  const result = compare({ expected: [a, b], actual: [row({ ...b, quantity: '5' }), a], before: null, config: config({ protectedFields: [] }) });
  assert.equal(result.status, 'MISMATCH'); assert.equal(result.issues.length, 1);
  assert.deepEqual(result.issues[0].key, ['a', 'b|c']);
});
test('duplicates are invalid in each dataset, including outside target scope', () => {
  for (const changes of [{ expected: [target, target] }, { actual: [target, addition, existing, existing] }, { before: [original, existing, existing] }]) {
    const result = compare(changes); assert.equal(result.status, 'INVALID'); assert.match(result.errors.join(''), /重複/);
  }
});
test('missing or whitespace-only key includes dataset, row and field', () => {
  const result = compare({ actual: [row({ orderId: '  ', _row: 9 })] });
  assert.equal(result.status, 'INVALID'); assert.match(result.errors.join(''), /変更後CSV 9行目「注文番号」/);
  const absent = row(); delete absent.lineId;
  assert.equal(compare({ expected: [absent] }).status, 'INVALID');
});
test('missing compared field and blank required text are invalid', () => {
  const missing = row(); delete missing.quantity;
  assert.equal(compare({ actual: [missing] }).status, 'INVALID');
  for (const key of ['sku', 'unit']) {
    const blank = row({ [key]: '   ' });
    assert.equal(compare({ expected: [blank], actual: [blank] }).status, 'INVALID');
  }
});
test('exact decimals compare mathematically without numeric rounding', () => {
  const big = '90071992547409931234567890.123456789012345678901';
  const expected = row({ quantity: big, unitPrice: '00100.000' });
  const actual = row({ quantity: big + '00', unitPrice: '100' });
  assert.equal(compare({ expected: [expected], actual: [actual] }).status, 'MATCH');
  actual.quantity = '90071992547409931234567890.123456789012345678902';
  const result = compare({ expected: [expected], actual: [actual] });
  assert.equal(result.status, 'MISMATCH'); assert.equal(result.issues[0].column, 'quantity');
});
test('invalid decimals reject empty, negative, exponent and comma formats', () => {
  for (const value of ['', '-1', '+1', '1e3', 'Infinity', 'NaN', '1,000', '.5', '1.', ' 1']) {
    assert.equal(compare({ actual: [row({ quantity: value })] }).status, 'INVALID', value);
  }
});
test('calendar dates reject false leap days and invalid month lengths', () => {
  for (const date of ['2025-02-29', '1900-02-29', '2026-04-31', '2026-13-01', '2026-00-01', '2026-01-00', '0000-01-01', '2026-1-01']) {
    assert.equal(compare({ actual: [row({ deliveryDate: date })] }).status, 'INVALID', date);
  }
  for (const date of ['2000-02-29', '2024-02-29']) {
    assert.equal(compare({ expected: [row({ deliveryDate: date })], actual: [row({ deliveryDate: date })] }).status, 'MATCH');
  }
});
test('empty optional dates match only each other', () => {
  assert.equal(compare({ expected: [row({ deliveryDate: '' })], actual: [row({ deliveryDate: '' })] }).status, 'MATCH');
  const result = compare({ expected: [target], actual: [row({ deliveryDate: '' })] });
  assert.equal(result.status, 'MISMATCH'); assert.equal(result.issues[0].column, 'deliveryDate');
});
test('strict text and optional trimming apply to values and keys', () => {
  const spaced = row({ orderId: ' A001 ', sku: ' SKU01 ', quantity: ' 2 ' });
  assert.equal(compare({ expected: [target], actual: [spaced] }).status, 'INVALID');
  assert.equal(compare({ expected: [target], actual: [spaced], config: config({ trimText: true }) }).status, 'MATCH');
  assert.equal(compare({ expected: [target], actual: [row({ sku: 'SKU01 ' })] }).status, 'MISMATCH');
});
test('ledger reports unauthorized addition, deletion and changed nontarget', () => {
  const result = compare({ actual: [target, addition, row({ orderId: 'NEW' })], config: config({ scope: 'ledger' }) });
  assert.deepEqual(kinds(result), ['deleted-row', 'unexpected-row']);
  const changed = compare({ actual: [target, addition, row({ ...existing, quantity: '8' })], config: config({ scope: 'ledger' }) });
  assert.deepEqual(kinds(changed), ['unexpected-change']);
});
test('ledger missing target has target-specific issue', () => {
  assert.deepEqual(kinds(compare({ actual: [existing, addition], config: config({ scope: 'ledger' }) })), ['missing']);
});
test('global protected changes are detected for target and nontarget', () => {
  const result = compare({ actual: [row({ ...existing, unitPrice: '51' }), addition, row({ unitPrice: '101' })] });
  assert.deepEqual(kinds(result), ['protected-change', 'protected-change']);
  assert.equal(result.issues.find(issue => issue.key[0] === 'A001').before, '100.00');
});
test('protected instruction conflict is invalid; new targets initialize value', () => {
  const result = compare({ expected: [row({ unitPrice: '101' }), addition], actual: [row({ unitPrice: '101' }), addition, existing] });
  assert.equal(result.status, 'INVALID'); assert.match(result.errors.join(''), /保護項目を変更する指示/);
  assert.equal(compare().status, 'MATCH');
});
test('disabled fields are retained from original ledger, protected independently', () => {
  const conf = config({ scope: 'ledger', fields: config().fields.filter(field => field.key !== 'sku' && field.key !== 'unitPrice') });
  assert.equal(compare({ expected: [row({ sku: 'IGNORED', unitPrice: '999' }), addition], config: conf }).status, 'MATCH');
  assert.deepEqual(kinds(compare({ actual: [row({ unitPrice: '101' }), addition, existing], config: conf })), ['protected-change']);
});
test('missing scope/time acknowledgement is insufficient', () => {
  for (const changes of [{ scopeConfirmed: false }, { timeConfirmed: false }, { scopeConfirmed: undefined }]) {
    const result = compare({ config: config(changes) }); assert.equal(result.status, 'INSUFFICIENT'); assert.ok(result.errors.length);
  }
});
test('missing required before is insufficient for ledger and protection', () => {
  assert.equal(compare({ before: null }).status, 'INSUFFICIENT');
  assert.equal(compare({ before: null, config: config({ scope: 'ledger', protectedFields: [] }) }).status, 'INSUFFICIENT');
  assert.equal(compare({ before: null, config: config({ protectedFields: [] }) }).status, 'MATCH');
});
test('mismatch outranks incomplete evidence and retains its reasons', () => {
  const result = compare({ actual: [], before: null, config: config({ scopeConfirmed: false, timeConfirmed: false }) });
  assert.equal(result.status, 'MISMATCH'); assert.equal(result.issues.length, 2); assert.equal(result.errors.length, 3);
});
test('invalid configuration/data returns INVALID without throwing', () => {
  for (const input of [null, {}, { expected: [], actual: [] }, { expected: [null], actual: [target], config: config() }, { expected: [target], actual: 'bad', config: config() }]) {
    assert.equal(core.compare(input).status, 'INVALID');
  }
  assert.equal(compare({ config: config({ protectedFields: 'unitPrice' }) }).status, 'INVALID');
  assert.equal(compare({ config: config({ keyFields: ['orderId', 'orderId'] }) }).status, 'INVALID');
  assert.equal(compare({ config: config({ fields: [{ key: 'quantity', type: 'float' }] }) }).status, 'INVALID');
});
test('input rows and configuration are never mutated', () => {
  const input = freeze({ expected: [row(), { ...addition }], actual: [{ ...existing }, { ...addition }, row()], before: [row({ quantity: '1' }), { ...existing }], config: config({ scope: 'ledger' }) });
  const snapshot = JSON.stringify(input); assert.equal(core.compare(input).status, 'MATCH'); assert.equal(JSON.stringify(input), snapshot);
});

test('CSV BOM, CRLF, delimiter, quoted newline, doubled quote and leading zero', () => {
  const parsed = core.parseCSV('\uFEFFid,note,quantity\r\n001,"comma, quote ""x""\r\nnext",1.00\r\n\r\n002,plain,2\r\n');
  assert.deepEqual(parsed.headers, ['id', 'note', 'quantity']); assert.equal(parsed.delimiter, ',');
  assert.equal(parsed.rows.length, 2); assert.equal(parsed.rows[0].id, '001'); assert.equal(parsed.rows[0].note, 'comma, quote "x"\r\nnext');
});
test('tab-separated quoted delimiters and LF newlines', () => {
  const parsed = core.parseCSV('\nidentifier\tnote\n001\t"a\tb\nc"\n');
  assert.equal(parsed.delimiter, '\t'); assert.equal(parsed.rows[0].note, 'a\tb\nc');
});
test('header-only CSV is allowed and truly blank lines are skipped', () => {
  assert.equal(core.parseCSV('id,value\r\n\r\n').rows.length, 0);
  assert.equal(core.parseCSV('id\n""\n').rows.length, 1);
  assert.equal(core.parseCSV('id\n   \n').rows[0].id, '   ');
});
test('CSV malformed boundaries fail with readable Japanese errors', () => {
  for (const source of ['', '\n', 'id,id\n1,2', ',id\n1,2', ' \n1', 'id,value\n1', 'id\n"never closes', 'id\n"a"x', 'id\na"b', 'id\n"a" ']) {
    assert.throws(() => core.parseCSV(source), /CSV/);
  }
});
test('CSV row and character size bounds', () => {
  assert.equal(core.parseCSV('id\n' + 'x\n'.repeat(5000)).rows.length, 5000);
  assert.throws(() => core.parseCSV('id\n' + 'x\n'.repeat(5001)), /5000/);
  assert.throws(() => core.parseCSV('x'.repeat(5000001)), /500万/);
});
test('prototype-named headers and own-property mapping stay ordinary data', () => {
  const parsed = core.parseCSV('__proto__,constructor,toString\n001,02,SKU\n');
  assert.equal(Object.getPrototypeOf(parsed.rows[0]), null);
  assert.equal(parsed.rows[0].__proto__, '001');
  const mapped = core.mapRows(parsed, { orderId: '__proto__', lineId: 'constructor', sku: 'toString', unit: '' });
  assert.equal(mapped[0].orderId, '001'); assert.equal(mapped[0].lineId, '02'); assert.equal(mapped[0]._row, 2);
  assert.equal(Object.hasOwn(mapped[0], 'unit'), false);
  assert.throws(() => core.mapRows(parsed, { sku: 'MISSING' }), /ありません/);
  const inherited = Object.create({ sku: 'constructor' }); inherited.orderId = '__proto__';
  assert.equal(Object.hasOwn(core.mapRows(parsed, inherited)[0], 'sku'), false);
});
test('CSV export escapes, emits BOM/CRLF and blocks formula text', () => {
  const output = core.toCSV(['key', 'value'], [['001', '=HYPERLINK("evil")'], ['002', '+cmd'], ['003', '-1'], ['004', '@x'], ['005', '\tcmd'], ['006', '\r\ncmd'], ['007', 'a,"b"'], ['008', ''], ['009', -1]]);
  assert.ok(output.startsWith('\uFEFFkey,value\r\n')); assert.ok(output.endsWith('\r\n'));
  const parsed = core.parseCSV(output);
  assert.deepEqual(parsed.rows.slice(0, 6).map(record => record.value), ['\'=HYPERLINK("evil")', "'+cmd", "'-1", "'@x", "'\tcmd", "'\r\ncmd"]);
  assert.equal(parsed.rows[6].value, 'a,"b"'); assert.equal(parsed.rows[7].value, ''); assert.equal(parsed.rows[8].value, '-1');
  assert.equal(core.parseCSV(core.toCSV(['__proto__'], [{ __proto__: null }])).rows[0].__proto__, '');
});
test('browser UMD API is available without CommonJS', () => {
  const browser = {}; vm.runInNewContext(fs.readFileSync(require.resolve('../lib/core.cjs'), 'utf8'), browser);
  assert.equal(typeof browser.KakuCore.compare, 'function'); assert.equal(browser.KakuCore.parseCSV('id\n001').rows[0].id, '001');
});

console.log(`PASS ${passed} meaningful CSV/reconciliation boundary tests`);
