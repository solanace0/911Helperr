// Вкладка «Таблиця» — власна електронна таблиця 911Helper (вигляд OpenOffice Calc), дані зберігаються локально
(() => {
const $ = s => document.querySelector(s), E = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const MN = ['Січень', 'Лютий', 'Березень', 'Квітень', 'Травень', 'Червень', 'Липень', 'Серпень', 'Вересень', 'Жовтень', 'Листопад', 'Грудень'];
let G = [], DB, Y, M, edit = false, draft = null, undo = [], redo = [], sel = { r: 1, c: 1, r2: 1, c2: 1 }, cells = [], ed = null, scanning = false;
const now = new Date(), dim = (y, m) => new Date(y, m, 0).getDate(), key = (y, m) => `${y}-${String(m).padStart(2, '0')}`;
const NR = 22, LH = 22, RN = 46, DEF = { A: 230, B: 130, D: 74, T: 120, R: 24 };
const letter = i => { let s = ''; i++; while (i > 0) { s = String.fromCharCode(65 + (i - 1) % 26) + s; i = Math.floor((i - 1) / 26); } return s; };
const parseMoney = t => { t = String(t).replace(/[\s\u00a0]/g, '').replace(',', '.'); if (t === '') return null; const m = /^(-?)(\d+)(?:\.(\d{1,2}))?$/.exec(t); if (!m) return NaN; return (m[1] ? -1 : 1) * (parseInt(m[2], 10) * 100 + parseInt(((m[3] || '') + '00').slice(0, 2), 10)); };
const fmt = c => c == null ? '' : (c / 100).toLocaleString('uk-UA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rawOf = c => c == null ? '' : (c / 100).toFixed(2).replace(/\.?0+$/, '').replace('.', ',');
const clone = o => JSON.parse(JSON.stringify(o));
const blank = () => ({ v: 1, months: {}, view: { zoom: 100, colW: {}, rowH: {}, marks: true, grid: true }, hist: [] });
const md = (y, m, mk) => { const k = key(y, m); if (!DB.months[k] && mk) DB.months[k] = { c: {}, upd: 0 }; return DB.months[k]; };
const cur = () => { if (edit) return draft; return md(Y, M) || { c: {} }; };
const N = () => dim(Y, M), LASTC = () => N() + 2;
let saveT; const persist = (now2) => { clearTimeout(saveT); const run = async () => { try { await api.tblSave(DB); $('#sh-st').textContent = 'Збережено ' + new Date().toLocaleTimeString('uk-UA'); } catch { $('#sh-st').textContent = 'Помилка збереження'; } }; if (now2) return run(); saveT = setTimeout(run, 350); };
const tst = t => { if (typeof toast === 'function') toast(t); };

// ---------- обчислення (цілі копійки — без похибок округлення) ----------
const val = (r, c) => { const x = cur().c[r + ':' + c]; return x && x.v != null ? x.v : null; };
function calc() {
  const n = N(), tot = Array(n + 2).fill(0), rs = [];
  for (let r = 1; r <= 20; r++) { let s = 0; for (let c = 1; c <= n + 1; c++) { const v = val(r, c); if (v != null) { tot[c - 1] += v; if (c >= 2) s += v; } } rs[r] = s; tot[n + 1] += s; }
  return { tot, rs };
}
function textOf(r, c, k) { // що показувати в клітинці
  const n = N(), L = LASTC();
  if (r === 0) return c === 0 ? 'Група' : c === 1 ? 'План на місяць' : c === L ? 'Разом' : String(c - 1).padStart(2, '0');
  if (c === 0) return r === 21 ? 'Разом' : G[r - 1];
  if (r === 21) return fmt(k.tot[c - 1]);
  if (c === L) return fmt(k.rs[r]);
  return fmt(val(r, c));
}
function rawText(r, c, k) { // що показувати в рядку формул
  const n = N(), L = LASTC();
  if (r === 0 || c === 0) return textOf(r, c, k);
  if (r === 21) return `=SUM(${letter(c)}2:${letter(c)}21)`;
  if (c === L) return `=SUM(C${r + 1}:${letter(n + 1)}${r + 1})`;
  return rawOf(val(r, c));
}
const editable = (r, c) => r >= 1 && r <= 20 && c >= 1 && c <= N() + 1;

// ---------- побудова сітки ----------
function build() {
  const n = N(), L = LASTC(), g = $('#sh-grid'); cells = [];
  const widthOf = c => (DB.view.colW[c] || (c === 0 ? DEF.A : c === 1 ? DEF.B : c === L ? DEF.T : DEF.D));
  let h = `<colgroup><col style="width:calc(var(--rn)*var(--z)*1px)">${Array.from({ length: L + 1 }, (_, c) => `<col style="width:calc(var(--cw${c})*var(--z)*1px)">`).join('')}</colgroup><thead><tr class="ltr"><th class="corner"></th>`;
  for (let c = 0; c <= L; c++) h += `<th class="ch c${c}" data-c="${c}">${letter(c)}<i class="rz" data-c="${c}"></i></th>`;
  h += '</tr></thead><tbody>';
  for (let r = 0; r < NR; r++) { h += `<tr class="r${r}${r === 0 ? ' hrow' : ''}${r === 21 ? ' trow' : ''}" style="height:calc(var(--rh${r})*var(--z)*1px)"><th class="rh" data-r="${r}">${r + 1}<i class="rzr" data-r="${r}"></i></th>`;
    for (let c = 0; c <= L; c++) h += `<td data-r="${r}" data-c="${c}" class="${r === 0 ? 'hd ' : ''}${c === 0 ? 'nm ' : 'num '}${c === 0 || r === 0 ? 'fz' + c : ''}"></td>`;
    h += '</tr>'; }
  g.innerHTML = h + '</tbody>';
  g.querySelectorAll('td').forEach(td => { const r = +td.dataset.r; (cells[r] = cells[r] || [])[+td.dataset.c] = td; });
  vars(); refresh();
}
function vars() {
  const w = $('#sh-wrap'), L = LASTC(), s = w.style; let tw = RN;
  s.setProperty('--z', DB.view.zoom / 100); s.setProperty('--rn', RN); s.setProperty('--lh', LH);
  for (let c = 0; c <= L; c++) { const v = DB.view.colW[c] || (c === 0 ? DEF.A : c === 1 ? DEF.B : c === L ? DEF.T : DEF.D); s.setProperty('--cw' + c, v); tw += v; }
  s.setProperty('--wA', DB.view.colW[0] || DEF.A);
  for (let r = 0; r < NR; r++) s.setProperty('--rh' + r, DB.view.rowH[r] || DEF.R);
  $('#sh-grid').style.width = `calc(${tw}px*var(--z))`; $('#sh-zv').textContent = DB.view.zoom + '%';
  w.classList.toggle('nogrid', !DB.view.grid); w.classList.toggle('editing', edit);
}
function refresh() {
  const k = calc(), L = LASTC(), n = N(), isNow = Y === now.getFullYear() && M === now.getMonth() + 1, c0 = cur().c;
  for (let r = 0; r < NR; r++) for (let c = 0; c <= L; c++) { const td = cells[r][c]; if (!td || (ed && ed.td === td)) continue;
    td.textContent = textOf(r, c, k); td.classList.remove('man', 'ocr', 'today');
    if (editable(r, c)) { const x = c0[r + ':' + c]; if (x && x.l && DB.view.marks) { td.classList.add('man'); td.title = 'Змінено вручну — автоматичне сканування цю клітинку не перезапише'; } else if (td.title) td.removeAttribute('title'); }
    if (isNow && c === now.getDate() + 1 && r === 0) td.classList.add('today'); }
  paint(); tabs(); $('#sh-f').value = rawText(sel.r, sel.c, k);
}
function paint() {
  const a = Math.min(sel.r, sel.r2), b = Math.max(sel.r, sel.r2), c1 = Math.min(sel.c, sel.c2), c2 = Math.max(sel.c, sel.c2), L = LASTC();
  for (let r = 0; r < NR; r++) for (let c = 0; c <= L; c++) { const td = cells[r][c]; if (!td) continue; const inR = r >= a && r <= b && c >= c1 && c <= c2;
    td.classList.toggle('rng', inR && !(r === sel.r && c === sel.c)); td.classList.toggle('act', r === sel.r && c === sel.c); }
  document.querySelectorAll('#sh-grid .ch').forEach(t => t.classList.toggle('on', +t.dataset.c >= c1 && +t.dataset.c <= c2));
  document.querySelectorAll('#sh-grid .rh').forEach(t => t.classList.toggle('on', +t.dataset.r >= a && +t.dataset.r <= b));
  $('#sh-addr').value = letter(sel.c) + (sel.r + 1) + (a !== b || c1 !== c2 ? `:${letter(c2)}${b + 1}` : '');
  $('#sh-f').readOnly = !(edit && editable(sel.r, sel.c)); $('#sh-f').value = rawText(sel.r, sel.c, calc());
}
function tabs() {
  const set = new Set(Object.keys(DB.months).filter(k => k.startsWith(Y + '-')).map(k => +k.slice(5))); set.add(M); if (Y === now.getFullYear()) set.add(now.getMonth() + 1);
  $('#sh-tabs').innerHTML = [...set].sort((a, b) => a - b).map(m => `<button class="tab${m === M ? ' on' : ''}" data-m="${m}">${MN[m - 1]} ${Y}</button>`).join('');
  $('#sh-tabs').querySelectorAll('.tab').forEach(b => b.onclick = () => gotoMonth(Y, +b.dataset.m));
}
function gotoMonth(y, m) {
  if (edit) return tst('Спочатку збережіть або скасуйте редагування');
  Y = y; M = m; sel = { r: 1, c: 1, r2: 1, c2: 1 }; $('#sh-m').value = M; $('#sh-y').value = Y; build();
  const u = md(Y, M); $('#sh-st').textContent = u && u.upd ? 'Оновлено ' + new Date(u.upd).toLocaleString('uk-UA') : 'Дані за цей місяць ще не заповнено';
}

// ---------- виділення, навігація ----------
function select(r, c, ext) { const L = LASTC(); r = Math.max(0, Math.min(NR - 1, r)); c = Math.max(0, Math.min(L, c));
  if (ext) { sel.r2 = r; sel.c2 = c; } else sel = { r, c, r2: r, c2: c }; paint(); reveal(cells[r][c]); }
function reveal(td) { const w = $('#sh-wrap'), z = DB.view.zoom / 100, a = td.getBoundingClientRect(), b = w.getBoundingClientRect();
  const topS = (LH + (DB.view.rowH[0] || DEF.R)) * z, leftS = (RN + (DB.view.colW[0] || DEF.A) + (DB.view.colW[1] || DEF.B)) * z, botS = (DB.view.rowH[21] || DEF.R) * z;
  const r = +td.dataset.r, c = +td.dataset.c;
  if (r > 0 && r < 21) { if (a.top < b.top + topS) w.scrollTop -= b.top + topS - a.top; else if (a.bottom > b.bottom - botS - 14) w.scrollTop += a.bottom - (b.bottom - botS - 14); }
  if (c > 1) { if (a.left < b.left + leftS) w.scrollLeft -= b.left + leftS - a.left; else if (a.right > b.right - 14) w.scrollLeft += a.right - (b.right - 14); } }
const active = () => $('#sheet').classList.contains('on');
document.addEventListener('keydown', e => {
  if (!active() || scanning || !$('#sh-modal').hidden) return;
  const t = e.target; if (ed) return; if (t.tagName === 'INPUT' && t.id !== 'sh-f' || t.tagName === 'SELECT') return; if (t.id === 'sh-f') return;
  const k = e.key, ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && k.toLowerCase() === 'c') { e.preventDefault(); return copy(); }
  if (ctrl && k.toLowerCase() === 'a') { e.preventDefault(); sel = { r: 1, c: 1, r2: 20, c2: LASTC() }; return paint(); }
  if (ctrl && k.toLowerCase() === 'z') { e.preventDefault(); return doUndo(false); }
  if (ctrl && k.toLowerCase() === 'y') { e.preventDefault(); return doUndo(true); }
  if (ctrl) return;
  const mv = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[k];
  if (mv) { e.preventDefault(); const b = e.shiftKey ? { r: sel.r2, c: sel.c2 } : sel; return select(b.r + mv[0], b.c + mv[1], e.shiftKey); }
  if (k === 'Tab') { e.preventDefault(); return select(sel.r, sel.c + (e.shiftKey ? -1 : 1)); }
  if (k === 'Enter' || k === 'F2') { e.preventDefault(); if (edit && editable(sel.r, sel.c)) return startEdit(sel.r, sel.c); return select(sel.r + (e.shiftKey ? -1 : 1), sel.c); }
  if (k === 'Delete' || k === 'Backspace') { if (edit) { e.preventDefault(); clearRange(); } return; }
  if (k === 'PageDown') { e.preventDefault(); return select(sel.r + 10, sel.c); } if (k === 'PageUp') { e.preventDefault(); return select(sel.r - 10, sel.c); }
  if (k === 'Home') { e.preventDefault(); return select(sel.r, 0); } if (k === 'End') { e.preventDefault(); return select(sel.r, LASTC()); }
  if (edit && k.length === 1 && editable(sel.r, sel.c)) { e.preventDefault(); startEdit(sel.r, sel.c, k); }
});
$('#sh-grid').addEventListener('mousedown', e => { const td = e.target.closest('td'), ch = e.target.closest('th.ch'), rh = e.target.closest('th.rh');
  if (e.target.classList.contains('rz') || e.target.classList.contains('rzr')) return;
  if (ed) { if (td === ed.td) return; ed.commit(); }
  if (td) { select(+td.dataset.r, +td.dataset.c, e.shiftKey); const mv = ev => { const t = ev.target.closest && ev.target.closest('td'); if (t) { sel.r2 = +t.dataset.r; sel.c2 = +t.dataset.c; paint(); } };
    const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); }; document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up); }
  else if (ch) { sel = { r: 0, c: +ch.dataset.c, r2: 21, c2: +ch.dataset.c }; paint(); } else if (rh) { sel = { r: +rh.dataset.r, c: 0, r2: +rh.dataset.r, c2: LASTC() }; paint(); }
  $('#sh-wrap').focus({ preventScroll: true }); });
