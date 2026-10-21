import core = require('kakunin-csv-reconcile');
const rows = core.parseCSV('sku\n001').rows;
const result: core.CompareResult = core.compare({ expected: rows, actual: rows,
  config: { scope: 'targets', keyFields: ['sku'], fields: [], scopeConfirmed: true, timeConfirmed: true } });
void result;
// @ts-expect-error input must specify the comparison configuration
core.compare({ expected: rows, actual: rows });
