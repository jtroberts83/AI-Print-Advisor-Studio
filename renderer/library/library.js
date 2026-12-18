// Prints Library window: every 3MF, STL and G-code in the user's folders as cards with pictures, plates,
// groups of related files, duplicates, favorites, notes and collections. The data comes from src/library/*.
import { snapshot, View3D } from './draw.js';

const lib = window.advisor.lib;   // the library window's own bridge (preload.js → lib)
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const KIND = { '3mf': '3MF', stl: 'STL', gcode: 'G-code', gcode3mf: 'Sliced 3MF' };
const KIND_ICON = { '3mf': '📦', stl: '🔺', gcode: '🧾', gcode3mf: '🧾' };
const typeOf = (k) => (k === 'gcode3mf' ? 'gcode' : k);

const D = { items: new Map(), groups: [], dupes: { exact: [], model: [], reclaim: 0 }, printed: {}, user: null, folders: [], progress: {}, settings: {}, ai: null };
const pref = JSON.parse(localStorage.getItem('lib.view') || '{}');
const V = { nav: pref.nav || 'all', q: '', types: new Set(pref.types || ['3mf', 'stl', 'gcode']), sort: pref.sort || 'mtime', dir: pref.dir ?? -1,
  zoom: pref.zoom || 210, open: new Set(), sel: null, selPlate: null, english: pref.english ?? true, cats: new Set(pref.cats || []) };
const savePref = () => localStorage.setItem('lib.view', JSON.stringify({ nav: V.nav, types: [...V.types], sort: V.sort, dir: V.dir, zoom: V.zoom, english: V.english, cats: [...V.cats] }));