$('#sh-grid').addEventListener('dblclick', e => { const td = e.target.closest('td'); if (!td) return; if (!edit) return tst('Щоб змінювати значення, натисніть значок олівця'); const r = +td.dataset.r, c = +td.dataset.c; if (editable(r, c)) startEdit(r, c); });

// ---------- зміна розмірів ----------
$('#sh-grid').addEventListener('mousedown', e => { const t = e.target; if (!(t.classList.contains('rz') || t.classList.contains('rzr'))) return; e.preventDefault(); e.stopPropagation();
  const isC = t.classList.contains('rz'), id = +(isC ? t.dataset.c : t.dataset.r), z = DB.view.zoom / 100, L = LASTC(), x0 = e.clientX, y0 = e.clientY;
  const base = isC ? (DB.view.colW[id] || (id === 0 ? DEF.A : id === 1 ? DEF.B : id === L ? DEF.T : DEF.D)) : (DB.view.rowH[id] || DEF.R);
  const mv = ev => { const v = Math.max(isC ? 30 : 16, Math.round(base + (isC ? ev.clientX - x0 : ev.clientY - y0) / z)); (isC ? DB.view.colW : DB.view.rowH)[id] = v; vars(); };
  const up = () => { document.removeEventListener('mousemove', mv); document.removeEventListener('mouseup', up); persist(); }; document.addEventListener('mousemove', mv); document.addEventListener('mouseup', up); }, true);

