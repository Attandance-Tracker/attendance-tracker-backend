function csvCell(value) {
  let text = value == null ? '' : String(value);
  if (/^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

function toCsv(rows, columns) {
  const header = columns.map((column) => csvCell(column.label)).join(',');
  const lines = rows.map((row) =>
    columns.map((column) => csvCell(row[column.key])).join(',')
  );

  return [header, ...lines].join('\r\n');
}

module.exports = { toCsv };
