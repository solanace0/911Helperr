const { app, BrowserWindow, ipcMain, desktopCapturer, shell } = require('electron');
const path = require('path'), fs = require('fs');
const processImage = require('./process');
const U = p => path.join(app.getPath('userData'), p);
const def = { theme: 'dark', auto: false, interval: 30, manual: false, format: 'png', windowName: 'Discord', asked: false };
const cfg = () => { try { return { ...def, ...JSON.parse(fs.readFileSync(U('config.json'))) }; } catch { return { ...def }; } };
const dir = n => { const p = U(n); fs.mkdirSync(p, { recursive: true }); return p; };
let win;
if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.whenReady().then(() => {
  win = new BrowserWindow({ width: 1280, height: 800, minWidth: 980, minHeight: 640, show: false, frame: false,
    backgroundColor: cfg().theme === 'light' ? '#dfe5ff' : '#0a0e2c', icon: path.join(__dirname, '../assets/icon.ico'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false, spellcheck: false, devTools: false } });
  win.setMenu(null);
  win.loadFile(path.join(__dirname, 'index.html'));
  win.once('ready-to-show', () => win.show());
});
app.on('window-all-closed', () => app.quit());
const h = (n, f) => ipcMain.handle(n, (_, ...a) => f(...a));
h('win', a => { if (a === 'min') win.minimize(); else if (a === 'max') win.isMaximized() ? win.unmaximize() : win.maximize(); else win.close(); });
h('cfg:get', () => cfg());
h('cfg:set', c => { fs.writeFileSync(U('config.json'), JSON.stringify({ ...cfg(), ...c })); return cfg(); });
const { execFile } = require('child_process');
const PS = (script, T) => new Promise(r => execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '[Console]::OutputEncoding=[Text.Encoding]::UTF8;' + script],
  { env: { ...process.env, T }, encoding: 'utf8', windowsHide: true, timeout: 15000 }, (e, o) => r(e ? '' : String(o).replace(/^\ufeff/, '').trim())));
const WIN32 = `Add-Type 'using System;using System.Runtime.InteropServices;public class W{[DllImport("user32.dll")]public static extern bool ShowWindow(IntPtr h,int c);[DllImport("user32.dll")]public static extern bool IsIconic(IntPtr h);}';`;
const grab = async name => {
  const src = await desktopCapturer.getSources({ types: ['window', 'screen'], thumbnailSize: { width: 1920, height: 1080 } });
  const q = String(name).toLowerCase(), win = src.filter(s => s.id.startsWith('window'));
  const w = win.find(s => s.name === name) || win.find(s => s.name.toLowerCase().includes(q));
  return { w: w && !w.thumbnail.isEmpty() ? w : null, scr: src.find(s => s.id.startsWith('screen')) };
};
h('capture', async name => {
  let { w, scr } = await grab(name), restored = '';
  if (!w && process.platform === 'win32') {
    restored = await PS(WIN32 + `$p=Get-Process|Where-Object{$_.MainWindowHandle -ne 0 -and $_.MainWindowTitle.Contains($env:T)}|Select-Object -First 1; if($p -and [W]::IsIconic($p.MainWindowHandle)){[W]::ShowWindow($p.MainWindowHandle,9)|Out-Null; $p.MainWindowHandle.ToInt64()}`, name);
    if (!/^\d+$/.test(restored)) restored = '';
    if (restored) { await new Promise(r => setTimeout(r, 900)); ({ w, scr } = await grab(name)); }
  }
  const s = w || scr;
  if (restored) PS(WIN32 + `[W]::ShowWindow([IntPtr]${restored},6)|Out-Null`, '');
  return { found: !!w, title: s ? s.name : '', dataURL: s ? s.thumbnail.toDataURL() : null };
});
h('process', async dataURL => {
  const c = cfg(), img = require('electron').nativeImage.createFromDataURL(dataURL);
  const buf = c.format === 'jpg' ? img.toJPEG(92) : img.toPNG();
  fs.writeFileSync(path.join(dir('shots'), `shot-${Date.now()}.${c.format}`), buf);
  return processImage(dataURL);
});
h('history', () => fs.readdirSync(dir('shots')).sort().reverse().slice(0, 50).map(f => ({ name: f, path: path.join(dir('shots'), f) })));
h('openFolder', () => shell.openPath(dir('shots')));
h('export', async (kind, rows) => {
  const t = Date.now(), d = dir('exports');
  let f;
  if (kind === 'excel') { f = path.join(d, `result-${t}.csv`); fs.writeFileSync(f, '\ufeff' + rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\r\n')); }
  else { f = path.join(d, `result-${t}.pdf`); fs.writeFileSync(f, await win.webContents.printToPDF({ printBackground: true })); }
  shell.showItemInFolder(f); return f;
});
h('shortcut', () => {
  const lnk = path.join(app.getPath('desktop'), '911Helper.lnk');
  const ok = shell.writeShortcutLink(lnk, 'create', { target: process.env.PORTABLE_EXECUTABLE_FILE || process.execPath, args: app.isPackaged ? '' : `"${app.getAppPath()}"`,
    cwd: app.isPackaged ? path.dirname(process.execPath) : app.getAppPath(), icon: path.join(__dirname, '../assets/icon.ico'), description: '911Helper' });
  return ok && fs.existsSync(lnk);
});
h('diag', () => ({ version: app.getVersion(), electron: process.versions.electron, platform: process.platform, data: app.getPath('userData') }));
h('windows', async () => {
  const s = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 0, height: 0 }, fetchWindowIcons: false });
  let n = s.map(x => x.name);
  if (process.platform === 'win32') n = n.concat((await PS(`Get-Process|Where-Object{$_.MainWindowHandle -ne 0 -and $_.MainWindowTitle}|ForEach-Object{$_.MainWindowTitle}`, '')).split(/\r?\n/));
  return [...new Set(n.map(x => x.trim()).filter(x => x && x !== '911Helper'))].sort((a, b) => a.localeCompare(b));
});