// ---------- масштаб (Ctrl + колесо) ----------
function setZoom(z, ax, ay) { const w = $('#sh-wrap'), old = DB.view.zoom / 100; z = Math.max(50, Math.min(200, Math.round(z / 5) * 5)); if (z === DB.view.zoom) return;
  const b = w.getBoundingClientRect(), px = (ax ?? b.left + b.width / 2) - b.left, py = (ay ?? b.top + b.height / 2) - b.top, ux = (w.scrollLeft + px) / old, uy = (w.scrollTop + py) / old;
  DB.view.zoom = z; vars(); w.scrollLeft = ux * (z / 100) - px; w.scrollTop = uy * (z / 100) - py; persist(); }
$('#sh-wrap').addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); setZoom(DB.view.zoom + (e.deltaY < 0 ? 10 : -10), e.clientX, e.clientY); }, { passive: false });
$('#sh-zp').onclick = () => setZoom(DB.view.zoom + 10); $('#sh-zm').onclick = () => setZoom(DB.view.zoom - 10); $('#sh-z0').onclick = () => setZoom(100);

// ---------- редагування ----------
function startEdit(r, c, init) { if (!edit || !editable(r, c)) return; const td = cells[r][c], inp = document.createElement('input'); inp.className = 'ce'; inp.value = init != null ? init : rawOf(val(r, c)); td.textContent = ''; td.appendChild(inp);
  let done = false; const finish = (ok, mvr, mvc) => { if (done) return; done = true; const v = inp.value; ed = null; td.textContent = ''; if (ok) commit(r, c, v); refresh(); if (mvr || mvc) select(sel.r + mvr, sel.c + mvc); $('#sh-wrap').focus({ preventScroll: true }); };
  ed = { td, commit: () => finish(true, 0, 0) };
  inp.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') { ev.preventDefault(); finish(true, 1, 0); } else if (ev.key === 'Escape') { ev.preventDefault(); finish(false, 0, 0); } else if (ev.key === 'Tab') { ev.preventDefault(); finish(true, 0, ev.shiftKey ? -1 : 1); } });
  inp.addEventListener('blur', () => finish(true, 0, 0)); inp.focus(); if (init == null) inp.select(); else inp.setSelectionRange(inp.value.length, inp.value.length); }
