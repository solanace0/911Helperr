// Експорт звіту в справжній .xlsx (форматування, рамки, формули «Разом»)
const XLSX = require('xlsx-js-style');
function build(o, file) {
  const n = o.days, lastC = n + 2, enc = (r, c) => XLSX.utils.encode_col(c) + (r + 1), ws = {};
  const thin = { style: 'thin', color: { rgb: '999999' } }, bd = { top: thin, bottom: thin, left: thin, right: thin };
  const put = (r, c, v, st = {}, f) => { const num = typeof v === 'number';
    const x = { v: v == null ? '' : v, t: num ? 'n' : 's', s: { border: bd, font: { name: 'Arial', sz: 10, bold: !!st.bold }, alignment: { vertical: 'center', horizontal: st.h || 'left' }, ...(st.fill ? { fill: { patternType: 'solid', fgColor: { rgb: st.fill } } } : {}) } };
    if (f) { x.f = f; x.t = 'n'; } if (num || f) x.z = '#,##0.00'; ws[enc(r, c)] = x; };
  put(0, 0, `Звіт роботи аптеки — ${o.monthName} ${o.year}`, { bold: true });
  ['Група', 'План на місяць', ...Array.from({ length: n }, (_, i) => String(i + 1).padStart(2, '0')), 'Разом'].forEach((t, c) => put(1, c, t, { bold: true, fill: 'D9E1F2', h: c ? 'center' : 'left' }));
  o.rows.forEach((row, i) => { const r = 2 + i; put(r, 0, row[0]);
    for (let c = 1; c <= n + 1; c++) put(r, c, row[c], { h: 'right' });
    put(r, lastC, o.rowSums[i], { h: 'right', bold: true }, `SUM(${enc(r, 2)}:${enc(r, n + 1)})`); });
  const tr = 2 + o.rows.length; put(tr, 0, 'Разом', { bold: true, fill: 'F2F2F2' });
  for (let c = 1; c <= lastC; c++) put(tr, c, o.totals[c - 1] || 0, { bold: true, fill: 'F2F2F2', h: 'right' }, `SUM(${enc(2, c)}:${enc(tr - 1, c)})`);
  ws['!ref'] = `A1:${enc(tr, lastC)}`; ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 4 } }];
  ws['!cols'] = [{ wch: 32 }, { wch: 16 }, ...Array.from({ length: n }, () => ({ wch: 11 })), { wch: 16 }];
  ws['!views'] = [{ state: 'frozen', xSplit: 2, ySplit: 2 }];
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, `${o.monthName} ${o.year}`.slice(0, 31)); XLSX.writeFile(wb, file); return file;
}
module.exports = { build };