// ---------- formatting ----------
const fmtSize = (b) => (b >= 1e9 ? `${(b / 1e9).toFixed(1)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : b >= 1e3 ? `${Math.round(b / 1e3)} KB` : `${b} B`);
const fmtDate = (t) => (t ? new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—');
const fmtDateTime = (t) => (t ? new Date(t).toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—');
const fmtTime = (s) => { if (!s) return ''; const h = Math.floor(s / 3600), m = Math.round((s % 3600) / 60); return h ? `${h} h ${m} min` : `${m} min`; };
const fmtDims = (d) => (d && d.length === 3 ? d.map(x => (x >= 100 ? Math.round(x) : +x.toFixed(1))).join(' × ') + ' mm' : '');
const plural = (n, w, ws = w + 's') => `${n.toLocaleString()} ${n === 1 ? w : ws}`;
const src = (f) => (f ? `app://bundle/api/lib/${encodeURIComponent(f)}` : null);
const color = (c) => { const m = /^#?([0-9a-f]{6})/i.exec(c || ''); return m ? '#' + m[1] : '#B8BEC6'; };
const plates = (it) => (it.info && it.info.plates) || [];
const nPlates = (it) => plates(it).length;
const isFav = (it) => !!(D.user && D.user.fav[it.path]);
const printedOf = (it) => D.printed[it.id] || null;

function toast(msg, ms = 3500) {
  const t = $('toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, ms);
}
async function guard(p) { try { return await p; } catch (e) { toast(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')); return null; } }

// the best picture of a file: the drawn view of the whole model, then an embedded picture
function picOf(it, groupMate = true) {
  if (it.ov) return { url: src(it.ov), drawn: true };
  if (it.cover) return { url: src(it.cover) };
  if (it.pics && it.pics.length) return { url: src(it.pics[0].file) };
  if (groupMate && (it.kind === 'gcode' || it.kind === 'gcode3mf')) {   // a G-code without a picture: its project's
    const g = groupOf(it);
    if (g) for (const id of g.members) { const o = D.items.get(id); if (o && o !== it && o.kind === '3mf') { const p = picOf(o, false); if (p) return p; } }
  }
  return null;
}
function platePic(it, n) {
  const p = (it.pics || []).find(x => x.plate === n);
  if (p) return src(p.file);
  if (it.ovPlates && it.ovPlates[n]) return src(it.ovPlates[n]);
  return null;
}
// the AI's English name, shown when the file's own name is in another language (or says nothing)
const aiName = (it) => (V.english && it.ai && it.ai.en && (it.ai.lang !== 'en' || /^meshy|^[0-9a-f]{12,}|^model\b|^untitled/i.test(it.name)) ? it.ai.en : null);
const titleOf = (it) => aiName(it) || it.name;
let kindIndex = new Map();
let groupIndex = new Map();
const groupOf = (it) => groupIndex.get(it.id) || null;

// ---------- filtering and sorting ----------
function textOf(it) {
  const i = it.info || {};
  const a = it.ai || {}, k = kindIndex.get(it.id);
  return [it.name, it.file, i.title, i.designer, (i.objects || []).join(' '), (D.user.notes[it.path] || ''), it.zip ? it.zip.split(/[\\/]/).pop() : '',
    a.en, a.what, a.looks, a.category, k ? k.name : ''].join(' ').toLowerCase();
}
function inNav(it) {
  const n = V.nav;
  if (n === 'all' || n === 'dupes') return true;
  if (n === 'fav') return isFav(it);
  if (n === 'printed') return !!printedOf(it);
  if (n === 'unprinted') return !printedOf(it) && it.kind !== 'stl';
  if (n === 'recent') return Date.now() - Math.max(it.birth || 0, it.mtime || 0) < 30 * 864e5;
  if (n.startsWith('col:')) { const c = D.user.collections.find(x => x.id === n.slice(4)); return !!c && c.items.includes(it.path); }
  if (n.startsWith('folder:')) return it.root === n.slice(7);
  if (n.startsWith('kind:')) { const k = kindIndex.get(it.id); return !!k && k.name === n.slice(5); }
  if (n.startsWith('cat:')) { const k = kindIndex.get(it.id); return !!k && k.category === n.slice(4); }
  return true;
}
function visible() {
  const q = V.q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return [...D.items.values()].filter(it => V.types.has(typeOf(it.kind)) && inNav(it) && (!q.length || q.every(w => textOf(it).includes(w))));
}
const SORTS = {
  mtime: (it) => it.mtime || 0, birth: (it) => it.birth || 0, size: (it) => it.size || 0,
  plates: (it) => nPlates(it), time: (it) => (it.info && it.info.time) || 0, name: (it) => titleOf(it).toLowerCase(),
};
function cmp(a, b) {
  const f = SORTS[V.sort] || SORTS.mtime;
  const x = f(a), y = f(b);
  if (x === y) return titleOf(a).localeCompare(titleOf(b));
  return (typeof x === 'string' ? x.localeCompare(y) : x - y) * V.dir;
}
// a group sorts by its best member
function groupRank(members) { return members.slice().sort(cmp)[0]; }

// ---------- cards ----------
function kindChip(it) { return `<span class="kind k-${it.kind}">${KIND[it.kind]}</span>`; }
function swatches(it, max = 8) {
  const f = (it.info && it.info.filaments) || [];
  if (!f.length) return '';
  return `<span class="sw" title="${esc(f.map(x => `${x.slot}: ${x.type || ''} ${color(x.color)}`).join('\n'))}">${f.slice(0, max).map(x => `<i style="background:${color(x.color)}"></i>`).join('')}${f.length > max ? `<span>+${f.length - max}</span>` : ''}</span>`;
}
function thumbHtml(it) {
  const p = picOf(it);
  if (p) return `<img src="${p.url}" alt="" loading="lazy" draggable="false" class="${p.drawn ? '' : 'pic'}">${it.drawing ? '<span class="spin" title="Drawing the picture…"></span>' : ''}`;
  if (it.st === 'new' || it.drawing) return `<div class="ph"><span class="big">${KIND_ICON[it.kind]}</span>Reading…</div><span class="spin"></span>`;
  if (it.st === 'err') return `<div class="ph"><span class="big">⚠️</span>Can't read it</div>`;
  return `<div class="ph"><span class="big">${KIND_ICON[it.kind]}</span>No picture</div>`;
}
function cardHtml(it) {
  const n = nPlates(it), pr = printedOf(it), fav = isFav(it), i = it.info || {};
  let strip = '';
  if (n > 1) {
    const max = Math.max(3, Math.floor((V.zoom - 16) / 34) - 1);
    strip = `<div class="strip">${plates(it).slice(0, n > max ? max - 1 : max).map(p => {
      const u = platePic(it, p.index);
      return `<span class="pl" data-plate="${p.index}" title="Plate ${p.index}${p.name ? `: ${esc(p.name)}` : ''}">${u ? `<img src="${u}" alt="" loading="lazy" draggable="false">` : p.index}</span>`;
    }).join('')}${n > max ? `<span class="pl more" data-more="1">+${n - max + 1}</span>` : ''}</div>`;
  }
  const facts = [fmtSize(it.size), fmtDate(it.mtime)];
  const row = [swatches(it), i.time ? `<span>⏱ ${fmtTime(i.time)}</span>` : '', i.grams ? `<span>${Math.round(i.grams)} g</span>` : ''].filter(Boolean).join('');
  return `<div class="thumb">${thumbHtml(it)}${kindChip(it)}${it.zip ? '<span class="zipb" title="Inside a zip">ZIP</span>' : ''}
      ${n > 1 ? `<span class="badge">${n} plates</span>` : ''}
      ${pr ? `<span class="printed" title="Printed ${plural(pr.count, 'time')}, last ${fmtDate(pr.last)}">✓ ${pr.count > 1 ? `${pr.count}×` : 'Printed'}</span>` : ''}
      <button class="fav ${fav ? 'on' : ''}" data-fav="1" title="${fav ? 'Remove from favorites' : 'Add to favorites'}" aria-label="Favorite" aria-pressed="${fav}">${fav ? '★' : '☆'}</button></div>
    ${strip}
    <div class="meta"><div class="nm" title="${esc(it.file)}">${esc(titleOf(it))}</div>${aiName(it) ? `<div class="orig" title="The file's own name">${esc(it.name)}</div>` : ''}
      <div class="sub">${facts.map(esc).join('<span aria-hidden="true">·</span>')}</div>
      ${it.st === 'err' ? `<div class="row err">${esc(it.err || "Can't read this file")}</div>` : `<div class="row">${row}</div>`}</div>`;
}
const cardCache = new Map();
function card(it) {
  const sig = JSON.stringify([it.st, it.ov, it.cover, it.pics, it.ovPlates, it.drawing, isFav(it), printedOf(it), it.name, it.mtime, V.zoom, (groupOf(it) || {}).id, aiName(it)]);
  let c = cardCache.get(it.id);
  if (c && c.sig === sig) { c.el.classList.toggle('sel', V.sel === it.id); return c.el; }
  const el = c ? c.el : document.createElement('article');
  el.className = 'card' + (V.sel === it.id ? ' sel' : '');
  el.dataset.id = it.id;
  el.draggable = true;
  el.tabIndex = 0;
  el.innerHTML = cardHtml(it);
  cardCache.set(it.id, { el, sig });
  return el;
}
function groupCard(g, members) {
  const el = document.createElement('article');
  el.className = 'card group' + (V.open.has(g.id) ? ' open' : '');
  el.dataset.g = g.id;
  el.tabIndex = 0;
  const pics = members.map(m => picOf(m)).filter(Boolean).slice(0, 4);
  const kinds = {};
  for (const m of members) kinds[KIND[m.kind]] = (kinds[KIND[m.kind]] || 0) + 1;
  const anyPrinted = members.some(m => printedOf(m));
  const plateTotal = members.reduce((s, m) => s + Math.max(1, nPlates(m)), 0);
  el.innerHTML = `<div class="thumb"><div class="mosaic n${pics.length}">${pics.map(p => `<div><img src="${p.url}" alt="" loading="lazy" draggable="false"></div>`).join('') || `<div class="ph"><span class="big">🗂️</span></div>`}</div>
      <span class="gcount">${members.length} files</span>${anyPrinted ? '<span class="printed">✓ Printed</span>' : ''}</div>
    <div class="meta"><div class="nm" title="${esc(g.name)}">🗂️ ${esc(g.name)}</div>
      <div class="sub">${Object.entries(kinds).map(([k, n]) => `${n} ${k}`).join(' · ')}${plateTotal > members.length ? ` · ${plateTotal} plates` : ''}</div>
      <div class="row">${V.open.has(g.id) ? 'Click to close' : 'Click to open'}</div></div>`;
  return el;
}

// ---------- the grid ----------
let drawQueued = false;
function renderSoon() { if (drawQueued) return; drawQueued = true; requestAnimationFrame(() => { drawQueued = false; render(); }); }
function render() {
  document.documentElement.style.setProperty('--card', V.zoom + 'px');
  document.documentElement.style.setProperty('--cardsz', V.zoom + 'px');
  renderSide();
  const grid = $('grid'), empty = $('empty');
  if (!D.folders.length) { grid.replaceChildren(); $('crumb').innerHTML = ''; renderFirstRun(); return; }
  empty.hidden = true;
  const list = visible();
  const scroll = $('main').scrollTop;
  const frag = [];
  if (V.nav === 'dupes') frag.push(...dupesView(list));
  else {
    const flat = V.q.trim() || D.user.mode === 'none';
    const used = new Set();
    const entries = [];
    if (!flat) {
      const vis = new Set(list.map(i => i.id));
      for (const g of D.groups) {
        const members = g.members.map(id => D.items.get(id)).filter(m => m && vis.has(m.id));
        if (members.length < 2) continue;
        members.sort(cmp);
        members.forEach(m => used.add(m.id));
        entries.push({ g, members, rank: groupRank(members) });
      }
    }
    for (const it of list) if (!used.has(it.id)) entries.push({ it, rank: it });
    entries.sort((a, b) => cmp(a.rank, b.rank));
    for (const e of entries) {
      if (!e.g) { frag.push(card(e.it)); continue; }
      frag.push(groupCard(e.g, e.members));
      if (V.open.has(e.g.id)) frag.push(groupPanel(e.g, e.members));
    }
    const groupsShown = entries.filter(e => e.g).length;
    $('crumb').innerHTML = `<b>${esc(navTitle())}</b><span class="muted">${plural(list.length, 'file')}${groupsShown ? ` · ${plural(groupsShown, 'group')}` : ''}${list.length ? ` · ${fmtSize(list.reduce((s, i) => s + (i.size || 0), 0))}` : ''}</span>`;
    if (!list.length) {
      empty.hidden = false;
      empty.innerHTML = D.items.size ? `<h2>Nothing here</h2><p>No files match${V.q ? ` “${esc(V.q)}”` : ''} in ${esc(navTitle())}.</p>` : `<h2>Looking for print files…</h2><p>3MF, STL and G-code files (also inside zips) in your folders show up here as they're found.</p>`;
    }
  }
  grid.replaceChildren(...frag);
  $('main').scrollTop = scroll;
  renderProgress();
}
function groupPanel(g, members) {
  const el = document.createElement('section');
  el.className = 'gpanel';
  el.dataset.gp = g.id;
  el.innerHTML = `<div class="gh"><b>🗂️ ${esc(g.name)}</b><span class="muted">${plural(members.length, 'file')}</span><span class="sp"></span>
    <button class="btn small" data-grename="${esc(g.anchor)}">Rename group</button><button class="btn small" data-gclose="${esc(g.id)}">Close</button></div><div class="grid"></div>`;
  el.querySelector('.grid').append(...members.map(card));
  return el;
}
function navTitle() {
  const n = V.nav;
  if (n.startsWith('col:')) { const c = D.user.collections.find(x => x.id === n.slice(4)); return c ? c.name : 'Collection'; }
  if (n.startsWith('folder:')) return n.slice(7).split(/[\\/]/).pop() || n.slice(7);
  if (n.startsWith('kind:')) return n.slice(5);
  if (n.startsWith('cat:')) return n.slice(4);
  return { all: 'All print files', fav: 'Favorites', printed: 'Printed', unprinted: 'Not printed yet', recent: 'Added in the last 30 days', dupes: 'Duplicates' }[n] || 'All print files';
}

function dupesView(list) {
  const vis = new Set(list.map(i => i.id));
  const out = [];
  const set = (s, title) => {
    const items = s.items.map(id => D.items.get(id)).filter(i => i && vis.has(i.id));
    if (items.length < 2) return null;
    const el = document.createElement('section');
    el.className = 'dset';
    el.innerHTML = `<h4>${title(items)}</h4><div class="drow"></div>`;
    el.querySelector('.drow').append(...items.map(it => {
      const w = document.createElement('div');
      w.append(card(it).cloneNode(true));   // a file can be in both lists
      const where = document.createElement('div'); where.className = 'where'; where.textContent = it.zip ? `${it.zip} › ${it.entry}` : it.path;
      w.append(where);
      return w;
    }));
    return el;
  };
  const ex = D.dupes.exact.map(s => set(s, (items) => `Exact copies <span class="muted">${plural(items.length, 'file')} · identical bytes · ${fmtSize(items[0].size)} each</span>`)).filter(Boolean);
  const md = D.dupes.model.map(s => set(s, (items) => `Same model <span class="muted">${plural(items.length, 'file')} · ${[...new Set(items.map(i => KIND[i.kind]))].join(', ')} · the same 3D shape, files differ</span>`)).filter(Boolean);
  $('crumb').innerHTML = `<b>Duplicates</b><span class="muted">${plural(ex.length, 'set')} of exact copies (${fmtSize(D.dupes.reclaim)} could be freed) · ${plural(md.length, 'set')} with the same model</span>`;
  const head = (t, p) => { const h = document.createElement('div'); h.className = 'dsec'; h.innerHTML = `<h3>${t}</h3><p>${p}</p>`; return h; };
  if (ex.length) out.push(head('Exact copies', 'The same file saved more than once (names don’t matter: the bytes are compared). Keep one; nothing is removed unless you click Move to Recycle Bin in a file’s details.'), ...ex);
  if (md.length) out.push(head('Same model, different file', 'Files whose 3D shapes match exactly (same triangles, size and surface area): a re-saved project, or an STL and the project made from it. Their settings, colours or plates can differ.'), ...md);
  $('empty').hidden = !!out.length;
  if (!out.length) $('empty').innerHTML = '<h2>No duplicates</h2><p>No two files are the same.</p>';
  return out;
}

// ---------- sidebar ----------
function renderSide() {
  if (!D.user) return;
  const all = [...D.items.values()];
  const count = (f) => all.filter(f).length;
  const nav = (key, ic, name, n, extra = '') => `<button class="nav ${V.nav === key ? 'on' : ''}" data-nav="${esc(key)}"${extra}><span class="ic">${ic}</span><span class="nm">${esc(name)}</span>${n != null ? `<span class="n">${n.toLocaleString()}</span>` : ''}</button>`;
  const dupN = D.dupes.exact.length + D.dupes.model.length;
  let h = `<h3>Library</h3>`
    + nav('all', '🗂️', 'All print files', all.length)
    + nav('fav', '★', 'Favorites', Object.keys(D.user.fav).length ? count(isFav) : 0)
    + nav('printed', '✓', 'Printed', count(i => !!printedOf(i)))
    + nav('unprinted', '○', 'Not printed yet', count(i => !printedOf(i) && i.kind !== 'stl'))
    + nav('recent', '🆕', 'Added last 30 days', count(i => Date.now() - Math.max(i.birth || 0, i.mtime || 0) < 30 * 864e5))
    + nav('dupes', '⧉', 'Duplicates', dupN);
  h += aiSide(all, nav);
  h += `<h3>Collections <button class="linkbtn" data-newcol="1" title="New collection">+ New</button></h3>`;
  if (!D.user.collections.length) h += `<p class="muted" style="margin:2px 8px;font-size:12.5px">Make one, then drag cards onto it (or use “Add to collection” in a file’s details).</p>`;
  for (const c of D.user.collections) h += nav('col:' + c.id, '🏷️', c.name, c.items.filter(p => all.some(i => i.path === p)).length, ` data-col="${esc(c.id)}"`).replace('</button>', `<span class="x" data-colmenu="${esc(c.id)}" title="Rename or delete" role="button">⋯</span></button>`);
  h += `<h3>Folders <button class="linkbtn" data-rescan="1" title="Look for new and changed files now">Rescan</button></h3>`;
  for (const f of D.folders) h += nav('folder:' + f, '📁', f.split(/[\\/]/).pop() || f, count(i => i.root === f), ` title="${esc(f)}"`).replace('</button>', `<span class="x" data-rmfolder="${esc(f)}" title="Stop showing this folder" role="button">✕</span></button>`);
  h += `<button class="btn small add" data-addfolder="1">+ Add folder…</button>`;
  $('side').innerHTML = h;
}
const langName = (c) => { try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(c); } catch { return c; } };
function aiSide(all, nav) {
  const A = D.ai || {};
  let h = `<h3>AI sort${A.sort ? ` <button class="linkbtn" data-aimenu="1" title="More">⋯</button>` : ''}</h3>`;
  if (A.progress) {
    const p = A.progress;
    const txt = p.phase === 'look' ? `Looking at ${p.done.toLocaleString()} of ${p.total.toLocaleString()} files…` : p.phase === 'group' ? (p.total ? `Grouping and sorting: part ${Math.min(p.done + 1, p.total)} of ${p.total}…` : 'Grouping and sorting…') : 'Finishing…';
    return h + `<div class="aibox"><div>${txt}</div>${p.total && p.phase !== 'done' ? `<span class="bx"><i style="width:${Math.round(100 * p.done / p.total)}%"></i></span>` : '<span class="spin" style="position:static"></span>'}
      <button class="btn small" data-aistop="1">Stop</button></div>`;
  }
  if (!A.sort && A.looked) return h + `<div class="aibox"><p class="muted">Claude has looked at ${plural(A.looked, 'file')} (kept), but the grouping step didn’t finish${A.problem && A.problem.message ? `: ${esc(A.problem.message)}` : '.'}</p>
    <button class="btn small primary" data-ai="1">✨ Finish grouping…</button></div>`;
  if (!A.sort) return h + `<div class="aibox"><p class="muted">Claude looks at every file's picture and name: finds the same design under different names or languages, translates names to English, and sorts everything into kinds of things.</p>
    <button class="btn small primary" data-ai="1">✨ AI sort…</button></div>`;
  if (A.problem && A.problem.unsorted) h += `<div class="aibox"><p class="muted">${plural(A.problem.unsorted, 'file isn’t', 'files aren’t')} grouped yet: the last try failed${A.problem.message ? ` (${esc(A.problem.message)})` : ''}.</p><button class="btn small" data-ai="1">✨ Try again…</button></div>`;
  else if (A.pending) h += `<div class="aibox"><button class="btn small" data-ai="1">✨ Sort ${plural(A.pending, 'new file')}…</button></div>`;
  h += `<label class="aitoggle"><input type="checkbox" data-english="1" ${V.english ? 'checked' : ''}> English names</label>`;
  const cats = new Map();
  for (const k of A.sort.kinds) (cats.get(k.category) || cats.set(k.category, []).get(k.category)).push(k);
  const vis = (ids) => ids.filter(id => { const it = D.items.get(id); return it && V.types.has(typeOf(it.kind)); }).length;
  for (const [c, kinds] of [...cats].sort((a, b) => a[0].localeCompare(b[0]))) {
    const open = V.cats.has(c);
    const n = kinds.reduce((t, k) => t + vis(k.ids), 0);
    if (!n) continue;
    h += nav('cat:' + c, open ? '▾' : '▸', c, n, ` data-cat="${esc(c)}"`);
    if (open) for (const k of kinds.slice().sort((a, b) => a.name.localeCompare(b.name))) { const m = vis(k.ids); if (m) h += nav('kind:' + k.name, '', k.name, m).replace('class="nav ', 'class="nav sub '); }
  }
  return h;
}

// pictures that look almost the same (crop to the model, scale, compare a 64-bit difference hash): a hint for the AI
async function similarPairs() {
  const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
  const small = document.createElement('canvas'); small.width = 9; small.height = 8;
  const sx = small.getContext('2d', { willReadFrequently: true });
  const hashes = [];
  const t0 = performance.now();
  const list = [...D.items.values()].filter(it => it.ov);   // only the app's own drawings: same camera and lighting for every file
  const load = (it) => { const img = new Image(); img.src = src(it.ov); return img.decode().then(() => img, () => null); };
  for (let k = 0; k < list.length; k += 32) {
    const imgs = await Promise.all(list.slice(k, k + 32).map(load));
    imgs.forEach((img, n) => {
      if (!img) return;
      const W = Math.min(96, img.naturalWidth), H = Math.round(W * img.naturalHeight / img.naturalWidth);
      cv.width = W; cv.height = H; cx.clearRect(0, 0, W, H); cx.drawImage(img, 0, 0, W, H);
      const d = cx.getImageData(0, 0, W, H).data;
      let x0 = W, y0 = H, x1 = -1, y1 = -1;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (d[(y * W + x) * 4 + 3] > 24) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      if (x1 < x0) return;
      sx.fillStyle = '#000'; sx.fillRect(0, 0, 9, 8);
      sx.drawImage(cv, x0, y0, x1 - x0 + 1, y1 - y0 + 1, 0, 0, 9, 8);
      const q = sx.getImageData(0, 0, 9, 8).data;
      const lum = (x, y) => { const i = (y * 9 + x) * 4; return q[i] * 0.3 + q[i + 1] * 0.59 + q[i + 2] * 0.11; };
      let a = 0, b = 0;
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const bit = lum(x, y) > lum(x + 1, y) ? 1 : 0; const i = y * 8 + x; if (i < 32) a = (a | (bit << i)) >>> 0; else b = (b | (bit << (i - 32))) >>> 0; }
      hashes.push({ id: list[k + n].id, a, b, r: (x1 - x0 + 1) / (y1 - y0 + 1) });
    });
  }
  const pop = (v) => { v -= (v >>> 1) & 0x55555555; v = (v & 0x33333333) + ((v >>> 2) & 0x33333333); return (((v + (v >>> 4)) & 0xF0F0F0F) * 0x1010101) >>> 24; };
  const pairs = [];
  for (let i = 0; i < hashes.length; i++) for (let j = i + 1; j < hashes.length; j++) {
    const x = hashes[i], y = hashes[j];
    if (Math.abs(Math.log(x.r / y.r)) > 0.25) continue;
    if (pop(x.a ^ y.a) + pop(x.b ^ y.b) <= 8) pairs.push([x.id, y.id]);
  }
  console.log(`library: compared ${hashes.length} pictures in ${Math.round(performance.now() - t0)} ms, ${pairs.length} look alike`);
  return pairs.slice(0, 2000);
}

const aiCost = (u) => (u < 0.05 ? 'under $0.05' : `about $${u.toFixed(2)}`);
// everything was looked at already: only the (text-only) grouping step is asked, the same for Quick and Thorough
function aiGroupDialog(est) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog'); d.className = 'aidlg';
    const g = est.thorough;
    d.innerHTML = `<form method="dialog"><h3>✨ AI sort</h3>
      <p>Claude has already looked at all ${plural(g.total, 'file')}; those results are kept and aren’t paid for again.</p>
      <p>This run only groups and sorts ${g.group === g.total ? 'them' : `the ${plural(g.group, 'file')} whose part changed or wasn’t finished`}, in parts by category: ${aiCost(g.usd)} (Claude Sonnet, text only).</p>
      <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px"><button class="btn" value="">Cancel</button><button class="btn primary" value="thorough">Group and sort</button></div></form>`;
    document.body.append(d);
    d.addEventListener('close', () => { resolve(d.returnValue || null); d.remove(); });
    d.showModal();
  });
}
function aiDialog(est) {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.className = 'aidlg';
    const q = est.quick, t = est.thorough;
    const cost = aiCost;
    d.innerHTML = `<form method="dialog"><h3>✨ AI sort</h3>
      <p>Claude looks at the picture and name of ${q.look === q.total ? plural(q.total, 'file') : `${plural(q.look, 'new or changed file')} (${q.total.toLocaleString()} in all)`}, then:</p>
      <ul><li>groups the same design even when names differ, are in another language, or the pictures are from another angle;</li>
      <li>translates file names to English (the original stays visible);</li><li>sorts every file into kinds of things, like “Toolhead Service Stations”.</li></ul>
      ${est.waiting ? `<p class="muted">${plural(est.waiting, 'file is', 'files are')} still being read and will be left for a later run.</p>` : ''}
      <p class="muted">The pictures and file names (not the files) are sent to Anthropic with your API key. Results are kept, so a later run only looks at new files.</p>
      <div class="choices">
        <button class="btn" value="quick"><b>Quick</b><span>Claude Haiku · ${cost(q.usd)}</span></button>
        <button class="btn primary" value="thorough"><b>Thorough</b><span>Claude Sonnet · ${cost(t.usd)} · better at recognising objects</span></button>
      </div><div style="display:flex;justify-content:flex-end;margin-top:10px"><button class="btn" value="">Cancel</button></div></form>`;
    document.body.append(d);
    d.addEventListener('close', () => { resolve(d.returnValue || null); d.remove(); });
    d.showModal();
  });
}
function notice(title, text) {
  const d = document.createElement('dialog'); d.className = 'aidlg';
  d.innerHTML = `<form method="dialog"><h3>${esc(title)}</h3><p>${esc(text)}</p><div style="display:flex;justify-content:flex-end"><button class="btn primary" value="ok">OK</button></div></form>`;
  document.body.append(d); d.addEventListener('close', () => d.remove()); d.showModal();
}
async function aiStart(force = false) {
  const est = await guard(lib.aiEstimate(force));
  if (!est) return;
  if (est.chat) return notice('AI sort needs the Claude API', 'AI mode is set to “Claude chat” in Settings. AI sort sends many small requests, so it needs an Anthropic API key: switch the AI mode in the main window’s Settings.');
  if (!est.hasKey) return notice('Add your API key first', 'AI sort uses your Anthropic API key. Add it in the main window’s Settings, then try again.');
  if (!est.quick.total) return notice('Nothing to sort yet', 'Wait until the library has read your files.');
  if (!est.quick.look && !est.quick.group) {   // nothing new and every part's answer is kept
    if (D.ai && D.ai.sort) { $('mode').value = 'ai'; lib.user({ mode: 'ai' }); toast('Nothing new to sort: showing the AI groups.'); return; }
  }
  const level = est.quick.look ? await aiDialog(est) : await aiGroupDialog(est);
  if (!level) return;
  toast('Comparing pictures…', 60000);
  const pairs = await similarPairs();
  toast('AI sort started. You can keep using the library.');
  let r;
  try { r = await lib.aiRun(level, pairs, force); } catch (e) {
    const msg = String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
    return notice('AI sort didn’t finish', `${msg}\n\nWhat Claude found about each file is kept, so trying again won’t pay for that part again.`);
  }
  if (r.cancelled) toast('AI sort stopped. What it had found so far is kept.', 6000);
  else if (r.unsorted || r.failed) notice('AI sort partly done', `${plural(r.groups, 'group')} and ${plural(r.kinds, 'kind')} of things are ready.${r.failed ? ` ${plural(r.failed, 'file')} couldn’t be looked at.` : ''}${r.unsorted ? ` ${plural(r.unsorted, 'file isn’t', 'files aren’t')} grouped yet.` : ''}${r.problem ? ` (${r.problem})` : ''} Use “Try again” in the AI sort panel later: only the unfinished part is asked again.`);
  else toast(`AI sort done: ${plural(r.groups, 'group')}, ${plural(r.kinds, 'kind')} of things.`, 7000);
}

