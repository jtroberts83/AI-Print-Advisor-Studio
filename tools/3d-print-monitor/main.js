// 3D Print Monitor: the Print Monitor of AI 3D Print Advisor Studio on its own (no AI, no API keys).
// Watches Klipper / Moonraker printers (Snapmaker U1 and others): what's printing, cameras, time left, timelapses,
// final photos, toolhead health and alerts (Windows, ntfy, email). Keeps watching from the tray.
//
// The monitor itself (src/monitor, renderer/) is the same code as in the full app. This file adds what the full app
// gave it: the window, the tray, settings (printers, cameras, alerts) kept in <userData>/config.json with passwords
// and keys encrypted by Windows (safeStorage), and the app:// address the window loads from.
const { app, BrowserWindow, ipcMain, protocol, safeStorage, shell, Menu, Tray, nativeImage, Notification, net } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const crypto = require('crypto');
const { MonitorHub } = require('./src/monitor/hub');
const { Notifier } = require('./src/monitor/notify');

const NAME = '3D Print Monitor';
app.setName(NAME);
// a separate data folder (for testing a copy next to the one you use)
if (process.env.PM3D_USER_DATA) app.setPath('userData', process.env.PM3D_USER_DATA);
app.setAppUserModelId('io.github.jtroberts83.3dprintmonitor');
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
if (!app.requestSingleInstanceLock()) { app.quit(); }

const HIDDEN = process.argv.includes('--hidden');   // started with Windows: just the tray
const ICON = path.join(__dirname, 'renderer', 'icon.png');
const DATA = () => app.getPath('userData');
const CONFIG = () => path.join(DATA(), 'config.json');
const LOG = () => path.join(DATA(), 'monitor.log');

// ---------------------------------------------------------------- log
function logLine(...a) {
  const line = `[${new Date().toISOString()}] ${a.map((x) => (x instanceof Error ? x.message : String(x))).join(' ')}\n`;
  try {
    const f = LOG();
    try { if (fs.statSync(f).size > 2e6) fs.renameSync(f, f + '.old'); } catch {}
    fs.appendFileSync(f, line);
  } catch {}
}

// ---------------------------------------------------------------- settings
// passwords, API keys and tokens: encrypted with Windows' own protection for this user (safeStorage)
function enc(s) {
  if (!s) return null;
  if (safeStorage.isEncryptionAvailable()) return 'enc:' + safeStorage.encryptString(String(s)).toString('base64');
  return 'b64:' + Buffer.from(String(s)).toString('base64');
}
function dec(v) {
  if (!v) return '';
  try {
    if (v.startsWith('enc:')) return safeStorage.decryptString(Buffer.from(v.slice(4), 'base64'));
    if (v.startsWith('b64:')) return Buffer.from(v.slice(4), 'base64').toString();
  } catch {}
  return '';
}
async function readConfig() { try { return JSON.parse(await fsp.readFile(CONFIG(), 'utf8')); } catch { return {}; } }
async function writeConfig(c) {
  await fsp.mkdir(DATA(), { recursive: true });
  const tmp = CONFIG() + '.tmp';
  await fsp.writeFile(tmp, JSON.stringify(c, null, 2));
  await fsp.rename(tmp, CONFIG());
}

