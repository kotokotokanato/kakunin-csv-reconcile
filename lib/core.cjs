(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KakuCore = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var own = function (object, key) { return Object.prototype.hasOwnProperty.call(object, key); };
  var MAX_ROWS = 5000;
  var MAX_CHARS = 5000000;
  var names = { orderId: '注文番号', lineId: '明細番号', sku: '商品コード', quantity: '数量', unit: '単位', unitPrice: '単価', deliveryDate: '納期' };

  function delimiterFor(text) {
    var quoted = false, commas = 0, tabs = 0, content = false;
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (c === '"') {
        content = true;
        if (quoted && text[i + 1] === '"') i++;
        else quoted = !quoted;
      } else if (!quoted && (c === '\r' || c === '\n')) {
        if (content) break;
      } else {
        content = true;
        if (!quoted && c === ',') commas++;
        if (!quoted && c === '\t') tabs++;
      }
    }
    return tabs > commas ? '\t' : ',';
  }

  function parseCSV(text) {
    if (typeof text !== 'string') throw new Error('CSVの内容は文字列で指定してください。');
    if (text.length > MAX_CHARS) throw new Error('CSVは500万文字以内にしてください。');
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    var delimiter = delimiterFor(text), records = [], fields = [], value = '';
    var quoted = false, closed = false, rawCount = 0, line = 1;
    function finishField() { fields.push(value); value = ''; closed = false; }
    function finishRecord() {
      if (rawCount !== 0) {
        finishField(); records.push(fields);
        if (records.length > MAX_ROWS + 1) throw new Error('CSVのデータ行は5000行以内にしてください。');
      }
      fields = []; value = ''; closed = false; rawCount = 0;
    }
    for (var i = 0; i < text.length; i++) {
      var c = text[i];
      if (quoted) {
        rawCount++;
        if (c === '"') {
          if (text[i + 1] === '"') { value += '"'; i++; rawCount++; }
          else { quoted = false; closed = true; }
        } else {
          value += c;
          if (c === '\n' || (c === '\r' && text[i + 1] !== '\n')) line++;
        }
      } else if (c === delimiter) {
        rawCount++; finishField();
      } else if (c === '\r' || c === '\n') {
        finishRecord();
        if (c === '\r' && text[i + 1] === '\n') i++;
        line++;
      } else if (closed) {
        throw new Error('CSVの' + line + '行目で、閉じた引用符の後に余分な文字があります。');
      } else if (c === '"') {
        if (value !== '') throw new Error('CSVの' + line + '行目で、引用符は項目の先頭に置いてください。');
        quoted = true; rawCount++;
      } else { value += c; rawCount++; }
    }
    if (quoted) throw new Error('CSVの引用符が閉じられていません。');
    finishRecord();
    if (!records.length) throw new Error('CSVに見出し行がありません。');
    var headers = records[0], seen = new Set();
    headers.forEach(function (header, index) {
      if (header.trim() === '') throw new Error('CSVの' + (index + 1) + '列目の見出しが空です。');
      if (seen.has(header)) throw new Error('CSVの見出し「' + header + '」が重複しています。');
      seen.add(header);
    });
    var rows = records.slice(1).map(function (record, index) {
      if (record.length !== headers.length) throw new Error('CSVのデータ' + (index + 1) + '行目の列数が見出しと一致しません。');
      var row = Object.create(null);
      headers.forEach(function (header, column) { row[header] = record[column]; });
      return row;
    });
    return { headers: headers, rows: rows, delimiter: delimiter };
  }

  function mapRows(parsed, mapping) {
    if (!parsed || !Array.isArray(parsed.headers) || !Array.isArray(parsed.rows) || !mapping || typeof mapping !== 'object') {
      throw new Error('CSVと列の対応を指定してください。');
    }
    var entries = Object.keys(mapping).filter(function (key) { return mapping[key] !== '' && mapping[key] != null; });
    entries.forEach(function (key) {
      if (typeof mapping[key] !== 'string' || parsed.headers.indexOf(mapping[key]) === -1) throw new Error('対応する列「' + String(mapping[key]) + '」がCSVにありません。');
    });
    return parsed.rows.map(function (source, index) {
      var row = Object.create(null);
      entries.forEach(function (key) {
        if (!own(source, mapping[key])) throw new Error('CSVのデータ' + (index + 1) + '行目に列「' + mapping[key] + '」がありません。');
        row[key] = source[mapping[key]];
      });
      row._row = index + 2;
      return row;
    });
  }

  function scalar(value) {
    return typeof value === 'string' || typeof value === 'number' || typeof value === 'bigint' || typeof value === 'boolean';
  }
  function cell(row, field) {
    if (!row || !own(row, field) || row[field] == null || !scalar(row[field])) return null;
    return String(row[field]);
  }
  function rowNumber(row, index) {
    return row && own(row, '_row') && Number.isSafeInteger(row._row) && row._row >= 2 ? row._row : index + 2;
  }
  function normalizeDecimal(value) {
    if (!/^[0-9]+(?:\.[0-9]+)?$/.test(value)) return null;
    var parts = value.split('.'), integer = parts[0].replace(/^0+(?=\d)/, '');
    var fraction = (parts[1] || '').replace(/0+$/, '');
    return integer + (fraction ? '.' + fraction : '');
  }
  function validDate(value) {
    if (value === '') return true;
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
    if (!match) return false;
    var year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
    if (year < 1 || month < 1 || month > 12 || day < 1) return false;
    var days = [31, (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    return day <= days[month - 1];
  }
  function defaultType(key) {
    return key === 'quantity' || key === 'unitPrice' ? 'decimal' : key === 'deliveryDate' ? 'date' : 'text';
  }

  function compare(input) {
    input = input && typeof input === 'object' ? input : {};
    var config = input.config && typeof input.config === 'object' ? input.config : {};
    var expected = input.expected, actual = input.actual, before = input.before == null ? null : input.before;
    var errors = [], issues = [], fields = [], fieldMap = new Map();
    var stats = { expectedCount: Array.isArray(expected) ? expected.length : 0, actualCount: Array.isArray(actual) ? actual.length : 0, beforeCount: Array.isArray(before) ? before.length : 0, checkedCount: 0, issueCount: 0 };
    var scope = config.scope === 'ledger' ? '変更前の全明細と指示CSVの追加・更新を照合します。' : '指示CSVの対象キーを照合します。対象外の明細と値は照合範囲に含みません。';
    var trim = config.trimText === true;
    var keyFields = Array.isArray(config.keyFields) ? config.keyFields.slice() : [];
    var protectedFields = Array.isArray(config.protectedFields) ? config.protectedFields.slice() : [];
    function result(status) {
      issues.sort(function (a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; });
      stats.issueCount = issues.length;
      return { status: status, issues: issues, errors: errors, stats: stats, scope: scope };
    }
    function normalized(value, type) {
      if (value == null) return null;
      if (trim) value = value.trim();
      return type === 'decimal' ? normalizeDecimal(value) : value;
    }
    function same(a, b, key) {
      var definition = fieldMap.get(key), type = definition ? definition.type : defaultType(key);
      return normalized(cell(a, key), type) === normalized(cell(b, key), type);
    }
    function label(key) { return (fieldMap.get(key) || {}).label || names[key] || key; }
    if (config.scope !== 'targets' && config.scope !== 'ledger') errors.push('照合範囲を「対象のみ」または「台帳全体」で指定してください。');
    if (!Array.isArray(expected)) errors.push('指示CSVのデータがありません。');
    else if (!expected.length) errors.push('指示CSVには少なくとも1行の対象明細が必要です。');
    if (!Array.isArray(actual)) errors.push('変更後CSVのデータがありません。');
    if (before !== null && !Array.isArray(before)) errors.push('変更前CSVのデータ形式が正しくありません。');
    if (!keyFields.length || keyFields.some(function (key) { return typeof key !== 'string' || !key || key === '_row'; }) || new Set(keyFields).size !== keyFields.length) {
      errors.push('識別キーを重複のない列名で指定してください。');
    }
    if (!Array.isArray(config.fields)) errors.push('照合する項目を指定してください。');
    else config.fields.forEach(function (definition) {
      if (!definition || typeof definition.key !== 'string' || !definition.key || definition.key === '_row' || ['text', 'decimal', 'date'].indexOf(definition.type) === -1 || fieldMap.has(definition.key)) {
        errors.push('照合項目の列名・型・重複を確認してください。');
      } else {
        var field = { key: definition.key, type: definition.type, label: typeof definition.label === 'string' ? definition.label : names[definition.key] || definition.key, required: definition.required === true };
        fields.push(field); fieldMap.set(field.key, field);
      }
    });
    if ((config.protectedFields != null && !Array.isArray(config.protectedFields)) || protectedFields.some(function (key) { return typeof key !== 'string' || !key || key === '_row'; }) || new Set(protectedFields).size !== protectedFields.length) errors.push('保護する項目を重複のない列名の配列で指定してください。');
    if (errors.length) return result('INVALID');
    if (protectedFields.length) scope += ' 保護項目は変更前に存在した全明細で確認します。';

    function buildIndex(rows, source, requireProtected) {
      var index = new Map();
      rows.forEach(function (row, offset) {
        var number = rowNumber(row, offset), prefix = source + ' ' + number + '行目';
        if (!row || typeof row !== 'object' || Array.isArray(row)) { errors.push(prefix + 'のデータ形式が正しくありません。'); return; }
        var key = [], keyValid = true;
        keyFields.forEach(function (field) {
          var value = cell(row, field);
          if (value === null || value.trim() === '') { errors.push(prefix + '「' + label(field) + '」の識別キーが空、未対応、または不正です。'); keyValid = false; }
          key.push(value !== null && trim ? value.trim() : value);
        });
        var validateFields = fields.slice();
        if (requireProtected) protectedFields.forEach(function (field) {
          if (!fieldMap.has(field)) validateFields.push({ key: field, type: defaultType(field), label: label(field), required: true });
        });
        validateFields.forEach(function (definition) {
          var value = cell(row, definition.key);
          if (value === null) { errors.push(prefix + '「' + definition.label + '」の列が未対応、または値が不正です。'); return; }
          if (definition.required && value.trim() === '') { errors.push(prefix + '「' + definition.label + '」は空にできません。'); return; }
          if (trim) value = value.trim();
          if (definition.type === 'decimal' && normalizeDecimal(value) === null) errors.push(prefix + '「' + definition.label + '」は指数・桁区切り・符号を使わない0以上の数値にしてください。');
          if (definition.type === 'date' && !validDate(value)) errors.push(prefix + '「' + definition.label + '」は実在する日付をYYYY-MM-DD形式で指定してください。');
        });
        if (keyValid) {
          var encoded = JSON.stringify(key);
          if (index.has(encoded)) errors.push(prefix + 'の識別キー ' + encoded + ' が' + index.get(encoded).number + '行目と重複しています。');
          else index.set(encoded, { key: key, row: row, number: number });
        }
      });
      return index;
    }
    var expectedIndex = buildIndex(expected, '指示CSV', false);
    var actualIndex = buildIndex(actual, '変更後CSV', protectedFields.length > 0 && before !== null);
    var beforeIndex = before === null ? null : buildIndex(before, '変更前CSV', protectedFields.length > 0);
    if (errors.length) return result('INVALID');

    function add(kind, entry, column, expectedValue, actualValue, beforeValue, number) {
      issues.push({ id: 'issue:' + JSON.stringify([kind, entry.key, column]), kind: kind, key: entry.key.slice(), column: column, label: column ? label(column) : '明細', expected: expectedValue == null ? '' : expectedValue, actual: actualValue == null ? '' : actualValue, before: beforeValue == null ? '' : beforeValue, row: number == null ? null : number });
    }
    if (beforeIndex) {
      expectedIndex.forEach(function (entry, encoded) {
        var original = beforeIndex.get(encoded);
        if (!original) return;
        protectedFields.forEach(function (field) {
          if (fieldMap.has(field) && !same(entry.row, original.row, field)) errors.push('指示CSV ' + entry.number + '行目「' + label(field) + '」は変更前と異なります。保護項目を変更する指示は実行できません。');
        });
      });
      beforeIndex.forEach(function (original, encoded) {
        var current = actualIndex.get(encoded);
        if (!current) return;
        protectedFields.forEach(function (field) {
          if (!same(original.row, current.row, field)) add('protected-change', original, field, cell(original.row, field), cell(current.row, field), cell(original.row, field), current.number);
        });
      });
    }

    var intended = new Map();
    if (config.scope === 'ledger' && beforeIndex) beforeIndex.forEach(function (entry, encoded) { intended.set(encoded, entry); });
    expectedIndex.forEach(function (entry, encoded) {
      var original = intended.get(encoded);
      if (!original) intended.set(encoded, entry);
      else {
        var row = Object.create(null);
        Object.keys(original.row).forEach(function (key) { row[key] = original.row[key]; });
        fields.forEach(function (definition) { row[definition.key] = entry.row[definition.key]; });
        intended.set(encoded, { key: entry.key, row: row, number: entry.number });
      }
    });
    intended.forEach(function (entry, encoded) {
      stats.checkedCount++;
      var current = actualIndex.get(encoded), original = beforeIndex && beforeIndex.get(encoded), target = expectedIndex.has(encoded);
      if (!current) {
        add(target ? 'missing' : 'deleted-row', entry, '', '明細あり', '明細なし', original ? '明細あり' : '', entry.number);
        return;
      }
      fields.forEach(function (definition) {
        if (!same(entry.row, current.row, definition.key)) {
          // Preservation already has a dedicated issue for this tuple and field.
          if (original && protectedFields.indexOf(definition.key) !== -1 && !same(original.row, current.row, definition.key)) return;
          add(target ? 'mismatch' : 'unexpected-change', entry, definition.key, cell(entry.row, definition.key), cell(current.row, definition.key), original ? cell(original.row, definition.key) : '', current.number);
        }
      });
    });
    if (config.scope === 'ledger' && beforeIndex) actualIndex.forEach(function (entry, encoded) {
      if (!intended.has(encoded)) add('unexpected-row', entry, '', '明細なし', '明細あり', '', entry.number);
    });
    if (errors.length) return result('INVALID');
    if ((config.scope === 'ledger' || protectedFields.length > 0) && beforeIndex === null) {
      errors.push('変更前CSVが必要です。変更前の明細と保護項目を確認できません。');
    }
    if (config.scopeConfirmed !== true) errors.push('照合範囲の確認が完了していません。');
    if (config.timeConfirmed !== true) errors.push('処理完了とCSV出力時点の確認が完了していません。');
    return result(issues.length ? 'MISMATCH' : errors.length ? 'INSUFFICIENT' : 'MATCH');
  }

  function toCSV(headers, rows) {
    if (!Array.isArray(headers) || !Array.isArray(rows)) throw new Error('CSVの見出しと行を配列で指定してください。');
    function escape(value) {
      var text = value == null ? '' : String(value);
      if (typeof value === 'string' && /^[=+\-@\t\r\n]/.test(text)) text = "'" + text;
      return /[",\r\n\t]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
    }
    var lines = [headers.map(escape).join(',')];
    rows.forEach(function (row) {
      var values = Array.isArray(row) ? headers.map(function (_, index) { return row[index]; }) : headers.map(function (header) { return row && own(row, header) ? row[header] : ''; });
      var line = values.map(escape).join(',');
      lines.push(headers.length === 1 && line === '' ? '""' : line);
    });
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }
  return { parseCSV: parseCSV, mapRows: mapRows, compare: compare, toCSV: toCSV };
});