async function renderFirstRun() {
  const empty = $('empty');
  empty.hidden = false;
  const sugg = await lib.suggest();
  const label = { downloads: 'Downloads', documents: 'Documents', desktop: 'Desktop' };
  empty.innerHTML = `<h2>Where are your print files?</h2>
    <p>Pick the folders you download or save 3D prints to. The library finds every 3MF, STL and G-code in them and in their subfolders, including inside zip files. Your files aren’t moved or changed.</p>
    <div class="sugg">${sugg.map(s => `<button class="btn" data-addfolder="${esc(s.path)}">${label[s.key]} <span>${esc(s.path)}</span></button>`).join('')}</div>
    <button class="btn primary" data-addfolder="1">Choose a folder…</button>`;
}
function renderProgress() {
  const p = D.progress || {};
  const el = $('progress');
  const drawing = [...D.items.values()].filter(i => i.drawing).length;
  if (p.phase === 'scanning') el.innerHTML = '<span class="spin" style="position:static"></span> Looking for files…';
  else if (p.phase === 'reading' && p.total) el.innerHTML = `Reading ${p.done.toLocaleString()} of ${p.total.toLocaleString()} <span class="bx"><i style="width:${Math.round(100 * p.done / p.total)}%"></i></span>`;
  else if (drawing) el.textContent = `Drawing ${plural(drawing, 'picture')}…`;
  else el.textContent = D.items.size ? `${plural(D.items.size, 'file')} · up to date` : '';
}

