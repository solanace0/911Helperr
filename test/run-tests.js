// Автотести 911Helper: A (UIA), B (резервне OCR), C (комбінований режим), D–H (історія, відновлення, актуальність, помилка збереження, ручні зміни)
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const DB = require('../src/db'), P = require('../src/row-parser'), X = require('../src/extract'), U = require('../src/uia'), ocr = require('../src/ocr');
const fx = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures/table.json'), 'utf8')), png = fs.readFileSync(path.join(__dirname, 'fixtures/table.png'));
let pass = 0, fail = 0; const tests = [];
const T = (n, f) => tests.push([n, f]);
const W = c => ({ t: c.t, c: 100, x0: c.x0, y0: c.y0, x1: c.x1, y1: c.y1 });
const uiaAll = fx.cells.map(W), uiaNames = fx.cells.filter(c => ['hname', 'hplan', 'hsales', 'name', 'tname'].includes(c.kind)).map(W);
const expect = (R, f) => R.groups.map((g, i) => [g[f], fx[f === 'plan' ? 'plan' : 'sales'][i]]);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), '911h-'));
const mkDb = async (o = {}) => { const d = tmp(); const s = await DB.open({ file: path.join(d, 'x.db'), backupDir: path.join(d, 'b'), ...o }); s.dir = d; return s; };
const scanMeta = (o = {}) => ({ method: 'uia', rows: 20, found: 20, errors: 0, review: 0, complete: true, reasons: [], recognized: P.GROUPS, ...o });
const vals = (n = 100) => P.GROUPS.map((_, i) => (i + 1) * n);

// ---------- A: UI Automation ----------
T('A1. UIA повністю дає таблицю → метод UIA, OCR не викликається', async () => {
  let ocrCalls = 0, st = {};
  const pg = await X.extractPage({ uia: async () => ({ words: uiaAll, scroll: { vPct: 100 } }), ocr: async () => { ocrCalls++; return []; } }, st);
  assert.strictEqual(pg.method, 'uia'); assert.strictEqual(ocrCalls, 0); assert.strictEqual(pg.rows.length, 20);
  const R = P.combine([pg]); expect(R, 'plan').forEach(([a, b]) => assert.strictEqual(a, b)); expect(R, 'sales').forEach(([a, b]) => assert.strictEqual(a, b));
  const a = X.assess(R, {}); assert.ok(a.complete, a.reasons.join()); assert.strictEqual(a.method, 'uia'); assert.strictEqual(a.obtained, 20); assert.strictEqual(R.ok, true);
});
T('A2. Контейнерні елементи рядка (Name = весь рядок) не ламають розбір', () => {
  const rows = fx.cells.filter(c => c.row === 3), x0 = Math.min(...rows.map(c => c.x0)), x1 = Math.max(...rows.map(c => c.x1));
  const cont = { t: rows.map(c => c.t).join(' '), c: 100, x0, y0: rows[0].y0, x1, y1: rows[0].y1 };
  const out = U.dropContainers([cont, ...rows.map(W)]); assert.strictEqual(out.length, rows.length);
});
T('A3. Розбір виводу PowerShell (UIA) → слова та прокрутка', () => {
  const out = 'E\tАнгіопротектори\t10\t20\t200\t40\tText\nE\t12 000,00\t300\t20\t400\t40\tText\nS\t37,5\t12,5\t1\n';
  const d = U.parseDump(out); assert.strictEqual(d.words.length, 2); assert.strictEqual(d.scroll.vPct, 37.5); assert.strictEqual(d.words[1].x0, 300);
});
T('A4. Вікно без таблиці в UIA → UIA непридатна, пояснення в notes', async () => {
  const pg = await X.extractPage({ uia: async () => ({ words: [{ t: 'Файл', c: 100, x0: 0, y0: 0, x1: 40, y1: 20 }] }), ocr: async () => ocr.recognize(png) }, {});
  assert.strictEqual(pg.uiaUsable, false); assert.strictEqual(pg.method, 'ocr'); assert.ok(pg.notes.some(n => n.includes('UIA')));
});