const EVENTS = ['start', 'paused', 'error', 'cancelled', 'snapshot', 'complete', 'ready', 'toolhead'];
const DEFAULTS = {
  units: 'F', snapshot_progress: 99, safe_bed_c: 40, preview_minutes: 5, keepInTray: true, startWithWindows: false,
  notifications: {
    desktop: { enabled: true, events: { start: true, paused: true, error: true, cancelled: true, snapshot: false, complete: true, ready: true, toolhead: true } },
    ntfy: { enabled: false, server: 'https://ntfy.sh', topic: '', token: null, events: { start: false, paused: true, error: true, cancelled: true, snapshot: false, complete: true, ready: true, toolhead: true } },
    email: { enabled: false, host: '', port: 587, security: 'starttls', user: '', pass: null, from: '', to: '', milestones: [1, 25, 50, 75],
      events: { start: false, paused: false, error: true, cancelled: false, snapshot: false, complete: false, ready: true, toolhead: true } },
  },
};
function monitorConfigFrom(cfg) {
  const m = (cfg && cfg.monitor) || {}, d = DEFAULTS, n = m.notifications || {};
  const ch = (k) => ({ ...d.notifications[k], ...(n[k] || {}), events: { ...d.notifications[k].events, ...((n[k] || {}).events || {}) } });
  return { ...d, ...m, enabled: true, notifications: { desktop: ch('desktop'), ntfy: ch('ntfy'), email: ch('email') } };
}
let monitorCfg = monitorConfigFrom({});
function monitorLive() {
  const c = monitorCfg, n = c.notifications;
  return { ...c, notifications: { desktop: n.desktop, ntfy: { ...n.ntfy, token: dec(n.ntfy.token) }, email: { ...n.email, pass: dec(n.email.pass) } } };
}
// a printer's id: from its address, so photos and health history follow it when it's renamed
const printerKey = (url) => 'p' + crypto.createHash('sha1').update(String(url || '').trim().replace(/\/+$/, '').replace(/^https?:\/\//i, '').toLowerCase()).digest('hex').slice(0, 8);
const camDefaults = { mode: 'u1', intervalMs: 1000, keepalive: true, url: '' };
async function monitorPrinters() {
  const cfg = await readConfig();
  return (cfg.printers || []).filter((p) => p.url).map((p) => ({ id: printerKey(p.url), name: p.name, url: p.url, apiKey: dec(p.apiKey),
    enabled: p.monitor !== false, camera: { ...camDefaults, ...(p.camera || {}) } }));
}
function printerCamera(c, old) {
  if (!c || typeof c !== 'object') return old || undefined;
  const mode = ['u1', 'snapshot', 'mjpeg', 'off'].includes(c.mode) ? c.mode : 'u1';
  const url = typeof c.url === 'string' && /^https?:\/\/\S+$/i.test(c.url.trim()) ? c.url.trim().slice(0, 500) : '';
  const iv = Number.isFinite(+c.intervalMs) ? Math.min(10000, Math.max(250, +c.intervalMs)) : 1000;
  return { mode, url, intervalMs: iv, keepalive: c.keepalive !== false };
}

// ---------------------------------------------------------------- the printer's API key, read from the printer
// Moonraker hands its API key to trusted clients on the home network (GET /access/api_key, as the Snapmaker U1 does),
// so most people never have to type it. It stays in this process and is saved encrypted; the window never sees it.
const autoKeys = new Map();   // printer id -> key read by "Test connection", used when the printer is saved
function moonrakerBases(raw) {
  const s = String(raw || '').trim();
  if (!s) return [];
  if (/^https?:\/\//i.test(s)) { const u = new URL(s); return [u.origin, ...(u.port && u.port !== '7125' ? [] : [`${u.protocol}//${u.hostname}:7125`])].filter((v, i, a) => a.indexOf(v) === i); }
  const host = s.replace(/\/+$/, '');
  return /:\d+$/.test(host) ? [`http://${host}`] : [`http://${host}:7125`, `http://${host}`];
}
async function readApiKey(url) {
  for (const b of moonrakerBases(url)) {
    try {
      const r = await net.fetch(b + '/access/api_key', { signal: AbortSignal.timeout(4000) });
      if (!r.ok) continue;
      const k = (await r.json()).result;
      if (typeof k === 'string' && /^[A-Za-z0-9_-]{16,128}$/.test(k)) return k;
    } catch {}
  }
  return '';
}
// at start-up and after saving: printers without a key get theirs from the printer, if it gives it
async function fillMissingKeys() {
  const cfg = await readConfig();
  const missing = (cfg.printers || []).filter((p) => p.url && !p.apiKey && p.monitor !== false);
  if (!missing.length) return false;
  const got = (await Promise.all(missing.map(async (p) => [p.url, autoKeys.get(printerKey(p.url)) || await readApiKey(p.url)]))).filter(([, k]) => k);
  if (!got.length) return false;
  // settings may have been saved meanwhile: add the keys to what's saved now
  const now = await readConfig();
  let n = 0;
  for (const [url, k] of got) {
    const p = (now.printers || []).find((x) => x.url === url && !x.apiKey);
    if (p) { p.apiKey = enc(k); n++; autoKeys.delete(printerKey(url)); logLine(`${p.name}: API key read from the printer`); }
  }
  if (n) await writeConfig(now);
  return n > 0;
}

// ---------------------------------------------------------------- the monitor
let win = null, tray = null;
const Notes = new Notifier({
  getCfg: () => monitorLive().notifications, log: logLine,
  desktop: async (title, body, image) => {
    if (!Notification.isSupported()) throw new Error('Windows notifications aren’t available.');
    const icon = image ? nativeImage.createFromPath(image).resize({ width: 256 }) : nativeImage.createFromPath(ICON);
    const n = new Notification({ title, body, icon });
    n.on('click', () => openWindow());
    n.show();
  },
});
const Monitor = new MonitorHub({ dataDir: path.join(DATA(), 'monitor'), getPrinters: monitorPrinters, getSettings: () => monitorLive(), notifier: Notes, log: logLine });
const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };
Monitor.on('printer', (p) => { send('monitor', { type: 'printer', printer: p }); updateTray(); });
Monitor.on('notify', (item) => send('monitor', { type: 'notify', item }));
Monitor.on('state', () => { send('monitor', { type: 'state' }); updateTray(); });
let loginApplied = null;   // Windows' start-up entry is only touched when "Start with Windows" is on or changes
async function applyConfig({ keys = true } = {}) {
  monitorCfg = monitorConfigFrom(await readConfig());
  await Monitor.reload();
  // printers without a key: read it from them in the background (an offline printer mustn't hold up the window)
  if (keys) fillMissingKeys().then((got) => got && applyConfig({ keys: false })).catch((e) => logLine('API keys:', e));
  const want = !!monitorCfg.startWithWindows;
  if (app.isPackaged && want !== loginApplied && (want || loginApplied !== null)) {
    try { app.setLoginItemSettings({ openAtLogin: want, path: process.execPath, args: ['--hidden'] }); } catch (e) { logLine('start with Windows:', e); }
  }
  loginApplied = want;
  updateTray();
}

// ---------------------------------------------------------------- window
function readState() { try { return JSON.parse(fs.readFileSync(path.join(DATA(), 'window-state.json'), 'utf8')); } catch { return {}; } }
function writeState(s) { try { fs.writeFileSync(path.join(DATA(), 'window-state.json'), JSON.stringify(s)); } catch {} }
function savedBounds() {
  const { screen } = require('electron');
  const b = readState().bounds;
  if (b && screen.getAllDisplays().some((d) => { const a = d.workArea; return b.x < a.x + a.width && b.x + b.width > a.x && b.y < a.y + a.height && b.y + b.height > a.y; })) return b;
  return { width: (b && b.width) || 1440, height: (b && b.height) || 920 };
}
const ZOOM_STEPS = [0.67, 0.75, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2];
function setZoom(z) {
  const v = Math.min(2, Math.max(0.67, Math.round(z * 100) / 100));
  if (win && !win.isDestroyed()) win.webContents.setZoomFactor(v);
  const s = readState(); s.zoom = v; writeState(s);
}
function stepZoom(dir) {
  const now = (win && !win.isDestroyed()) ? win.webContents.getZoomFactor() : 1;
  const i = ZOOM_STEPS.findIndex((s) => s >= now - 0.001);
  const cur = i < 0 ? ZOOM_STEPS.length - 1 : i;
  setZoom(ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, Math.max(0, dir > 0 ? (ZOOM_STEPS[cur] > now + 0.001 ? cur : cur + 1) : cur - 1))]);
}
function openWindow(focusId) {
  if (win && !win.isDestroyed()) {
    if (win.isMinimized()) win.restore();
    win.show(); win.focus();
    if (focusId !== undefined) win.webContents.send('monitor-focus', focusId || '');
    return;
  }
  const st = readState();
  win = new BrowserWindow({
    ...savedBounds(), minWidth: 760, minHeight: 560, title: NAME, backgroundColor: '#0b1120', autoHideMenuBar: true, icon: ICON, show: false,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  win.setMenuBarVisibility(false);
  if (st.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.loadURL(`app://monitor/renderer/index.html${focusId ? `#/p/${encodeURIComponent(focusId)}` : ''}`);
  win.webContents.on('did-finish-load', () => { const z = Number(readState().zoom); if (z >= 0.5 && z <= 3) win.webContents.setZoomFactor(z); });
  win.webContents.on('zoom-changed', (_e, dir) => stepZoom(dir === 'in' ? 1 : -1));
  win.webContents.on('before-input-event', (e, inp) => {
    if (inp.type !== 'keyDown' || !(inp.control || inp.meta) || inp.alt) return;
    const k = inp.key, c = inp.code;
    if (k === '=' || k === '+' || c === 'NumpadAdd') { e.preventDefault(); stepZoom(1); }
    else if (k === '-' || c === 'NumpadSubtract') { e.preventDefault(); stepZoom(-1); }
    else if (k === '0' || c === 'Numpad0') { e.preventDefault(); setZoom(1); }
    else if (k.toLowerCase() === 'r') { e.preventDefault(); win.webContents.reload(); }
  });
  // links to websites open in the browser; the window never navigates away
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://monitor/')) { e.preventDefault(); if (/^https?:/i.test(url)) shell.openExternal(url); } });
  const save = () => { if (!win || win.isDestroyed()) return; const s = readState(); s.maximized = win.isMaximized(); if (!win.isMaximized() && !win.isMinimized()) s.bounds = win.getBounds(); writeState(s); };
  let t = null; const later = () => { clearTimeout(t); t = setTimeout(save, 400); };
  win.on('move', later); win.on('resize', later); win.on('maximize', save); win.on('unmaximize', save);
  let told = false;
  win.on('close', (e) => {
    save();
    if (app.isQuitting || !monitorCfg.keepInTray || !Monitor.watches.size) return;
    // keep watching from the tray: alerts and the final photo need the app running
    e.preventDefault();
    win.hide();
    if (!told && !readState().trayTold) {
      told = true; const s = readState(); s.trayTold = true; writeState(s);
      Notes.desktop('Still watching your printers', `${NAME} keeps running in the tray (by the clock) for alerts and the final photo. Right-click it to quit; change this in Settings.`).catch(() => {});
    }
  });
  win.on('closed', () => { win = null; });
}

// ---------------------------------------------------------------- tray
let trayTimer = null;
function ensureTray() {
  if (tray) return;
  tray = new Tray(nativeImage.createFromPath(ICON).resize({ width: 16, height: 16 }));
  tray.setToolTip(NAME);
  tray.on('click', () => openWindow());
  updateTray();
}
function updateTray() {
  if (!tray || trayTimer) return;
  trayTimer = setTimeout(() => {
    trayTimer = null;
    if (!tray) return;
    const ps = Monitor.state().printers;
    const line = (p) => {
      const pct = Math.round((p.progress || 0) * 100);
      const left = p.time && p.time.left != null ? ` · ${Math.floor(p.time.left / 3600)}:${String(Math.round((p.time.left % 3600) / 60)).padStart(2, '0')} left` : '';
      const st = { printing: `printing ${pct}%${left}`, preparing: 'heating up', paused: `paused at ${pct}%`, cooling: 'done, bed cooling', ready: 'done, ready to remove', waiting: 'idle', idle: 'idle', error: 'error', cancelled: 'cancelled', offline: 'offline' }[p.stage] || p.stage;
      return `${p.name}: ${st}`;
    };
    const s = Monitor.summary();
    tray.setToolTip([NAME, ...ps.slice(0, 5).map(line)].join('\n').slice(0, 127));
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: `Open ${NAME}`, click: () => openWindow() },
      { type: 'separator' },
      ...(ps.length ? ps.map((p) => ({ label: line(p), click: () => openWindow(p.id) })) : [{ label: 'No printers yet: add them in Settings', click: () => openWindow('settings') }]),
      ...(s.nextDone ? [{ label: `Next done: ${new Date(s.nextDone * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`, enabled: false }] : []),
      { type: 'separator' },
      { label: 'Settings', click: () => openWindow('settings') },
      { label: 'Quit (stops watching printers)', click: () => { app.isQuitting = true; app.quit(); } },
    ]));
  }, 1000);
}

