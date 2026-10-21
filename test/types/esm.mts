import api, { compare, mapRows, parseCSV, toCSV, type CompareConfig, type Status } from 'kakunin-csv-reconcile';
const rows = mapRows(parseCSV('SKU,価格\n001,100'), { sku: 'SKU', price: '価格' });
const config = { scope: 'targets', keyFields: ['sku'], fields: [{ key: 'price', type: 'decimal' }], scopeConfirmed: true, timeConfirmed: true } as const satisfies CompareConfig;
const status: Status = compare({ expected: rows, actual: rows, config }).status;
api.compare({ expected: rows, actual: rows, config });
toCSV(['sku'], [['001'], { sku: '002' }]);
void status;
// @ts-expect-error unsupported field types must be rejected
const bad: CompareConfig = { ...config, fields: [{ key: 'price', type: 'float' }] };
void bad;