// ---------- details panel ----------
let view3d = null;
function closeDetail() { V.sel = null; V.selPlate = null; if (view3d) { view3d.dispose(); view3d = null; } $('detail').hidden = true; renderSoon(); }
function select(id, plate = null) {
  if (view3d) { view3d.dispose(); view3d = null; }
  V.sel = id; V.selPlate = plate;
  renderDetail();
  for (const c of document.querySelectorAll('.card.sel')) c.classList.remove('sel');
  for (const c of document.querySelectorAll(`.card[data-id="${id}"]`)) c.classList.add('sel');
}
function renderDetail() {
  const it = D.items.get(V.sel);
  const el = $('detail');
  if (!it) { el.hidden = true; return; }
  el.hidden = false;
  const i = it.info || {}, pr = printedOf(it), g = groupOf(it), n = nPlates(it);
  const plate = V.selPlate;
  const big = plate === '3d' ? null : plate ? platePic(it, plate) : (picOf(it) || {}).url;
  const tabs = [];
  if (n > 1 || picOf(it)) tabs.push(`<button class="txt ${!plate ? 'on' : ''}" data-view="">Overview</button>`);
  if (n > 1) for (const p of plates(it)) { const u = platePic(it, p.index); tabs.push(`<button class="${plate === p.index ? 'on' : ''}" data-view="${p.index}" title="Plate ${p.index}${p.name ? `: ${esc(p.name)}` : ''}">${u ? `<img src="${u}" alt="">` : ''}${p.index}</button>`); }
  if (it.kind === 'stl' || (it.kind === '3mf' && i.tris)) tabs.push(`<button class="txt ${plate === '3d' ? 'on' : ''}" data-view="3d" title="Turn it around in 3D">3D</button>`);
  const plateInfo = plate && plate !== '3d' ? plates(it).find(p => p.index === plate) : null;
  const facts = [];
  const add = (k, v) => { if (v !== null && v !== undefined && v !== '') facts.push(`<dt>${k}</dt><dd>${v}</dd>`); };
  add('Type', `${KIND[it.kind]}${i.sliced && it.kind === '3mf' ? ' (sliced, with G-code inside)' : ''}`);
  if (n) add('Plates', n > 1 ? `${n}${plates(it).some(p => p.name) ? ': ' + plates(it).map(p => esc(p.name || `Plate ${p.index}`)).join(', ') : ''}` : '1');
  if (plateInfo) add(`Plate ${plateInfo.index}`, [plateInfo.objects ? plural(plateInfo.objects, 'object') : '', plateInfo.time ? fmtTime(plateInfo.time) : '', plateInfo.grams ? `${Math.round(plateInfo.grams)} g` : ''].filter(Boolean).join(' · '));
  if (i.objectCount) add('Objects', `${i.objectCount}${i.objects && i.objects.length ? `<div class="objs">${i.objects.map(esc).join('<br>')}</div>` : ''}`);
  else if (i.objects && i.objects.length) add('Objects', `${i.objects.length}<div class="objs">${i.objects.map(esc).join('<br>')}</div>`);
  if (i.filaments && i.filaments.length) add('Filaments', i.filaments.map(f => `<div class="fil"><i style="background:${color(f.color)}"></i>${f.slot}. ${esc(f.type || '')} <span class="muted">${color(f.color).toUpperCase()}${f.grams ? ` · ${Math.round(f.grams)} g` : ''}</span></div>`).join(''));
  if (i.time) add('Print time', `${fmtTime(i.time)}${i.grams ? ` · ${Math.round(i.grams)} g of filament` : ''}`);
  if (i.layers) add('Layers', `${i.layers}${i.height ? ` · ${i.height} mm tall` : ''}`);
  if (i.dims) add('Size', fmtDims(i.dims) + (Math.max(...i.dims) < 2 ? ' <span class="muted">(very small: the file may be in metres or inches)</span>' : ''));
  if (i.tris) add('Triangles', i.tris.toLocaleString());
  if (i.printer) add('Set up for', esc(i.printer));
  if (i.title && i.title !== it.name) add('Title', esc(i.title));
  if (i.designer) add('Designer', esc(i.designer));
  if (i.application || i.slicer) add('Made with', esc((i.application || i.slicer).replace(/-/g, ' ')));
  add('File size', fmtSize(it.size));
  add('Created', fmtDateTime(it.birth));
  add('Modified', fmtDateTime(it.mtime));
  add('Location', it.zip ? `${esc(it.zip)}<br><span class="muted">inside the zip: ${esc(it.entry)}</span>` : esc(it.path.replace(/[\\/][^\\/]+$/, '')));
  // duplicates
  const exact = D.dupes.exact.find(s => s.items.includes(it.id)), same = D.dupes.model.find(s => s.items.includes(it.id));
  const others = (s) => s.items.filter(x => x !== it.id).map(id => D.items.get(id)).filter(Boolean);
  const miniList = (list) => list.map(o => { const p = picOf(o); return `<div class="mini" data-goto="${o.id}" role="button" tabindex="0">${p ? `<img src="${p.url}" alt="">` : '<img alt="">'}<div class="t"><div>${esc(titleOf(o))} <span class="muted">${KIND[o.kind]}</span></div><div class="muted" title="${esc(o.path)}">${esc(o.zip ? o.zip + ' › ' + o.entry : o.path)}</div></div></div>`; }).join('');
  const col = D.user.collections.filter(c => c.items.includes(it.path));
  const canAdvisor = (it.kind === '3mf' || it.kind === 'stl');
  const a = it.ai, kd = kindIndex.get(it.id);
  el.innerHTML = `<div class="dh"><div style="flex:1;min-width:0"><h2>${esc(titleOf(it))}</h2><div class="file">${esc(it.file)}</div></div>
      <button class="btn icon fav ${isFav(it) ? 'on' : ''}" style="position:static;opacity:1" data-dfav="1" title="Favorite" aria-pressed="${isFav(it)}">${isFav(it) ? '★' : '☆'}</button>
      <button class="btn icon" data-close="1" aria-label="Close details">✕</button></div>
    <div class="dview" id="dview">${plate === '3d' ? '<canvas id="d3"></canvas><span class="hint" id="d3hint">Loading the model…</span>' : big ? `<img src="${big}" alt="">` : `<div class="ph muted">${it.st === 'err' ? esc(it.err) : 'No picture'}</div>`}</div>
    ${tabs.length > 1 ? `<div class="dtabs">${tabs.join('')}</div>` : ''}
    <div class="dact">
      ${it.kind !== 'gcode' ? `<button class="btn primary" data-open="orca" ${D.settings.orca ? '' : 'disabled title="Set the Snapmaker Orca location in Settings"'}>Open in Snapmaker Orca</button>` : ''}
      ${D.settings.bambu && it.kind !== 'gcode' ? '<button class="btn" data-open="bambu">Open in Bambu Studio</button>' : ''}
      ${canAdvisor ? '<button class="btn" data-open="advisor" title="Open it in this app\'s main window to check and improve the print">Load into the Advisor</button>' : ''}
      <button class="btn" data-open="folder">Show in folder</button>
    </div>
    ${a ? `<div class="dsect ai"><h4>✨ AI</h4><div>${esc(a.en)}${a.lang && a.lang !== 'en' ? ` <span class="muted">(name translated from ${esc(langName(a.lang))})</span>` : ''}</div>
      <div class="muted">${esc(a.looks || a.what || '')}</div>${kd ? `<div class="tags" style="margin-top:6px"><button class="tag" data-nav="cat:${esc(kd.category)}">${esc(kd.category)}</button><button class="tag" data-nav="kind:${esc(kd.name)}">${esc(kd.name)}</button></div>` : ''}</div>` : ''}
    <div class="dsect"><h4>History</h4>${pr ? `<div class="okline">✓ Printed ${plural(pr.count, 'time')}</div><div class="muted">Last on ${fmtDateTime(pr.last)}${pr.lastStatus ? ` (${esc(String(pr.lastStatus).replace(/_/g, ' '))})` : ''}</div>` : `<div class="muted">${it.kind === 'stl' ? 'STL files are sliced before printing, so prints are listed on the project or G-code.' : 'Not in the printers’ history.'}</div>`}</div>
    ${g ? `<div class="dsect"><h4>Group: ${esc(g.name)}</h4>${miniList(g.members.filter(x => x !== it.id).map(id => D.items.get(id)).filter(Boolean))}
      <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap"><button class="btn small" data-detach="1">Take this file out of the group</button><button class="btn small" data-grename="${esc(g.anchor)}">Rename group</button></div></div>` : ''}
    ${exact ? `<div class="dsect"><h4>Exact copies (${others(exact).length})</h4>${miniList(others(exact))}</div>` : ''}
    ${same ? `<div class="dsect"><h4>Same model in other files (${others(same).length})</h4>${miniList(others(same))}</div>` : ''}
    <div class="dsect"><h4>Collections</h4><div class="tags">${col.map(c => `<span class="tag">${esc(c.name)}<button data-uncol="${esc(c.id)}" aria-label="Remove from ${esc(c.name)}">✕</button></span>`).join('')}
      <select id="addcol" aria-label="Add to collection"><option value="">Add to collection…</option>${D.user.collections.filter(c => !col.includes(c)).map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}<option value="+">+ New collection…</option></select></div></div>
    <div class="dsect note"><h4>Notes</h4><textarea id="note" placeholder="Your notes: settings that worked, who it's for, what to change…">${esc(D.user.notes[it.path] || '')}</textarea></div>
    <div class="dsect"><h4>Details</h4><dl class="facts">${facts.join('')}</dl></div>
    ${!it.zip ? `<div class="dact" style="margin-top:16px"><button class="btn small danger" data-trash="1">Move to Recycle Bin…</button></div>` : ''}`;
  if (plate === '3d') start3d(it);
}
async function start3d(it) {
  const canvas = $('d3');
  view3d = new View3D(canvas);
  const mine = view3d;
  const mesh = await lib.mesh(it.id);
  if (mine !== view3d) return;
  if (!mesh) { $('d3hint').textContent = 'Could not read the model.'; return; }
  view3d.show(mesh);
  $('d3hint').textContent = 'Drag to turn · wheel to zoom · right-drag to move';
}

// ---------- prompts (in-page: no browser dialogs) ----------
function ask(title, value = '') {
  return new Promise((resolve) => {
    const d = document.createElement('dialog');
    d.style.cssText = 'border:1px solid var(--line);border-radius:10px;background:var(--panel);color:var(--ink);padding:16px;min-width:340px';
    d.innerHTML = `<form method="dialog"><div style="font-weight:600;margin-bottom:8px">${esc(title)}</div><input type="text" style="width:100%" maxlength="80" value="${esc(value)}"><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:12px"><button class="btn" value="">Cancel</button><button class="btn primary" value="ok">OK</button></div></form>`;
    document.body.append(d);
    const inp = d.querySelector('input');
    d.addEventListener('close', () => { resolve(d.returnValue === 'ok' ? inp.value.trim() : null); d.remove(); });
    d.showModal(); inp.select();
  });
}
function menu(x, y, items) {
  document.querySelectorAll('.ctxmenu').forEach(m => m.remove());
  const m = document.createElement('div');
  m.className = 'ctxmenu';
  m.style.cssText = `position:fixed;left:${x}px;top:${y}px;z-index:70;background:var(--raised);border:1px solid var(--line);border-radius:8px;box-shadow:var(--shadow-up);padding:4px;display:flex;flex-direction:column;min-width:160px`;
  for (const [label, fn] of items) { const b = document.createElement('button'); b.className = 'nav'; b.textContent = label; b.onclick = () => { m.remove(); fn(); }; m.append(b); }
  document.body.append(m);
  setTimeout(() => document.addEventListener('click', () => m.remove(), { once: true }), 0);
}

