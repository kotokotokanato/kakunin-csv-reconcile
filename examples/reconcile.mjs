import assert from 'node:assert/strict';
import { compare, parseCSV } from 'kakunin-csv-reconcile';

// Fictional inventory data. Keep identifiers as strings to preserve leading zeros.
const before = parseCSV('sku,quantity,price\n001,2,100.00\n002,4,250\n').rows;
const expected = parseCSV('sku,quantity,price\n001,3,100\n').rows;
const actual = parseCSV('sku,quantity,price\n001,3,100.0\n002,4,250\n').rows;
const config = {
  scope: 'ledger',
  keyFields: ['sku'],
  fields: [
    { key: 'quantity', type: 'decimal', required: true },
    { key: 'price', type: 'decimal', required: true },
  ],
  protectedFields: ['price'],
  scopeConfirmed: true,
  timeConfirmed: true,
};

const matched = compare({ before, expected, actual, config });
assert.equal(matched.status, 'MATCH');
console.log('Correct update:', matched.status);

const changedPrice = actual.map(row => ({ ...row, price: row.sku === '002' ? '999' : row.price }));
const mismatch = compare({ before, expected, actual: changedPrice, config });
assert.equal(mismatch.status, 'MISMATCH');
assert.equal(mismatch.issues[0].kind, 'protected-change');
console.log('Unintended price change:', mismatch.status, mismatch.issues[0].kind);
