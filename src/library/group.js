// Prints Library: groups of related files, duplicates and "printed" marks. Pure (tested in test/library.test.js).
//
// item: { id, path, dir, root, zip, kind, size, mtime, key (names.groupKey), hash, fp, links: [source file stems] }
const { jobStem, displayName, copyStrip, fileOf, isGeneric, decodeName } = require('./names');

const FOLDER_MAX = 30;   // a folder with more print files than this is a category folder, not one model

class DSU {
  constructor(n) { this.p = Array.from({ length: n }, (_, i) => i); }
  find(i) { while (this.p[i] !== i) { this.p[i] = this.p[this.p[i]]; i = this.p[i]; } return i; }
  union(a, b) { a = this.find(a); b = this.find(b); if (a !== b) this.p[Math.max(a, b)] = Math.min(a, b); }
}

const lc = (s) => String(s || '').toLowerCase();
const containerOf = (it) => it.zip || it.dir;
const stemOf = (s) => lc(fileOf(s)).replace(/\.(gcode\.3mf|3mf|stl|gcode|obj|step|stp)$/i, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// a folder's readable name; "Print STLs", "files", "STL" and the like take their parent folder's name
const BORING = /^(?:print\s*)?(?:stls?|3mfs?|files?|all\s*files|models?|parts?|prints?|print\s*files|gcodes?|source|export|images?|meshes|printable(?:\s*files)?)$/i;
function folderLabel(box, root) {
  const parts = String(box).split(/[\\/]/);
  const rootN = String(root).split(/[\\/]/).length;
  for (let i = parts.length - 1; i >= rootN; i--) {
    const n = decodeName(parts[i].replace(/\.zip$/i, ''));
    if (n && !BORING.test(n.trim())) return n;
  }
  return decodeName(parts[parts.length - 1].replace(/\.zip$/i, ''));
}

// mode: smart | folder | name | none. overrides: { detach: [path], join: [[pathA, pathB]], names: { [anchorPath]: name } }
function buildGroups(items, { mode = 'smart', overrides = {} } = {}) {
  if (mode === 'none' || !items.length) return [];
  const idx = new Map(items.map((it, i) => [it.path, i]));
  const detached = new Set(overrides.detach || []);
  const dsu = new DSU(items.length);
  const link = (a, b) => { if (a !== b && !detached.has(items[a].path) && !detached.has(items[b].path)) dsu.union(a, b); };
  const why = new Map();   // root index -> reasons

  // 1. files in the same (small) folder or the same zip
  const byBox = new Map();
  items.forEach((it, i) => {
    const box = containerOf(it);
    if (!it.zip && (!box || lc(box) === lc(it.root))) return;   // loose files in the watched folder itself
    (byBox.get(box) || byBox.set(box, []).get(box)).push(i);
  });
  const big = new Set();
  if (mode === 'smart' || mode === 'folder') {
    for (const [box, list] of byBox) {
      if (mode === 'smart' && list.length > FOLDER_MAX && !items[list[0]].zip) { big.add(box); continue; }
      for (const i of list.slice(1)) link(list[0], i);
    }
  }
  // 2. similar names (loose files and files in big folders), within one watched folder
  if (mode === 'smart' || mode === 'name') {
    const byKey = new Map();
    items.forEach((it, i) => {
      if (!it.key) return;
      if (mode === 'smart' && (it.zip || (containerOf(it) && lc(containerOf(it)) !== lc(it.root) && !big.has(containerOf(it))))) return;
      const k = `${lc(it.root)}|${it.key}`;
      (byKey.get(k) || byKey.set(k, []).get(k)).push(i);
    });
    for (const list of byKey.values()) for (const i of list.slice(1)) link(list[0], i);
  }
  // 3. the same model in other formats: an STL used inside a 3MF, a G-code sliced from a 3MF
  const byStem = new Map();
  const projByStem = new Map();
  items.forEach((it, i) => {
    const s = stemOf(it.path); (byStem.get(s) || byStem.set(s, []).get(s)).push(i);
    if (it.kind === '3mf') { const k = jobStem(it.path); (projByStem.get(k) || projByStem.set(k, []).get(k)).push(i); }
  });
  items.forEach((it, i) => {
    for (const src of it.links || []) if (!isGeneric(stemOf(src))) for (const j of byStem.get(stemOf(src)) || []) if (lc(items[j].root) === lc(it.root)) link(i, j);
    if (it.kind === 'gcode' || it.kind === 'gcode3mf') {
      for (const j of projByStem.get(jobStem(it.path)) || []) if (lc(items[j].root) === lc(it.root)) link(i, j);
    }
  });
  // 4. the user's own joins
  for (const [a, b] of overrides.join || []) if (idx.has(a) && idx.has(b)) dsu.union(idx.get(a), idx.get(b));

  const comps = new Map();
  items.forEach((_, i) => { const r = dsu.find(i); (comps.get(r) || comps.set(r, []).get(r)).push(i); });
  const groups = [];
  for (const list of comps.values()) {
    if (list.length < 2) continue;
    const members = list.map(i => items[i]);
    const anchor = members.map(m => m.path).sort()[0];
    const boxes = new Set(members.map(containerOf));
    let name = (overrides.names || {})[anchor];
    if (!name && boxes.size === 1) {
      const box = [...boxes][0];
      if (box && lc(box) !== lc(members[0].root)) name = folderLabel(box, members[0].root);
    }
    if (!name) {
      const pref = (m) => ({ '3mf': 0, stl: 1, gcode3mf: 2, gcode: 3 }[m.kind] ?? 4);
      const best = members.slice().sort((a, b) => pref(a) - pref(b) || displayName(a.path).length - displayName(b.path).length)[0];
      name = copyStrip(displayName(best.path)).replace(/\s*\([^)]*\)\s*$/, '').trim() || displayName(best.path);
    }
    groups.push({ id: 'g' + anchor, anchor, name, members: members.map(m => m.id), named: !!(overrides.names || {})[anchor] });
  }
  return groups;
}

