// Распознавание таблицы 1С «План за симптомами» через Gemini + проверка точности (сверка с «Разом»)
const { nativeImage } = require('electron');
const MAXW = 2600;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const clean = s => String(s ?? '').replace(/[’'`ʼ"«»]/g, '').replace(/ё/gi, 'е').replace(/[іїІЇ]/g, m => m === m.toLowerCase() ? 'и' : 'И').replace(/[єЄ]/g, m => m === m.toLowerCase() ? 'е' : 'Е');
const norm = s => clean(s).toLowerCase().replace(/\s*[\/\\]\s*/g, '/').replace(/\s+/g, ' ').trim();
const num = v => typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[\s\u00a0]/g, '').replace(',', '.'));
const lev = (a, b) => { const d = Array.from({ length: a.length + 1 }, (_, i) => [i]); for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); return d[a.length][b.length]; };
const sim = (a, b) => 1 - lev(a, b) / Math.max(a.length, b.length, 1);
const PROMPT = (groups, hint) => `Ти — точний OCR-рушій. На зображеннях таблиця 1С «План за симптомами» (може бути кілька знімків однієї таблиці, що частково перекриваються).
Прочитай КОЖЕН рядок даних: назву зі стовпця «Макрогрупа / Симптом» (формат «Макрогрупа \\ Симптом») і число зі стовпця «Продано аптекою» ТОГО САМОГО рядка.
Правила:
1) Копіюй текст точно як на екрані, нічого не вигадуй і не виправляй.
2) Число бери лише зі стовпця «Продано аптекою», не з інших стовпців (План, Відсоток, Залишок тощо). Звіряй рядок і число по горизонталі, не зсувай рядки.
3) Рядок «Разом» НЕ включай у rows. Його значення зі стовпця «Продано аптекою» поверни в total (якщо не видно — null).
4) Якщо той самий рядок видно на кількох знімках — поверни його один раз.
5) Нічого не підсумовуй і не округлюй. Десятковий роздільник — крапка, без пробілів у числі.
6) Для орієнтиру, у звіті є макрогрупи: ${groups.join('; ')}. Не підганяй під них те, чого нема на екрані.${hint}
Поверни ТІЛЬКИ JSON: {"rows":[{"name":"Вітаміни \\\\ Вітаміни","v":2761.9}],"total":12345.6}`;
const SCHEMA = { type: 'OBJECT', properties: { rows: { type: 'ARRAY', items: { type: 'OBJECT', properties: { name: { type: 'STRING' }, v: { type: 'NUMBER', nullable: true } }, required: ['name', 'v'] } }, total: { type: 'NUMBER', nullable: true } }, required: ['rows'] };
const part = d => {
  const img = nativeImage.createFromDataURL(d); if (img.isEmpty()) throw new Error('Не удалось прочитать изображение (нужен PNG/JPG)');
  const im = img.getSize().width > MAXW ? img.resize({ width: MAXW, quality: 'best' }) : img;
  return { inlineData: { mimeType: 'image/jpeg', data: im.toJPEG(93).toString('base64') } };
};
const dead = new Map(); let cur = 0, good = ''; // ключи, у которых закончился лимит, временно пропускаются
async function call(parts, cfg, schema) {
  const keys = cfg.keys; let lastErr;
  for (let step = 0; step < keys.length; step++) {
    const idx = (cur + step) % keys.length, key = keys[idx];
    if ((dead.get(key) || 0) > Date.now()) continue;
    try {
      for (const m of [good || cfg.model, 'gemini-flash-lite-latest', 'gemini-flash-latest']) { // если модель недоступна — запасные
        try { const t = await callKey(parts, m, key, schema); cur = idx; good = m; return t; } catch (e) { if (!e.noModel) throw e; lastErr = e; }
      }
      throw lastErr;
    } catch (e) { lastErr = e; if (e.rotate) { dead.set(key, Date.now() + e.rotate); continue; } throw e; }
  }
  throw lastErr || new Error('Все ключи временно исчерпаны (лимит Gemini). Попробуйте через минуту или завтра');
}
async function callKey(parts, model, key, schema) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
  const body = JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0, ...(schema ? { responseSchema: SCHEMA } : {}) } });
  let last;
  for (let a = 0; a < 3; a++) {
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 70000);
    try {
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, signal: ac.signal });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.candidates && json.candidates[0]) {
        const txt = (json.candidates[0].content && json.candidates[0].content.parts || []).map(p => p.text || '').join('');
        if (txt) return txt;
        throw new Error('Пустой ответ модели' + (json.candidates[0].finishReason ? ' (' + json.candidates[0].finishReason + ')' : ''));
      }
      const msg = (json.error && json.error.message) || (json.promptFeedback && json.promptFeedback.blockReason) || ('HTTP ' + res.status);
      if (res.status === 404) throw Object.assign(new Error('Модель недоступна: ' + msg), { noModel: true });
      if (res.status === 429) throw Object.assign(new Error('Лимит ключа исчерпан: ' + msg), { rotate: 60000 });
      if ([400, 401, 403].includes(res.status) && /api key|permission|expired|invalid|denied/i.test(msg)) throw Object.assign(new Error('Ключ не подходит: ' + msg), { rotate: 3600000 });
      if (res.status === 400 && schema) return callKey(parts, model, key, false);
      if (![500, 503].includes(res.status)) throw new Error(msg);
      last = new Error(msg); await sleep(1500 * (a + 1));
    } catch (e) {
      if (e.rotate) throw e;
      if (e.name === 'AbortError') last = new Error('Превышено время ожидания ответа'); else if (/fetch failed/i.test(e.message)) last = new Error('Нет связи с интернетом / API'); else throw e;
      await sleep(1200);
    } finally { clearTimeout(t); }
  }
  throw Object.assign(last || new Error('Ошибка API'), { rotate: 20000 });
}
const parse = txt => {
  let d; const t = txt.replace(/```json|```/g, '').trim();
  try { d = JSON.parse(t); } catch { const m = t.match(/[\[{][\s\S]*[\]}]/); if (!m) throw new Error('Модель вернула не JSON'); d = JSON.parse(m[0]); }
  if (Array.isArray(d)) d = { rows: d.map(x => ({ name: x.name || x.m, v: x.v })) };
  if (!Array.isArray(d.rows)) d.rows = Object.entries(d).filter(([k]) => k !== 'total').map(([name, v]) => ({ name, v }));
  return d;
};
// строки -> уникальные (по полному названию), без «Разом»
const collect = d => {
  const seen = new Map(), warn = [];
  for (const it of d.rows) {
    const name = String(it.name || it.m || '').replace(/\s+/g, ' ').trim(), v = num(it.v), k = norm(name);
    if (!k || /^(разом|итого|всього|всего)($|[\s\/:])/.test(k) || !isFinite(v)) continue;
    if (seen.has(k)) { if (Math.abs(seen.get(k).v - v) > 0.005) warn.push(`«${name}» прочитано с разными числами (${seen.get(k).v} и ${v}) — взято первое`); continue; }
    seen.set(k, { name, v });
  }
  return { items: [...seen.values()], warn, total: num(d.total) };
};
module.exports = async function processImage(list, cfg) {
  const { groups } = cfg;
  if (!cfg.keys || !cfg.keys.length) throw new Error('Укажите ключ API в Настройках');
  if (!groups || !groups.length) throw new Error('Список групп отчёта пуст (Настройки)');
  const imgs = list.map(part), gn = groups.map(g => ({ g, k: norm(g) }));
  const run = async hint => collect(parse(await call([{ text: PROMPT(groups, hint) }, ...imgs], cfg, true)));
  const sum = c => Math.round(c.items.reduce((s, x) => s + x.v, 0) * 100) / 100;
  const diff = c => isFinite(c.total) ? Math.abs(sum(c) - c.total) : 0;
  let best = await run('');
  if (!best.items.length) throw new Error('В таблице не найдено строк — сделайте скриншот так, чтобы была видна таблица «План за симптомами»');
  if (diff(best) > 0.05) { // сверка с «Разом» не сошлась — одна перепроверка
    try { const again = await run(`\nУВАГА: попередня спроба дала суму рядків ${sum(best)}, а «Разом» = ${best.total}. Перевір уважно кожен рядок і стовпець «Продано аптекою», нічого не пропускай і не дублюй.`);
      if (again.items.length && diff(again) < diff(best)) best = again; } catch {}
  }
  const macro = name => { const bs = name.indexOf('\\'); if (bs >= 0) return name.slice(0, bs).trim(); const n = norm(name); const p = gn.filter(x => n === x.k || n.startsWith(x.k + '/') || n.startsWith(x.k + ' ')).sort((a, b) => b.k.length - a.k.length)[0]; return p ? p.g : name; };
  const sums = new Map();
  for (const it of best.items) { const m = macro(it.name), k = norm(m), c = sums.get(k) || { name: m, v: 0 }; c.v += it.v; sums.set(k, c); }
  const used = new Set(), rows = gn.map(({ g, k }) => {
    let s = sums.get(k);
    if (!s) { let bk = '', bs = 0; for (const [k2] of sums) if (!used.has(k2)) { const sc = sim(k, k2); if (sc > bs) { bs = sc; bk = k2; } } if (bs >= 0.86) s = sums.get(bk), used.add(bk); } else used.add(k);
    return [g, s ? Math.round(s.v * 100) / 100 : ''];
  });
  const extra = [...sums.entries()].filter(([k]) => !used.has(k)).map(([, s]) => `${s.name} (${Math.round(s.v * 100) / 100})`);
  const warn = [...best.warn];
  if (isFinite(best.total)) { if (diff(best) > 0.05) warn.push(`Сумма строк (${sum(best)}) не равна «Разом» (${best.total}): на снимках, возможно, не вся таблица или число прочитано неверно — проверьте список «Что прочитано»`); }
  else warn.push('Строка «Разом» не видна — сверить сумму нельзя');
  if (extra.length) warn.push('Нет в вашем отчёте: ' + extra.join(', '));
  return { rows, extra: [], warn, raw: best.items.map(x => [x.name, x.v]), ok: isFinite(best.total) && diff(best) <= 0.05 };
};
