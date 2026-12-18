// Prints Library (main process): the folders to look in, the index of every print file found, the user's favorites,
// notes, collections and group changes, and the workers that read the files. Thumbnails are cached in
// <userData>/library/thumbs; nothing is ever written to the user's folders here.
const { EventEmitter } = require('events');
const path = require('path');
const fs = require('fs/promises');
const fss = require('fs');
const crypto = require('crypto');
const { kindOf, displayName, groupKey, fileOf } = require('./names');
const { buildGroups, findDuplicates, printedMap } = require('./group');
const { zipEntries } = require('./parse');
const AI = require('./ai');

const INDEX_VERSION = 1;
const SKIP_DIR = /^(?:\.|\$)|^(?:node_modules|AppData|System Volume Information|Windows|__MACOSX|Program Files.*)$/i;
const MAX_ZIP = 2e9;
const idOf = (p) => crypto.createHash('sha1').update(p.toLowerCase()).digest('hex').slice(0, 16);

class Library extends EventEmitter {
  constructor(dir, { log = () => {}, workers = 2, workerFile } = {}) {
    super();
    this.dir = dir; this.thumbs = path.join(dir, 'thumbs');
    this.log = log; this.nWorkers = workers; this.workerFile = workerFile || path.join(__dirname, 'worker.js');
    this.folders = []; this.items = new Map(); this.user = Library.blankUser();
    this.meshes = new Map(); this.waiting = new Map(); this.workers = []; this.seq = 0;
    this.scanning = false; this.again = false; this.watchers = []; this.jobs = [];
    this.pending = new Set(); this.removed = new Set(); this.flushTimer = null; this.saveTimer = null;
    this.progress = { phase: 'idle', done: 0, total: 0 };
    this.ai = AI.blank(); this.aiProgress = null; this.aiAbort = null;
  }
  static blankUser() { return { fav: {}, notes: {}, collections: [], overrides: { detach: [], join: [], names: {} }, mode: 'smart' }; }

  async load() {
    await fs.mkdir(this.thumbs, { recursive: true });
    try {
      const d = JSON.parse(await fs.readFile(path.join(this.dir, 'index.json'), 'utf8'));
      this.folders = d.folders || [];
      if (d.version === INDEX_VERSION) for (const r of d.items || []) { r.key = groupKey(r.entry || r.path); this.items.set(r.path, r); }   // keys follow the current rules
    } catch {}
    try { this.user = { ...Library.blankUser(), ...JSON.parse(await fs.readFile(path.join(this.dir, 'user.json'), 'utf8')) }; } catch {}
    this.user.overrides = { ...Library.blankUser().overrides, ...this.user.overrides };
    this.ai = await AI.load(this.dir);
    return this;
  }
  save(now) {
    clearTimeout(this.saveTimer);
    const write = async () => {
      const items = [...this.items.values()].map(({ needsRender, ...r }) => r);
      await fs.writeFile(path.join(this.dir, 'index.json.tmp'), JSON.stringify({ version: INDEX_VERSION, folders: this.folders, items }));
      await fs.rename(path.join(this.dir, 'index.json.tmp'), path.join(this.dir, 'index.json'));
      await fs.writeFile(path.join(this.dir, 'user.json'), JSON.stringify(this.user, null, 1));
    };
    if (now) return write().catch(e => this.log(`library: save failed: ${e.message}`));
    this.saveTimer = setTimeout(() => write().catch(e => this.log(`library: save failed: ${e.message}`)), 1500);
  }

  // ---------- folders ----------
  async addFolder(p) {
    const abs = path.resolve(p);
    if (this.folders.some(f => abs.toLowerCase() === f.toLowerCase() || abs.toLowerCase().startsWith(f.toLowerCase() + path.sep))) return false;
    // a parent of folders already listed replaces them
    this.folders = this.folders.filter(f => !f.toLowerCase().startsWith(abs.toLowerCase() + path.sep)).concat(abs);
    this.save(); this.watch(); this.scan();
    return true;
  }
  async removeFolder(p) {
    this.folders = this.folders.filter(f => f !== p);
    this.save(); this.watch(); this.scan();
  }

