const { contextBridge, ipcRenderer: r } = require('electron');
const i = (n) => (...a) => r.invoke(n, ...a);
contextBridge.exposeInMainWorld('api', { win: i('win'), getCfg: i('cfg:get'), setCfg: i('cfg:set'), capture: i('capture'),
  process: i('process'), history: i('history'), openFolder: i('openFolder'), exportAs: i('export'), shortcut: i('shortcut'), diag: i('diag'), windows: i('windows'), clip: i('clip'),
  scanStart: i('scan:start'), scanCancel: i('scan:cancel'), onScan: f => r.on('scan:progress', (_, o) => f(o)), tblLoad: i('tbl:load'), tblSave: i('tbl:save'), tblXlsx: i('tbl:xlsx'), groups: () => r.invoke('cfg:get').then(c => c.groups) });