// ---------------------------------------------------------------- settings: what the window asks for
ipcMain.handle('pm-settings', async () => {
  const cfg = await readConfig();
  const c = monitorCfg, n = c.notifications;
  return {
    printers: (cfg.printers || []).map((p) => ({ name: p.name, url: p.url, hasKey: !!p.apiKey, monitor: p.monitor !== false, camera: { ...camDefaults, ...(p.camera || {}) } })),
    monitor: { ...c, notifications: { desktop: n.desktop, ntfy: { ...n.ntfy, token: undefined, tokenSet: !!n.ntfy.token }, email: { ...n.email, pass: undefined, passSet: !!n.email.pass } } },
    canStartWithWindows: app.isPackaged, version: app.getVersion(), dataDir: DATA(),
  };
});
ipcMain.handle('pm-save', async (_e, patch) => {
  const p = patch && typeof patch === 'object' ? patch : {};
  const cfg = await readConfig();
  if (Array.isArray(p.printers)) {
    const old = cfg.printers || [];
    const seen = new Set();
    cfg.printers = p.printers.filter((x) => x && typeof x.url === 'string' && x.url.trim()).slice(0, 40).map((x, i) => {
      const url = x.url.trim().slice(0, 300), was = old.find((o) => o.url === url) || {};
      return {
        name: (typeof x.name === 'string' && x.name.trim() ? x.name.trim() : `Printer ${i + 1}`).slice(0, 60), url,
        apiKey: typeof x.apiKey === 'string' && x.apiKey.trim() ? enc(x.apiKey.trim()) : x.clearKey ? null : was.apiKey || null,
        monitor: typeof x.monitor === 'boolean' ? x.monitor : was.monitor !== false,
        camera: printerCamera(x.camera, was.camera),
      };
    }).filter((x) => { const k = printerKey(x.url); if (seen.has(k)) return false; seen.add(k); return true; });
  }
  const m = p.monitor;
  if (m && typeof m === 'object') {
    const cur = monitorConfigFrom(cfg);
    const c = { ...cur, notifications: { desktop: { ...cur.notifications.desktop }, ntfy: { ...cur.notifications.ntfy }, email: { ...cur.notifications.email } } };
    for (const k of ['keepInTray', 'startWithWindows']) if (typeof m[k] === 'boolean') c[k] = m[k];
    if (m.units === 'F' || m.units === 'C') c.units = m.units;
    const numIn = (v, lo, hi) => (Number.isFinite(+v) && +v >= lo && +v <= hi ? +v : null);
    if (numIn(m.snapshot_progress, 50, 100) != null) c.snapshot_progress = +m.snapshot_progress;
    if (numIn(m.safe_bed_c, 20, 80) != null) c.safe_bed_c = +m.safe_bed_c;
    if (numIn(m.preview_minutes, 1, 60) != null) c.preview_minutes = +m.preview_minutes;
    const pn = m.notifications || {};
    for (const ch of ['desktop', 'ntfy', 'email']) {
      const src = pn[ch]; if (!src || typeof src !== 'object') continue;
      const dst = c.notifications[ch];
      if (typeof src.enabled === 'boolean') dst.enabled = src.enabled;
      if (src.events && typeof src.events === 'object') for (const ev of EVENTS) if (typeof src.events[ev] === 'boolean') dst.events = { ...dst.events, [ev]: src.events[ev] };
    }
    const nt = pn.ntfy || {}, em = pn.email || {};
    if (typeof nt.server === 'string' && (!nt.server.trim() || /^https?:\/\/[^\s]+$/i.test(nt.server.trim()))) c.notifications.ntfy.server = nt.server.trim() || 'https://ntfy.sh';
    if (typeof nt.topic === 'string') c.notifications.ntfy.topic = nt.topic.trim().replace(/[^A-Za-z0-9_-]/g, '').slice(0, 64);
    if (typeof nt.token === 'string') c.notifications.ntfy.token = nt.token.trim() ? enc(nt.token.trim()) : null;
    for (const k of ['host', 'user', 'from', 'to']) if (typeof em[k] === 'string') c.notifications.email[k] = em[k].trim().slice(0, 300);
    if (numIn(em.port, 1, 65535) != null) c.notifications.email.port = +em.port;
    if (['tls', 'starttls', 'none'].includes(em.security)) c.notifications.email.security = em.security;
    if (typeof em.pass === 'string') c.notifications.email.pass = em.pass ? enc(em.pass) : null;
    if (Array.isArray(em.milestones)) c.notifications.email.milestones = em.milestones.map(Number).filter((v) => Number.isInteger(v) && v >= 1 && v <= 99).slice(0, 10);
    delete c.enabled;
    cfg.monitor = c;
  }
  await writeConfig(cfg);
  await applyConfig();
  return true;
});
ipcMain.handle('pm-test-alert', async () => Notes.send({ event: 'test', printer: '', title: `Test from ${NAME}`, message: 'Your alerts work.', force: true }));
ipcMain.handle('pm-keepalive', async (_e, url) => {
  const w = Monitor.watches.get(printerKey(url));
  if (!w) return { ok: false, status: 'Save the printer first.' };
  const ok = await w.camera.sendKeepalive();
  return { ok, status: w.camera.keepaliveStatus };
});
// Test a printer's address (and API key) and suggest its camera: a Snapmaker U1 uses its own camera; another Klipper
// printer uses the first camera in Moonraker's list (Mainsail / Fluidd set these up).
ipcMain.handle('pm-test-printer', async (_e, { url, apiKey, savedKeyFor } = {}) => {
  let key = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (!key && typeof savedKeyFor === 'string') { const cfg = await readConfig(); key = dec(((cfg.printers || []).find((p) => p.url === savedKeyFor) || {}).apiKey); }
  const raw = String(url || '').trim();
  if (!raw) return { ok: false, error: 'Type the printer’s address first.' };
  const hasScheme = /^https?:\/\//i.test(raw), host = raw.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  if (!/^[A-Za-z0-9.\-:[\]]+$/.test(host)) return { ok: false, error: 'That doesn’t look like an address (e.g. 192.168.1.50 or printer.local).' };
  // Moonraker answers on :7125 directly, or behind the web interface on port 80
  const bases = hasScheme ? [raw.replace(/\/+$/, '')] : /:\d+$/.test(host) ? [`http://${host}`] : [`http://${host}:7125`, `http://${host}`];
  const get = async (b, p) => {
    const r = await net.fetch(b + p, { headers: key ? { 'X-Api-Key': key } : {}, signal: AbortSignal.timeout(6000) });
    if (r.status === 401 || r.status === 403) throw Object.assign(new Error('The printer wants an API key (Moonraker → API key, or the printer’s app).'), { auth: true });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()).result;
  };
  let base = null, info = null, lastErr = null;
  for (const b of bases) { try { info = await get(b, '/server/info'); base = b; break; } catch (e) { lastErr = e; if (e.auth) break; } }
  if (!info) return { ok: false, error: lastErr && lastErr.auth ? lastErr.message : `No Moonraker printer answered at ${raw} (${lastErr ? (lastErr.name === 'TimeoutError' ? 'no answer' : lastErr.message) : 'no answer'}). Check the address, and that the printer runs Klipper with Moonraker.` };
  // the API key: typed, already saved, or read from the printer
  let keyStatus = apiKey && String(apiKey).trim() ? 'typed' : key ? 'saved' : '';
  if (!key) {
    const k = await readApiKey(base);
    if (k) { key = k; autoKeys.set(printerKey(raw), k); keyStatus = 'auto'; } else keyStatus = 'missing';
  }
  const objs = await get(base, '/printer/objects/list').then((r) => r.objects || []).catch(() => []);
  const pinfo = await get(base, '/printer/info').catch(() => ({}));
  const u1 = objs.includes('print_task_config');
  const cams = await get(base, '/server/webcams/list').then((r) => (r.webcams || []).filter((w) => w.enabled !== false)).catch(() => []);
  const u = new URL(base), web = u.port && u.port !== '7125' ? u.origin : `${u.protocol}//${u.hostname}`;
  const abs = (s) => (/^https?:\/\//i.test(s || '') ? s : s ? `${web}${s.startsWith('/') ? '' : '/'}${s}` : '');
  let camera = { mode: 'off', url: '' };
  if (u1) camera = { mode: 'u1', url: '' };
  else if (cams[0] && cams[0].snapshot_url) camera = { mode: 'snapshot', url: abs(cams[0].snapshot_url) };
  else if (cams[0] && /mjpeg/i.test(cams[0].service || '') && cams[0].stream_url) camera = { mode: 'mjpeg', url: abs(cams[0].stream_url) };
  return { ok: true, kind: u1 ? 'Snapmaker U1' : 'Klipper printer', hostname: pinfo.hostname || '', klippy: info.klippy_state || '',
    moonraker: info.moonraker_version || '', cameras: cams.map((w) => w.name).slice(0, 6), camera, keyStatus, u1 };
});
ipcMain.handle('pm-open-data', () => shell.openPath(DATA()));