const snap = () => { undo.push(clone(draft.c)); if (undo.length > 80) undo.shift(); redo = []; };
function setCell(r, c, v) { const k = r + ':' + c, old = draft.c[k], ov = old && old.v != null ? old.v : null; if (ov === v) return false; draft.c[k] = { v, s: 'm', l: 1, t: Date.now() }; return true; }
function commit(r, c, text) { const v = parseMoney(text); if (Number.isNaN(v)) return tst('Некоректне число. Приклад: 1250,50'); const before = clone(draft.c); if (setCell(r, c, v)) { undo.push(before); redo = []; } }
function clearRange() { const a = Math.min(sel.r, sel.r2), b = Math.max(sel.r, sel.r2), c1 = Math.min(sel.c, sel.c2), c2 = Math.max(sel.c, sel.c2), before = clone(draft.c); let ch = 0;
  for (let r = a; r <= b; r++) for (let c = c1; c <= c2; c++) if (editable(r, c) && setCell(r, c, null)) ch++; if (ch) { undo.push(before); redo = []; } refresh(); }
function doUndo(re) { if (!edit) return tst('Скасування доступне в режимі редагування'); const from = re ? redo : undo, to = re ? undo : redo; if (!from.length) return; to.push(clone(draft.c)); draft.c = from.pop(); refresh(); }
function copy() { const a = Math.min(sel.r, sel.r2), b = Math.max(sel.r, sel.r2), c1 = Math.min(sel.c, sel.c2), c2 = Math.max(sel.c, sel.c2), k = calc(), out = [];
  for (let r = a; r <= b; r++) { const row = []; for (let c = c1; c <= c2; c++) row.push(r === 0 || c === 0 ? textOf(r, c, k) : (r === 21 ? rawOf(k.tot[c - 1]) : c === LASTC() ? rawOf(k.rs[r]) : rawOf(val(r, c)))); out.push(row.join('\t')); }
  api.clip(out.join('\n')); tst('Скопійовано'); }