// ---------- B: резервне OCR (реальний Tesseract, офлайн) ----------
let ocrWordsCache; const realOcr = async () => ocrWordsCache || (ocrWordsCache = await ocr.recognize(png));
T('B1. UIA недоступна → локальне OCR читає всю таблицю', async () => {
  const pg = await X.extractPage({ uia: null, ocr: realOcr }, {});
  assert.strictEqual(pg.method, 'ocr'); const R = P.combine([pg]); let badP = [], badS = [];
  expect(R, 'plan').forEach(([a, b], i) => a !== b && badP.push(`${P.GROUPS[i]}: ${a}≠${b}`)); expect(R, 'sales').forEach(([a, b], i) => a !== b && badS.push(`${P.GROUPS[i]}: ${a}≠${b}`));
  console.log(`   OCR: груп знайдено ${R.stats.found}/20, помилок плану ${badP.length}, продажів ${badS.length}; Разом збіглося: ${R.ok}`); if (badP.length + badS.length) console.log('   ', badP.concat(badS).join(' | '));
  assert.strictEqual(R.stats.found, 20); assert.ok(badP.length + badS.length <= 2, 'забагато помилок OCR');
  assert.strictEqual(X.assess(R, {}).method, 'ocr');
});
T('B2. UIA кидає помилку → тихий перехід на OCR', async () => {
  const pg = await X.extractPage({ uia: async () => { throw new Error('COM помилка'); }, ocr: realOcr }, {}); assert.strictEqual(pg.method, 'ocr'); assert.ok(pg.rows.length >= 18);
});

// ---------- C: комбінований режим ----------
T('C1. UIA дала лише назви, числа — OCR → «Комбіноване розпізнавання»', async () => {
  const pg = await X.extractPage({ uia: async () => ({ words: uiaNames }), ocr: realOcr }, {});
  assert.strictEqual(pg.method, 'mixed'); assert.ok(pg.ocrUsed && pg.uiaUsable);
  const R = P.combine([pg]); assert.strictEqual(R.stats.found, 20); const a = X.assess(R, {}); assert.strictEqual(a.method, 'mixed');
  const bad = expect(R, 'plan').concat(expect(R, 'sales')).filter(([x, y]) => x !== y).length; console.log(`   змішаний режим: розбіжностей ${bad} з 40`); assert.ok(bad <= 2);
});
T('C2. UIA дала повні дані для частини рядків → числа решти добираються з OCR', async () => {
  const half = fx.cells.filter(c => !(c.row >= 10 && (c.kind === 'plan' || c.kind === 'sales'))).map(W);
  const pg = await X.extractPage({ uia: async () => ({ words: half }), ocr: realOcr }, {}); const R = P.combine([pg]);
  assert.strictEqual(R.stats.bySrc.uia + R.stats.bySrc.mixed + R.stats.bySrc.ocr, 20); assert.ok(R.stats.bySrc.uia >= 9 && R.stats.bySrc.mixed >= 9, JSON.stringify(R.stats.bySrc));
  for (let i = 0; i < 10; i++) { assert.strictEqual(R.groups[i].plan, fx.plan[i]); assert.strictEqual(R.groups[i].src, 'uia'); }
});
T('C3. Дублікати між UIA/OCR не подвоюють суму', async () => {
  const pg = await X.extractPage({ uia: async () => ({ words: uiaNames }), ocr: realOcr }, {}); const R = P.combine([pg, pg]);
  assert.strictEqual(R.stats.dup >= 20, true); assert.strictEqual(R.groups[0].plan, fx.plan[0]);
});
T('C4. Неповне читання → скан «неповний» з причиною', async () => {
  const only = fx.cells.filter(c => c.row === -1 || (c.row ?? 0) < 15 || c.kind.startsWith('h')).map(W);
  const pg = await X.extractPage({ uia: async () => ({ words: only }), ocr: async () => [] }, {}); const R = P.combine([pg]); const a = X.assess(R, {});
  assert.strictEqual(a.complete, false); assert.ok(a.reasons.length); assert.ok(R.mismatch);
  assert.ok(X.assess(P.combine([await X.extractPage({ uia: async () => ({ words: uiaAll }), ocr: async () => [] }, {})]), { limit: true }).reasons[0].includes('ліміту'));
});

