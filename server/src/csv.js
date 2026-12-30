function escapeCell(value) {
  let s = value === null || value === undefined ? '' : String(value);
  // 防止 CSV 公式注入：以 = + - @ 或制表/回车开头的文本在 Excel 中会被当作公式
  if (/^[=+\-@\t\r]/.test(s.trimStart()) && !/^-\d+(\.\d+)?$/.test(s.trimStart())) {
    s = `'${s}`;
  }
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function toCsv(headers, rows) {
  const lines = [headers.map(escapeCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}

export function sendCsv(res, filename, headers, rows) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(filename)}`);
  res.send(toCsv(headers, rows));
}