// Exact copies: the same bytes. Same model: different files whose meshes match (triangle count, size, area),
// e.g. a re-saved 3MF or an STL and the 3MF made from it. Names are never used.
function findDuplicates(items) {
  const exact = new Map(), same = new Map();
  for (const it of items) {
    if (it.hash) (exact.get(it.hash) || exact.set(it.hash, []).get(it.hash)).push(it);
    if (it.fp) (same.get(it.fp) || same.set(it.fp, []).get(it.fp)).push(it);
  }
  const exactSets = [...exact.values()].filter(l => l.length > 1).map(l => ({
    kind: 'exact', items: l.map(i => i.id), size: l[0].size, reclaim: l[0].size * (l.length - 1),
  }));
  const sameSets = [...same.values()].filter(l => new Set(l.map(i => i.hash || i.id)).size > 1).map(l => ({
    kind: 'model', items: l.map(i => i.id), kinds: [...new Set(l.map(i => i.kind))],
  }));
  return { exact: exactSets, model: sameSets, reclaim: exactSets.reduce((s, x) => s + x.reclaim, 0) };
}

// jobs: printer history (decorated: job.run = the app's record of that print, with modelPath and source)
// -> { [itemId]: { count, last, lastStatus } }
function printedMap(items, jobs) {
  const out = {};
  const byPath = new Map(items.map(it => [lc(it.path), it]));
  const byFile = new Map(), byStem = new Map();
  for (const it of items) {
    const f = lc(fileOf(it.path)); (byFile.get(f) || byFile.set(f, []).get(f)).push(it);
    if (it.kind !== 'stl') { const s = jobStem(it.path); if (s) (byStem.get(s) || byStem.set(s, []).get(s)).push(it); }
  }
  const mark = (it, j) => {
    const when = (j.end_time || j.start_time || 0) * 1000;
    const o = out[it.id] || (out[it.id] = { count: 0, last: 0, lastStatus: null });
    o.count++;
    if (when > o.last) { o.last = when; o.lastStatus = j.status || null; }
  };
  for (const j of jobs || []) {
    const hit = new Set();
    const run = j.run || null;
    if (run && run.modelPath && byPath.has(lc(run.modelPath))) hit.add(byPath.get(lc(run.modelPath)));
    if (run && run.source && !/^Print again/.test(run.source)) for (const it of byFile.get(lc(run.source)) || []) hit.add(it);
    for (const it of byFile.get(lc(fileOf(j.filename))) || []) hit.add(it);
    if (!hit.size) for (const it of byStem.get(jobStem(j.filename)) || []) hit.add(it);
    for (const it of hit) mark(it, j);
  }
  return out;
}

module.exports = { folderLabel, buildGroups, findDuplicates, printedMap, FOLDER_MAX };