// ---------- D, E: історія і відновлення ----------
T('D1. Кожна операція потрапляє в історію з усіма полями', async () => {
  const s = await mkDb(), mk = '2026-12';
  s.applyScan({ mk, mode: 'plan', col: 1, vals: vals(5000), scan: scanMeta() });
  s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(100), scan: scanMeta({ method: 'mixed' }) });
  s.logOp({ mk, kind: 'quick', method: 'ocr', rows: 20, grp: 18, errors: 2, status: 'З попередженнями', descr: 'x' });
  s.manualSave(mk, { ...s.month(mk).c, '1:14': { v: 777, s: 'm', l: 1, t: 1 } });
  s.clear(mk);
  const ops = s.ops({ mk }); assert.strictEqual(ops.length, 5); assert.deepStrictEqual(ops.map(o => o.kind).sort(), ['clear', 'manual', 'plan', 'quick', 'scan_full']);
  ops.forEach(o => { assert.ok(o.id.startsWith('OP-')); assert.ok(o.ts); assert.ok(o.mk && o.type && o.status); }); assert.strictEqual(new Set(ops.map(o => o.id)).size, 5);
  const sc = ops.find(o => o.kind === 'scan_full'); assert.strictEqual(sc.method, 'mixed'); assert.strictEqual(sc.rows, 20); assert.strictEqual(sc.grp, 20);
  const ch = s.changes({ mk }); assert.ok(ch.some(c => c.group === 'Ангіопротектори' && c.day === '13' && c.next === 100));
});
T('D2. Повторне сканування записує «було → стало» лише для змінених значень', async () => {
  const s = await mkDb(), mk = '2026-12'; s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(100), scan: scanMeta() });
  const v2 = vals(100); v2[0] = 6500; v2[1] = 2500; const r = s.applyScan({ mk, mode: 'sales', col: 14, vals: v2, scan: scanMeta() }); assert.strictEqual(r.upd, 2); assert.strictEqual(r.unchanged, 18);
  const o = s.op(r.id); assert.strictEqual(o.changes.length, 2); assert.deepStrictEqual([o.changes[0].prev, o.changes[0].next, o.changes[0].day], [100, 6500, '13']);
  assert.deepStrictEqual(o.detail.changed, ['Ангіопротектори', 'Антигістамінні']); assert.strictEqual(o.detail.unchanged.length, 18);
});
T('E1. Відновлення повертає попередні значення, історія не видаляється, саме відновлення записується', async () => {
  const s = await mkDb(), mk = '2026-12'; s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(100), scan: scanMeta() });
  const v2 = vals(100).map(x => x * 2), r = s.applyScan({ mk, mode: 'sales', col: 14, vals: v2, scan: scanMeta() });
  const pv = s.restorePreview(r.id); assert.strictEqual(pv.items.length, 20); assert.deepStrictEqual([pv.items[0].before, pv.items[0].after, pv.items[0].now, pv.items[0].restoreTo], [100, 200, 200, 100]);
  const rs = s.restore(r.id, false); assert.strictEqual(rs.upd, 20); const m = s.month(mk).c; assert.strictEqual(m['1:14'].v, 100); assert.strictEqual(m['20:14'].v, 2000);
  const ops = s.ops({ mk }); assert.strictEqual(ops.length, 3); assert.ok(ops.some(o => o.kind === 'restore')); assert.ok(s.op(r.id));
  // повторне відновлення тієї самої операції = немає чого змінювати; відновлення «відновлення» повертає значення назад
  assert.strictEqual(s.restorePreview(r.id).items.length, 0); s.restore(rs.id, false); assert.strictEqual(s.month(mk).c['1:14'].v, 200);
});
T('E2. Відновлення стосується лише вибраної операції та її місяця', async () => {
  const s = await mkDb(); s.applyScan({ mk: '2026-11', mode: 'sales', col: 5, vals: vals(7), scan: scanMeta() });
  const a = s.applyScan({ mk: '2026-12', mode: 'plan', col: 1, vals: vals(5000), scan: scanMeta() }); s.applyScan({ mk: '2026-12', mode: 'sales', col: 14, vals: vals(100), scan: scanMeta() });
  s.restore(a.id, false); assert.strictEqual(s.month('2026-12').c['1:1'], undefined); assert.strictEqual(s.month('2026-12').c['1:14'].v, 100); assert.strictEqual(s.month('2026-11').c['1:5'].v, 7);
});
T('E3. Відновлення очищеної таблиці', async () => {
  const s = await mkDb(), mk = '2026-12'; s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(100), scan: scanMeta() }); const c = s.clear(mk); assert.strictEqual(Object.keys(s.month(mk).c).length, 0);
  s.restore(c.id, false); assert.strictEqual(Object.keys(s.month(mk).c).length, 20);
});

