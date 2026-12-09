const $ = s => document.querySelector(s), PAGES = ['home', 'history', 'settings', 'diag'];
let cfg, rows = [], timer, busy = false, tt;
const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 2400); };
const log = t => { $('#last').textContent = `Последнее действие: ${t} (${new Date().toLocaleTimeString('ru-RU')})`; const c = $('#lastc'); c.classList.remove('flash'); void c.offsetWidth; c.classList.add('flash'); toast(t); };
document.querySelectorAll('[data-w]').forEach(b => b.onclick = () => api.win(b.dataset.w));
function go(p) {
  document.querySelectorAll('.page').forEach(e => e.classList.toggle('on', e.id === p));
  document.querySelectorAll('nav button').forEach(b => b.classList.toggle('on', b.dataset.p === p));
  $('#nav').style.setProperty('--n', PAGES.indexOf(p));
  if (p === 'history') api.history().then(l => $('#hl').innerHTML = l.map((f, i) => `<div style="animation-delay:${i * 30}ms">${f.name}</div>`).join('') || 'Пока пусто');
  if (p === 'diag') api.diag().then(d => $('#dg').textContent = JSON.stringify(d, null, 2));
}
document.querySelectorAll('[data-p]').forEach(b => b.onclick = () => go(b.dataset.p));
async function show(dataURL) {
  const r = await api.process(dataURL); rows = r.rows; $('#res').hidden = false; $('#prev').src = dataURL;
  $('#tbl').innerHTML = rows.map((r, i) => `<tr style="animation-delay:${i * 50}ms">${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join(''); log('данные получены');
}
async function shot() {
  if (busy) return; busy = true;
  try { const r = await api.capture(cfg.windowName); if (!r.dataURL) return log('не удалось сделать снимок');
    $('#found').textContent = r.found ? 'Окно найдено' : 'Окно не найдено — снят экран'; await show(r.dataURL); }
  catch (e) { log('ошибка снимка'); } finally { busy = false; }
}
function fileToShow(f) { if (!f || !f.type.startsWith('image/')) return toast('Нужна картинка'); const fr = new FileReader(); fr.onload = () => show(fr.result); fr.readAsDataURL(f); }
let wins = [];
const esc = t => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
function syncSel() {
  const s = $('#srcSel'); if (!s) return; const names = [...wins]; if (!names.includes(cfg.windowName)) names.unshift(cfg.windowName);
  s.innerHTML = names.map(n => `<option value="${esc(n)}">${esc(n)}${wins.includes(n) ? '' : ' (не запущено)'}</option>`).join(''); s.value = cfg.windowName;
  $('#found').textContent = wins.includes(cfg.windowName) ? 'Окно найдено' : 'Запустите приложение и нажмите ↻';
}
async function loadWins(manual) {
  if (manual === true) { const b = $('#rf'); b.classList.remove('spin'); void b.offsetWidth; b.classList.add('spin'); }
  let n = []; try { n = await api.windows(); } catch (e) {}
  const changed = JSON.stringify(n) !== JSON.stringify(wins); wins = n;
  if (manual === true || (changed && document.activeElement !== $('#srcSel'))) syncSel();
}
function renderCap() {
  if (cfg.manual) {
    $('#cap').innerHTML = '<div class="drop" id="dz"><svg class="i"><use href="#up"/></svg>Перетащите скриншот сюда<small>или нажмите, или Ctrl+V</small></div><input type="file" id="fi" accept="image/*" hidden>';
    const dz = $('#dz'); dz.onclick = () => $('#fi').click(); $('#fi').onchange = e => fileToShow(e.target.files[0]);
    dz.ondragover = e => { e.preventDefault(); dz.classList.add('over'); }; dz.ondragleave = () => dz.classList.remove('over');
    dz.ondrop = e => { e.preventDefault(); dz.classList.remove('over'); fileToShow(e.dataTransfer.files[0]); };
  } else { $('#cap').innerHTML = '<button class="snap" id="sb"><svg class="i"><use href="#cam"/></svg>Сделать скриншот<small>Получить и обработать данные</small></button>'; $('#sb').onclick = shot; }
  clearInterval(timer); if (cfg.auto && !cfg.manual) timer = setInterval(shot, Math.max(5, cfg.interval) * 1000);
}
document.addEventListener('paste', e => { if (cfg.manual) fileToShow([...e.clipboardData.files][0]); });
document.addEventListener('dragover', e => e.preventDefault()); document.addEventListener('drop', e => e.preventDefault());
function apply() { document.documentElement.dataset.theme = cfg.theme; renderCap(); syncSel(); }
async function save(c) { cfg = await api.setCfg(c); apply(); }
(async () => {
  cfg = await api.getCfg(); apply(); go('home'); loadWins();
  $('#rf').onclick = () => loadWins(true); window.addEventListener('focus', () => loadWins()); setInterval(() => loadWins(), 6000);
  $('#srcSel').onchange = async e => { await save({ windowName: e.target.value }); $('#wname').value = cfg.windowName; };
  api.diag().then(d => $('#ver').textContent = 'v' + d.version);
  $('#theme').value = cfg.theme; $('#auto').checked = cfg.auto; $('#interval').value = cfg.interval; $('#manual').checked = cfg.manual; $('#format').value = cfg.format; $('#wname').value = cfg.windowName;
  $('#theme').onchange = e => save({ theme: e.target.value }); $('#auto').onchange = e => save({ auto: e.target.checked });
  $('#interval').onchange = e => save({ interval: Math.min(3600, Math.max(5, +e.target.value || 30)) }); $('#manual').onchange = e => save({ manual: e.target.checked });
  $('#format').onchange = e => save({ format: e.target.value }); $('#wname').onchange = e => save({ windowName: e.target.value.trim() || 'Discord' });
  const add = async () => { const ok = await api.shortcut(); log(ok ? 'ярлык добавлен на рабочий стол' : 'не удалось создать ярлык'); return ok; };
  $('#sc').onclick = add;
  if (!cfg.asked) { $('#ask').hidden = false;
    $('#yes').onclick = async () => { $('#ask').hidden = true; save({ asked: true }); await add(); };
    $('#no').onclick = () => { $('#ask').hidden = true; save({ asked: true }); }; }
  $('#xl').onclick = async () => { if (rows.length) { await api.exportAs('excel', rows); log('экспорт Excel готов'); } else toast('Сначала получите данные'); };
  $('#pf').onclick = async () => { if (rows.length) { await api.exportAs('pdf', rows); log('экспорт PDF готов'); } else toast('Сначала получите данные'); };
  $('#of').onclick = () => api.openFolder();
})();