document.addEventListener('paste', e => { if (!active() || !edit || ed || !$('#sh-modal').hidden) return; const t = e.clipboardData.getData('text'); if (!t) return; e.preventDefault();
  const before = clone(draft.c); let bad = 0, put = 0; t.replace(/\r/g, '').replace(/\n$/, '').split('\n').forEach((line, i) => line.split('\t').forEach((x, j) => { const r = sel.r + i, c = sel.c + j; if (!editable(r, c)) return; const v = parseMoney(x); if (Number.isNaN(v)) { bad++; return; } if (setCell(r, c, v)) put++; }));
  if (put) { undo.push(before); redo = []; } refresh(); tst(bad ? `Вставлено ${put}, пропущено некоректних: ${bad}` : `Вставлено клітинок: ${put}`); });
$('#sh-f').addEventListener('keydown', e => { if (e.key === 'Enter' && !$('#sh-f').readOnly) { e.preventDefault(); commit(sel.r, sel.c, $('#sh-f').value); refresh(); $('#sh-wrap').focus(); } else if (e.key === 'Escape') { $('#sh-f').value = rawText(sel.r, sel.c, calc()); $('#sh-wrap').focus(); } e.stopPropagation(); });
function setEdit(on) { edit = on; draft = on ? clone(md(Y, M) || { c: {}, upd: 0 }) : null; undo = []; redo = []; $('#sh-editbtns').hidden = !on; $('#sh-pen').classList.toggle('on', on); vars(); refresh(); }
$('#sh-pen').onclick = () => { if (scanning) return; if (edit) return tst('Натисніть «Зберегти зміни» або «Скасувати»'); setEdit(true); tst('Режим редагування увімкнено'); };
$('#sh-cancel').onclick = () => setEdit(false);
$('#sh-save').onclick = () => { if (ed) ed.commit(); const old = md(Y, M, true), upd = diffCount(old.c, draft.c); if (!upd) { setEdit(false); return tst('Змін немає'); }
  logH('Ручне редагування', { upd, snap: clone(old.c) }); old.c = clone(draft.c); old.upd = Date.now(); persist(true); setEdit(false); tst('Дані успішно збережено'); };
const diffCount = (a, b) => { let n = 0; new Set([...Object.keys(a), ...Object.keys(b)]).forEach(k => { const x = a[k], y = b[k]; if ((x && x.v) !== (y && y.v) || (x && x.l) !== (y && y.l)) n++; }); return n; };