// ---------------------------------------------------------------- start
app.on('second-instance', () => openWindow());
app.on('window-all-closed', () => { if (!tray || !monitorCfg.keepInTray || !Monitor.watches.size) app.quit(); });
app.on('before-quit', () => { app.isQuitting = true; });
app.whenReady().then(async () => {
  Menu.setApplicationMenu(null);
  protocol.handle('app', async (req) => {
    const u = new URL(req.url);
    if (u.host !== 'monitor') return new Response('Not found', { status: 404 });
    if (u.pathname.startsWith('/api/monitor/')) return Monitor.handle(req);
    const root = path.join(__dirname, 'renderer');
    const file = path.normalize(path.join(__dirname, decodeURIComponent(u.pathname)));
    if (!file.startsWith(root + path.sep)) return new Response('Not found', { status: 404 });
    const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml' };
    try { return new Response(await fsp.readFile(file), { headers: { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' } }); }
    catch { return new Response('Not found', { status: 404 }); }
  });
  ensureTray();
  await applyConfig().catch((e) => logLine('start:', e));
  logLine(`started ${NAME} ${app.getVersion()}`);
  const cfg = await readConfig();
  if (!HIDDEN) openWindow((cfg.printers || []).length ? undefined : 'settings');
});
app.on('will-quit', () => { Monitor.stop(); if (tray) tray.destroy(); });