// ---------- events ----------
document.addEventListener('click', async (e) => {
  const t = e.target.closest('[data-ai],[data-aistop],[data-aimenu],[data-english],[data-dfav],[data-nav],[data-addfolder],[data-rmfolder],[data-rescan],[data-newcol],[data-colmenu],[data-close],[data-view],[data-open],[data-trash],[data-detach],[data-grename],[data-gclose],[data-uncol],[data-goto],[data-plate],.card');
  if (!t) return;
  const d = t.dataset;
  const cardEl = t.closest('.card');
  const it = cardEl && cardEl.dataset.id ? D.items.get(cardEl.dataset.id) : D.items.get(V.sel);
  if (d.fav || d.dfav) { e.stopPropagation(); if (it) await lib.user({ fav: { [it.path]: !isFav(it) } }); return; }
  if (d.rmfolder) { e.stopPropagation(); await lib.removeFolder(d.rmfolder); if (V.nav === 'folder:' + d.rmfolder) V.nav = 'all'; return; }
  if (d.colmenu) {
    e.stopPropagation();
    const c = D.user.collections.find(x => x.id === d.colmenu);
    const r = t.getBoundingClientRect();
    menu(r.left, r.bottom, [['Rename…', async () => { const n = await ask('Rename collection', c.name); if (n) lib.user({ collection: { op: 'rename', id: c.id, name: n } }); }],
      ['Delete collection', () => { lib.user({ collection: { op: 'delete', id: c.id } }); if (V.nav === 'col:' + c.id) V.nav = 'all'; }]]);
    return;
  }
  if (d.ai) { aiStart(); return; }
  if (d.aistop) { lib.aiCancel(); toast('Stopping after the current requests…'); return; }
  if (d.english) { V.english = t.checked; savePref(); render(); if (V.sel) renderDetail(); return; }
  if (d.aimenu) {
    e.stopPropagation();
    const r = t.getBoundingClientRect();
    menu(r.left, r.bottom, [['Sort again…', () => aiStart(true)], ['Forget the AI results', async () => { await guard(lib.aiForget()); if (/^(kind|cat):/.test(V.nav)) V.nav = 'all'; toast('AI results forgotten.'); }]]);
    return;
  }
  if (d.cat && e.target.closest('.ic')) { if (V.cats.has(d.cat)) V.cats.delete(d.cat); else V.cats.add(d.cat); savePref(); renderSide(); return; }
  if (d.cat) V.cats.add(d.cat);
  if (d.nav) { V.nav = d.nav; savePref(); render(); $('main').scrollTop = 0; return; }
  if (d.addfolder) { await guard(lib.addFolder(d.addfolder === '1' ? null : d.addfolder)); return; }
  if (d.rescan) { await lib.rescan(); toast('Looking for new and changed files…'); return; }
  if (d.newcol) { const n = await ask('New collection name', ''); if (n) lib.user({ collection: { op: 'create', name: n } }); return; }
  if (d.close) { closeDetail(); return; }
  if (d.view !== undefined) { if (view3d) { view3d.dispose(); view3d = null; } V.selPlate = d.view === '3d' ? '3d' : d.view ? +d.view : null; renderDetail(); return; }
  if (d.open) { if (it) { const r = await guard(lib.open(it.id, d.open)); if (r && d.open === 'advisor') toast('Opening it in the main window…'); } return; }
  if (d.trash) { if (it && await guard(lib.trash(it.id))) { closeDetail(); toast('Moved to the Recycle Bin.'); } return; }
  if (d.detach) { if (it) lib.user({ group: { op: 'detach', path: it.path } }); return; }
  if (d.grename) { e.stopPropagation(); const g = D.groups.find(x => x.anchor === d.grename); const n = await ask('Group name', g ? g.name : ''); if (n !== null) lib.user({ group: { op: 'rename', anchor: d.grename, name: n } }); return; }
  if (d.gclose) { V.open.delete(d.gclose); render(); return; }
  if (d.uncol) { if (it) lib.user({ collection: { op: 'remove', id: d.uncol, items: [it.path] } }); return; }
  if (d.goto) { select(d.goto); return; }
  if (d.plate && cardEl) { e.stopPropagation(); select(cardEl.dataset.id, +d.plate); return; }
  if (cardEl && cardEl.dataset.g) { const id = cardEl.dataset.g; if (V.open.has(id)) V.open.delete(id); else V.open.add(id); render(); return; }
  if (cardEl && cardEl.dataset.id) select(cardEl.dataset.id, null);
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !document.querySelector('dialog[open]')) closeDetail();
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('.card, .mini')) { e.preventDefault(); e.target.click(); }
});
document.addEventListener('change', async (e) => {
  if (e.target.id === 'addcol') {
    const it = D.items.get(V.sel), v = e.target.value;
    e.target.value = '';
    if (!it || !v) return;
    if (v === '+') { const n = await ask('New collection name', ''); if (n) lib.user({ collection: { op: 'create', name: n, items: [it.path] } }); }
    else lib.user({ collection: { op: 'add', id: v, items: [it.path] } });
  }
});
let noteTimer = null;
document.addEventListener('input', (e) => {
  if (e.target.id !== 'note') return;
  const it = D.items.get(V.sel), text = e.target.value;
  clearTimeout(noteTimer);
  noteTimer = setTimeout(() => { if (it) lib.user({ note: [it.path, text] }); }, 600);
});