// ---------- історія та модальні вікна ----------
function logH(type, o = {}) { DB.hist.unshift({ id: Date.now(), ts: Date.now(), type, y: Y, m: M, rows: 0, groups: 0, status: 'Успішно', errors: 0, upd: 0, ...o }); DB.hist = DB.hist.slice(0, 200); DB.hist.slice(30).forEach(h => delete h.snap); }
const modal = (html, wire) => { $('#sh-mbox').innerHTML = html; $('#sh-modal').hidden = false; wire && wire($('#sh-mbox')); };
const closeM = () => { $('#sh-modal').hidden = true; $('#sh-mbox').innerHTML = ''; };
const ask = (text, ok = 'Так') => new Promise(res => modal(`<h3>${E(text)}</h3><div class="mb"><button class="pri" id="m-ok">${E(ok)}</button><button id="m-no">Скасувати</button></div>`, b => { b.querySelector('#m-ok').onclick = () => { closeM(); res(true); }; b.querySelector('#m-no').onclick = () => { closeM(); res(false); }; }));
$('#sh-clear').onclick = async () => { if (edit || scanning) return tst('Спочатку завершіть поточну дію'); if (!(await ask(`Ви впевнені, що хочете очистити таблицю за ${MN[M - 1].toLowerCase()} ${Y} року?`, 'Так, очистити'))) return;
  const m = md(Y, M, true); logH('Очищення', { upd: Object.keys(m.c).length, snap: clone(m.c) }); m.c = {}; m.upd = Date.now(); persist(true); refresh(); tst('Таблицю за місяць очищено. Відновити можна в історії'); };
$('#sh-hist').onclick = () => { const L = DB.hist; modal(`<h3>Історія операцій</h3><div class="hl2">${L.length ? L.map(h => `<div class="he"><b>${E(h.type)}</b> · ${E(MN[h.m - 1])} ${h.y}<small>${new Date(h.ts).toLocaleString('uk-UA')} · рядків: ${h.rows} · груп: ${h.groups} · оновлено клітинок: ${h.upd} · помилок: ${h.errors} · ${E(h.status)}</small>${h.snap ? `<button data-id="${h.id}">Відновити стан до цієї операції</button>` : ''}</div>`).join('') : '<p class="dim">Операцій ще не було</p>'}</div><div class="mb"><button id="m-no">Закрити</button></div>`, b => {
  b.querySelector('#m-no').onclick = closeM;
  b.querySelectorAll('button[data-id]').forEach(btn => btn.onclick = async () => { const h = DB.hist.find(x => x.id === +btn.dataset.id); if (!h || edit) return; if (!(await ask(`Відновити «${MN[h.m - 1]} ${h.y}» до стану перед операцією «${h.type}»?`, 'Відновити'))) return;
    const m = md(h.y, h.m, true), before = clone(m.c); Y = h.y; M = h.m; logH('Відновлення', { snap: before, upd: Object.keys(h.snap).length }); m.c = clone(h.snap); m.upd = Date.now(); persist(true); gotoMonth(h.y, h.m); tst('Стан таблиці відновлено'); }); }); };
$('#sh-set').onclick = () => modal(`<h3>Параметри відображення</h3><label class="ck"><input type="checkbox" id="o-marks" ${DB.view.marks ? 'checked' : ''}>Позначати клітинки, змінені вручну</label><label class="ck"><input type="checkbox" id="o-grid" ${DB.view.grid ? 'checked' : ''}>Показувати сітку</label>
  <div class="mb"><button id="o-reset">Скинути розміри стовпців і рядків</button><button id="o-unl">Зняти захист з виділених клітинок</button><button id="m-no">Закрити</button></div>`, b => {
  b.querySelector('#o-marks').onchange = e => { DB.view.marks = e.target.checked; refresh(); persist(); }; b.querySelector('#o-grid').onchange = e => { DB.view.grid = e.target.checked; vars(); persist(); };
  b.querySelector('#o-reset').onclick = () => { DB.view.colW = {}; DB.view.rowH = {}; vars(); persist(); tst('Розміри скинуто'); };
  b.querySelector('#o-unl').onclick = () => { if (edit) { closeM(); return tst('Спочатку збережіть зміни'); } const m = md(Y, M, true), a = Math.min(sel.r, sel.r2), z = Math.max(sel.r, sel.r2), c1 = Math.min(sel.c, sel.c2), c2 = Math.max(sel.c, sel.c2); let n = 0;
    for (let r = a; r <= z; r++) for (let c = c1; c <= c2; c++) { const x = m.c[r + ':' + c]; if (x && x.l) { x.l = 0; x.s = 'o'; n++; } } persist(true); refresh(); closeM(); tst(n ? `Захист знято з клітинок: ${n}` : 'У виділеному немає захищених клітинок'); };
  b.querySelector('#m-no').onclick = closeM; });

