const test = require('node:test');
const assert = require('node:assert/strict');
const { toCsv } = require('../src/utils/csv');

test('CSV output quotes cells and escapes embedded quotes', () => {
  assert.equal(
    toCsv([{ name: 'Doe, "Jane"', status: 'Present' }], [
      { key: 'name', label: 'Full Name' },
      { key: 'status', label: 'Status' }
    ]),
    '"Full Name","Status"\r\n"Doe, ""Jane""","Present"'
  );
});

test('CSV output neutralizes spreadsheet formulas in untrusted values', () => {
  assert.equal(
    toCsv([{ value: '=HYPERLINK("https://example.invalid")' }], [
      { key: 'value', label: 'Value' }
    ]),
    '"Value"\r\n"\'=HYPERLINK(""https://example.invalid"")"'
  );
});
