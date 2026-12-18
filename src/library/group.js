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
// the folder a file is in; inside a zip, "C:\\x\\pack.zip::inner/dir"
const boxOf = (it) => {
  if (!it.zip) return it.dir;
  const inner = String(it.entry || '').split('/').slice(0, -1).join('/');
  return inner ? `${it.zip}::${inner}` : it.zip;
};
const parentOf = (b) => {
  const k = b.indexOf('::');
  if (k >= 0) { const inner = b.slice(k + 2); const c = inner.lastIndexOf('/'); return c > 0 ? b.slice(0, k + 2) + inner.slice(0, c) : b.slice(0, k); }
  const c = Math.max(b.lastIndexOf('\\'), b.lastIndexOf('/')); return c > 0 ? b.slice(0, c) : null;
};
const nameOf = (b) => b.split(/[\\/]|::/).pop().replace(/\.zip$/i, '');
const MERGE_MAX = 400;   // a project folder bigger than this keeps its sub-folders as separate groups
const stemOf = (s) => lc(fileOf(s)).replace(/\.(gcode\.3mf|3mf|stl|gcode|obj|step|stp)$/i, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// a folder's readable name; "Print STLs", "files", "STL" and the like take their parent folder's name
const BORING = /^(?:print\s*)?(?:stls?|3mfs?|files?|all\s*files|models?|parts?|prints?|print\s*files|gcodes?|source|export|images?|meshes|printable(?:\s*files)?)$/i;
const FORMAT_WORD = /(?:^|[^\p{L}\p{N}])(?:stls?|3mfs?|gcodes?|objs?)(?:$|[^\p{L}\p{N}])/iu;
const formatOnly = (n) => BORING.test(n) || FORMAT_WORD.test(n) || /^(?:asm|assembly|out|output|mockups?|renders?|final|all)$/i.test(n);
const VERSIONISH = /(?:^|[^\p{L}\p{N}])(?:v\d+(?:\.\d+)*[a-z]?|ver(?:sion)?|rev\s*\d+|old|superseded|archive|backup|fixed|wip|draft|test(?:\s*\d+)?)(?:$|[^\p{L}\p{N}])/iu;
const minorFolder = (n) => formatOnly(n) || VERSIONISH.test(n);
// walk up through folders that only sort a project, never above the watched folder
function climb(b, root, minor) {
  if (!b) return b;
  const r = lc(root);
  for (;;) {
    const p = parentOf(b);
    if (!p || lc(b) === r || lc(p).length < r.length || !lc(p).startsWith(r)) return b;
    if (!minor(decodeName(nameOf(b)).trim())) return b;
    if (lc(p) === r) return b;
    b = p;
  }
}
function folderLabel(box, root) {
  const parts = String(box).replace('::', '\\').split(/[\\/]/);
  const rootN = String(root).split(/[\\/]/).length;
  for (let i = parts.length - 1; i >= rootN; i--) {
    const n = decodeName(parts[i].replace(/\.zip$/i, ''));
    if (n && !BORING.test(n.trim())) return n;
  }
  return decodeName(parts[parts.length - 1].replace(/\.zip$/i, ''));
}

// mode: smart | folder | name | none. overrides: { detach: [path], join: [[pathA, pathB]], names: { [anchorPath]: name } }
// mode 'ai': the groups from the last AI sort (aiGroups: [{ name, ids }]), with the user's own changes on top
function buildGroups(items, { mode = 'smart', overrides = {}, aiGroups = [] } = {}) {
  if (mode === 'none' || !items.length) return [];
  const idx = new Map(items.map((it, i) => [it.path, i]));
  const detached = new Set(overrides.detach || []);
  const dsu = new DSU(items.length);
  const link = (a, b) => { if (a !== b && !detached.has(items[a].path) && !detached.has(items[b].path)) dsu.union(a, b); };
  if (mode === 'ai') return aiGroupsOf(items, idx, dsu, link, overrides, aiGroups);

  // 1. files in the same project folder or zip. Sub-folders that only sort a project ("STL pieces", "Case STL",
  //    "v3 fixed", "V1.2 thicker lid", "old", "asm") count as their parent folder.
  const near = items.map(it => climb(boxOf(it), it.root, formatOnly));
  let box = items.map((it, i) => climb(near[i], it.root, minorFolder));
  const total = new Map(), direct = new Map();
  items.forEach((it, i) => { total.set(box[i], (total.get(box[i]) || 0) + 1); if (boxOf(it) === box[i]) direct.set(box[i], (direct.get(box[i]) || 0) + 1); });
  box = box.map((b, i) => (total.get(b) > MERGE_MAX ? near[i] : b));
  const byBox = new Map();
  items.forEach((it, i) => {
    if (!box[i] || lc(box[i]) === lc(it.root)) return;   // loose files in the watched folder itself
    (byBox.get(box[i]) || byBox.set(box[i], []).get(box[i])).push(i);
  });
  const big = new Set();
  if (mode === 'smart' || mode === 'folder') {
    for (const [b, list] of byBox) {
      if (mode === 'smart' && (direct.get(b) || 0) > FOLDER_MAX) { big.add(b); continue; }
      for (const i of list.slice(1)) link(list[0], i);
    }
  }
  // 2. similar names (loose files and files in big folders), within one watched folder
  if (mode === 'smart' || mode === 'name') {
    const byKey = new Map();
    items.forEach((it, i) => {
      if (!it.key) return;
      if (mode === 'smart' && box[i] && lc(box[i]) !== lc(it.root) && !big.has(box[i])) return;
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
  // A file that pulls in parts from two other projects is a collection or a remix, not "the same model": its links
  // are skipped when they would join more than one existing group, and objects copied from several other
  // 3MF projects never count.
  const pre = items.map((_, i) => dsu.find(i));
  items.forEach((it, i) => {
    const srcs = (it.links || []).filter(s => !isGeneric(stemOf(s)));
    const projects = new Set(srcs.filter(s => /\.3mf$/i.test(s)).map(stemOf));
    const use = projects.size > 1 ? srcs.filter(s => !/\.3mf$/i.test(s)) : srcs;
    const targets = new Set();
    for (const src of use) for (const j of byStem.get(stemOf(src)) || []) if (j !== i && lc(items[j].root) === lc(it.root)) targets.add(j);
    const comps = new Set([...targets].map(j => pre[j])); comps.delete(pre[i]);
    if (comps.size === 1) for (const j of targets) link(i, j);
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
    // named after the folder most of its files are in
    const count = new Map(); for (const i of list) count.set(box[i], (count.get(box[i]) || 0) + 1);
    const [topBox, topN] = [...count].sort((a, b) => b[1] - a[1])[0];
    let name = (overrides.names || {})[anchor];
    if (!name && topN * 2 > list.length) {
      const box = topBox;
      if (box && lc(box) !== lc(members[0].root)) name = folderLabel(box, members[0].root);
    }
    if (!name) {
      const pref = (m) => ({ '3mf': 0, stl: 1, gcode3mf: 2, gcode: 3 }[m.kind] ?? 4);
      const keys = new Map(); for (const m of members) if (m.key) keys.set(m.key, (keys.get(m.key) || 0) + 1);
      const topKey = [...keys].sort((a, b) => b[1] - a[1])[0];
      const pool = topKey && topKey[1] > 1 ? members.filter(m => m.key === topKey[0]) : members;
      const best = pool.slice().sort((a, b) => pref(a) - pref(b) || displayName(a.path).length - displayName(b.path).length)[0];
      name = copyStrip(displayName(best.path)).replace(/\s*\([^)]*\)\s*$/, '').trim() || displayName(best.path);
    }
    groups.push({ id: 'g' + anchor, anchor, name, members: members.map(m => m.id), named: !!(overrides.names || {})[anchor] });
  }
  return groups;
}

function aiGroupsOf(items, idx, dsu, link, overrides, aiGroups) {
  const byId = new Map(items.map((it, i) => [it.id, i]));
  const nameOf = new Map();
  for (const g of aiGroups) {
    const list = g.ids.map(id => byId.get(id)).filter(i => i !== undefined);
    for (const i of list.slice(1)) link(list[0], i);
    for (const i of list) if (!nameOf.has(i)) nameOf.set(i, g.name);
  }
  for (const [a, b] of overrides.join || []) if (idx.has(a) && idx.has(b)) dsu.union(idx.get(a), idx.get(b));
  const comps = new Map();
  items.forEach((_, i) => { const r = dsu.find(i); (comps.get(r) || comps.set(r, []).get(r)).push(i); });
  const groups = [];
  for (const list of comps.values()) {
    if (list.length < 2) continue;
    const members = list.map(i => items[i]);
    const anchor = members.map(m => m.path).sort()[0];
    const named = (overrides.names || {})[anchor];
    const votes = new Map(); for (const i of list) { const n = nameOf.get(i); if (n) votes.set(n, (votes.get(n) || 0) + 1); }
    const ai = [...votes].sort((a, b) => b[1] - a[1])[0];
    groups.push({ id: 'g' + anchor, anchor, name: named || (ai && ai[0]) || displayName(members[0].path), members: members.map(m => m.id), named: !!named });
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