// ---------- сканування Pc_ekka ----------
const STAGES = { prepare: 'Підготовка до сканування', page: 'Сканування сторінки', ocr: 'Розпізнавання даних', dedupe: 'Перевірка дублікатів', process: 'Обробка результатів', save: 'Збереження таблиці' };
api.onScan(o => { const e = $('#sh-prog'); if (!e) return; e.textContent = (STAGES[o.stage] || '') + (o.page && (o.stage === 'page' || o.stage === 'ocr') ? ' ' + o.page : '') + (o.pct != null ? ` — ${Math.round(o.pct)}%` : ''); const b = $('#sh-bar'); if (b && o.pct != null) b.style.width = o.pct + '%'; });
async function scan(mode) {
  if (scanning) return; if (edit) return tst('Спочатку збережіть або скасуйте редагування'); if (typeof go === 'function') go('sheet');
  const t = new Date();
  if (mode === 'sales') { if (Y !== t.getFullYear() || M !== t.getMonth() + 1) gotoMonth(t.getFullYear(), t.getMonth() + 1); }
  else if (Object.keys((md(Y, M) || { c: {} }).c).some(k => k.endsWith(':1') && md(Y, M).c[k].v != null)) { if (!(await ask(`План за ${MN[M - 1].toLowerCase()} ${Y} вже заповнено. Замінити його? (клітинки, змінені вручну, залишаться без змін)`, 'Так, замінити'))) return; }
  scanning = true; const name = await winName();
  modal(`<h3>${mode === 'plan' ? 'Заповнити план' : 'Повне сканування'}</h3><p id="sh-prog">Підготовка до сканування</p><div class="bar"><i id="sh-bar"></i></div><p class="dim">Вікно 911Helper згорнеться, а програма сама прокрутить таблицю «План за симптомами» в Pc_ekka. Не рухайте мишею. Щоб скасувати — натисніть Esc.</p><div class="mb"><button id="m-cx">Скасувати сканування</button></div>`, b => b.querySelector('#m-cx').onclick = () => api.scanCancel());
  let r; try { r = await api.scanStart(name); } catch (e) { r = { error: e.message }; } scanning = false; closeM();
  if (r.error) return modal(`<h3>Не вдалося виконати сканування</h3><p>${E(r.error)}</p><div class="mb"><button id="m-no">Закрити</button></div>`, b => b.querySelector('#m-no').onclick = closeM);
  if (r.cancelled) return tst(r.partial ? 'Сканування скасовано. Часткові дані збережено в сесії, у таблицю нічого не записано' : 'Сканування скасовано');
  preview(mode, r.result, r.incomplete);
}
const winName = async () => { const c = await api.getCfg(); return c.windowName && c.windowName !== 'Discord' ? c.windowName : 'Pc_ekka'; };
function preview(mode, R, incomplete) {
  if (!R) return tst('Не вдалося отримати дані');
  const f = mode === 'plan' ? 'plan' : 'sales', day = now.getDate(), s = R.stats, errs = R.groups.reduce((a, g) => a + g.notes.length, 0) + R.unknown.length;
  const row = (g, i) => { const v = g[f], st = g.n === 0 ? '<span class="st no">Не знайдено в 1С</span>' : g.review ? `<span class="st rv" title="${E(g.notes.join('\n'))}">Потрібна перевірка</span>` : '<span class="st ok">OK</span>';
    return `<tr><td>${E(g.name)}</td><td><input class="pv" data-i="${i}" value="${v == null ? '' : rawOf(v)}" ${g.n === 0 ? 'placeholder="—"' : ''}></td><td>${st}</td></tr>`; };
  modal(`<h3>${mode === 'plan' ? 'Перевірка плану перед записом' : `Перевірка продажів за ${day} ${MN[M - 1].toLowerCase()}`}</h3>
   <p class="dim">Сторінок: ${s.pages} · розпізнано рядків: ${s.rows} · груп знайдено: ${s.found}/20 · дублікатів прибрано: ${s.dup} · пропущено рядків: ${s.skipped}</p>
   ${incomplete ? '<p class="wr">⚠ Сканування неповне (досягнуто ліміту сторінок) — перевірте суми.</p>' : ''}${R.ok ? '<p class="okk">✓ Сума рядків збігається з «Разом» у 1С</p>' : ''}${R.warnings.map(w => `<p class="wr">⚠ ${E(w)}</p>`).join('')}
   <div class="pvw"><table><thead><tr><th>Макрогрупа</th><th>Розпізнано, грн</th><th>Статус</th></tr></thead><tbody>${R.groups.map(row).join('')}</tbody></table></div>
   ${errs ? `<details><summary>Журнал помилок розпізнавання (${errs})</summary>${R.groups.flatMap(g => g.notes.map(n => `<p>${E(g.name)}: ${E(n)}</p>`)).join('')}${R.unknown.map(u => `<p>Не віднесено до групи: ${E(u.name)}</p>`).join('')}</details>` : ''}
   <p class="dim">Порожні поля не записуються — старі значення не затираються. Значення можна виправити вручну.</p>
   <div class="mb"><button class="pri" id="m-ok">Зберегти в таблицю</button><button id="m-no">Скасувати</button></div>`, b => {
    b.querySelector('#m-no').onclick = closeM;
    b.querySelector('#m-ok').onclick = () => { const vals = [...b.querySelectorAll('.pv')].map(i => parseMoney(i.value)); if (vals.some(Number.isNaN)) return tst('Є некоректні числа — виправте їх');
      closeM(); apply(mode, vals, R, incomplete); }; }); }
