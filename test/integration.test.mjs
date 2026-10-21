import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import api, { parseCSV, mapRows, compare, toCSV } from 'kakunin-csv-reconcile';

test('ESM default/named exports and CommonJS expose the same implementation', () => {
  const cjs = createRequire(import.meta.url)('kakunin-csv-reconcile');
  assert.equal(api, cjs);
  for (const [key, value] of Object.entries({ parseCSV, mapRows, compare, toCSV })) {
    assert.equal(value, cjs[key]);
  }
});

test('documented mapped CSV workflow reports a mismatch without losing leading zeros', () => {
  const mapping = { sku: '商品コード', price: '価格' };
  const expected = mapRows(parseCSV('商品コード,価格\n001,100.00'), mapping);
  const actual = mapRows(parseCSV('商品コード,価格\n001,101'), mapping);
  const result = compare({ expected, actual, config: {
    scope: 'targets', keyFields: ['sku'], fields: [{ key: 'price', type: 'decimal' }],
    scopeConfirmed: true, timeConfirmed: true,
  } });
  assert.equal(result.status, 'MISMATCH');
  assert.deepEqual(result.issues[0].key, ['001']);
  assert.equal(result.issues[0].row, 2);
});