// plates: hover to see them big
document.addEventListener('mouseover', (e) => {
  const pl = e.target.closest('.strip .pl[data-plate]');
  const peek = $('peek');
  if (!pl) { peek.hidden = true; return; }
  const it = D.items.get(pl.closest('.card').dataset.id);
  const u = it && platePic(it, +pl.dataset.plate);
  if (!u) { peek.hidden = true; return; }
  const p = plates(it).find(x => x.index === +pl.dataset.plate);
  peek.querySelector('img').src = u;
  peek.querySelector('span').textContent = `Plate ${p.index}${p.name ? `: ${p.name}` : ''}${p.time ? ` · ${fmtTime(p.time)}` : ''}`;
  const r = pl.getBoundingClientRect();
  peek.hidden = false;
  const w = 272, left = Math.min(innerWidth - w - 8, Math.max(8, r.left + r.width / 2 - w / 2));
  const top = r.top - 300 > 8 ? r.top - 300 : r.bottom + 8;
  peek.style.left = left + 'px'; peek.style.top = top + 'px';
});

// drag a card onto a collection (adds it) or onto another card (groups them)
let dragId = null;
document.addEventListener('dragstart', (e) => { const c = e.target.closest('.card[data-id]'); if (!c) return; dragId = c.dataset.id; e.dataTransfer.effectAllowed = 'copyLink'; e.dataTransfer.setData('text/plain', dragId); });
document.addEventListener('dragend', () => { dragId = null; document.querySelectorAll('.drop,.dropping').forEach(x => x.classList.remove('drop', 'dropping')); });
document.addEventListener('dragover', (e) => {
  if (!dragId) return;
  const col = e.target.closest('[data-col]'), c = e.target.closest('.card');
  document.querySelectorAll('.drop,.dropping').forEach(x => x.classList.remove('drop', 'dropping'));
  if (col) { e.preventDefault(); col.classList.add('drop'); }
  else if (c && c.dataset.id !== dragId) { e.preventDefault(); c.classList.add('dropping'); }
});
document.addEventListener('drop', (e) => {
  if (!dragId) return;
  e.preventDefault();
  const it = D.items.get(dragId);
  const col = e.target.closest('[data-col]'), c = e.target.closest('.card');
  if (col && it) { lib.user({ collection: { op: 'add', id: col.dataset.col, items: [it.path] } }); toast(`Added to ${D.user.collections.find(x => x.id === col.dataset.col).name}.`); }
  else if (c && it) {
    let other = c.dataset.id ? D.items.get(c.dataset.id) : null;
    if (!other && c.dataset.g) { const g = D.groups.find(x => x.id === c.dataset.g); other = g && D.items.get(g.members[0]); }
    if (other && other.id !== it.id) { lib.user({ group: { op: 'join', a: it.path, b: other.path } }); toast('Grouped together.'); }
  }
  dragId = null;
});

