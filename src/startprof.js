// Startup profiler: while the app starts, V8's sampling profiler notes what the main thread is running. If starting
// took long (the window waits for it), the log gets the functions the time went to, and the whole profile is saved
// next to the log (logs/startup-profile.cpuprofile, opens in Chrome DevTools > Performance) for a closer look.
// A quick start just throws the samples away. Nothing leaves the computer.
const fs = require('fs');
const path = require('path');

let session = null, t0 = 0;

function begin() {
  if (process.env.AIPA_NO_STARTPROF) return;
  try {
    const { Session } = require('inspector');
    session = new Session();
    session.connect();
    session.post('Profiler.enable');
    session.post('Profiler.setSamplingInterval', { interval: 2000 });   // µs: 500 samples a second
    session.post('Profiler.start');
    t0 = Date.now();
  } catch { session = null; }
}

// a function's name and where it is, with the app's own folder left off (no user paths in the log)
function where(cf, appDir) {
  let url = String(cf.url || '');
  try { if (url.startsWith('file:')) url = require('url').fileURLToPath(url); } catch {}
  if (appDir && url.toLowerCase().startsWith(appDir.toLowerCase())) url = url.slice(appDir.length).replace(/^[\\/]+/, '').replace(/\\/g, '/');
  else if (/^[a-z]:[\\/]/i.test(url) || url.startsWith('/')) url = path.basename(url);
  const name = cf.functionName || (url ? '(anonymous)' : '');
  return url ? `${name} ${url}:${cf.lineNumber + 1}` : name;
}

// { self: [[name, ms]], inclusive: [[name, ms]] } from a V8 .cpuprofile, biggest first
function summarize(profile, appDir, top = 8) {
  const byId = new Map(), parent = new Map();
  for (const n of profile.nodes) { byId.set(n.id, n); for (const c of n.children || []) parent.set(c, n.id); }
  const self = new Map(), incl = new Map();
  const deltas = profile.timeDeltas || [];
  (profile.samples || []).forEach((id, i) => {
    const ms = (deltas[i + 1] != null ? deltas[i + 1] : deltas[i] || 0) / 1000;
    const leaf = byId.get(id);
    if (!leaf) return;
    const k = where(leaf.callFrame, appDir);
    self.set(k, (self.get(k) || 0) + ms);
    // every function on the stack, once each, gets the sample (time spent in it and what it called)
    const seen = new Set();
    for (let n = leaf; n; n = byId.get(parent.get(n.id))) {
      const cf = n.callFrame, key = where(cf, appDir);
      if (seen.has(key) || !cf.url || cf.url.startsWith('node:')) continue;   // the app's own code, not Node's
      seen.add(key);
      incl.set(key, (incl.get(key) || 0) + ms);
    }
  });
  const sort = (m) => [...m].filter(([k, ms]) => k && k !== '(root)' && k !== '(idle)' && ms >= 50).sort((a, b) => b[1] - a[1]).slice(0, top);
  return { self: sort(self), inclusive: sort(incl) };
}

// Stops profiling. If the start took slowMs or longer, writes the summary to the log and saves the profile.
function finish({ slowMs = 8000, log = () => {}, dir = null, appDir = '' } = {}) {
  if (!session) return;
  const s = session; session = null;
  const took = Date.now() - t0;
  const done = () => { try { s.disconnect(); } catch {} };
  try {
    s.post('Profiler.stop', (err, res) => {
      done();
      if (took < slowMs || err || !res || !res.profile) return;
      try {
        const sum = summarize(res.profile, appDir);
        const fmt = (l) => l.map(([k, ms]) => `${k} ${(ms / 1000).toFixed(1)} s`).join('; ');
        log(`startup profile (${(took / 1000).toFixed(1)} s): busiest app code: ${fmt(sum.inclusive) || 'none'}`);
        log(`startup profile: time spent directly in: ${fmt(sum.self)}`);
        if (dir) {
          fs.mkdirSync(dir, { recursive: true });
          fs.writeFileSync(path.join(dir, 'startup-profile.cpuprofile'), JSON.stringify(res.profile));
        }
      } catch (e) { log(`startup profile: ${e.message}`); }
    });
  } catch { done(); }
}

module.exports = { begin, finish, summarize };
