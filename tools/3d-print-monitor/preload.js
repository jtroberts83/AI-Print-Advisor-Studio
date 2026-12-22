// What the window may ask of the app: live printer updates, and its settings. Exposed as `advisor`, the name the
// monitor page (shared with AI 3D Print Advisor Studio) looks for.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('advisor', {
  onMonitor: (cb) => { const h = (_e, m) => cb(m); ipcRenderer.on('monitor', h); return () => ipcRenderer.removeListener('monitor', h); },
  onMonitorFocus: (cb) => { const h = (_e, id) => cb(id); ipcRenderer.on('monitor-focus', h); return () => ipcRenderer.removeListener('monitor-focus', h); },
  settings: () => ipcRenderer.invoke('pm-settings'),
  saveSettings: (patch) => ipcRenderer.invoke('pm-save', patch),
  testAlert: () => ipcRenderer.invoke('pm-test-alert'),
  keepalive: (url) => ipcRenderer.invoke('pm-keepalive', url),
  testPrinter: (o) => ipcRenderer.invoke('pm-test-printer', o),
  openDataFolder: () => ipcRenderer.invoke('pm-open-data'),
  standalone: true,
});