// toolbar
$('q').addEventListener('input', (e) => { V.q = e.target.value; clearTimeout(V.qt); V.qt = setTimeout(render, 150); });
$('types').addEventListener('click', (e) => {
  const b = e.target.closest('[data-t]'); if (!b) return;
  if (V.types.has(b.dataset.t) && V.types.size > 1) V.types.delete(b.dataset.t); else V.types.add(b.dataset.t);
  for (const x of document.querySelectorAll('#types [data-t]')) { x.classList.toggle('on', V.types.has(x.dataset.t)); x.setAttribute('aria-pressed', V.types.has(x.dataset.t)); }
  savePref(); render();
});
$('sort').value = V.sort;
$('sort').onchange = (e) => { V.sort = e.target.value; V.dir = V.sort === 'name' ? 1 : -1; savePref(); syncDir(); render(); };
const syncDir = () => { $('dir').textContent = V.dir < 0 ? '↓' : '↑'; $('dir').title = V.sort === 'name' ? (V.dir > 0 ? 'A to Z' : 'Z to A') : (V.dir < 0 ? 'Largest / newest first' : 'Smallest / oldest first'); };
$('dir').onclick = () => { V.dir = -V.dir; savePref(); syncDir(); render(); };
$('mode').onchange = (e) => { if (e.target.value === 'ai' && !(D.ai && D.ai.sort)) { e.target.value = D.user.mode; aiStart(); return; } lib.user({ mode: e.target.value }); };
$('zoom').value = V.zoom;
$('zoom').oninput = (e) => { V.zoom = +e.target.value; savePref(); renderSoon(); };
for (const x of document.querySelectorAll('#types [data-t]')) { x.classList.toggle('on', V.types.has(x.dataset.t)); x.setAttribute('aria-pressed', V.types.has(x.dataset.t)); }
syncDir();