// ---------- F: актуальність ----------
T('F. Усі чотири стани звіту', async () => {
  const s = await mkDb(), mk = '2026-12', now = Date.now(), o = { isCurrent: true, staleHours: 24, now };
  assert.strictEqual(s.status(mk, o).state, 2);                                                   // ще не було сканування
  s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(), scan: scanMeta(), ts: now - 3600e3 });
  let st = s.status(mk, o); assert.strictEqual(st.state, 1); assert.ok(st.lastScanTs);                // актуально
  assert.strictEqual(s.status(mk, { ...o, now: now + 25 * 3600e3 }).state, 2);                       // минув інтервал
  assert.strictEqual(s.status(mk, { ...o, now: now + 25 * 3600e3, staleHours: 48 }).state, 1);       // інтервал налаштовується
  s.manualSave(mk, { ...s.month(mk).c, '1:3': { v: 5, s: 'm', l: 1, t: 1 } }); assert.strictEqual(s.status(mk, o).state, 1); assert.strictEqual(s.status(mk, { ...o, now: now + 25 * 3600e3 }).state, 2); // ручна зміна не оновлює звіт
  s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(1), scan: scanMeta({ complete: false, reasons: ['Не знайдено макрогруп у 1С: 2'] }), ts: now + 10 });
  st = s.status(mk, o); assert.strictEqual(st.state, 3); assert.ok(st.reason.includes('макрогруп'));      // неповне
  s.logOp({ mk, kind: 'scan_full', status: 'Неповне', complete: false, reason: 'Сканування зупинено користувачем', ts: now + 20 }); assert.ok(s.status(mk, o).reason.includes('зупинено'));
  s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(2), scan: scanMeta(), ts: now + 30 }); assert.strictEqual(s.status(mk, o).state, 1); // повне сканування знімає «неповне»
  assert.strictEqual(s.status(mk, { ...o, pending: { mk, error: 'disk full' } }).state, 4);            // помилка збереження
  assert.strictEqual(s.status('2026-11', { ...o, isCurrent: false }).state, 2);
});
T('F2. Часткове сканування плану не робить звіт «актуальним»', async () => {
  const s = await mkDb(), mk = '2026-12'; s.applyScan({ mk, mode: 'plan', col: 1, vals: vals(), scan: scanMeta() }); assert.strictEqual(s.status(mk, { isCurrent: true }).state, 2);
});

// ---------- G: помилка збереження ----------
T('G. Збій запису на диск: успіху немає, база не змінена, повтор без повторного сканування працює', async () => {
  let broken = false; const d = tmp(), file = path.join(d, 'x.db');
  const wf = (f, b) => { if (broken) throw new Error('ENOSPC: на диску немає місця'); fs.writeFileSync(f, b); };
  const s = await DB.open({ file, backupDir: path.join(d, 'b'), writeFile: wf }), mk = '2026-12';
  s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(100), scan: scanMeta() }); broken = true;
  let err; try { s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(999), scan: scanMeta() }); } catch (e) { err = e; }
  assert.ok(err && err.save, 'має бути помилка збереження'); assert.ok(/Помилка збереження даних/.test(err.message));
  assert.strictEqual(s.month(mk).c['1:14'].v, 100, 'у пам’яті лишився попередній стан'); assert.strictEqual(s.ops({ mk }).length, 1, 'запису в історії про невдалу операцію немає');
  const s2 = await DB.open({ file, backupDir: path.join(d, 'b') }); assert.strictEqual(s2.month(mk).c['1:14'].v, 100); assert.strictEqual(s2.ops({ mk }).length, 1); // і на диску теж
  broken = false; const r = s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(999), scan: scanMeta() }); assert.strictEqual(r.month.c['1:14'].v, 999);   // повторне збереження тих самих даних
  const s3 = await DB.open({ file }); assert.strictEqual(s3.month(mk).c['1:14'].v, 999);
  // ручне збереження та очищення теж не вдають успіх
  broken = true; assert.throws(() => s.clear(mk), e => e.save); assert.strictEqual(s.month(mk).c['1:14'].v, 999);
});
T('G2. Пошкоджена база → відновлення з копії, а не втрата даних', async () => {
  const d = tmp(), file = path.join(d, 'x.db'); let s = await DB.open({ file }); s.applyScan({ mk: '2026-12', mode: 'sales', col: 2, vals: vals(3), scan: scanMeta() }); s.applyScan({ mk: '2026-12', mode: 'sales', col: 3, vals: vals(4), scan: scanMeta() });
  fs.writeFileSync(file, 'не sqlite'); s = await DB.open({ file }); assert.ok(s.corruptNote); assert.ok(s.month('2026-12').c['1:2']);
});

