// The splash screen, from the app's side: start it (a second copy of the app's exe running src/splash/run.js),
// pass it the startup steps, and close it once the main window is on screen, never sooner than MIN_MS after it
// appeared on screen, so a quick start doesn't just flash it.
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const MIN_MS = 2500;

function start({ version, at, appPath, isPackaged }) {
  if (process.env.AIPA_NO_SPLASH) return null;
  const args = [];
  if (!isPackaged && appPath) args.push(appPath);   // "electron ." while developing
  args.push('--aipa-splash', `--aipa-version=${String(version || '').replace(/[^0-9A-Za-z.\-]/g, '')}`);
  if (at && [at.x, at.y, at.width, at.height].every(Number.isFinite)) args.push(`--aipa-at=${[at.x, at.y, at.width, at.height].map(Math.round).join(',')}`);
  // a private folder (only this user can open it) for the messages to the splash
  let dir;
  try { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aipa-splash-')); } catch { return null; }
  const file = path.join(dir, 'status.json');
  let seq = 0, closed = false;
  const write = (m) => {   // whole-file replace, so the splash never reads half a message
    try { fs.writeFileSync(file + '.tmp', JSON.stringify({ ...m, seq: ++seq })); fs.renameSync(file + '.tmp', file); } catch {}
  };
  write({ label: 'Starting…', pct: 4 });
  args.push(`--aipa-status=${file}`, `--aipa-parent=${process.pid}`);
  let child;
  try { child = spawn(process.execPath, args, { stdio: 'ignore', windowsHide: false }); } catch { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} return null; }
  const t0 = Date.now();
  child.on('error', () => { closed = true; });
  child.on('exit', () => { closed = true; setTimeout(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch {} }, 100); });
  const send = (m) => { if (!closed) write(m); };
  return {
    status(label, pct) { send({ label: String(label || ''), pct: Number.isFinite(pct) ? pct : undefined }); },
    // resolves once it's time to show the main window: MIN_MS after the splash appeared on screen (or, if it
    // never appears, soon after starting it, so a broken splash can't hold the app back)
    ready() {
      return new Promise((r) => {
        const tick = () => {
          let shownAt = 0;
          try { shownAt = Number(fs.readFileSync(file + '.shown', 'utf8')) || 0; } catch {}
          if (shownAt) return setTimeout(r, Math.max(0, MIN_MS - (Date.now() - shownAt)));
          if (closed || Date.now() - t0 > 5000) return r();
          setTimeout(tick, 100);
        };
        tick();
      });
    },
    close() { if (closed) return; send({ close: true }); closed = true; },
  };
}

module.exports = { start, MIN_MS };