// ---------- data ----------
function apply(u, full) {
  if (full) D.items = new Map(u.items.map(i => [i.id, i]));
  else { for (const i of u.items || []) D.items.set(i.id, i); for (const id of u.removed || []) { D.items.delete(id); cardCache.delete(id); } }
  for (const k of ['groups', 'dupes', 'printed', 'user', 'folders', 'progress', 'ai']) if (u[k] !== undefined) D[k] = u[k];
  kindIndex = new Map();
  for (const k of (D.ai && D.ai.sort && D.ai.sort.kinds) || []) for (const id of k.ids) kindIndex.set(id, k);
  if (/^(kind|cat):/.test(V.nav) && !(D.ai && D.ai.sort)) V.nav = 'all';
  groupIndex = new Map();
  for (const g of D.groups) for (const id of g.members) groupIndex.set(id, g);
  $('mode').value = D.user.mode;
  if (V.nav.startsWith('folder:') && !D.folders.includes(V.nav.slice(7))) V.nav = 'all';
  if (V.nav.startsWith('col:') && !D.user.collections.some(c => 'col:' + c.id === V.nav)) V.nav = 'all';
  renderThrottled();
  if (V.sel && !document.querySelector('#detail textarea:focus, #detail select:focus') && V.selPlate !== '3d') renderDetail();
  drawPictures();
}
let lastRender = 0, renderTimer = null;
function renderThrottled() {
  const wait = Math.max(0, 900 - (Date.now() - lastRender));
  clearTimeout(renderTimer);
  renderTimer = setTimeout(() => { lastRender = Date.now(); render(); }, wait);
}

// thumbnails are drawn here (WebGL) from the meshes the workers read, then saved by the main process
let drawing = false;
async function drawPictures() {
  if (drawing) return;
  drawing = true;
  try {
    for (;;) {
      const job = await lib.nextRender();
      if (!job) break;
      const out = { ov: null, plates: {} };
      try {
        out.ov = snapshot(job.mesh, { size: 384 });
        for (const n of job.plates) out.plates[n] = snapshot(job.mesh, { plate: n, size: 256 });
      } catch (e) { console.warn('library: drawing failed', e); }
      await lib.saveRender(job.id, out);
      await new Promise(r => setTimeout(r, 0));
    }
  } finally { drawing = false; }
}
lib.onUpdate((u) => apply(u, false));
lib.onRender(() => drawPictures());

(async () => {
  D.settings = await lib.settings();
  apply(await lib.view(), true);
  render();
})();
