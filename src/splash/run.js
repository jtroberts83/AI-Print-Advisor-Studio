// The splash screen's own process (started by src/splash/index.js as "<the app's exe> --aipa-splash").
// It runs apart from the app so it keeps drawing even while the app is busy starting (after an update, Windows can
// hold the app up for half a minute). It shows splash.html, reads { label, pct } / { close: true } from a status file
// the app writes, and quits when told to close or when the app goes away. No network, no files of its own.
'use strict';
const { app, BrowserWindow, screen } = require('electron');
const path = require('path');
const fs = require('fs');

const arg = (name) => { const a = process.argv.find(x => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : ''; };
const W = 720, H = 424;   // the card is 676 × 380; the rest is room for its shadow

// its own small data folder, so it never shares (or locks) the app's
app.setPath('userData', path.join(app.getPath('temp'), 'AI 3D Print Advisor Studio splash'));
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');

let win = null, closing = false, pending = [];
function quitSoon(ms) { setTimeout(() => app.exit(0), ms); }
function deliver(m) {
  if (!win || win.isDestroyed()) return;
  win.webContents.executeJavaScript(`window.splash && window.splash(${JSON.stringify(m)})`).catch(() => {});
}
function onMessage(m) {
  if (!m || typeof m !== 'object') return;
  if (m.close) {
    if (closing) return; closing = true;
    if (!win) return app.exit(0);
    deliver({ close: true }); quitSoon(420); return;
  }
  if (!win || win.webContents.isLoading()) pending.push(m); else deliver(m);
}

// the app writes its latest message to a small file (--aipa-status) and stays alive (--aipa-parent); a pipe on stdin
// doesn't work for a Windows GUI program, so the splash checks both a few times a second
const statusFile = arg('aipa-status'), parentPid = Number(arg('aipa-parent'));
let lastSeq = -1;
setInterval(() => {
  if (Number.isInteger(parentPid) && parentPid > 0) { try { process.kill(parentPid, 0); } catch { return onMessage({ close: true }); } }
  if (!statusFile) return;
  let m; try { m = JSON.parse(fs.readFileSync(statusFile, 'utf8')); } catch { return; }
  if (!m || m.seq === lastSeq) return;
  lastSeq = m.seq; onMessage(m);
}, 120);
setTimeout(() => app.exit(0), 180e3).unref();   // never outlive a stuck start

// centred where the main window will open (its saved place, if that's still on a screen)
function placement() {
  const r = arg('aipa-at').split(',').map(Number);
  let area = screen.getPrimaryDisplay().workArea;
  if (r.length === 4 && r.every(Number.isFinite)) {
    const d = screen.getDisplayMatching({ x: r[0], y: r[1], width: Math.max(1, r[2]), height: Math.max(1, r[3]) });
    if (d) area = d.workArea;
  }
  return { x: Math.round(area.x + (area.width - W) / 2), y: Math.round(area.y + (area.height - H) / 2) };
}

app.whenReady().then(() => {
  if (closing) return app.exit(0);
  win = new BrowserWindow({
    ...placement(), width: W, height: H, frame: false, transparent: true, resizable: false, movable: true, maximizable: false,
    minimizable: false, fullscreenable: false, hasShadow: false, show: false, title: 'AI 3D Print Advisor Studio',
    icon: path.join(__dirname, '..', '..', 'renderer', 'img', 'app-icon.png'), backgroundColor: '#00000000',
    webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false, spellcheck: false },
  });
  win.setMenu(null);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.once('ready-to-show', () => {
    if (closing) return;
    win.show();
    // tell the app when the splash is really on screen: its minimum time counts from here
    if (statusFile) { try { fs.writeFileSync(statusFile + '.shown', String(Date.now())); } catch {} }
  });
  win.webContents.once('did-finish-load', () => { for (const m of pending) deliver(m); pending = []; });
  win.loadFile(path.join(__dirname, 'splash.html'), { query: { v: arg('aipa-version') } });
  win.on('closed', () => app.exit(0));
});
app.on('window-all-closed', () => app.exit(0));