  // ---------- crawling ----------
  async crawl() {
    const found = new Map();
    let seen = 0;
    const walk = async (root, dir, depth) => {
      if (depth > 12 || seen > 400000) return;
      let d;
      try { d = await fs.opendir(dir); } catch { return; }
      for await (const e of d) {
        seen++;
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { if (!SKIP_DIR.test(e.name) && p.toLowerCase() !== this.dir.toLowerCase()) await walk(root, p, depth + 1); continue; }
        if (!e.isFile()) continue;
        const kind = kindOf(e.name);
        const isZip = /\.zip$/i.test(e.name);
        if (!kind && !isZip) continue;
        let st;
        try { st = await fs.stat(p); } catch { continue; }
        if (kind) { found.set(p, { path: p, root, dir, kind, size: st.size, mtime: Math.round(st.mtimeMs), birth: Math.round(st.birthtimeMs || st.ctimeMs) }); continue; }
        if (st.size > MAX_ZIP) continue;
        // print files inside a zip: listed from the zip's table of contents, read when needed
        const old = [...this.items.values()].filter(r => r.zip === p);
        let entries;
        if (old.length && old[0].zipM === Math.round(st.mtimeMs) && old[0].zipS === st.size) entries = old.map(r => ({ name: r.entry, size: r.size, mtime: r.mtime }));
        else { try { entries = (await zipEntries(p)).filter(x => kindOf(x.name) && !/(^|\/)__MACOSX\//.test(x.name)); } catch { entries = []; } }
        for (const x of entries) {
          const ip = `${p}::${x.name}`;
          found.set(ip, { path: ip, root, dir, zip: p, entry: x.name, zipM: Math.round(st.mtimeMs), zipS: st.size, kind: kindOf(x.name), size: x.size, mtime: x.mtime, birth: Math.round(st.birthtimeMs || st.ctimeMs) });
        }
      }
    };
    for (const root of this.folders) await walk(root, root, 0);
    return found;
  }

  async scan() {
    if (this.scanning) { this.again = true; return; }
    this.scanning = true;
    this.progress = { ...this.progress, phase: 'scanning' };
    this.emitSoon();
    try {
      do {
        this.again = false;
        const found = await this.crawl();
        for (const [p, r] of this.items) if (!found.has(p)) { this.items.delete(p); this.idxDirty = true; this.removed.add(r.id); this.dropFiles(r.id); }
        for (const [p, f] of found) {
          const r = this.items.get(p);
          if (r && r.size === f.size && r.mtime === f.mtime && r.v === INDEX_VERSION) { Object.assign(r, { root: f.root, dir: f.dir, birth: f.birth, zipM: f.zipM, zipS: f.zipS }); continue; }
          if (r) this.dropFiles(r.id);
          const id = idOf(p);
          this.idxDirty = true;
          this.items.set(p, { ...f, id, v: INDEX_VERSION, st: 'new', name: displayName(f.entry || p), key: groupKey(f.entry || p) });
          this.pending.add(id);
        }
      } while (this.again);
    } catch (e) { this.log(`library: scan failed: ${e.message}`); }
    this.scanning = false;
    this.save();
    this.pump();
    this.emitSoon(true);
  }
  dropFiles(id) {
    this.meshes.delete(id);
    fs.readdir(this.thumbs).then(list => list.filter(f => f.startsWith(id + '_')).forEach(f => fs.unlink(path.join(this.thumbs, f)).catch(() => {}))).catch(() => {});
  }

  // ---------- reading files (workers) ----------
  worker(i) {
    if (this.workers[i]) return this.workers[i];
    const { Worker } = require('worker_threads');
    const w = new Worker(this.workerFile, { resourceLimits: { maxOldGenerationSizeMb: 3072 } });
    w.busy = null;
    w.on('message', (m) => this.onDone(w, m));
    w.on('error', (e) => this.log(`library: worker error ${e.message}`));
    w.on('exit', () => {
      const job = w.busy; this.workers[i] = null;
      if (job) this.onDone(w, { type: 'done', seq: job.seq, ok: false, id: job.id, error: 'The file is too big or damaged to read' });
      if (!this.stopped) setTimeout(() => this.pump(), 50);
    });
    this.workers[i] = w;
    return w;
  }
  nextJob() {
    // mesh requests for the 3D view and thumbnails come first, then new files, newest first
    for (const [id, wq] of this.waiting) if (!wq.sent) { const r = this.byId(id); if (r) { wq.sent = true; return { r, meshOnly: true, target: wq.target }; } }
    let best = null;
    for (const r of this.items.values()) if (r.st === 'new' && !r.busy && (!best || r.mtime > best.mtime)) best = r;
    if (best && best.zip) {   // finish one zip before the next
      for (const r of this.items.values()) if (r.st === 'new' && !r.busy && r.zip === best.zip) { best = r; break; }
    }
    return best ? { r: best, meshOnly: false } : null;
  }
  pump() {
    if (this.stopped) return;
    const total = [...this.items.values()];
    const left = total.filter(r => r.st === 'new').length;
    this.progress = { phase: left || this.scanning ? 'reading' : 'idle', done: total.length - left, total: total.length };
    for (let i = 0; i < this.nWorkers; i++) {
      const w = this.workers[i];
      if (w && w.busy) continue;
      const job = this.nextJob();
      if (!job) break;
      const ww = this.worker(i);
      const seq = ++this.seq;
      job.r.busy = true;
      ww.busy = { seq, id: job.r.id, meshOnly: job.meshOnly };
      ww.postMessage({ type: 'parse', seq, dir: this.thumbs, mesh: true, meshOnly: job.meshOnly, target: job.target,
        job: { id: job.r.id, path: job.r.zip ? job.r.zip : job.r.path, zip: job.r.zip || null, entry: job.r.entry || null } });
    }
  }
  byId(id) {
    if (!this.idx || this.idxSize !== this.items.size || this.idxDirty) { this.idx = new Map([...this.items.values()].map(r => [r.id, r])); this.idxSize = this.items.size; this.idxDirty = false; }
    return this.idx.get(id) || null;
  }
  onDone(w, m) {
    if (m.type !== 'done') return;
    const job = w.busy; w.busy = null;
    const r = this.byId(m.id);
    if (r) r.busy = false;
    const wq = this.waiting.get(m.id);
    if (job && job.meshOnly) {
      if (wq) { this.waiting.delete(m.id); wq.resolve(m.ok ? m.result.mesh : null); }
      if (r && !(wq && wq.view)) { if (m.ok && m.result.mesh) this.keepMesh(r, m.result.mesh); else r.needsRender = false; }
    } else if (r) {
      if (m.ok) {
        const x = m.result;
        Object.assign(r, { st: 'ok', err: null, hash: x.hash, fp: x.fp, info: x.info, links: x.links, pics: x.pics, cover: x.cover, ov: null, ovPlates: {} });
        if (x.mesh) this.keepMesh(r, x.mesh); else r.needsRender = false;
      } else Object.assign(r, { st: 'err', err: m.error });
      this.pending.add(r.id);
      this.save();
    }
    this.pump();
    this.emitSoon();
  }
  keepMesh(r, mesh) {
    this.meshes.delete(r.id); this.meshes.set(r.id, mesh);
    while (this.meshes.size > 24) this.meshes.delete(this.meshes.keys().next().value);
    if (!r.ov) { r.needsRender = true; this.emit('render'); }
  }
  // the 3D view: a finer mesh, read again from the file
  meshFor(id, target = 400000) {
    const r = this.byId(id);
    if (!r || r.st !== 'ok') return Promise.resolve(null);
    return new Promise((resolve) => { this.waiting.set(id, { resolve, target, view: true }); this.pump(); });
  }

  // ---------- thumbnails drawn in the library window ----------
  // -> { id, mesh, plates: [plate numbers to draw] } or null
  nextRender() {
    for (const [id, mesh] of [...this.meshes].reverse()) {
      const r = this.byId(id);
      if (!r || !r.needsRender) continue;
      const have = new Set((r.pics || []).map(p => p.plate));
      const plates = (r.info && r.info.plates && r.info.plates.length > 1) ? mesh.plates.filter(n => !have.has(n)) : [];
      return { id, mesh, plates };
    }
    // drawn before this session but not finished: read the mesh again
    for (const r of this.items.values()) if (r.st === 'ok' && !r.ov && r.needsRender !== false && !this.meshes.has(r.id) && !this.waiting.has(r.id) && (r.kind === 'stl' || r.kind === '3mf') && r.info && r.info.tris) {
      this.waiting.set(r.id, { resolve: () => this.emit('render'), target: undefined });
      this.pump();
      break;
    }
    return null;
  }
  async saveRender(id, { ov, plates = {} }) {
    const r = this.byId(id);
    if (!r) return;
    const write = async (name, dataUrl) => {
      const m = /^data:image\/(webp|png);base64,(.+)$/.exec(dataUrl || '');
      if (!m) return null;
      const f = `${id}_${name}.${m[1]}`;
      await fs.writeFile(path.join(this.thumbs, f), Buffer.from(m[2], 'base64'));
      return f;
    };
    r.ov = (await write('o', ov)) || r.ov;
    r.ovPlates = r.ovPlates || {};
    for (const [n, d] of Object.entries(plates)) { const f = await write(`r${n}`, d); if (f) r.ovPlates[n] = f; }
    r.needsRender = false;
    this.meshes.delete(id);
    this.pending.add(id);
    this.save(); this.emitSoon();
  }
  thumbFile(name) {
    if (!/^[0-9a-f]{16}_(?:o|c|p\d+|r\d+)\.(?:png|jpg|webp)$/.test(name)) return null;
    return path.join(this.thumbs, name);
  }

  // ---------- user data ----------
  setUser(patch) {
    const u = this.user;
    if (patch.fav) for (const [p, v] of Object.entries(patch.fav)) { if (v) u.fav[p] = Date.now(); else delete u.fav[p]; }
    if (patch.note) { const [p, t] = patch.note; if (t && t.trim()) u.notes[p] = t.slice(0, 4000); else delete u.notes[p]; }
    if (patch.mode) u.mode = patch.mode;
    if (patch.collection) {
      const c = patch.collection;
      if (c.op === 'create') { const id = 'c' + Date.now().toString(36); u.collections.push({ id, name: String(c.name || 'New collection').slice(0, 60), items: c.items || [] }); }
      const col = u.collections.find(x => x.id === c.id);
      if (col && c.op === 'rename') col.name = String(c.name || col.name).slice(0, 60);
      if (col && c.op === 'delete') u.collections = u.collections.filter(x => x !== col);
      if (col && c.op === 'add') col.items = [...new Set([...col.items, ...c.items])];
      if (col && c.op === 'remove') col.items = col.items.filter(p => !c.items.includes(p));
    }
    if (patch.group) {
      const g = patch.group, o = u.overrides;
      if (g.op === 'detach') { o.detach = [...new Set([...o.detach, g.path])]; o.join = o.join.filter(j => !j.includes(g.path)); }
      if (g.op === 'join') { o.detach = o.detach.filter(p => p !== g.a && p !== g.b); o.join.push([g.a, g.b]); }
      if (g.op === 'rename') { if (g.name && g.name.trim()) o.names[g.anchor] = g.name.trim().slice(0, 80); else delete o.names[g.anchor]; }
      if (g.op === 'reset') u.overrides = Library.blankUser().overrides;
    }
    this.save();
    this.emitSoon(true);
    return true;
  }
  setJobs(jobs) { this.jobs = jobs || []; this.emitSoon(true); }

  // ---------- what the window shows ----------
  light(r) {
    return { id: r.id, path: r.path, file: fileOf(r.entry || r.path), name: r.name, kind: r.kind, size: r.size, mtime: r.mtime, birth: r.birth,
      root: r.root, dir: r.dir, zip: r.zip || null, entry: r.entry || null, st: r.st, err: r.err || null, info: r.info || null,
      pics: r.pics || [], cover: r.cover || null, ov: r.ov || null, ovPlates: r.ovPlates || {}, drawing: !!r.needsRender, ai: this.aiOf(r) };
  }
  aiOf(r) {
    const f = this.ai.files[r.id];
    return f && f.sig === AI.sigOf(r) ? { en: f.en, lang: f.lang, what: f.what, looks: f.looks, category: f.category } : null;
  }
  derived() {
    const list = [...this.items.values()];
    const sort = this.ai.sort;
    const mode = this.user.mode === 'ai' && !sort ? 'smart' : this.user.mode;
    const groups = buildGroups(list, { mode, overrides: this.user.overrides, aiGroups: sort ? sort.groups : [] });
    const dupes = findDuplicates(list);
    const have = new Set(list.map(r => r.id));
    const ready = this.aiReady(), looked = ready.filter(r => this.aiOf(r)).length;
    const ai = { progress: this.aiProgress, pending: ready.length - looked, looked, waiting: list.filter(r => r.st === 'new').length, problem: this.ai.problem || null,
      sort: sort ? { at: sort.at, level: sort.level, kinds: sort.kinds.map(k => ({ ...k, ids: k.ids.filter(id => have.has(id)) })).filter(k => k.ids.length) } : null };
    return { groups, dupes, printed: printedMap(list, this.jobs), ai };
  }

  // ---------- AI sort ----------
  aiReady() { return [...this.items.values()].filter(r => r.st === 'ok' || r.st === 'err'); }
  aiEstimate(force = false) {
    const items = this.aiReady();
    return { quick: AI.estimate(items, this.ai, 'quick', { force }), thorough: AI.estimate(items, this.ai, 'thorough', { force }), waiting: [...this.items.values()].filter(r => r.st === 'new').length };
  }
  async aiRun({ level, apiKey, call, similar, force = false }) {
    if (this.aiProgress) throw new Error('An AI sort is already running.');
    this.aiAbort = new AbortController();
    const items = this.aiReady();
    const smart = buildGroups(items, { mode: 'smart' });
    const smartIdx = new Map(); smart.forEach((g, k) => g.members.forEach(id => smartIdx.set(id, 'g' + (k + 1))));
    this.aiProgress = { phase: 'look', done: 0, total: 0 };
    this.emitSoon(true);
    let saving = Promise.resolve();
    const sent = new Set(items.filter(r => this.aiOf(r)).map(r => r.id));
    try {
      const res = await AI.run({ items, store: this.ai, level, apiKey, call, thumbs: this.thumbs, similar, smartOf: (id) => smartIdx.get(id),
        onProgress: (p) => { this.aiProgress = p; for (const r of items) if (!sent.has(r.id) && this.ai.files[r.id]) { sent.add(r.id); this.pending.add(r.id); } this.emitSoon(true); },
        save: () => (saving = saving.then(() => AI.store(this.dir, this.ai)).catch(() => {})), signal: this.aiAbort.signal, force });
      await saving;
      if (!res.cancelled && this.ai.sort && this.user.mode !== 'ai') { this.user.mode = 'ai'; this.save(); }
      return res;
    } finally {
      this.aiProgress = null;
      for (const r of items) this.pending.add(r.id);
      this.emitSoon(true);
    }
  }
  aiCancel() { if (this.aiAbort) this.aiAbort.abort(); }
  async aiForget() {
    if (this.aiProgress) throw new Error('Stop the AI sort first.');
    this.ai = AI.blank();
    await AI.store(this.dir, this.ai);
    if (this.user.mode === 'ai') { this.user.mode = 'smart'; this.save(); }
    for (const r of this.items.values()) this.pending.add(r.id);
    this.emitSoon(true);
  }
  view() {
    return { folders: this.folders, items: [...this.items.values()].map(r => this.light(r)), user: this.user, progress: this.progress, ...this.derived() };
  }
  emitSoon(full) {
    if (full) this.full = true;
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null;
      const items = [...this.pending].map(id => this.byId(id)).filter(Boolean).map(r => this.light(r));
      const removed = [...this.removed];
      this.pending.clear(); this.removed.clear();
      this.emit('update', { items, removed, progress: this.progress, folders: this.folders, user: this.user, ...this.derived() });
      this.full = false;
    }, 600);
  }

  // ---------- watching for new files ----------
  watch() {
    for (const w of this.watchers) try { w.close(); } catch {}
    this.watchers = [];
    for (const root of this.folders) {
      try {
        const w = fss.watch(root, { recursive: true }, (_ev, name) => {
          if (name && !/\.(3mf|stl|gcode|zip)$/i.test(name)) return;
          clearTimeout(this.watchTimer);
          this.watchTimer = setTimeout(() => this.scan(), 2500);
        });
        w.on('error', () => {});
        this.watchers.push(w);
      } catch (e) { this.log(`library: can't watch ${root}: ${e.message}`); }
    }
  }
  stop() {
    this.stopped = true;
    if (this.aiAbort) this.aiAbort.abort();
    for (const w of this.watchers) try { w.close(); } catch {}
    this.watchers = [];
    for (const w of this.workers) if (w) w.terminate();
    this.workers = [];
    for (const r of this.items.values()) r.busy = false;
    for (const wq of this.waiting.values()) wq.resolve(null);
    this.waiting.clear();
    return this.save(true);
  }
  start() { this.stopped = false; this.watch(); this.scan(); }
}

module.exports = { Library, idOf };
