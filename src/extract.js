// Вибір способу отримання даних зі сторінки таблиці 1С:
//   1) Windows UI Automation (точний текст, без помилок розпізнавання);
//   2) локальне OCR, якщо UIA нічого корисного не дав;
//   3) комбінований режим: назви/числа, яких не вистачає в UIA, добираються через OCR.
// Усі координати — в екранних пікселях, тому результати двох методів порівнюються напряму.
const P = require('./row-parser');

const kindsOf = hd => new Set(hd.phrases.map(p => p.kind));
// які з полів плану/продажів відсутні або нечитабельні в рядку макрогрупи
const missing = (r, hd) => { const ks = kindsOf(hd), miss = []; for (const k of ['plan', 'sales']) if (ks.has(k)) { const f = r[k]; if (!f || f.v == null || f.bad) miss.push(k); } return miss; };

// deps: { uia(): Promise<{words, scroll, error}|null>, ocr(): Promise<words[]> }
async function extractPage(deps, state, opt = {}) {
  const res = { rows: [], total: null, header: null, nameOnly: [], method: 'ocr', uiaTried: false, uiaUsable: false, ocrUsed: false, scroll: null, notes: [] };
  let pu = null;
  if (deps.uia && opt.useUia !== false) {
    res.uiaTried = true;
    try { const u = await deps.uia(); if (u && u.error) res.notes.push('UIA: ' + u.error);
      if (u && u.words && u.words.length) { res.scroll = u.scroll || null; const pg = P.parsePage(u.words, state, 'uia'); if (pg.header) pu = pg; else res.notes.push('UIA: таблицю «План за симптомами» у дереві елементів не знайдено'); }
      else if (u && !u.error) res.notes.push('UIA: вікно не віддає текстових елементів'); }
    catch (e) { res.notes.push('UIA: ' + e.message); }
  }
  res.uiaUsable = !!pu;
  const hd = pu ? pu.header : state.header;
  // чи вистачає UIA-даних?
  let needOcr = !pu;
  if (pu) { if (pu.nameOnly.length) needOcr = true; else if (hd && pu.rows.some(r => P.matchGroup(r.name) >= 0 && missing(r, hd).length)) needOcr = true; if (!pu.rows.length && !pu.nameOnly.length) needOcr = true; }
  if (!needOcr) return { ...res, ...pu, method: 'uia', header: pu.header };

  const words = await deps.ocr(); res.ocrUsed = true;
  const po = P.parsePage(words, { header: (pu && pu.header) || state.header }, 'ocr');
  if (!pu) return { ...res, rows: po.rows, total: po.total, header: po.header, nameOnly: po.nameOnly, method: 'ocr' };

  // ---- комбінування: основа — UIA, прогалини заповнює OCR ----
  const rows = pu.rows.map(r => ({ ...r })), used = new Set(), H = pu.header.h || 20;
  const findO = (name, y) => { const gi = P.matchGroup(name); let best = null, bd = 1e9;
    po.rows.forEach((o, i) => { if (used.has(i)) return; const d = Math.abs(o.y - y); const same = gi >= 0 && P.matchGroup(o.name) === gi; if ((same && d < H * 3) || d < H * 0.6) { const sc = d - (same ? H : 0); if (sc < bd) { bd = sc; best = i; } } });
    return best; };
  rows.forEach(r => { const miss = missing(r, pu.header); if (!miss.length || P.matchGroup(r.name) < 0) return; const i = findO(r.name, r.y); if (i == null) return;
    const o = po.rows[i]; let got = false; miss.forEach(k => { if (o[k] && o[k].v != null && !o[k].bad) { r[k] = o[k]; got = true; } }); if (got) { used.add(i); r.src = 'mixed'; } });
  // рядки, назву яких UIA прочитав, а чисел не дав
  pu.nameOnly.forEach(n => { const i = findO(n.name, n.y); if (i == null) return; used.add(i); rows.push({ ...po.rows[i], name: n.name, src: 'mixed', y: n.y }); });
  // рядки, яких UIA взагалі не бачить (наприклад, віртуалізований список) — беремо з OCR
  const have = new Set(rows.map(r => P.norm(r.name)));
  po.rows.forEach((o, i) => { if (used.has(i) || have.has(P.norm(o.name))) return; rows.push({ ...o, src: 'ocr' }); });
  const stillName = pu.nameOnly.filter(n => !rows.some(r => P.norm(r.name) === P.norm(n.name)));
  const srcs = new Set(rows.map(r => r.src));
  return { ...res, rows, total: pu.total && (pu.total.plan != null || pu.total.sales != null) ? pu.total : po.total, header: pu.header, nameOnly: stillName,
    method: srcs.size === 1 ? [...srcs][0] : 'mixed' };
}

const LABEL = { uia: 'Windows UI Automation', ocr: 'Локальне OCR', mixed: 'Комбіноване розпізнавання' };
const methodOf = st => { const b = (st && st.bySrc) || {}; if (b.mixed || (b.uia && b.ocr)) return 'mixed'; if (b.uia) return 'uia'; return 'ocr'; };

// Підсумок сканування: чи повне воно, скільки рядків отримано і скільки потребують перевірки.
// finished — таблицю пройдено до кінця; limit — зупинилися на ліміті сторінок; pages — сторінки з extractPage
function assess(R, o = {}) {
  const reasons = [], g = R.groups, st = R.stats;
  if (o.limit) reasons.push('Досягнуто ліміту сторінок — таблицю пройдено не повністю');
  if (R.mismatch) reasons.push('Сума рядків не збігається з «Разом» у 1С — можливо, пропущені рядки');
  const noTotal = !R.total || (R.total.plan == null && R.total.sales == null);
  const absent = g.filter(x => !x.n).length;
  if (absent && (noTotal || R.mismatch)) reasons.push(`Не знайдено макрогруп у 1С: ${absent}`);
  const unread = g.filter(x => x.notes.some(n => n.startsWith('Не вдалося прочитати'))).length; if (unread) reasons.push(`Не вдалося прочитати значення у рядках: ${unread}`);
  if (o.nameOnly) reasons.push(`Для ${o.nameOnly} рядків прочитано лише назву, значень немає`);
  const review = g.filter(x => x.n && x.review).length, obtained = g.filter(x => x.n && !x.review).length;
  return { complete: reasons.length === 0, reasons, method: methodOf(st), obtained, review, notFound: absent, total: g.length };
}
module.exports = { extractPage, assess, missing, LABEL, methodOf };