// ---------- H: ручні зміни та захист ----------
T('H1. Повторне сканування не затирає клітинки, змінені вручну', async () => {
  const s = await mkDb(), mk = '2026-12'; s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(100), scan: scanMeta() });
  const c = s.month(mk).c; c['1:14'] = { v: 4242, s: 'm', l: 1, t: 1 }; s.manualSave(mk, c);
  const r = s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(900), scan: scanMeta() }); assert.strictEqual(r.locked, 1); assert.strictEqual(s.month(mk).c['1:14'].v, 4242); assert.strictEqual(s.month(mk).c['2:14'].v, 1800);
  assert.deepStrictEqual(s.op(r.id).detail.locked.map(x => x.group), ['Ангіопротектори']);
});
T('H2. Відновлення не затирає захищені вручну клітинки без явної згоди', async () => {
  const s = await mkDb(), mk = '2026-12'; const a = s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(100), scan: scanMeta() }); const b = s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(200), scan: scanMeta() });
  const c = s.month(mk).c; c['1:14'] = { v: 4242, s: 'm', l: 1, t: 1 }; s.manualSave(mk, c);
  const pv = s.restorePreview(b.id); assert.strictEqual(pv.lockedCount, 1); const r1 = s.restore(b.id, false); assert.strictEqual(r1.skipped.length, 1); assert.strictEqual(s.month(mk).c['1:14'].v, 4242); assert.strictEqual(s.month(mk).c['2:14'].v, 200);
  const r2 = s.restore(b.id, true); assert.strictEqual(s.month(mk).c['1:14'].v, 100); assert.ok(r2.upd >= 1);
  // і саме ручне редагування можна відмінити
  const man = s.ops({ mk }).find(o => o.kind === 'manual'); s.restore(man.id, true); assert.ok(s.month(mk).c['1:14']);
});
T('H3. Резервна копія створюється перед масовими змінами', async () => {
  const s = await mkDb(), mk = '2026-12'; s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(100), scan: scanMeta() }); s.applyScan({ mk, mode: 'sales', col: 14, vals: vals(5), scan: scanMeta() });
  const bk = fs.readdirSync(path.join(s.dir, 'b')); assert.ok(bk.length >= 1, 'немає резервних копій');
});
T('H4. Імпорт старого table.json зберігає дані й історію', async () => {
  const d = tmp(), f = path.join(d, 'table.json'); fs.writeFileSync(f, JSON.stringify({ months: { '2026-11': { c: { '1:2': { v: 123, s: 'o', l: 0, t: 1 } }, upd: 5 } }, hist: [{ id: 9, ts: 9, type: 'Повне сканування продажів', y: 2026, m: 11, rows: 20, groups: 20, status: 'Успішно', errors: 0, upd: 1 }], view: { zoom: 110 } }));
  const s = await DB.open({ file: path.join(d, 'x.db') }); assert.ok(s.importLegacy(f)); assert.strictEqual(s.month('2026-11').c['1:2'].v, 123); assert.strictEqual(s.ops({ mk: '2026-11' }).length, 1); assert.strictEqual(s.getMeta('view').zoom, 110); assert.ok(!s.importLegacy(f));
});

(async () => {
  for (const [n, f] of tests) { try { await f(); pass++; console.log('PASS', n); } catch (e) { fail++; console.log('FAIL', n, '\n   ', e.stack.split('\n').slice(0, 4).join('\n    ')); } }
  await ocr.close(); console.log(`\nПідсумок: ${pass} успішно, ${fail} з помилками`); process.exit(fail ? 1 : 0);
})();