function apply(mode, vals, R, incomplete) {
  const m = md(Y, M, true), col = mode === 'plan' ? 1 : 1 + now.getDate(), before = clone(m.c); let upd = 0, locked = 0, keep = 0;
  vals.forEach((v, i) => { const k = (i + 1) + ':' + col, x = m.c[k]; if (v == null) { keep++; return; } if (x && x.l) { locked++; return; } if (!x || x.v !== v) upd++; m.c[k] = { v, s: 'o', l: 0, t: Date.now() }; });
  m.upd = Date.now(); const errs = R.groups.reduce((a, g) => a + g.notes.length, 0) + R.unknown.length;
  logH(mode === 'plan' ? 'Заповнення місячного плану' : 'Повне сканування продажів', { rows: R.stats.rows, groups: R.stats.found, errors: errs, upd, snap: before, status: incomplete ? 'Неповне' : R.ok ? 'Успішно' : 'З попередженнями' });
  persist(true); refresh(); tst((mode === 'plan' ? 'План успішно заповнено' : 'Продажі за сьогодні оновлено') + (locked ? ` · захищених клітинок пропущено: ${locked}` : '') + (keep ? ` · без змін (немає даних): ${keep}` : '')); }
$('#sh-fill').onclick = () => scan('plan'); $('#sh-scan').onclick = () => scan('sales');

// ---------- Excel ----------
$('#sh-xl').onclick = async () => { if (edit) return tst('Спочатку збережіть зміни'); const n = N(), k = calc(), rows = G.map((g, i) => [g, ...Array.from({ length: n + 1 }, (_, c) => { const v = val(i + 1, c + 1); return v == null ? null : v / 100; })]);
  try { await api.tblXlsx({ year: Y, month: M, monthName: MN[M - 1], days: n, rows, rowSums: G.map((_, i) => k.rs[i + 1] / 100), totals: k.tot.map(v => v / 100) }); tst('Excel збережено в «Завантаження»'); } catch (e) { tst('Не вдалося створити Excel'); } };

// ---------- ініціалізація ----------
$('#sh-m').innerHTML = MN.map((n, i) => `<option value="${i + 1}">${n}</option>`).join('');
$('#sh-y').innerHTML = Array.from({ length: 12 }, (_, i) => 2024 + i).map(y => `<option>${y}</option>`).join('');
$('#sh-m').onchange = e => { const v = +e.target.value; if (edit) { e.target.value = M; return tst('Спочатку збережіть або скасуйте редагування'); } gotoMonth(Y, v); };
$('#sh-y').onchange = e => { const v = +e.target.value; if (edit) { e.target.value = Y; return tst('Спочатку збережіть або скасуйте редагування'); } gotoMonth(v, M); };
$('#sh-modal').addEventListener('mousedown', e => { if (e.target.id === 'sh-modal' && !scanning) closeM(); });
(async () => { G = await api.groups(); DB = await api.tblLoad(); if (!DB || !DB.months) DB = blank(); DB.view = { ...blank().view, ...DB.view }; DB.hist = DB.hist || []; Y = now.getFullYear(); M = now.getMonth() + 1; gotoMonth(Y, M); })();
window.TBL = { scan, show() { if (DB) { vars(); refresh(); } } };
})();
