// Filament used by prints (2.75). The app watches each printer's job history (Moonraker /server/history/list);
// when a job is no longer in progress, it makes a record of how many grams of each filament the job used and which
// toolhead each one was on, so the user can confirm which spools they came from (and change it later). Nothing is
// taken off a spool until the user says so, and nothing is ever sent to the printer.
//
// usage.json (in the app's data folder):
//   { seen: { <printer>: <end time of the newest job already handled, s> },
//     live: { <printer>: { filename, mapTable, at } },          the running job's toolheads, noted while it prints
//     jobs: [ { key, printer, jobId, file, status, start, end, part, filaments: [{ idx, grams, type, color, head }],
//               state: 'pending' | 'applied' | 'skipped', applied: [{ idx, spool, grams }], at } ] }
const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');

const KEEP = 300;   // records kept

// Moonraker keeps the slicer's per-filament values as text: "[134.87, 0.0]", "['#000000', '#FF8000']",
// "#000000;#FF8000" or 'Generic PETG";"Sunlu TPU'
function parseList(v) {
  if (Array.isArray(v)) return v;
  if (v == null || v === '') return [];
  const s = String(v).trim();
  if (/^\[.*\]$/s.test(s)) {
    try { return JSON.parse(s.replace(/'/g, '"')); } catch {}
    return s.slice(1, -1).split(',').map(x => x.trim().replace(/^['"]|['"]$/g, ''));
  }
  return s.split(/";"|;/).map(x => x.trim().replace(/^"|"$/g, ''));
}
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };

function hexDist(a, b) {
  const p = (h) => { const m = /^#?([0-9a-f]{6})/i.exec(String(h || '')); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
  const x = p(a), y = p(b);
  if (!x || !y) return 999;
  return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
}

// Which toolhead (0-3) each of the job's filaments was printed with: the printer's map table when the app saw the
// job running; else the loaded toolhead whose filament matches best (same type, nearest color); else the toolhead
// with the same number.
function guessHeads(filaments, loaded = []) {
  const taken = new Set();
  return filaments.map(f => {
    const cands = (loaded || []).filter(h => h && h.loaded && !taken.has(h.index));
    const base = (t) => String(t || '').toUpperCase().replace(/[^A-Z]/g, ' ').trim().split(/\s+/)[0];
    let best = null, score = Infinity;
    for (const h of cands) {
      const sc = (base(h.type) === base(f.type) ? 0 : 400) + hexDist(h.color, f.color);
      if (sc < score) { score = sc; best = h; }
    }
    const head = best && score < 400 + 200 ? best.index : (f.idx < 4 ? f.idx : null);
    if (head != null) taken.add(head);
    return head;
  });
}

// A record for one finished (or stopped) job. `live` = what the app noted while it was printing (its map table).
function jobRecord(printer, job, { live = null, loaded = [] } = {}) {
  const md = job.metadata || {};
  const weights = parseList(md.filament_weight || md.filament_weights).map(num);
  const types = parseList(md.filament_type), colors = parseList(md.filament_colors || md.filament_colour);
  let total = weights.reduce((t, g) => t + g, 0);
  if (!weights.length && num(md.filament_weight_total)) { weights.push(num(md.filament_weight_total)); total = weights[0]; }
  // a stopped job used part of it: the share of the filament length it got through
  const done = job.status === 'completed';
  const planned = num(md.filament_total) || parseList(md.filament_used_mm).map(num).reduce((t, x) => t + x, 0);
  const part = done ? 1 : planned > 0 ? Math.max(0, Math.min(1, num(job.filament_used) / planned)) : 0;
  let filaments = weights.map((g, idx) => ({ idx, grams: Math.round(g * part * 10) / 10, type: types[idx] || types[0] || '', color: /^#?[0-9a-f]{6}/i.test(colors[idx] || '') ? `#${String(colors[idx]).replace('#', '').slice(0, 6).toUpperCase()}` : null }));
  filaments = filaments.filter(f => f.grams >= 0.5);
  const map = live && live.filename === job.filename && Array.isArray(live.mapTable) ? live.mapTable : null;
  const guessed = guessHeads(filaments, loaded);
  filaments.forEach((f, i) => { f.head = map && Number.isInteger(map[f.idx]) && map[f.idx] >= 0 && map[f.idx] < 4 ? map[f.idx] : guessed[i]; f.mapped = !!map; });
  return {
    key: `${printer}#${job.job_id}`, printer, jobId: job.job_id, file: job.filename || '', status: job.status,
    start: job.start_time || null, end: job.end_time || null, part: Math.round(part * 1000) / 1000, total: Math.round(total * part * 10) / 10,
    filaments, state: 'pending', applied: [], at: new Date().toISOString(),
  };
}

const finished = (j) => j && j.status && j.status !== 'in_progress' && j.end_time;

class UsageLog {
  constructor(dir) { this.file = path.join(dir, 'usage.json'); this.data = null; this.writing = Promise.resolve(); }
  load() {
    if (this.data) return this.data;
    try { this.data = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch { this.data = null; }
    if (!this.data || typeof this.data !== 'object') this.data = {};
    this.data.seen = this.data.seen || {}; this.data.live = this.data.live || {}; this.data.jobs = Array.isArray(this.data.jobs) ? this.data.jobs : [];
    return this.data;
  }
  save() {
    const d = this.load();
    d.jobs = d.jobs.slice(-KEEP);
    const run = async () => { await fsp.mkdir(path.dirname(this.file), { recursive: true }); const tmp = `${this.file}.tmp`; await fsp.writeFile(tmp, JSON.stringify(d)); await fsp.rename(tmp, this.file); };
    this.writing = this.writing.then(run, run);
    return this.writing;
  }
  noteLive(printer, status) {
    const d = this.load();
    if (status && status.state === 'printing' && status.filename) {
      const cur = d.live[printer];
      if (!cur || cur.filename !== status.filename || JSON.stringify(cur.mapTable) !== JSON.stringify(status.mapTable)) {
        d.live[printer] = { filename: status.filename, mapTable: status.mapTable || null, at: new Date().toISOString() };
        return true;
      }
    }
    return false;
  }
  // New records from a printer's history (newest first). The first time a printer is seen, its old jobs are only
  // marked as seen: the prompt starts with the next print.
  ingest(printer, jobs, { loaded = [] } = {}) {
    const d = this.load();
    const ends = (jobs || []).filter(finished).map(j => j.end_time);
    if (d.seen[printer] == null) { d.seen[printer] = ends.length ? Math.max(...ends) : Date.now() / 1000; return []; }
    const since = d.seen[printer];
    const fresh = (jobs || []).filter(j => finished(j) && j.end_time > since).sort((a, b) => a.end_time - b.end_time);
    const out = [];
    for (const j of fresh) {
      const key = `${printer}#${j.job_id}`;
      if (d.jobs.some(r => r.key === key)) continue;
      const rec = jobRecord(printer, j, { live: d.live[printer], loaded });
      if (!rec.filaments.length) continue;   // nothing extruded (cancelled at the start)
      d.jobs.push(rec); out.push(rec);
      if (d.live[printer] && d.live[printer].filename === j.filename) delete d.live[printer];
    }
    if (ends.length) d.seen[printer] = Math.max(since, ...ends);
    return out;
  }
  // Tracking turned on (again): start from now, so prints from while it was off aren't asked about.
  restart() { const d = this.load(); d.seen = {}; d.live = {}; }
  pending() { return this.load().jobs.filter(r => r.state === 'pending'); }
  recent(n = 60) { return this.load().jobs.slice(-n).reverse(); }
  get(key) { return this.load().jobs.find(r => r.key === key) || null; }
  // applied: [{ idx, spool, grams }] (what was taken off which spool), or null for "skip"
  resolve(key, applied) {
    const r = this.get(key);
    if (!r) return null;
    if (applied && applied.length) { r.state = 'applied'; r.applied = applied.map(a => ({ idx: a.idx, spool: String(a.spool), grams: Math.round(+a.grams * 10) / 10 })); }
    else { r.state = 'skipped'; r.applied = []; }
    r.resolved = new Date().toISOString();
    return r;
  }
}

module.exports = { parseList, jobRecord, guessHeads, UsageLog };
