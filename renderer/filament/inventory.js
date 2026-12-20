// Filament inventory, built into AI 3D Print Advisor Studio (it began as a separate web page).
// boot.js fetches the saved data from the app before this script runs: window.__FIL =
//   { catalog: { orders, prices }, state, imagesBase, hasKey }.
// Everything is saved by the app in its data folder (filament\state.json), not in browser storage. Each change
// also saves what's on hand (filament\stock.json), which Color remix and the shopping check use.
// Only view preferences (filters, sort, current tab) stay in this page's localStorage.
// In the app this page is an iframe of the main window and uses its bridge; on a phone (Phone access, src/phone)
// renderer/phone/phone-boot.js provides the same calls over the network as window.advisor.
const api = (window.parent !== window && window.parent.advisor) || window.advisor;
const PHONE = !!api.phone;
const BOOT = window.__FIL;
const ORDERS = BOOT.catalog.orders || [];   // purchase history imported from the old page's data.js
const PRICES = BOOT.catalog.prices || {};
let saveTimer = null, saveErr = false;   // see persist()
let rev = BOOT.rev ?? null;   // the inventory revision this page has (another screen saving bumps it)
// An error from the app arrives as "Error invoking remote method 'x': Error: <message>"; keep the message.
const T = window.SpoolTags;   // spool tag (NFC/RFID) helpers, renderer/filament/tags.js
const ipcMessage = e => String(e && e.message || e).replace(/^Error invoking remote method '[^']+': (\w*Error: )?/, '');

// ======================================================================
// Constants
// ======================================================================
const UI_KEY = 'filamentInventory.ui.v2';
const FAMS = [
  ['Red','#d32f2f'],['Orange','#fb8c00'],['Yellow','#fdd835'],['Gold','linear-gradient(135deg,#f5e08a,#b8860b)'],
  ['Green','#2e9e44'],['Teal','#00968a'],['Blue','#1e5bd0'],['Purple','#7b3fa0'],['Pink','#f48fb1'],
  ['Brown','#6d4c41'],['Beige','#d8c3a0'],['White','#ffffff'],['Grey','#8a8a8a'],
  ['Silver','linear-gradient(135deg,#f4f4f4,#9a9a9a)'],['Black','#111111'],['Clear',null],
  ['Multicolor','conic-gradient(#d32f2f,#fdd835,#2e9e44,#1e5bd0,#7b3fa0,#d32f2f)']
];
const FAM_INDEX = Object.fromEntries(FAMS.map(([f], i) => [f, i]));
const SYNONYMS = { Grey:'gray', Clear:'transparent translucent see-through', Pink:'magenta rose', Purple:'violet lavender', Multicolor:'gradient rainbow dual multi', Silver:'metallic chrome', Gold:'metallic', Teal:'cyan aqua turquoise', Beige:'tan cream natural' };
const FINISHES = ['Standard','Matte','Silk','Semi-Translucent','Translucent','Gradient','Metallic','Galaxy','Carbon Fiber','Wood','Color Change'];
const FIL_TYPES = ['PLA','PETG','PCTG','TPU','ABS','ASA','PLA-CF','PETG-CF','Nylon','Other'];
// Spool lifecycle, modeled on FilaMan's statuses plus "On order" for undelivered purchases.
const STATUSES = [
  { k:'ordered',  l:'On order', c:'#b7791f' },
  { k:'new',      l:'Sealed',   c:'#2f855a' },
  { k:'opened',   l:'Opened',   c:'#2b6cb0' },
  { k:'drying',   l:'Drying',   c:'#dd6b20' },
  { k:'active',   l:'Loaded',   c:'#805ad5' },
  { k:'empty',    l:'Empty',    c:'#718096' },
  { k:'archived', l:'Archived', c:'#a0aec0' },
];
const ST = Object.fromEntries(STATUSES.map(s => [s.k, s]));
const IN_STOCK = new Set(['new','opened','drying','active']);
const STATUS_FILTERS = [
  ['stock','In stock + on order', s => IN_STOCK.has(s.status) || s.status === 'ordered'],
  ['instock','In stock', s => IN_STOCK.has(s.status)],
  ['new','Sealed', s => s.status === 'new'],
  ['opened','Opened / in use', s => ['opened','active','drying'].includes(s.status)],
  ['active','Loaded in printer', s => s.status === 'active'],
  ['drying','Drying', s => s.status === 'drying'],
  ['low','Running low', s => lowLevel(s) > 0],
  ['ordered','On order', s => s.status === 'ordered'],
  ['empty','Empty', s => s.status === 'empty'],
  ['archived','Archived', s => s.status === 'archived'],
  ['all','All spools', () => true],
];
const SF = Object.fromEntries(STATUS_FILTERS.map(([k, , fn]) => [k, fn]));
// General starting points only; your filament's box / product page wins.
const TYPICAL = {
  PLA:  { nozzle:'190–230', bed:'55–65', dry:'50 °C · 4–6 h' },
  PETG: { nozzle:'230–250', bed:'70–85', dry:'65 °C · 4–6 h' },
  TPU:  { nozzle:'210–230', bed:'40–60', dry:'50 °C · 4–6 h' },
  PCTG: { nozzle:'240–260', bed:'70–85', dry:'65 °C · 4–6 h' },
  ABS:  { nozzle:'240–260', bed:'90–110', dry:'80 °C · 4 h' },
  ASA:  { nozzle:'240–260', bed:'90–110', dry:'80 °C · 4 h' },
};
// A new inventory starts with a shelf, a dry box and a slot per toolhead of each printer set up in the app's Settings.
const DEFAULT_LOCATIONS = [
  ['Shelf', false], ['Dry box', false],
  ...(BOOT.printers.length ? BOOT.printers : ['Printer 1']).flatMap(p => [1, 2, 3, 4].map(t => [`${p} · Toolhead ${t}`, true])),
];
// Bring saved location lists up to date without touching anything the user renamed or added.
// Each version step only adds what was new in that version, so locations the user deleted stay deleted.
function upgradeLocations() {
  const ver = state.locVer || 1;
  if (ver >= 3) return;
  let n = Math.max(0, ...state.locations.map(l => +l.id.slice(1) || 0)) + 1;
  const has = name => state.locations.some(l => l.name === name);
  const insertAfter = (afterName, name, printer = false) => {
    if (has(name)) return;
    const loc = { id:'L' + n++, name, printer };
    let i = state.locations.findIndex(l => l.name === afterName);
    if (i < 0) i = state.locations.findIndex(l => l.printer) - 1;   // else: end of the storage group
    state.locations.splice(i < 0 ? state.locations.length : i + 1, 0, loc);
  };
  if (ver < 2) {
    for (const l of state.locations) {
      const m = l.name.match(/^Snapmaker U1 · Toolhead (\d)$/);
      if (m) l.name = `Snapmaker U1 #1 · Toolhead ${m[1]}`;
    }
    for (const [name, printer] of DEFAULT_LOCATIONS)
      if (/^PopStation Mini|^Snapmaker U1 #[123]/.test(name) && !has(name)) state.locations.push({ id:'L' + n++, name, printer });
    state.locations.sort((a, b) => a.printer - b.printer);   // storage first, then printer slots (stable)
  }
  if (ver < 3) {
    const d = state.locations.find(l => l.name === 'SpacePi X4 dryer');
    if (d) d.name = 'SpacePi X4 dryer 1';
    insertAfter('SpacePi X4 dryer 1', 'SpacePi X4 dryer 2');
  }
  state.locVer = 3;
}

// ======================================================================
// Helpers
// ======================================================================
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const today = () => new Date().toISOString().slice(0, 10);
const nowISO = () => new Date().toISOString();
const fmtDate = d => d ? new Date(d.length === 10 ? d + 'T12:00:00' : d).toLocaleDateString(undefined, { month:'short', day:'numeric', year:'numeric' }) : '';
const fmtDT = d => d ? new Date(d).toLocaleString(undefined, { month:'short', day:'numeric', hour:'numeric', minute:'2-digit' }) : '';
const fmtKg = g => g >= 1000 ? (g / 1000).toFixed(1).replace(/\.0$/, '') + ' kg' : Math.round(g) + ' g';
const fmt$ = v => v == null ? '' : '$' + v.toFixed(2);
const fmt$0 = v => '$' + Math.round(v).toLocaleString();
const specFor = (brand, line, finish) => (typeof SPECS !== 'undefined' && (SPECS[`${brand}|${line}|${finish}`] || SPECS[`${brand}|${line}`])) || null;
function load(key, fallback) { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } }
function save(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { toast('Could not save: ' + e.message); } }
let toastTimer;
function toast(msg, ms = 2000) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms); }
function swatchBg(hex) { return Array.isArray(hex) ? `linear-gradient(135deg,${hex.join(',')})` : (hex || '#ccc'); }
function famBg(f) { const v = FAMS[FAM_INDEX[f]]?.[1]; return v == null ? '' : `background:${v}`; }
const famDot = f => `<span class="dot ${f === 'Clear' ? 'clearpat' : ''}" style="${famBg(f)}"></span>`;
// Marble, galaxy, glitter and sparkle filaments aren't one flat color: with a swatch photo (f.swatch, set in the
// filament's details) the dot and the label show the photo; without one they get drawn specks over the color.
const SPECKLED = /\b(marble|galaxy|glitter|sparkle|sparkly|aurora)\b/i;
const speckKind = f => { const m = SPECKLED.exec(`${f.color} ${f.line} ${f.finish}`); return m ? (/marble/i.test(m[1]) ? 'marble' : 'sparkle') : ''; };
function speckLayers(kind) {
  const c = kind === 'marble' ? 'rgba(35,35,38,.85)' : 'rgba(255,255,255,.9)';
  const d = (x, y, r) => `radial-gradient(circle at ${x}% ${y}%,${c} 0 ${r}px,transparent ${r + 0.6}px)`;
  return `${d(20, 30, 0.8)} 0 0/9px 11px,${d(70, 60, 0.6)} 3px 4px/13px 7px,${d(45, 80, 0.7)} 6px 2px/11px 13px,`;
}
// Silk and metallic filaments are glossy: their swatches get a shine in the top-left and bottom-right corners (2.71).
const GLOSSY = /\b(silk\+?|metall?ic)(?=\s|$|\b)/i;
const isGlossy = f => GLOSSY.test(`${f.finish || ''} ${f.line || ''} ${f.color || ''}`);
const SHINE = 'radial-gradient(ellipse 60% 55% at 14% 12%,rgba(255,255,255,.88) 0,rgba(255,255,255,.45) 32%,rgba(255,255,255,0) 72%),'
  + 'radial-gradient(ellipse 50% 45% at 88% 90%,rgba(255,255,255,.7) 0,rgba(255,255,255,.3) 30%,rgba(255,255,255,0) 70%),'
  + 'linear-gradient(135deg,rgba(0,0,0,0) 28%,rgba(0,0,0,.1) 50%,rgba(0,0,0,0) 72%),';   // a soft darker middle, so white silk shines too
function swatchStyle(f) {
  const base = Array.isArray(f.hex) ? f.hex[0] : (f.hex || '#ccc');
  const shine = isGlossy(f) ? SHINE : '';
  if (f.swatch) return `background:${shine}url('${f.swatch}') center/cover,${base}`;
  const clear = f.fams.includes('Clear') && !Array.isArray(f.hex);
  if (clear) return `background:${shine}linear-gradient(${f.hex}cc,${f.hex}cc),repeating-conic-gradient(#ddd 0 25%,#fff 0 50%) 0 0/8px 8px`;
  const k = speckKind(f);
  return `background:${shine}${k ? speckLayers(k) : ''}${swatchBg(f.hex)}`;
}
// The same color in another spool size (or bought twice) is one color: a swatch set on one is set on all of them.
const sameColor = f => allFilaments().filter(g => g.brand === f.brand && g.line === f.line && g.type === f.type && g.color.trim().toLowerCase() === f.color.trim().toLowerCase());
function setSwatch(f, { hex, swatch }) {
  for (const g of sameColor(f)) {
    const fx = (state.fil[g.id] ||= {});
    if (hex !== undefined) {
      const c = g.custom && state.custom.find(x => x.id === g.id);
      if (c) { c.hex = hex; delete fx.hex; } else fx.hex = hex;
    }
    if (swatch !== undefined) { if (swatch) fx.swatch = swatch; else delete fx.swatch; }
  }
  persist(); render(); if (openFid) openDetail(openFid);
}
// a square, small JPEG of the middle of a photo, for the swatch
function swatchImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.width, img.height), n = 160;
      const c = document.createElement('canvas'); c.width = c.height = n;
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, n, n);
      ctx.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, n, n);
      resolve(c.toDataURL('image/jpeg', 0.85)); URL.revokeObjectURL(img.src);
    };
    img.onerror = reject; img.src = URL.createObjectURL(file);
  });
}
const itemSwatch = (f, cls) => `<span class="dot ${cls}" style="${swatchStyle(f)}"></span>`;
const stPill = k => `<span class="st" style="--c:${ST[k].c}">${ST[k].l}</span>`;
const typeOrder = t => ({ PLA:0, PETG:1, PCTG:2, ABS:3 })[t] ?? 4;

// ======================================================================
// Catalog (one entry per product + color) built from data.js
// ======================================================================
function buildBase() {
  const map = new Map();
  ORDERS.forEach(o => {
    const total = o.colors.reduce((s, c) => s + (c[3] || 1), 0);
    const unit = o.noPrice ? null : PRICES[`${o.asin}|${o.date}`] ?? null;
    const perSpool = unit == null ? null : +(o.bundle ? unit / total : unit).toFixed(2);
    for (const [color, fams, hex, n = 1] of o.colors) {
      const id = slug([o.brand, o.type, o.line, color, o.grams].join(' '));
      let f = map.get(id);
      if (!f) {
        f = { id, brand:o.brand, type:o.type, line:o.line, finish:o.finish, color, grams:o.grams, fams:fams.split(','), hex,
              img:null, imgFromBundle:true, sources:[], note:o.note || '', custom:false,
              spec: specFor(o.brand, o.line, o.finish) };
        map.set(id, f);
      }
      if (!f.img || (f.imgFromBundle && !o.bundle)) { f.img = `${BOOT.imagesBase}${o.asin}.jpg`; f.imgFromBundle = o.bundle; }
      const srcs = [];
      for (let i = 0; i < n; i++) srcs.push(`${o.asin}|${o.date}|${color}|${o.grams}|${i}`);
      f.sources.push({ asin:o.asin, date:o.date, store:o.store || "Amazon", url:o.url || `https://www.amazon.com/dp/${o.asin}`, n, pending:!!o.pending, bundle:o.bundle, price:perSpool, srcs });
    }
  });
  return [...map.values()];
}
const BASE = buildBase();

// ======================================================================
// State: per-spool tracking (status, remaining grams, location, history)
// ======================================================================
let state = BOOT.state;
if (!state) state = migrateV1(null);   // first start: a spool for every imported order line (none for a new user)
upgradeLocations();
syncSources();
persist();

function blankState() {
  return { v:2, locVer:3, seq:1, spools:{}, fil:{}, custom:[], deletedSrc:[],
           locations: DEFAULT_LOCATIONS.map(([name, printer], i) => ({ id:'L' + (i + 1), name, printer })),
           settings: { low:150, empty:{}, reusable:'', theme:'auto', label:'5160' } };
}
function filDef(fid) { return BASE.find(b => b.id === fid) || state.custom.find(c => c.id === fid); }
function newSpool(fid, o = {}) {
  const f = filDef(fid);
  const id = String(state.seq++).padStart(3, '0');
  const status = o.status || 'new';
  state.spools[id] = { id, fid, src:o.src || null, how:o.how || (o.src ? 'order' : null), status, rem: o.rem ?? (status === 'empty' ? 0 : f.grams), loc:o.loc || '',
    price:o.price ?? null, bought:o.bought || today(), opened:null, used:null, emptyG:null,
    log:[{ t:nowISO(), type:'created', note:o.note || (o.src ? 'Imported from order' : 'Added') }] };
  if (o.tags && o.tags.length) { state.spools[id].tags = [...o.tags]; o.tags.forEach(tid => logEv(state.spools[id], 'tag', { id:tid })); }
  return state.spools[id];
}
function syncSources() {
  const have = new Set(Object.values(state.spools).map(s => s.src).filter(Boolean));
  const deleted = new Set(state.deletedSrc);
  for (const f of BASE) for (const src of f.sources) for (const key of src.srcs) {
    if (have.has(key) || deleted.has(key)) continue;
    newSpool(f.id, { src:key, status: src.pending ? 'ordered' : 'new', price:src.price, bought:src.date });
  }
}
// v1 stored only a count + notes per color; turn that into individual spools.
function migrateV1(v1) {
  state = blankState();
  syncSources();
  if (!v1) return state;
  for (const [fid, q] of Object.entries(v1.qty || {})) {
    const sp = Object.values(state.spools).filter(s => s.fid === fid);
    const f = filDef(fid); if (!f) continue;
    if (q < sp.length) sp.slice(q).forEach(s => { s.status = 'empty'; s.rem = 0; s.log.push({ t:nowISO(), type:'status', to:'empty', note:'Carried over from the old version' }); });
    for (let i = sp.length; i < q; i++) newSpool(fid, { note:'Carried over from the old version' });
  }
  for (const [fid, n] of Object.entries(v1.notes || {})) (state.fil[fid] ||= {}).notes = n;
  for (const c of v1.custom || []) {
    const { qty = 0, ...def } = c;
    state.custom.push(def);
    for (let i = 0; i < qty; i++) newSpool(def.id, { bought:def.added });
  }
  return state;
}
// Saved by the app a moment after the last change (typing in a note doesn't save on every key), and right away
// when the page goes away. Each save also sends what's on hand, for Color remix and the shopping check.
function persist() { clearTimeout(saveTimer); saveTimer = setTimeout(flushSave, 300); }
function flushSave() {
  clearTimeout(saveTimer); saveTimer = null;
  return api.filamentSave({ state, stock: advisorStock(), library: catalogLibrary(), rev }).then(r => {
    if (r && r.rev) rev = r.rev;
    if (saveErr) { saveErr = false; toast('Saved'); }
  }, e => {
    // another screen (a phone, or the app) saved first: take its version, so nothing it changed is lost
    if (/STALE/.test(ipcMessage(e))) return reloadInventory('Updated from another device. If your last change is missing, make it again.');
    saveErr = true; toast('Couldn’t save your filament: ' + ipcMessage(e), 8000);
  });
}
// Fetch the saved inventory again (after another screen changed it) and redraw, keeping what's open
let reloadPending = false;
async function reloadInventory(note) {
  if ($('#addForm') || $('#tagForm') || tagScan || shot || mustConfirm()) { reloadPending = true; return; }   // not while you're filling in a form
  reloadPending = false;
  let d;
  try { d = await api.filamentLoad(); } catch { return; }
  if (!d || !d.state) return;
  state = d.state; rev = d.rev ?? rev;
  upgradeLocations(); syncSources();
  const open = $('#overlay').classList.contains('open') ? openFid : null;
  render();
  if (open && allFilaments().some(f => f.id === open)) { const panel = openPanel; openDetail(open); openPanel = panel; renderSpoolBox(); }
  if (note) toast(note, 6000);
}
if (api.onFilamentChanged) api.onFilamentChanged(m => { if (m && m.rev > (rev || 0) && !saveTimer) reloadInventory(); });
window.addEventListener('pagehide', () => { if (saveTimer) flushSave(); });

// a dialog that has to be answered (no ×, Escape or click outside): the import summary and the order check
const mustConfirm = () => $('#overlay').classList.contains('open') && !!$('#modal .mustconfirm');
function logEv(s, type, data = {}) { s.log.push({ t:nowISO(), type, ...data }); }

const spoolsOf = fid => Object.values(state.spools).filter(s => s.fid === fid);
const locName = id => state.locations.find(l => l.id === id)?.name || '';
const isPrinterLoc = id => !!state.locations.find(l => l.id === id)?.printer;
function lowLevel(s) { // 0 ok, 1 low, 2 critical (FilaMan: critical = half the threshold)
  if (!['opened','active','drying'].includes(s.status)) return 0;
  const th = state.settings.low || 0;
  if (s.rem <= th / 2) return 2;
  return s.rem <= th ? 1 : 0;
}
function emptyWeightFor(s) {
  const f = filDef(s.fid);
  if (s.emptyG != null) return s.emptyG;
  if (/refill/i.test(f.note || '') && state.settings.reusable !== '') return +state.settings.reusable;
  const v = state.settings.empty[f.brand];
  return v === '' || v == null ? null : +v;
}

// Status / location / weight changes keep each other consistent.
function setStatus(s, to, note) {
  if (s.status === to) return;
  const from = s.status;
  s.status = to;
  if (to === 'empty') s.rem = 0;
  if (from === 'ordered' && to === 'new') s.bought = s.bought || today();
  if (['opened','active','drying'].includes(to) && !s.opened) s.opened = today();
  if (to !== 'active' && isPrinterLoc(s.loc)) s.loc = '';
  logEv(s, 'status', { from, to, note });
}
function setLoc(s, loc) {
  if (s.loc === loc) return;
  logEv(s, 'move', { from:locName(s.loc) || 'none', to:locName(loc) || 'none' });
  const wasPrinter = isPrinterLoc(s.loc);
  s.loc = loc;
  if (isPrinterLoc(loc) && s.status !== 'active') { // only one spool per printer slot
    Object.values(state.spools).forEach(o => { if (o !== s && o.loc === loc) { o.loc = ''; if (o.status === 'active') setStatus(o, 'opened', 'Unloaded'); } });
    setStatus(s, 'active');
  } else if (wasPrinter && !isPrinterLoc(loc) && s.status === 'active') setStatus(s, 'opened', 'Unloaded');
}
function setRem(s, g, type = 'weight', extra = {}) {
  g = Math.max(0, Math.round(g));
  const delta = g - s.rem;
  s.rem = g;
  logEv(s, type, { delta, rem:g, ...extra });
  if (g === 0 && s.status !== 'empty') setStatus(s, 'empty');
  else if (g > 0 && s.status === 'new' && delta < 0) setStatus(s, 'opened');
  else if (g > 0 && s.status === 'empty') setStatus(s, 'opened');
  if (delta < 0) s.used = today();
}

// ======================================================================
// Derived view of filaments
// ======================================================================
// when a spool came into the library (its first history entry; spools from before the history kept: when it was bought)
const spoolAdded = (s) => (s.log && s.log[0] && s.log[0].t) || s.bought || '';
const filDefFull = fid => allFilaments().find(f => f.id === fid);
function allFilaments() {
  const defs = BASE.concat(state.custom.map(c => ({ ...c, sources:[], custom:true, imgFromBundle:false, spec: specFor(c.brand, c.line, c.finish) })));
  return defs.map(f => {
    const fx = state.fil[f.id] || {};
    const sp = spoolsOf(f.id).sort((a, b) => a.id.localeCompare(b.id));
    const stock = sp.filter(s => IN_STOCK.has(s.status));
    const fams = Array.isArray(f.hex) && !f.fams.includes('Multicolor') ? [...f.fams, 'Multicolor'] : f.fams;
    const hay = [f.brand, f.type, f.line, f.finish, f.color, f.note, fx.notes, f.grams + 'g', ...fams, ...fams.map(x => SYNONYMS[x] || ''),
      ...sp.map(s => `#${s.id} ${s.id} ${locName(s.loc)} ${ST[s.status].l}`)].join(' ').toLowerCase();
    return { ...f, hex: (!f.custom && fx.hex) || f.hex, swatch: fx.swatch || '', fams, fx, spools:sp, stock, qty:stock.length,
      ordered: sp.filter(s => s.status === 'ordered').length,
      remG: stock.reduce((t, s) => t + s.rem, 0), low: Math.max(0, ...sp.map(lowLevel)),
      lastDate: f.sources?.map(s => s.date).sort().pop() || f.added || '',
      addedAt: sp.map(spoolAdded).sort().pop() || f.added || '', hay };
  });
}

// ======================================================================
// UI state + filtering
// ======================================================================
let ui = Object.assign({ view:'inventory', q:'', type:'All', brand:'', finish:'', fams:[], status:'stock', loc:'', group:'type-fam', sort:'color', tsort:'id', tasc:true }, load(UI_KEY, {}));
const persistUI = () => save(UI_KEY, ui);

function spoolPass(s) { return SF[ui.status](s) && (!ui.loc || (ui.loc === '-' ? !s.loc : s.loc === ui.loc)); }
function filPass(f, ignore = '') {
  const terms = ui.q.toLowerCase().split(/\s+/).filter(Boolean);
  return (ignore === 'type' || ui.type === 'All' || f.type === ui.type) &&
    (!ui.brand || f.brand === ui.brand) && (!ui.finish || f.finish === ui.finish) &&
    (ignore === 'fams' || !ui.fams.length || ui.fams.some(x => f.fams.includes(x))) &&
    terms.every(t => f.hay.includes(t)) &&
    (ui.status === 'all' && !ui.loc ? true : f.spools.some(spoolPass));
}
const primaryFam = f => f.fams.filter(x => x !== 'Multicolor').sort((a, b) => FAM_INDEX[a] - FAM_INDEX[b])[0] || 'Multicolor';
function sorter(a, b) {
  switch (ui.sort) {
    case 'brand': return a.brand.localeCompare(b.brand) || a.line.localeCompare(b.line) || a.color.localeCompare(b.color);
    case 'qty': return b.qty - a.qty || a.color.localeCompare(b.color);
    case 'remaining': return (a.qty ? a.remG : 1e9) - (b.qty ? b.remG : 1e9);
    case 'rating': return (b.fx.rating || 0) - (a.fx.rating || 0) || a.color.localeCompare(b.color);
    case 'date': return b.lastDate.localeCompare(a.lastDate) || a.color.localeCompare(b.color);
    case 'added': return b.addedAt.localeCompare(a.addedAt) || a.color.localeCompare(b.color);
    default: return FAM_INDEX[primaryFam(a)] - FAM_INDEX[primaryFam(b)] || a.color.localeCompare(b.color) || a.brand.localeCompare(b.brand);
  }
}

// ======================================================================
// Render: header + filters
// ======================================================================
function render() {
  const fil = allFilaments();
  document.documentElement.dataset.theme = state.settings.theme === 'auto' ? '' : state.settings.theme;
  if (state.settings.theme === 'auto') delete document.documentElement.dataset.theme;
  const all = Object.values(state.spools);
  const stock = all.filter(s => IN_STOCK.has(s.status));
  const lowN = all.filter(s => lowLevel(s) > 0).length;
  const ordered = all.filter(s => s.status === 'ordered').length;
  // spools without a printed label yet, on the Print labels button
  const unlabeled = labelPer() === 'filament' ? shelfUnlabeled(stock) : stock.filter(s => !s.labeled).length;
  if ($('#labelsCount')) $('#labelsCount').textContent = unlabeled ? String(unlabeled) : '';
  if ($('#labelsBtn')) $('#labelsBtn').title = labelPer() === 'filament' ? `Print shelf labels, one per filament${unlabeled ? ` (${unlabeled} filament${unlabeled === 1 ? '' : 's'} without one yet)` : ''}, or spool labels` : `Print spool labels${unlabeled ? ` (${unlabeled} spool${unlabeled === 1 ? '' : 's'} not labeled yet)` : ''}: only the spools that don't have one yet, all of them, or the ones you pick`;
  $('#stats').innerHTML = `<span><b>${stock.length}</b> spools</span><span><b>${fmtKg(stock.reduce((t, s) => t + s.rem, 0))}</b> on hand</span>${ordered ? `<button class="btn small primary" data-ordall title="Mark the filament on order as arrived (Sealed, in stock), or remove cancelled orders">📦 ${ordered} on order · Mark arrived…</button>` : ''}`;
  document.querySelectorAll('#tabs a').forEach(a => {
    a.classList.toggle('on', a.dataset.view === ui.view);
    if (a.dataset.view === 'dashboard') a.innerHTML = 'Dashboard' + (lowN ? `<span class="pill">${lowN}</span>` : '');
  });
  document.querySelectorAll('.view').forEach(v => v.classList.toggle('on', v.id === 'view-' + ui.view));
  $('#filterBar').style.display = ['inventory','spools'].includes(ui.view) ? '' : 'none';
  if (['inventory','spools'].includes(ui.view)) renderFilters(fil);
  ({ inventory:renderInventory, spools:renderSpools, dashboard:renderDashboard, gaps:renderGaps, settings:renderSettings })[ui.view](fil);
}

function renderFilters(fil) {
  const tFil = fil.filter(f => filPass(f, 'type'));
  const countSp = arr => arr.reduce((t, f) => t + f.spools.filter(spoolPass).length, 0);
  const types = ['All', ...[...new Set(fil.map(f => f.type))].sort((a, b) => typeOrder(a) - typeOrder(b))];
  $('#typeSeg').innerHTML = types.map(t => `<button data-type="${esc(t)}" class="${ui.type === t ? 'on' : ''}">${esc(t)}<small>${countSp(tFil.filter(f => t === 'All' || f.type === t))}</small></button>`).join('');
  $('#statusSel').innerHTML = STATUS_FILTERS.map(([k, l]) => `<option value="${k}" ${k === ui.status ? 'selected' : ''}>${l}</option>`).join('');
  $('#locSel').innerHTML = `<option value="">All locations</option><option value="-" ${ui.loc === '-' ? 'selected' : ''}>No location set</option>` +
    state.locations.map(l => `<option value="${l.id}" ${l.id === ui.loc ? 'selected' : ''}>${esc(l.name)}</option>`).join('');
  const brands = [...new Set(fil.map(f => f.brand))].sort((a, b) => a.localeCompare(b));
  $('#brandSel').innerHTML = `<option value="">All brands</option>` + brands.map(b => `<option ${b === ui.brand ? 'selected' : ''}>${esc(b)}</option>`).join('');
  const finishes = FINISHES.filter(x => fil.some(f => f.finish === x)).concat([...new Set(fil.map(f => f.finish))].filter(x => !FINISHES.includes(x)));
  $('#finishSel').innerHTML = `<option value="">All finishes</option>` + finishes.map(x => `<option ${x === ui.finish ? 'selected' : ''}>${esc(x)}</option>`).join('');
  $('#groupSel').value = ui.group; $('#sortSel').value = ui.sort;
  $('#groupSel').style.display = $('#sortSel').style.display = ui.view === 'inventory' ? '' : 'none';
  if ($('#q').value !== ui.q) $('#q').value = ui.q;
  const fFil = fil.filter(f => filPass(f, 'fams'));
  const active = ui.fams.length || ui.q || ui.brand || ui.finish || ui.type !== 'All' || ui.status !== 'stock' || ui.loc;
  $('#famChips').innerHTML = FAMS.map(([x]) => {
    const n = countSp(fFil.filter(f => f.fams.includes(x)));
    if (!n && !ui.fams.includes(x)) return '';
    return `<button class="chip ${ui.fams.includes(x) ? 'on' : ''}" data-fam="${x}">${famDot(x)}${x}<small>${n}</small></button>`;
  }).join('') + (active ? `<button class="chip clear" data-clear>Clear filters ✕</button>` : '');
}

// ======================================================================
// Inventory (cards)
// ======================================================================
function renderInventory(fil) {
  const list = fil.filter(f => filPass(f)).sort(sorter);
  const el = $('#view-inventory');
  if (!allFilaments().length) {   // nothing added yet: how to start
    el.innerHTML = `<div class="empty" style="max-width:620px;margin:0 auto;text-align:left;line-height:1.55">
      <h2 style="margin:0 0 6px;color:var(--text)">Add the filament you have</h2>
      Color remix picks from it, and the app tells you which colors a model needs that you don't have yet.
      <div class="actions" style="margin-top:14px">
        <button class="btn primary" data-start="shot">📷 From a screenshot of your orders</button>
        ${PHONE || !api.amazonImport ? '' : '<button class="btn" data-start="amazon">🛒 From your Amazon orders</button>'}
        <button class="btn" data-start="add">+ Add filament by hand</button>
      </div>
      <p class="muted" style="font-size:13px;margin:10px 0 0">Screenshots work from Amazon or any store's order history, a receipt or a product page; Claude reads them with the API key from Settings.</p></div>`;
    return;
  }
  if (!list.length) { el.innerHTML = `<div class="empty">No filament matches.<br><br><button class="btn" data-clear>Clear filters</button></div>`; return; }
  el.innerHTML = groupBy(list).map(g => `
    <div class="section">
      ${g.title ? `<h2>${g.title}<small>${g.count} spool${g.count === 1 ? '' : 's'} · ${g.colors} color${g.colors === 1 ? '' : 's'}</small></h2>` : ''}
      ${g.subs.map(s => `${s.title ? `<h3>${s.title} <span style="font-weight:500">${s.count}</span></h3>` : ''}<div class="grid">${s.items.map(card).join('')}</div>`).join('')}
    </div>`).join('');
}
function groupBy(list) {
  const sum = arr => arr.reduce((t, f) => t + f.qty, 0);
  const famTitle = x => `${famDot(x)}${x}`;
  const bucket = (arr, keyFn, orderFn) => {
    const m = new Map();
    for (const it of arr) for (const k of [].concat(keyFn(it))) { if (!m.has(k)) m.set(k, []); m.get(k).push(it); }
    return [...m.entries()].sort((a, b) => orderFn(a[0], b[0]));
  };
  const famOrder = (a, b) => FAM_INDEX[a] - FAM_INDEX[b];
  const mk = (title, arr, subs) => ({ title, count:sum(arr), colors:arr.length, subs });
  const byType = (arr, sub) => bucket(arr, f => f.type, (a, b) => typeOrder(a) - typeOrder(b)).map(([t, a2]) => mk(esc(t), a2, sub(a2)));
  switch (ui.group) {
    case 'type': return byType(list, a => [{ items:a }]);
    case 'brand': return bucket(list, f => f.brand, (a, b) => a.localeCompare(b)).map(([b, arr]) => mk(esc(b), arr,
      bucket(arr, f => f.type, (a, b) => typeOrder(a) - typeOrder(b)).map(([t, a2]) => ({ title:esc(t), count:sum(a2), items:a2 }))));
    case 'fam': return bucket(list, primaryFam, famOrder).map(([x, arr]) => mk(famTitle(x), arr, [{ items:arr }]));
    case 'loc': {
      const order = ['', ...state.locations.map(l => l.id)];
      return bucket(list, f => [...new Set(f.spools.filter(spoolPass).map(s => s.loc))], (a, b) => (order.indexOf(a) - order.indexOf(b)) || 0)
        .sort((a, b) => (a[0] === '') - (b[0] === '')).map(([l, arr]) => mk(esc(locName(l) || 'No location set'), arr, [{ items:arr }]));
    }
    case 'none': return [{ title:'', subs:[{ items:list }] }];
    default: return byType(list, a2 => bucket(a2, primaryFam, famOrder).map(([x, a3]) => ({ title:famTitle(x), count:sum(a3), items:a3 })));
  }
}
function meterHTML(f) {
  if (!f.stock.length) return '<div class="meter"></div>';
  return `<div class="meter">${f.stock.map(s => `<i class="${['','low','crit'][lowLevel(s)]}" style="width:${Math.max(3, 100 * s.rem / f.grams / f.stock.length)}%"></i>`).join('')}</div>`;
}
function card(f) {
  const photo = f.img ? `<img loading="lazy" src="${esc(f.img)}" alt="">` : itemSwatch(f, 'big-swatch');
  const opened = f.stock.filter(s => s.status !== 'new').length;
  const parts = [`${f.qty} spool${f.qty === 1 ? '' : 's'}`];
  if (opened) parts.push(`${opened} open`);
  if (f.qty) parts.push(fmtKg(f.remG));
  const tags = [f.finish !== 'Standard' ? f.finish : '', f.grams !== 1000 ? f.grams + ' g' : ''].filter(Boolean);
  const loaded = f.spools.find(s => s.status === 'active');
  return `<article class="card ${f.qty + f.ordered === 0 ? 'out' : ''}" data-fid="${esc(f.id)}">
    <div class="photo">${photo}${itemSwatch(f, 'swatch')}
      <div class="badges"><span class="badge ${f.type.toLowerCase()}">${esc(f.type)}</span>
        ${f.ordered ? `<span class="badge warn">${f.ordered} on order</span>` : ''}
        ${f.low ? `<span class="badge ${f.low === 2 ? 'crit' : 'warn'}">${f.low === 2 ? 'Almost out' : 'Low'}</span>` : ''}
        ${loaded ? `<span class="badge" style="background:#805ad5">Loaded</span>` : ''}
        ${f.img && f.imgFromBundle ? `<span class="badge bundle" title="Photo shows the whole bundle">bundle</span>` : ''}</div>
      ${f.fx.rating ? `<span class="fav">${'★'.repeat(f.fx.rating)}</span>` : ''}
    </div>
    <div class="body"><div class="cname">${esc(f.color)}</div><div class="meta">${esc(f.brand)} · ${esc(f.line)}${tags.length ? ' · ' + tags.map(esc).join(' · ') : ''}</div></div>
    <div class="foot"><div class="sum">${parts.join(' · ')}${meterHTML(f)}</div>
      <div class="stepper" data-stop><button data-dq="-1" title="Mark one spool used up">−</button><span>${f.qty}</span><button data-dq="1" title="Add a sealed spool">+</button></div>
    </div></article>`;
}
function quickStep(fid, dir) {
  if (dir > 0) { newSpool(fid, { how:'manual', note:'Added with +' }); toast('Added a sealed spool'); }
  else {
    const f = allFilaments().find(x => x.id === fid);
    if (!f.stock.length) return;
    // use up the spool that's furthest along: loaded/opened first, then least remaining
    const rank = s => ({ active:0, opened:1, drying:2, new:3 })[s.status];
    const s = [...f.stock].sort((a, b) => rank(a) - rank(b) || a.rem - b.rem)[0];
    setStatus(s, 'empty', 'Marked used up with −');
    toast(`Spool #${s.id} marked empty`);
  }
  persist(); render();
}

// ======================================================================
// Spools (table)
// ======================================================================
const selected = new Set();
function renderSpools(fil) {
  const byId = Object.fromEntries(fil.map(f => [f.id, f]));
  let rows = fil.filter(f => filPass(f)).flatMap(f => f.spools.filter(spoolPass).map(s => ({ s, f })));
  const cols = [
    ['id','#', r => r.s.id], ['color','Filament', r => r.f.color], ['brand','Brand', r => r.f.brand + r.f.line], ['type','Type', r => r.f.type],
    ['status','Status', r => STATUSES.findIndex(x => x.k === r.s.status)], ['rem','Remaining', r => r.s.rem], ['loc','Location', r => locName(r.s.loc) || '~'],
    ['added','Added', r => spoolAdded(r.s)], ['bought','Bought', r => r.s.bought || ''], ['price','Paid', r => r.s.price ?? -1], ['used','Last used', r => r.s.used || ''],
  ];
  const key = cols.find(c => c[0] === ui.tsort) || cols[0];
  rows.sort((a, b) => { const x = key[2](a), y = key[2](b); return (x < y ? -1 : x > y ? 1 : 0) * (ui.tasc ? 1 : -1); });
  for (const id of [...selected]) if (!state.spools[id]) selected.delete(id);
  const allSel = rows.length && rows.every(r => selected.has(r.s.id));
  $('#view-spools').innerHTML = `
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap">
      <strong>${rows.length} spool${rows.length === 1 ? '' : 's'}</strong><span class="muted">${fmtKg(rows.reduce((t, r) => t + r.s.rem, 0))} remaining</span>
      <span class="spacer"></span>
      <button class="btn small" data-export-csv>Export CSV</button>
    </div>
    ${rows.length ? `<div class="tablewrap"><table class="spools"><thead><tr>
      <th style="width:30px"><input type="checkbox" data-selall ${allSel ? 'checked' : ''}></th>
      ${cols.map(c => `<th data-tsort="${c[0]}" class="${ui.tsort === c[0] ? 'sorted' + (ui.tasc ? ' asc' : '') : ''}">${c[1]}</th>`).join('')}
    </tr></thead><tbody>
    ${rows.map(({ s, f }) => `<tr data-sid="${s.id}" data-fid="${esc(f.id)}" class="${selected.has(s.id) ? 'sel' : ''}">
      <td><input type="checkbox" data-sel="${s.id}" ${selected.has(s.id) ? 'checked' : ''}></td>
      <td class="sid">#${s.id}</td>
      <td>${f.img ? `<img class="thumb" loading="lazy" src="${esc(f.img)}" alt="">` : itemSwatch(f, 'thumb')} ${itemSwatch(f, '')} <span class="cname">${esc(f.color)}</span></td>
      <td>${esc(f.brand)} <span class="muted">${esc(f.line)}</span></td>
      <td>${esc(f.type)}</td>
      <td>${stPill(s.status)}</td>
      <td><div class="rem"><div class="meter"><i class="${['','low','crit'][lowLevel(s)]}" style="width:${Math.min(100, 100 * s.rem / f.grams)}%"></i></div>${s.rem} g</div></td>
      <td>${esc(locName(s.loc)) || '<span class="muted">—</span>'}</td>
      <td>${fmtDate(spoolAdded(s))}</td>
      <td>${fmtDate(s.bought)}</td>
      <td>${fmt$(s.price)}</td>
      <td>${fmtDate(s.used) || '<span class="muted">—</span>'}</td>
    </tr>`).join('')}</tbody></table></div>` : `<div class="empty">No spools match.<br><br><button class="btn" data-clear>Clear filters</button></div>`}
    <div class="bulk ${selected.size ? 'on' : ''}">
      <strong>${selected.size} selected</strong>
      <select data-bulk-status><option value="">Set status…</option>${STATUSES.map(s => `<option value="${s.k}">${s.l}</option>`).join('')}</select>
      <select data-bulk-loc><option value="">Move to…</option><option value="-">No location</option>${state.locations.map(l => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select>
      <button class="btn small" data-bulk-labels>Print labels</button>
      <span class="spacer"></span>
      <button class="btn small" data-bulk-clear>Clear selection</button>
    </div>`;
}
function exportCSV() {
  const fil = Object.fromEntries(allFilaments().map(f => [f.id, f]));
  const head = ['Spool','Brand','Line','Type','Finish','Color','Status','Remaining g','Spool size g','Location','Bought','Price','Opened','Last used','Order ID (ASIN / SKU)','Notes','Spool tags'];
  const q = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = Object.values(state.spools).sort((a, b) => a.id.localeCompare(b.id)).map(s => {
    const f = fil[s.fid];
    return [s.id, f.brand, f.line, f.type, f.finish, f.color, ST[s.status].l, s.rem, f.grams, locName(s.loc), s.bought, s.price, s.opened, s.used, s.src?.split('|')[0], f.fx.notes, (s.tags || []).join(' ')].map(q).join(',');
  });
  download(`filament-spools-${today()}.csv`, [head.map(q).join(','), ...lines].join('\r\n'), 'text/csv');
}
function download(name, text, type) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ======================================================================
// Dashboard
// ======================================================================
function renderDashboard(fil) {
  const byId = Object.fromEntries(fil.map(f => [f.id, f]));
  const all = Object.values(state.spools);
  const stock = all.filter(s => IN_STOCK.has(s.status));
  const remG = stock.reduce((t, s) => t + s.rem, 0);
  const spent = all.reduce((t, s) => t + (s.price || 0), 0);
  const value = stock.reduce((t, s) => t + (s.price || 0) * s.rem / byId[s.fid].grams, 0);
  const low = all.filter(s => lowLevel(s) > 0).sort((a, b) => a.rem - b.rem);
  const ordered = all.filter(s => s.status === 'ordered');
  const sealed = stock.filter(s => s.status === 'new').length;
  const priced = stock.filter(s => s.price);
  const perKg = priced.length ? priced.reduce((t, s) => t + s.price / (byId[s.fid].grams / 1000), 0) / priced.length : 0;
  const paidAll = all.filter(s => s.price > 0), avgRoll = paidAll.length ? paidAll.reduce((t, s) => t + s.price, 0) / paidAll.length : null;
  const pstats = fil.map(f => ({ f, st: priceStats(f) }));
  const cheaper = pstats.filter(x => x.st.cheaper).sort((a, b) => (b.st.last.p - b.st.cheaper.p) - (a.st.last.p - a.st.cheaper.p));
  const lowFids = [...new Set(low.map(s => s.fid))].slice(0, 8);
  const topAvg = pstats.filter(x => x.st.avg != null && x.st.paid.length > 1).sort((a, b) => b.st.paid.length - a.st.paid.length).slice(0, 6);

  const agg = keyFn => { const m = new Map(); for (const s of stock) for (const k of [].concat(keyFn(s))) { const e = m.get(k) || { g:0, n:0 }; e.g += s.rem; e.n++; m.set(k, e); } return m; };
  const bars = (m, opts = {}) => {
    const rows = [...m.entries()].sort(opts.order || ((a, b) => b[1].g - a[1].g)).slice(0, opts.limit || 99);
    const max = Math.max(1, ...rows.map(r => r[1].g));
    return `<div class="bars">${rows.map(([k, e]) => {
      const lab = opts.label ? opts.label(k) : esc(k);
      const tip = `${opts.tipName ? opts.tipName(k) : k}: ${fmtKg(e.g)} on ${e.n} spool${e.n === 1 ? '' : 's'}`;
      const fill = opts.fill ? opts.fill(k) : '';
      return `<span class="lab" data-tip="${esc(tip)}">${lab}</span><div class="track" data-tip="${esc(tip)}"><div class="fill ${fill ? 'fam' : ''}" style="width:${100 * e.g / max}%;${fill}"></div></div><span class="val">${fmtKg(e.g)} · ${e.n}</span>`;
    }).join('')}</div>`;
  };
  const famFill = x => x === 'Clear' ? 'background:repeating-conic-gradient(#ddd 0 25%,#fff 0 50%) 0 0/8px 8px' : famBg(x);
  const printerLocs = state.locations.filter(l => l.printer);
  const recent = all.flatMap(s => s.log.filter(e => e.type !== 'created').map(e => ({ e, s }))).sort((a, b) => b.e.t.localeCompare(a.e.t)).slice(0, 12);
  const listItem = (s, right) => { const f = byId[s.fid]; return `<div class="it" data-open-fid="${esc(f.id)}">${itemSwatch(f, '')}<span class="grow"><b>${esc(f.color)}</b> <span class="muted">${esc(f.brand)} ${esc(f.type)} · #${s.id}</span></span>${right}</div>`; };

  $('#view-dashboard').innerHTML = `
    <div class="kpis">
      <div class="kpi"><div class="v">${stock.length}</div><div class="l">Spools in stock · ${sealed} sealed</div></div>
      <div class="kpi"><div class="v">${fmtKg(remG)}</div><div class="l">Filament on hand</div></div>
      <div class="kpi"><div class="v">${new Set(stock.map(s => s.fid)).size}</div><div class="l">Different colors</div></div>
      <div class="kpi"><div class="v">${fmt$0(spent)}</div><div class="l">Spent on tracked spools</div></div>
      <div class="kpi"><div class="v">${avgRoll != null ? fmt$(avgRoll) : '—'}</div><div class="l">Average per roll · ${paidAll.length} with a price</div></div>
      <div class="kpi"><div class="v">${fmt$0(value)}</div><div class="l">Value of what's left · ~$${perKg.toFixed(2)}/kg</div></div>
      <div class="kpi ${low.length ? 'alert' : ''}"><div class="v">${low.length}</div><div class="l">Running low (≤ ${state.settings.low} g)</div></div>
      ${addedKpi('order')}${addedKpi('manual')}
    </div>
    <div class="panels">
      ${printerLocs.length ? `<div class="panel" style="grid-column:1/-1"><h3>Loaded in printers</h3><div class="slots">${printerLocs.map(l => {
        const s = all.find(x => x.loc === l.id && x.status === 'active'); const f = s && byId[s.fid];
        return s ? `<div class="slot full" data-open-fid="${esc(f.id)}"><span class="sn">${esc(l.name)}</span><span style="display:flex;gap:8px;align-items:center">${itemSwatch(f, '')}<b>${esc(f.color)}</b></span><span class="muted">${esc(f.brand)} ${esc(f.type)} · ${s.rem} g</span></div>`
                 : `<div class="slot"><span class="sn">${esc(l.name)}</span><span class="muted">Empty. Move a spool here to mark it loaded.</span></div>`;
      }).join('')}</div></div>` : ''}
      <div class="panel"><h3>On hand by type <small>· kg · spools</small></h3>${bars(agg(s => byId[s.fid].type))}</div>
      <div class="panel"><h3>On hand by color <small>· kg · spools</small></h3>${bars(agg(s => primaryFam(byId[s.fid])), { order:(a, b) => FAM_INDEX[a[0]] - FAM_INDEX[b[0]], label:x => famDot(x) + x, fill:famFill })}</div>
      <div class="panel"><h3>On hand by brand <small>· kg · spools</small></h3>${bars(agg(s => byId[s.fid].brand))}</div>
      <div class="panel"><h3>By location <small>· kg · spools</small></h3>${bars(agg(s => locName(s.loc) || 'No location set'))}</div>
      <div class="panel"><h3>By finish <small>· kg · spools</small></h3>${bars(agg(s => byId[s.fid].finish))}</div>
      <div class="panel"><h3>Prices <small>· cheaper now than you last paid</small></h3><div class="list">
        ${cheaper.length ? cheaper.map(({ f, st }) => `<div class="it" data-open-fid="${esc(f.id)}">${itemSwatch(f, '')}<span class="grow"><b>${esc(f.color)}</b> <span class="muted">${esc(f.brand)} ${esc(f.type)} · ${esc(st.cheaper.store || '')}</span></span><span class="badge good">${fmt$(st.cheaper.p)} <small>(paid ${fmt$(st.last.p)})</small></span></div>`).join('')
          : '<span class="muted">Nothing found cheaper yet. Open a filament and click <b>Check prices now</b>, or check the ones running low.</span>'}
        ${topAvg.length ? `<div class="muted" style="font-size:12px;margin-top:8px">Average per roll, filaments you buy most</div>${topAvg.map(({ f, st }) => `<div class="it" data-open-fid="${esc(f.id)}">${itemSwatch(f, '')}<span class="grow"><b>${esc(f.color)}</b> <span class="muted">${esc(f.brand)} ${esc(f.type)} · ${st.paid.length} rolls</span></span><span>${fmt$(st.avg)}</span></div>`).join('')}` : ''}
        </div>
        ${lowFids.length ? `<button class="btn small" style="margin-top:8px" data-price-check-low="${esc(lowFids.join(' '))}">Check prices for ${lowFids.length} running low</button>` : ''}</div>
      <div class="panel"><h3>Running low <small>· ${low.length}</small></h3><div class="list">${low.length ? low.map(s => listItem(s, `<span class="badge ${lowLevel(s) === 2 ? 'crit' : 'warn'}">${s.rem} g</span>`)).join('') : '<span class="muted">Nothing is running low. Weigh opened spools to keep this accurate.</span>'}</div></div>
      ${ordered.length ? `<div class="panel"><h3>On order <small>· ${ordered.length}</small>${ordered.length > 1 ? ` <button class="btn small primary" style="float:right" data-ordall title="Pick which arrived: all are ticked">📦 Mark arrived…</button>` : ''}</h3><div class="list">${ordered.map(s => listItem(s, `<button class="btn small" data-arrived="${s.id}">Arrived</button>`)).join('')}</div></div>` : ''}
      <div class="panel"><h3>Recent activity</h3><div class="list">${recent.length ? recent.map(({ e, s }) => listItem(s, `<span class="muted" style="font-size:12px">${esc(evText(e))} · ${fmtDT(e.t)}</span>`)).join('') : '<span class="muted">Changes you make (status, weigh-ins, moves) show up here.</span>'}</div></div>
    </div>`;
}
function evText(e) {
  switch (e.type) {
    case 'created': return e.note || 'Added';
    case 'status': return `${ST[e.from]?.l || e.from} → ${ST[e.to]?.l || e.to}${e.note ? ' (' + e.note + ')' : ''}`;
    case 'move': return `Moved: ${e.from} → ${e.to}`;
    case 'weigh': return `Weighed: ${e.rem} g left${e.gross != null ? ` (scale ${e.gross} g)` : ''}`;
    case 'use': return `Used ${-e.delta} g${e.note ? ' (' + e.note + ')' : ''}, ${e.rem} g left`;
    case 'weight': return `Set remaining to ${e.rem} g${e.note ? ' (' + e.note + ')' : ''}`;
    case 'tag': return `Linked ${T.tagLabel(e.id)}`;
    case 'label': return 'Label printed';
    case 'unlabel': return 'Marked as not labeled';
    case 'untag': return `Unlinked ${T.tagLabel(e.id)}`;
    case 'ordercheck': return e.note || 'Order check';
    case 'tagwrite': return `Wrote this filament to ${T.tagLabel(e.id)} (${e.format === 'opentag3d' ? 'OpenTag3D' : 'OpenSpool'})`;
    default: return e.type;
  }
}

// ======================================================================
// Settings
// ======================================================================
function renderSettings(fil) {
  const brands = [...new Set(fil.map(f => f.brand))].sort((a, b) => a.localeCompare(b));
  const all = Object.values(state.spools);
  $('#view-settings').innerHTML = `<div class="setgrid">
    <div class="panel"><h3>Claude <small>· for adding filament from screenshots</small></h3>
      <p class="muted" style="margin:0 0 8px;font-size:13px"><b>📷 From screenshot</b> and <b>Find missing photos online</b> use the Anthropic API key from the app's Settings (the gear at the top right), billed to your Anthropic account: usually a few cents per screenshot.</p>
      ${PHONE ? `<div class="setrow"><span class="grow">${hasKey ? '<b style="color:var(--petg)">✓ Uses the API key saved in the app on your PC</b> <span class="muted">(it never comes to this phone)</span>' : '<span class="muted">No API key yet. Add it in the app on your PC: <b>Settings</b> (the gear at the top right).</span>'}</span></div>`
      : `<div class="setrow"><span class="grow">${hasKey ? '<b style="color:var(--petg)">✓ API key set</b>' : '<span class="muted">No API key set yet</span>'}</span>
        <button class="btn small" data-app-settings>Open Settings</button></div>`}
    </div>
    ${!PHONE && api.usageTrack ? `<div class="panel"><h3>Filament used by prints <small>· automatic tracking</small></h3>
      <p class="muted" style="margin:0 0 8px;font-size:13px">When it's on, the app checks your printers' job history every minute (read-only). When a print ends, it asks which spools the print used, with the grams per filament, and takes them off those spools once you confirm. Prints that ended while it was off aren't counted.</p>
      <div class="setrow"><label class="grow" style="display:flex;align-items:center;gap:8px"><input type="checkbox" data-usage-track ${usageTrack ? 'checked' : ''}> Track the filament my prints use</label></div>
    </div>` : ''}
    <div class="panel nfcpanel"><h3>Spool tag reader <small>· NFC / RFID</small></h3>${nfcPanel()}</div>
    <div class="panel"><h3>Storage locations</h3>
      <p class="muted" style="margin:0 0 8px;font-size:13px">Tick <b>Printer</b> for toolheads or AMS slots. Moving a spool into one marks it <i>Loaded</i>.</p>
      ${state.locations.map(l => `<div class="setrow"><input type="text" class="grow" value="${esc(l.name)}" data-locname="${l.id}">
        <label class="muted" style="font-size:13px"><input type="checkbox" data-locprinter="${l.id}" ${l.printer ? 'checked' : ''}> Printer</label>
        <span class="muted" style="font-size:12px;min-width:56px;text-align:right">${all.filter(s => s.loc === l.id).length} spools</span>
        <button class="btn small danger" data-locdel="${l.id}" title="Remove location">✕</button></div>`).join('')}
      <div class="setrow"><input type="text" class="grow" id="newLoc" placeholder="New location, e.g. Shelf 2 / Bin C"><button class="btn small" data-locadd>Add</button></div>
    </div>
    <div class="panel"><h3>Empty spool weights (for weigh-ins)</h3>
      <p class="muted" style="margin:0 0 8px;font-size:13px">Put an empty spool from each brand on your scale and enter its weight. Then <b>Weigh</b> works out the filament left as scale reading − empty spool.</p>
      ${brands.map(b => `<div class="setrow"><span class="grow">${esc(b)}</span><input type="number" min="0" style="width:90px" value="${esc(state.settings.empty[b] ?? '')}" data-emptyw="${esc(b)}" placeholder="g"> g</div>`).join('')}
      <div class="setrow"><span class="grow">Reusable spool (for refills)</span><input type="number" min="0" style="width:90px" value="${esc(state.settings.reusable)}" data-reusable placeholder="g"> g</div>
    </div>
    <div class="panel"><h3>Alerts &amp; display</h3>
      <div class="setrow"><span class="grow">Low-stock warning at (opened spools)</span><input type="number" min="0" step="10" style="width:90px" value="${state.settings.low}" data-lowth> g</div>
      <div class="setrow"><span class="grow">Theme</span><select class="sel" data-theme-sel>${['auto','light','dark'].map(t => `<option ${t === state.settings.theme ? 'selected' : ''}>${t}</option>`).join('')}</select></div>
      <div class="setrow"><span class="grow">Spool labels</span><select class="sel" data-label-sel>${SpoolLabels.FORMATS.map(f => `<option value="${f.id}" ${labelFormat().id === f.id ? 'selected' : ''}>${esc(f.name)}: ${esc(f.size)}</option>`).join('')}<option value="custom" ${labelFormat().custom ? 'selected' : ''}>Custom sheet (set it up in Print labels)</option></select></div>
    </div>
    <div class="panel"><h3>Backup &amp; data</h3>
      <p class="muted" style="margin:0 0 8px;font-size:13px">Everything is saved by the app on this computer, with a copy kept each day for two weeks (<a href="#" data-open-backups>open that folder</a>). Download a backup to move your filament to another computer.</p>
      <div class="actions" style="margin-top:0">
        <button class="btn" data-backup>Download backup</button>
        <button class="btn" data-restore>Restore backup…</button>
        <button class="btn" data-export-csv>Export spools CSV</button>
        <button class="btn" data-labels-all>${(() => { const n = Object.values(state.spools).filter(s => IN_STOCK.has(s.status) && !s.labeled).length; return `Print labels…${n ? ` (${n} not labeled yet)` : ''}`; })()}</button>
      </div>
      <div class="actions"><button class="btn danger" data-resetall>${ORDERS.length ? 'Reset everything to the imported order data' : 'Erase everything and start over'}</button></div>
    </div>
  </div>`;
}

// ======================================================================
// Filament detail modal (with per-spool rows)
// ======================================================================
let openFid = null, openPanel = null; // openPanel: {sid, kind:'weigh'|'use'|'hist'}

// ======================================================================
// Spool tags (NFC/RFID): tap a spool on a reader (turned on in Settings; read by the app itself, src/nfc)
//   a tag linked to a spool → that spool opens, highlighted
//   a new tag              → add it as a new spool (filled in from the tag) or link it to a spool you have
// Your own filament can be written to a blank NFC sticker (🏷 on a spool), which is then linked to that spool.
// A spool remembers its tags in spool.tags (see tags.js for the ids).
// ======================================================================
let scannedSid = null;   // the spool row to highlight after a scan
let tagScan = null;      // the open "New spool tag" window: { scan, draft, match }
let nfc = { state:'off', readers:[], enabled:false, reader:'', openAnywhere:true };
// Filament used by prints (2.77): off until turned on here
let usageTrack = false;
if (!PHONE && api.usageTrack) api.usageTrack().then(v => { usageTrack = !!v; if (ui.view === 'settings') render(); }).catch(() => {});
// the Filament screen is showing (it stays loaded, hidden, while you work on a model)
const screenOpen = () => { try { return window.parent.document.body.classList.contains('filament-open'); } catch { return true; } };
const NFC_TEXT = {
  off: 'Off',
  starting: 'Starting…',
  no_service: 'Waiting for a reader. Plug in your USB NFC reader or Arduino.',
  no_reader: 'No reader found. Plug in your USB NFC reader or Arduino.',
  watching: 'Ready. Tap a spool’s tag on the reader.',
};
function nfcPanel() {
  if (nfc.tour) return `<p class="muted" style="margin:0;font-size:13px">Spool tags are off in the guided tour.</p>`;
  const ok = nfc.enabled && nfc.state === 'watching';
  const msg = !nfc.enabled ? 'Off.' : nfc.error || NFC_TEXT[nfc.state] || nfc.state;
  return `<p class="muted" style="margin:0 0 8px;font-size:13px">Tap a spool on an NFC reader (a USB reader such as an ACR122U, or an Arduino with a PN532 shield): the spool opens here, or you can add it with its details filled in from the tag. Reads Bambu Lab, Snapmaker, Creality, QIDI, Anycubic, ELEGOO, OpenSpool, OpenTag3D, SpoolEase and TigerTag tags. For any other spool, write it to a cheap blank NFC sticker (NTAG215): open the filament and click <b>🏷 Write NFC tag</b>. Pick your reader and the sticker format in <b>Reader settings</b>.</p>
    <div class="setrow"><label class="grow" style="display:flex;align-items:center;gap:8px"><input type="checkbox" data-nfc-on ${nfc.enabled ? 'checked' : ''}> Scan and write spool tags</label><button class="btn small" data-nfc-settings>Reader settings…</button></div>
    <div class="setrow"><span class="grow" data-nfc-status style="color:${ok ? 'var(--petg)' : nfc.state === 'error' ? 'var(--danger)' : 'var(--muted)'}">${ok ? '✓ ' : ''}${esc(msg)}${ok && nfc.readers?.length ? ` <span class="muted">(${esc(nfc.readers.join(', '))})</span>` : ''}</span></div>`;
}
async function nfcSet(patch) {
  try { nfc = { ...nfc, ...(await api.nfcSet(patch)) }; } catch (e) { toast(ipcMessage(e), 6000); }
  if (ui.view === 'settings') render();
}
function startTagScanning() {
  if (!api.onNfcTag) return;
  const offs = [
    api.onNfcTag(scan => { try { onTag(scan); } catch (e) { console.error(e); } }),
    api.onNfcStatus(s => { nfc = { ...nfc, ...s, error: s.error || null }; if (ui.view === 'settings') render(); if (openPanel?.kind === 'tag' && !tagWrite) renderSpoolBox(); }),
    api.onNfcWriteProgress(p => onWriteProgress(p)),
  ];
  window.addEventListener('pagehide', () => offs.forEach(off => { try { off && off(); } catch {} }));
  api.nfcStatus().then(s => { nfc = { ...nfc, ...s }; if (ui.view === 'settings') render(); }).catch(() => {});
  // a scan that opened this screen arrives before this page was ready to listen
  const pending = window.parent.__takeNfcPending?.();
  if (pending) onTag(pending);
}
function onTag(scan) {
  if (cb) return cbScan(scan);   // the batch card writer is checking cards
  if (!screenOpen() && nfc.openAnywhere === false) return;   // the app window shows a note instead
  if (!scan || scan.status === 'read_error') return toast('Couldn’t read that tag. Hold the spool still on the reader and try again.', 4000);
  if (shot && shot.busy) return toast('A spool tag was scanned. Scan it again once Claude has finished reading.', 5000);
  if ($('#overlay').classList.contains('open') && $('#addForm')) return toast('A spool tag was scanned. Finish or cancel adding the filament, then scan it again.', 5000);
  const s = T.spoolForTag(state.spools, scan.spoolId);
  if (s) return showScannedSpool(s);
  // a filament's NFC card (written by Write NFC cards): its filament opens
  const own = window.CardBatch.filamentForTag(state.fil, scan.spoolId), of = own && allFilaments().find(x => x.id === own.fid);
  if (of) { if (shot) { shot.urls.forEach(u => URL.revokeObjectURL(u)); shot = null; } tagScan = null; openDetail(of.id); return toast(`${of.color}: ${of.brand} ${of.type} · ${of.qty} spool${of.qty === 1 ? '' : 's'} in stock`, 3500); }
  openTagDialog(scan);
}
function showScannedSpool(s) {
  if (shot) { shot.urls.forEach(u => URL.revokeObjectURL(u)); shot = null; }
  tagScan = null;
  openDetail(s.fid);
  scannedSid = s.id;
  renderSpoolBox();
  $('#spoolbox')?.querySelector(`[data-sid="${s.id}"]`)?.scrollIntoView({ block:'center', behavior:'smooth' });
  const f = filDef(s.fid);
  toast(`Spool #${s.id}: ${f.color} (${ST[s.status].l}, ${s.rem} g)`, 3500);
}
function openTagDialog(scan) {
  if (shot) { shot.urls.forEach(u => URL.revokeObjectURL(u)); shot = null; }
  const draft = T.draftFromTag(scan, FIL_TYPES);
  const match = draft ? T.matchFilament(draft, allFilaments()) : null;
  tagScan = { scan, draft, match };
  openFid = null; openPanel = null; scannedSid = null;
  renderTagDialog();
  $('#overlay').classList.add('open');
}
function tagSummary(scan, draft) {
  const f = scan.filament;
  if (!f || !draft) return `<p class="muted" style="margin:6px 0 0">This tag has no filament details (tag ${esc(scan.tag.uid)}${scan.tag.type ? ', ' + esc(scan.tag.type.replace('Mifare', 'MIFARE ')) : ''}). Link it to one of your spools, and scanning it will open that spool.</p>`;
  const bits = [`${esc(draft.brand)} ${esc(f.material)}${f.modifiers.length ? ' ' + esc(f.modifiers.join(' ')) : ''}`,
    f.weightG ? fmtKg(f.weightG) : '', f.diameterMm ? `${f.diameterMm} mm` : '',
    draft.nozzle ? `nozzle ${esc(draft.nozzle)} °C` : '', draft.bed ? `bed ${esc(draft.bed)} °C` : '', draft.dry ? `dry ${esc(draft.dry)}` : '',
    scan.extras?.materialId ? `code ${esc(scan.extras.materialId)}` : '', f.made && !/^1970|^2026-01-01$/.test(f.made) ? `made ${fmtDate(f.made)}` : ''].filter(Boolean);
  const sw = Array.isArray(draft.hex) ? draft.hex : [draft.hex];
  return `<div class="tagsum"><span class="dot big-swatch" style="background:${swatchBg(sw.length > 1 ? sw : sw[0])}"></span>
    <div><b>${esc(bits[0])}</b><div class="muted" style="font-size:13px">${bits.slice(1).join(' · ')}</div>
    <div class="muted" style="font-size:12px">Color ${esc(sw.join(' / '))} · read from the tag</div></div></div>`;
}
// Linking a tag to a spool you have: narrow it down step by step (type → brand → color → which filament → which
// spool) instead of one long list. A step with only one choice is picked by itself; the spool is always shown to
// confirm before linking. tagScan.pick holds the choices.
function linkCandidates() {
  const fil = Object.fromEntries(allFilaments().map(f => [f.id, f]));
  return Object.values(state.spools).filter(s => s.status !== 'archived' && s.status !== 'empty' && fil[s.fid]).map(s => ({ s, f: fil[s.fid] }));
}
function linkPickerHtml() {
  const p = tagScan.pick;
  let c = linkCandidates();
  if (!c.length) return '<p class="muted" style="margin:0">No spools to link yet.</p>';
  const count = (n) => `${n} spool${n === 1 ? '' : 's'}`;
  const step = (key, label, items) => {
    // items: [{ v, l, n }]; one choice: picked by itself
    if (items.length === 1) p[key] = items[0].v;
    if (p[key] && !items.some(i => i.v === p[key])) p[key] = '';
    return `<label class="pick"><span>${label}</span><select class="sel" data-pick="${key}">
      ${items.length > 1 ? `<option value="">Choose…</option>` : ''}${items.map(i => `<option value="${esc(i.v)}" ${i.v === p[key] ? 'selected' : ''}>${esc(i.l)}${i.n ? ` (${count(i.n)})` : ''}</option>`).join('')}</select></label>`;
  };
  const group = (list, keyOf, labelOf, order) => {
    const m = new Map();
    for (const x of list) { const k = keyOf(x); const g = m.get(k) || { v: k, l: labelOf(x), n: 0 }; g.n++; m.set(k, g); }
    return [...m.values()].sort(order || ((a, b) => a.l.localeCompare(b.l)));
  };
  const typeOrder = (a, b) => ((FIL_TYPES.indexOf(a.v) + 1 || 99) - (FIL_TYPES.indexOf(b.v) + 1 || 99)) || a.l.localeCompare(b.l);
  let html = step('type', 'Type', group(c, x => x.f.type, x => x.f.type, typeOrder));
  if (p.type) {
    c = c.filter(x => x.f.type === p.type);
    html += step('brand', 'Brand', group(c, x => x.f.brand, x => x.f.brand));
  }
  if (p.type && p.brand) {
    c = c.filter(x => x.f.brand === p.brand);
    html += step('color', 'Color', group(c, x => x.f.color, x => x.f.color));
  }
  if (p.type && p.brand && p.color) {
    c = c.filter(x => x.f.color === p.color);
    const fils = group(c, x => x.f.id, x => `${x.f.line} · ${x.f.finish} · ${fmtKg(x.f.grams)}`);
    if (fils.length > 1) html += step('fid', 'Which one', fils);
    else p.fid = fils[0].v;
  }
  if (p.fid) {
    c = c.filter(x => x.f.id === p.fid);
    // spools without a tag first
    c.sort((a, b) => (!!a.s.tags?.length) - (!!b.s.tags?.length) || a.s.id.localeCompare(b.s.id));
    const spools = c.map(x => ({ v: x.s.id, l: `#${x.s.id} · ${ST[x.s.status].l} · ${x.s.rem} g${x.s.loc ? ' · ' + locName(x.s.loc) : ''}${x.s.tags?.length ? ' · has a tag' : ''}` }));
    if (spools.length > 1) html += step('sid', 'Spool', spools);
    else p.sid = spools[0].v;
  } else p.sid = '';
  const chosen = p.sid && state.spools[p.sid];
  const f = chosen && filDef(chosen.fid) && allFilaments().find(x => x.id === chosen.fid);
  return `<div class="pickrow">${html}</div>
    ${chosen && f ? `<div class="tagrow pickconfirm">${itemSwatch(f, '')}<span><b>Link to spool #${chosen.id}: ${esc(f.color)}</b>
      <span class="muted">${esc(f.brand)} ${esc(f.line)} · ${esc(f.finish)} · ${ST[chosen.status].l} · ${chosen.rem} g${chosen.loc ? ' · ' + esc(locName(chosen.loc)) : ''}${chosen.tags?.length ? ' · already has a tag (this one is added)' : ''}</span></span>
      <span class="spacer"></span><button class="btn primary" data-tag-link>Link tag</button></div>` : `<p class="muted" style="font-size:12.5px;margin:8px 0 0">Pick ${!p.type ? 'the type' : !p.brand ? 'the brand' : !p.color ? 'the color' : !p.fid ? 'which filament' : 'the spool'} to narrow it down.</p>`}`;
}
function renderLinkPicker() { const box = $('#tagLinkBox'); if (box) box.innerHTML = linkPickerHtml(); }
function renderTagDialog() {
  const { scan, draft, match } = tagScan;
  // start from the filament the tag looks like, if any
  if (!tagScan.pick) { const mf = match?.filament; tagScan.pick = mf ? { type: mf.type, brand: mf.brand, color: mf.color, fid: mf.id, sid: '' } : { type: '', brand: '', color: '', fid: '', sid: '' }; }
  const locSel = `<select class="sel" data-tagloc style="max-width:none"><option value="">— no location —</option>${state.locations.map(l => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select>`;
  const stSel = `<select class="sel" data-tagstatus><option value="new">Sealed</option><option value="opened">Opened</option></select>`;
  const m = match?.filament;
  const linkHtml = `<div class="tagopt"><h3>${m || draft ? 'Or link this tag to a spool you already have' : 'Link this tag to a spool'}</h3>
      <div id="tagLinkBox">${linkPickerHtml()}</div>
      <p class="muted" style="font-size:12px;margin:6px 0 0">Good for spools you added before (from an order or a screenshot) and for NFC stickers you put on spools yourself.</p></div>`;
  $('#modal').innerHTML = `<button class="x" data-close>×</button><div class="tagdlg">
    <h2>New spool tag</h2>
    ${tagSummary(scan, draft)}
    ${draft ? `<div class="tagopt"><div class="tagrow"><span class="muted" style="font-size:13px">New spools go in</span>${locSel}<span class="muted" style="font-size:13px">as</span>${stSel}</div></div>` : ''}
    ${m ? `<div class="tagopt"><h3>Add a spool of a filament you have</h3>
      <div class="tagrow">${itemSwatch(m, '')}<b>${esc(m.color)}</b><span class="muted">${esc(m.brand)} ${esc(m.line)} · ${esc(m.finish)} · ${fmtKg(m.grams)} · ${m.qty} in stock</span>
      <span class="spacer"></span><button class="btn primary" data-tag-addto="${esc(m.id)}">Add spool</button></div></div>` : ''}
    ${m ? linkHtml : ''}
    ${draft ? `<div class="tagopt"><h3>${m ? 'Or add' : 'Add'} it as a new filament</h3>
      <form class="add" id="tagForm" style="padding:0">
        <label>Color name<input name="color" required value="${esc(draft.color || '')}" placeholder="e.g. ${esc(draft.colorGuess)}" ${m ? '' : 'autofocus'}></label>
        <label>Brand<input name="brand" required value="${esc(draft.brand)}"></label>
        <label>Type<select name="type">${FIL_TYPES.map(x => `<option ${x === draft.type ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
        <label>Product line<input name="line" value="${esc(draft.line)}"></label>
        <label>Finish<select name="finish">${FINISHES.map(x => `<option ${x === draft.finish ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
        <label>Swatch color<input type="color" name="hex" value="${esc(Array.isArray(draft.hex) ? draft.hex[0] : draft.hex)}"></label>
        <label>Spool size (g)<input type="number" name="grams" min="1" step="1" value="${draft.grams}"></label>
        <div class="actions full" style="margin-top:0"><button class="btn ${m ? '' : 'primary'}" type="submit">Add filament and spool</button></div>
      </form></div>` : ''}
    ${m ? '' : linkHtml}
  </div>`;
  $('#tagForm')?.addEventListener('submit', ev => { ev.preventDefault(); addTagFilament(new FormData(ev.target)); });
  if (m) $('[data-tag-addto]')?.focus(); else if (!draft) $('[data-pick]')?.focus(); else $('#tagForm [name=color]')?.focus();
}
// the nozzle/bed/drying temperatures from the tag, for a filament that has none of its own yet
function fillTemps(fid, draft) {
  const f = allFilaments().find(x => x.id === fid); if (!f || !draft) return;
  const fx = (state.fil[fid] ||= {});
  if (!fx.nozzle && !f.spec?.n && draft.nozzle) fx.nozzle = draft.nozzle;
  if (!fx.bed && !f.spec?.b && draft.bed) fx.bed = draft.bed;
  if (!fx.dry && !f.spec?.d && draft.dry) fx.dry = draft.dry;
}
function addTaggedSpool(fid) {
  const { scan, draft } = tagScan;
  const status = $('[data-tagstatus]')?.value || 'new', loc = $('[data-tagloc]')?.value || '';
  const s = newSpool(fid, { how:'manual', tags:[scan.spoolId], note:'Added by scanning its tag' });
  if (status === 'opened') setStatus(s, 'opened');
  if (loc) setLoc(s, loc);
  fillTemps(fid, draft);
  persist();
  showScannedSpool(s);
  toast(`Added spool #${s.id}`, 3000);
}
function addTagFilament(fd) {
  const { draft } = tagScan;
  const rec = { id:'c-' + Date.now().toString(36), brand:fd.get('brand').trim(), type:fd.get('type'), line:fd.get('line').trim() || fd.get('type'),
    finish:fd.get('finish'), color:fd.get('color').trim(), fams: draft.fams,
    hex: Array.isArray(draft.hex) ? draft.hex : fd.get('hex'), grams:+fd.get('grams') || 1000, img:'', note:'Added by scanning its spool tag', added:today() };
  if (!rec.color || !rec.brand) return toast('Enter a color name and a brand');
  if (!Array.isArray(rec.hex)) rec.fams = [T.familyOf(rec.hex)];
  state.custom.push(rec);
  addTaggedSpool(rec.id);
}
function linkTag(sid) {
  const s = state.spools[sid]; if (!s) return;
  const id = tagScan.scan.spoolId;
  const prev = T.spoolForTag(state.spools, id);   // a tag belongs to one spool
  if (prev && prev !== s) { prev.tags = prev.tags.filter(x => x !== id); logEv(prev, 'untag', { id }); }
  s.tags = [...new Set([...(s.tags || []), id])];
  logEv(s, 'tag', { id });
  persist();
  showScannedSpool(s);
  toast(`Tag linked to spool #${s.id}`, 3000);
}
$('#overlay').addEventListener('click', e => {
  if (!tagScan) return;
  const a = e.target.closest('[data-tag-addto]');
  if (a) return addTaggedSpool(a.dataset.tagAddto);
  if (e.target.closest('[data-tag-link]') && tagScan.pick?.sid) return linkTag(tagScan.pick.sid);
});
$('#overlay').addEventListener('change', e => {
  const sel = e.target.closest('[data-pick]');
  if (!tagScan || !sel) return;
  // a choice clears the steps after it
  const order = ['type', 'brand', 'color', 'fid', 'sid'];
  const p = tagScan.pick, i = order.indexOf(sel.dataset.pick);
  p[sel.dataset.pick] = sel.value;
  for (const k of order.slice(i + 1)) p[k] = '';
  renderLinkPicker();
  $(`[data-pick="${order[i + 1]}"]`)?.focus();
});
// ======================================================================
// Writing your filament to a blank NFC sticker (NTAG213/215/216), then linking the sticker to the spool, so
// scanning it opens that spool. The app writes OpenSpool (or OpenTag3D, in Settings), which other tools read too.
// ======================================================================
let tagWrite = null;   // { sid, phase: 'waiting'|'writing'|'confirm'|'done'|'error', msg, uid, existing }
const TAG_NOZZLE = { 'PLA-CF':'200–230', 'PETG-CF':'240–260', Nylon:'250–280' };   // when TYPICAL has none
const numbersIn = v => (String(v || '').match(/\d+(?:\.\d+)?/g) || []).map(Number);
function tempRange(v) { const n = numbersIn(v).filter(x => x >= 20 && x < 500); return n.length ? [Math.min(...n), Math.max(...n)] : [null, null]; }
const escRe = x => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// What gets written for a filament: from its card (your settings, else the manufacturer's, else typical values)
function tagFilament(f) {
  const typ = TYPICAL[f.type] || {}, sp = f.spec || {}, fx = f.fx || {};
  const [nMin, nMax] = tempRange(fx.nozzle || sp.n || typ.nozzle || TAG_NOZZLE[f.type]);
  const [bMin, bMax] = tempRange(fx.bed || sp.b || typ.bed);
  const dry = String(fx.dry || sp.d || typ.dry || '');
  const dryT = tempRange(dry.split('°')[0])[0];
  const dryH = /(\d+)(?:\s*[–-]\s*(\d+))?\s*h/i.exec(dry);
  const hex = Array.isArray(f.hex) ? f.hex : [f.hex];
  const words = new RegExp(`\\b(?:${[f.brand, f.type].filter(Boolean).map(escRe).join('|')})\\b`, 'gi');
  const subtype = f.finish && f.finish !== 'Standard' ? f.finish : String(f.line || '').replace(words, '').replace(/\s+/g, ' ').trim();
  const out = { brand: f.brand, type: f.type === 'Nylon' ? 'PA' : f.type, subtype: subtype.slice(0, 24), colorName: f.color || '', hex: hex[0],
    weight: +f.grams || 1000, diameter: 1.75 };
  if (hex[1]) out.hex2 = hex[1];
  if (nMin) Object.assign(out, { nozzleMin: nMin, nozzleMax: nMax });
  if (bMin) Object.assign(out, { bedMin: bMin, bedMax: bMax });
  if (dryT) out.dryTemp = dryT;
  if (dryH) out.dryHours = +(dryH[2] || dryH[1]);
  return out;
}
function tagPanel(s, f) {
  if (nfc.tour) return `<div class="sub-panel tagw"><span class="muted">Writing NFC stickers is off in the guided tour.</span></div>`;
  const tf = tagFilament(f);
  const fmtName = nfc.writeFormat === 'opentag3d' ? 'OpenTag3D' : 'OpenSpool';
  const deg = (a, b) => (a ? `${a}${b && b !== a ? '–' + b : ''} °C` : '');
  const what = [`${tf.brand} ${tf.type}${tf.subtype ? ' ' + tf.subtype : ''}`, f.color, tf.nozzleMin ? `nozzle ${deg(tf.nozzleMin, tf.nozzleMax)}` : '',
    tf.bedMin ? `bed ${deg(tf.bedMin, tf.bedMax)}` : '', fmtKg(f.grams)].filter(Boolean).join(' · ');
  const w = tagWrite && tagWrite.sid === s.id ? tagWrite : { phase:'idle' };
  const missing = !tf.nozzleMin ? 'Add the nozzle temperature on this filament’s card first (Nozzle °C, above).'
    : f.type === 'Other' ? 'Set this filament’s material type first (Edit filament).' : '';
  let status, cls = '', btns;
  if (!nfc.enabled) {
    status = 'Turn on spool tags in Settings first, and pick your reader.';
    btns = `<button class="btn small primary" data-tagw-settings>Spool tag settings…</button>`;
  } else if (w.phase === 'waiting' || w.phase === 'writing') {
    status = w.phase === 'writing' ? '<b>Writing… keep the sticker still on the reader.</b>'
      : `<b>Hold a blank NFC sticker on the reader…</b>${w.msg ? `<div class="warn">${esc(w.msg)}</div>` : ''}`;
    btns = `<button class="btn small" data-tagw-cancel>Cancel</button>`;
  } else if (w.phase === 'small') {
    status = esc(w.msg);
    btns = `<button class="btn small primary" data-tagw-link>Link it without writing</button><button class="btn small" data-tagw-cancel>Cancel</button>`;
  } else if (w.phase === 'confirm') {
    status = `This sticker already has data on it: <b>${esc(w.existing || 'something')}</b>. Write over it?`;
    btns = `<button class="btn small danger" data-tagw-over>Write over it</button><button class="btn small" data-tagw-cancel>Cancel</button>`;
  } else {
    if (w.phase === 'done') { status = `✓ ${esc(w.msg)}`; cls = 'ok'; }
    else if (w.phase === 'error') { status = `✗ ${esc(w.msg)}`; cls = 'bad'; }
    else status = missing ? esc(missing) : `Writes this filament to a blank NFC sticker (NTAG215 or NTAG216; an NTAG213 is too small) and links the sticker to spool #${s.id}, so scanning it opens this spool. Other apps and readers that know ${fmtName} can read it too.`;
    btns = `<button class="btn small primary" data-tagw-start ${missing ? 'disabled' : ''}>${w.phase === 'done' ? 'Write another sticker' : 'Write tag'}</button>`;
  }
  return `<div class="sub-panel tagw">
    <div class="tagw-what"><b>🏷 Write to an NFC sticker</b> <span class="muted">· ${fmtName}</span><div class="muted">${esc(what)}</div></div>
    <div class="tagw-status ${cls}">${status}</div>
    <div class="tagw-btns">${btns}</div></div>`;
}
function linkWrittenTag(s, id, format) {
  const prev = T.spoolForTag(state.spools, id);   // a tag belongs to one spool
  if (prev && prev !== s) { prev.tags = prev.tags.filter(x => x !== id); if (!prev.tags.length) delete prev.tags; logEv(prev, 'untag', { id }); }
  if (!(s.tags || []).includes(id)) s.tags = [...(s.tags || []), id];
  logEv(s, 'tagwrite', { id, format });
}
async function startTagWrite(s, overwriteUid) {
  const f = allFilaments().find(x => x.id === s.fid); if (!f) return;
  tagWrite = { sid:s.id, phase:'waiting', msg:'' };
  renderSpoolBox();
  let r;
  try { r = await api.nfcWrite({ filament: tagFilament(f), overwriteUid, spool: s.id }); }
  catch (e) { r = { status:'error', message: ipcMessage(e) }; }
  if (!tagWrite || tagWrite.sid !== s.id) return;   // cancelled or closed meanwhile
  r = r || { status:'error' };
  if (r.status === 'written') {
    linkWrittenTag(s, r.spoolId, nfc.writeFormat);
    persist();
    tagWrite = { sid:s.id, phase:'done', msg: r.format === 'link'
      ? `Sticker ${r.uid} is too small for the filament’s details, so it got a link to spool #${s.id}: scanning it here, or tapping it with a phone, opens this spool.`
      : `Written to sticker ${r.uid} and linked to spool #${s.id}. Scanning it opens this spool.` };
    toast(`Sticker written and linked to spool #${s.id}`, 3500);
  } else if (r.status === 'confirm') tagWrite = { sid:s.id, phase:'confirm', uid:r.uid, existing:r.existing };
  else if (r.status === 'too-small') tagWrite = { sid:s.id, phase:'small', uid:r.uid, spoolId:r.spoolId, msg:r.message || 'This sticker is too small for the filament’s details.' };
  else if (r.status === 'cancelled') tagWrite = null;
  else tagWrite = { sid:s.id, phase:'error', msg: r.status === 'timeout' ? 'No sticker was tapped in time. Click Write tag and try again.' : (r.message || 'Couldn’t write the sticker.') };
  renderSpoolBox();
}
function onWriteProgress(p) {
  if (cb) return cbWriteProgress(p);
  if (!tagWrite || !p) return;
  if (p.status === 'not-writable') tagWrite.msg = p.message || 'That tag can’t be written.';
  else if (p.status === 'writing') tagWrite.phase = 'writing';
  renderSpoolBox();
}
function openDetail(fid) {
  const f = allFilaments().find(x => x.id === fid);
  openFid = f ? f.id : null; openPanel = null;   // the library's own id, never the text asked with (a phone link)
  if (!f) return;
  const fx = f.fx, typ = TYPICAL[f.type] || {}, sp = f.spec;
  const deg = v => v && /\d$/.test(v) ? v + ' °C' : v;
  const mfr = sp ? `<div class="mfr"><strong>Manufacturer settings</strong>
      <div class="row"><span>Nozzle</span><span>${esc(deg(sp.n))}</span></div>
      <div class="row"><span>Bed</span><span>${esc(deg(sp.b))}</span></div>
      ${sp.d ? `<div class="row"><span>Drying</span><span>${esc(sp.d)}</span></div>` : ''}
      ${sp.spd ? `<div class="row"><span>Speed</span><span>${esc(sp.spd)}</span></div>` : ''}
      <div class="row"><span>Source</span><span>${esc(sp.src)}</span></div>
      ${sp.note ? `<div class="muted" style="margin-top:4px">${esc(sp.note)}</div>` : ''}
      <div class="preset"><span>Snapmaker Orca preset:</span><code>${esc(sp.preset)}</code>
        ${sp.system ? `<span class="muted">(built into Snapmaker Orca)</span>` : sp.existing ? `<span class="muted">(your own preset)</span>` : `<a class="btn small" href="profiles/${encodeURIComponent(sp.preset)}.json" download>Download .json</a>`}
        <span class="muted">${sp.system ? '' : `Prints at ${sp.nz} °C nozzle · ${sp.bd} °C bed`}</span></div>
    </div>` : '';
  const photo = f.img ? `<img src="${esc(f.img)}" alt="">` : itemSwatch(f, 'big-swatch');
  const src0 = f.sources?.[0];
  $('#modal').innerHTML = `<button class="x" data-close>×</button>
  <div class="detail">
    <div class="photo">${photo}</div>
    <div class="info">
      <h2>${esc(f.color)}</h2>
      <div class="sub">${esc(f.brand)} ${esc(f.line)}${f.line.includes(f.type) ? '' : ' ' + esc(f.type)} · ${esc(f.finish)} · ${fmtKg(f.grams)} spools</div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
        <div class="swrow">${itemSwatch(f, '')}<span>Swatch on labels and lists<br>
          <span class="swctl"><input type="color" data-swhex value="${esc(Array.isArray(f.hex) ? f.hex[0] : f.hex || '#cccccc')}" title="Swatch color"${Array.isArray(f.hex) ? ' disabled' : ''}>
          <label class="btn small" title="For marble, galaxy, glitter or sparkle filament: a close-up photo of the filament">${f.swatch ? 'New photo…' : 'Use a photo…'}<input type="file" accept="image/*" data-swfile hidden></label>
          ${f.swatch ? '<button class="btn small" data-swclear>Remove photo</button>' : ''}</span></span></div>
        <div class="stars" data-stars title="Your rating">${[1,2,3,4,5].map(n => `<button data-rate="${n}" class="${(fx.rating || 0) >= n ? 'on' : ''}">★</button>`).join('')}</div>
      </div>
      <div class="psets">
        <label>Nozzle °C<input data-fx="nozzle" value="${esc(fx.nozzle || (sp && sp.n) || '')}" placeholder="${typ.nozzle ? 'typ. ' + typ.nozzle : ''}"></label>
        <label>Bed °C<input data-fx="bed" value="${esc(fx.bed || (sp && sp.b) || '')}" placeholder="${typ.bed ? 'typ. ' + typ.bed : ''}"></label>
        <label>Drying<input data-fx="dry" value="${esc(fx.dry || (sp && sp.d) || '')}" placeholder="${typ.dry ? 'typ. ' + typ.dry : ''}"></label>
      </div>
      <textarea data-fx="notes" placeholder="Notes: print settings that worked, what it looks like printed, slicer profile…">${esc(fx.notes || '')}</textarea>
      ${f.note ? `<div class="muted" style="font-size:13px;margin-top:6px">${esc(f.note)}</div>` : ''}
      ${mfr}
      ${f.sources?.length ? `<div class="orders"><strong>Orders</strong>${f.sources.map(s => `<div><span>${fmtDate(s.date)} · ${s.n} spool${s.n > 1 ? 's' : ''}${s.bundle ? ' (bundle)' : ''}${s.price != null ? ' · ' + fmt$(s.price) + ' each' : ''}</span><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.store)} ↗</a></div>`).join('')}</div>` : ''}
      <div id="pricebox">${priceBox(f)}</div>
      <div class="actions">
        ${src0 ? `<a class="btn small" href="${esc(src0.url)}" target="_blank" rel="noopener">Reorder on ${esc(src0.store)} ↗</a>` : ''}
        ${f.custom ? `<button class="btn small" data-edit>Edit filament</button><button class="btn small danger" data-delfil>Delete filament</button>` : ''}
      </div>
    </div>
  </div>
  <div class="spoolbox" id="spoolbox"></div>`;
  renderSpoolBox();
  $('#overlay').classList.add('open');
}
function renderSpoolBox() {
  const f = allFilaments().find(x => x.id === openFid); if (!f) return;
  const box = $('#spoolbox'); if (!box) return;
  const locOpts = sel => `<option value="">— no location —</option>` + state.locations.map(l => `<option value="${l.id}" ${l.id === sel ? 'selected' : ''}>${esc(l.name)}</option>`).join('');
  const visible = f.spools.filter(s => s.status !== 'archived' || openPanel?.showArchived);
  box.innerHTML = `<h3>Spools <span class="muted" style="font-weight:500;font-size:14px">${f.qty} in stock${f.ordered ? ` · ${f.ordered} on order` : ''} · ${fmtKg(f.remG)} left</span>
      <span class="spacer"></span>${f.ordered > 1 ? `<button class="btn small primary" data-arrived-all title="They came: mark all ${f.ordered} spools on order as Sealed (in stock)">📦 All ${f.ordered} arrived</button>` : ''}${(f.fx.cards || []).length ? `<span class="cardmark" title="${esc(f.fx.cards.map(c => `NFC card ${c.id.replace(/^uid:/, '')}${c.verified ? ', checked ' + fmtDate(c.verified.slice(0, 10)) : ', not checked yet'}`).join('\n'))}: scanning it opens this filament">📶 NFC card${f.fx.cards.some(c => c.verified) ? ' ✓' : ''}<button class="x2" data-unlink-card="${esc(f.fx.cards[f.fx.cards.length - 1].id)}" title="Unlink this card (it no longer opens this filament)">×</button></span>` : ''}<button class="btn small" data-tagwrite-fil title="Write this filament to a blank NFC sticker">🏷 Write NFC tag</button><button class="btn small" data-addspool>+ Add spool</button>
      ${f.stock.length ? `<button class="btn small" data-labels-fil>Print labels</button>` : ''}</h3>
    ${visible.map(s => {
      const lvl = lowLevel(s);
      const panel = openPanel?.sid === s.id ? subPanel(s, f) : '';
      return `<div class="srow ${scannedSid === s.id ? 'scanned' : ''}" data-sid="${s.id}">
        <span class="sid">#${s.id}${s.tags?.length ? ` <span class="tagmark" title="Has a spool tag: scanning it opens this spool">🏷</span>` : ''}</span>
        <select data-sstatus>${STATUSES.map(x => `<option value="${x.k}" ${x.k === s.status ? 'selected' : ''}>${x.l}</option>`).join('')}</select>
        <select data-sloc>${locOpts(s.loc)}</select>
        <div class="remcell"><input type="number" min="0" step="1" value="${s.rem}" data-srem title="Grams of filament left"><span class="muted">g</span>
          <div class="meter"><i class="${['','low','crit'][lvl]}" style="width:${Math.min(100, 100 * s.rem / f.grams)}%"></i></div></div>
        <div class="acts">
          ${s.status === 'ordered' ? '<button class="btn small primary" data-arrived title="It came: mark this spool Sealed (in stock)">📦 Arrived</button>' : ''}
          <button class="btn small" data-panel="weigh" title="Weigh on a scale">⚖ Weigh</button>
          <button class="btn small" data-panel="use" title="Log filament used by a print">Use</button>
          <button class="btn small" data-panel="tag" title="Write this filament to an NFC sticker and link it to this spool">🏷</button>
          <button class="btn small" data-panel="hist" title="History">⋯</button>
        </div>
        ${panel}
      </div>`;
    }).join('') || '<p class="muted">No spools. Use “+ Add spool” to add one.</p>'}
    ${f.spools.some(s => s.status === 'archived') ? `<p><button class="btn small" data-toggle-arch>${openPanel?.showArchived ? 'Hide' : 'Show'} archived spools</button></p>` : ''}`;
}
function subPanel(s, f) {
  if (openPanel.kind === 'tag') return tagPanel(s, f);
  if (openPanel.kind === 'weigh') {
    const ew = emptyWeightFor(s);
    const refill = /refill/i.test(f.note || '');
    return `<div class="sub-panel">
      <label>Scale reading (g)<input type="number" min="0" data-gross autofocus></label>
      <label>Empty spool (g)<input type="number" min="0" data-emptyg value="${ew ?? ''}" placeholder="${refill ? 'reusable spool' : 'weigh one empty'}"></label>
      <label style="flex-direction:row;align-items:center;gap:6px"><input type="checkbox" data-remember ${ew == null ? 'checked' : ''} style="width:auto"> Save as default for ${refill ? 'refills' : esc(f.brand)}</label>
      <button class="btn small primary" data-doweigh>Save weight</button>
      <span class="muted" data-weighout></span></div>`;
  }
  if (openPanel.kind === 'use') return `<div class="sub-panel">
      <label>Grams used<input type="number" min="0" data-used autofocus placeholder="from slicer"></label>
      <label>What did you print? (optional)<input type="text" data-usenote style="width:220px"></label>
      <button class="btn small primary" data-douse>Subtract</button>
      <button class="btn small danger" data-delspool style="margin-left:auto">Delete this spool</button></div>`;
  return `<div class="sub-panel"><div class="hist">
      ${(s.tags || []).map(tid => `<div><span><b>Spool tag</b></span><span>${esc(T.tagLabel(tid))} <button class="btn small" data-untag="${esc(tid)}">Unlink</button></span></div>`).join('')}
      <div><span><b>Bought</b></span><span>${fmtDate(s.bought)}${s.price != null ? ' · ' + fmt$(s.price) : ''}${s.opened ? ` · opened ${fmtDate(s.opened)}` : ''}${s.used ? ` · last used ${fmtDate(s.used)}` : ''}</span></div>
      ${[...s.log].reverse().map(e => `<div><span>${fmtDT(e.t)}</span><span>${esc(evText(e))}</span></div>`).join('')}
    </div></div>`;
}
function closeModal() {
  if (tagWrite && (tagWrite.phase === 'waiting' || tagWrite.phase === 'confirm')) api.nfcWriteCancel?.();
  tagWrite = null;
  $('#overlay').classList.remove('open'); openFid = null; openPanel = null; tagScan = null; scannedSid = null;
  if (reloadPending) setTimeout(() => reloadInventory(), 0);
  if (orderCheck && orderCheck.manual) orderCheck = null;
  if (orderAskPending) setTimeout(() => askOrders(), 300);
  if (shot) { shot.urls.forEach(u => URL.revokeObjectURL(u)); if (shot.amazon && /reading/.test(shot.amazon.phase)) api.amazonCancel?.(); shot = null; }
  render();
}

// ======================================================================
// Add / edit custom filament
// ======================================================================
function openForm(existing) {
  const fil = allFilaments();
  const brands = [...new Set(fil.map(f => f.brand))].sort();
  const lines = [...new Set(fil.map(f => f.line))].sort();
  const e = existing || { brand:'', type:'PLA', line:'', finish:'Standard', color:'', fams:[], hex:'#888888', grams:1000, img:'' };
  const hex1 = Array.isArray(e.hex) ? e.hex[0] : e.hex;
  openFid = null;
  $('#modal').innerHTML = `<button class="x" data-close>×</button>
  <form class="add" id="addForm">
    <h2>${existing ? 'Edit filament' : 'Add filament'}</h2>
    <label>Color name<input name="color" required value="${esc(e.color)}" placeholder="e.g. Galaxy Purple"></label>
    <label>Brand<input name="brand" required list="brandList" value="${esc(e.brand)}" placeholder="e.g. Bambu Lab"></label>
    <datalist id="brandList">${brands.map(b => `<option value="${esc(b)}">`).join('')}</datalist>
    <label>Type<select name="type">${FIL_TYPES.map(t => `<option ${t === e.type ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label>Product line (optional)<input name="line" list="lineList" value="${esc(e.line)}" placeholder="e.g. Basic, Matte, Silk+"></label>
    <datalist id="lineList">${lines.map(l => `<option value="${esc(l)}">`).join('')}</datalist>
    <label>Finish<select name="finish">${FINISHES.map(x => `<option ${x === e.finish ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
    <label>Swatch color (approx.)<input type="color" name="hex" value="${esc(hex1)}"></label>
    <label>Spool size (g)<input type="number" name="grams" min="1" step="1" value="${e.grams}"></label>
    ${existing ? '' : `<label>How many spools<input type="number" name="qty" min="0" step="1" value="1"></label>
    <label>Price per spool (optional)<input type="number" name="price" min="0" step="0.01" placeholder="$"></label>
    <label>Location<select name="loc"><option value="">— none —</option>${state.locations.map(l => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select></label>`}
    <div class="full"><div style="font-size:13px;color:var(--muted);margin-bottom:6px">Color group (pick one or more)</div>
      <div class="famPick">${FAMS.filter(([x]) => x !== 'Multicolor').map(([x]) => `<label class="chip ${e.fams.includes(x) ? 'on' : ''}"><input type="checkbox" name="fam" value="${x}" ${e.fams.includes(x) ? 'checked' : ''} hidden>${famDot(x)}${x}</label>`).join('')}</div></div>
    <label class="full">Photo: choose an image file, or paste an image URL
      <span style="display:flex;gap:8px"><input type="file" name="imgFile" accept="image/*" style="flex:1"><input name="imgUrl" placeholder="https://…" style="flex:1" value="${esc(e.img && !e.img.startsWith('data:') ? e.img : '')}"></span>
      ${e.img ? `<span>Current photo is kept unless you choose a new one.</span>` : ''}</label>
    <div class="actions full"><button class="btn primary" type="submit">${existing ? 'Save' : 'Add filament'}</button><button class="btn" type="button" data-close>Cancel</button></div>
  </form>`;
  $('#overlay').classList.add('open');
  const form = $('#addForm');
  form.querySelectorAll('.famPick input').forEach(cb => cb.addEventListener('change', () => cb.parentElement.classList.toggle('on', cb.checked)));
  form.addEventListener('submit', async ev => {
    ev.preventDefault();
    const fd = new FormData(form);
    let fams = fd.getAll('fam'); if (!fams.length) fams = ['Multicolor'];
    let img = e.img || '';
    const file = fd.get('imgFile');
    if (file && file.size) img = await shrinkImage(file);
    else if (fd.get('imgUrl').trim()) img = fd.get('imgUrl').trim();
    const rec = { id: existing?.id || 'c-' + Date.now().toString(36), brand:fd.get('brand').trim(), type:fd.get('type'), line:fd.get('line').trim() || fd.get('type'),
      finish:fd.get('finish'), color:fd.get('color').trim(), fams, hex:fd.get('hex'), grams:+fd.get('grams') || 1000, img, note:existing?.note || '',
      added: existing?.added || today() };
    if (existing) { state.custom[state.custom.findIndex(c => c.id === existing.id)] = rec; if (state.fil[rec.id]) delete state.fil[rec.id].hex; }
    else {
      state.custom.push(rec);
      const price = fd.get('price') ? +fd.get('price') : null;
      for (let i = 0; i < (+fd.get('qty') || 0); i++) { const s = newSpool(rec.id, { how:'manual', price }); if (fd.get('loc')) setLoc(s, fd.get('loc')); }
    }
    persist(); toast(existing ? 'Saved' : 'Filament added');
    existing ? openDetail(rec.id) : closeModal();
  });
}
function shrinkImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const max = 600, k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', 0.82)); URL.revokeObjectURL(img.src);
    };
    img.onerror = reject; img.src = URL.createObjectURL(file);
  });
}

// ======================================================================
// Labels
// ======================================================================
// The Print labels window: pick the label sheet, which filament types to print (each type on its own sheets, colors in
// rainbow order) and where to start on a partly used sheet, see the sheets at a glance, then print (renderer/filament/labels.js).
const LB = window.SpoolLabels;
// the custom sheet's measurements (inches): gaps between labels are kept, the pitch is worked out from them
const labelCustom = () => ({ ...LB.CUSTOM_DEFAULT, gx: 0.25, gy: 0, ...(state.settings.labelCustom || {}) });
function labelFormat() {
  const c = labelCustom();
  return LB.format(state.settings.label, { ...c, dx: +c.w + +c.gx, dy: (c.shape === 'round' ? +c.w : +c.h) + +c.gy });
}
let lbJob = null;   // { items, types:Set }
// Two kinds of label (2.70.1): shelf labels, one per filament, for the front of the spot where it's kept (no spool
// number or QR code), and spool labels, one per spool. The window asks which each time; the last choice is the default.
const labelPer = () => state.settings.labelPer === 'spool' ? 'spool' : 'filament';
// a filament has a shelf label once one was printed for it (or, from before shelf labels, for any of its spools)
function shelfUnlabeled(stock) {
  const byFid = Object.fromEntries(allFilaments().map(f => [f.id, f])), g = new Map();
  for (const s of stock) if (byFid[s.fid]) { const k = shelfKey(byFid[s.fid]); g.set(k, (g.get(k) || false) || filLabeled(s.fid)); }
  return [...g.values()].filter(v => !v).length;
}
const shelfKey = f => [f.brand, f.line, f.type, f.color.trim()].join('|').toLowerCase();
const filLabeled = fid => !!(state.fil[fid]?.shelfLabeled || Object.values(state.spools).some(s => s.fid === fid && s.labeled));
function markShelfLabeled(fids, on) {
  for (const fid of fids) { const fx = (state.fil[fid] ||= {}); if (on) fx.shelfLabeled = nowISO(); else { delete fx.shelfLabeled; for (const s of spoolsOf(fid)) if (s.labeled) { delete s.labeled; logEv(s, 'unlabel'); } } }
  persist(); render();
}
// long brand names shortened on labels (the app shows them in full)
const LABEL_BRANDS = { polymaker: 'PM' };
const labelBrand = b => LABEL_BRANDS[String(b || '').trim().toLowerCase()] || b;
function labelItem(s, f, shelf = false) {
  const typ = TYPICAL[f.type] || {};
  return { id: shelf ? f.id : s.id, shelf, fid: f.id, f, name: f.color, brand: [labelBrand(f.brand), f.line].filter(Boolean).join(' '), type: f.type, finish: f.finish,
    weight: fmtKg(f.grams), noz: f.fx.nozzle || f.spec?.n || typ.nozzle || '', bed: f.fx.bed || f.spec?.b || typ.bed || '',
    dry: f.fx.dry || f.spec?.d || typ.dry || '', bg: swatchStyle(f) };
}
// Which spools: the ones whose label hasn't been printed yet (each spool remembers when its label was printed, once
// the user confirms the print came out), all on the shelf, or picked from a searchable list.
//   printLabels()           → new ones if there are any, else all on the shelf
//   printLabels(ids)        → those spools, ticked in the list (a selection, one filament's spools)
function printLabels(ids = null) {
  const shelf = Object.values(state.spools).filter(s => IN_STOCK.has(s.status));
  if (!ids && !shelf.length) return toast('No spools to label');
  if (ids && !ids.length) return toast('No spools to label');
  const per = labelPer();
  const mode = ids ? 'pick' : (per === 'filament' ? shelf.some(s => !filLabeled(s.fid)) : shelf.some(s => !s.labeled)) ? 'new' : 'all';
  lbJob = { per, mode, picked: new Set(ids || []), q: '', fams: [], ptype: '', sort: 'added', offTypes: new Set(), startAt: 1, outline: false, cache: new Map(), printed: null };
  $('#modal').innerHTML = `<button class="x" data-close>×</button><div class="lbdlg" id="lbdlg"></div>`;
  $('#overlay').classList.add('open');
  renderLabelDlg();
}
const spoolList = () => Object.values(state.spools).sort((a, b) => a.id.localeCompare(b.id));
// the spools of this print, as labels (made once per spool: the QR code is cached on the item)
function labelItems() {
  const fil = Object.fromEntries(allFilaments().map(f => [f.id, f]));
  const picked = spoolList().filter(s => lbJob.picked.has(s.id)).map(s => s.id);
  const shelf = lbJob.per === 'filament';
  let list = LB.spoolsFor(shelf && lbJob.mode === 'new' ? 'all' : lbJob.mode, spoolList(), { inStock: IN_STOCK, picked }).filter(s => fil[s.fid]);
  if (shelf) {
    // one shelf label per color of a product: the 250 g and 1 kg spools of one color share a spot
    const groups = new Map();
    for (const s of list) { const k = shelfKey(fil[s.fid]); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(s); }
    return [...groups.entries()].filter(([, ss]) => lbJob.mode !== 'new' || !ss.some(s => filLabeled(s.fid))).map(([k, ss]) => {
      if (!lbJob.cache.has('f:' + k)) {
        const fids = [...new Set(ss.map(s => s.fid))], it = labelItem(ss[0], fil[ss[0].fid], true);
        it.fids = fids; it.weight = [...new Set(fids.map(fid => fil[fid].grams))].sort((a, b) => b - a).map(fmtKg).join(' · ');
        lbJob.cache.set('f:' + k, it);
      }
      return lbJob.cache.get('f:' + k);
    });
  }
  return list.map(s => {
    if (!lbJob.cache.has(s.id)) lbJob.cache.set(s.id, labelItem(s, fil[s.fid]));
    return lbJob.cache.get(s.id);
  });
}
// 2 in and 2½ in square labels (2.71; 2 in since 2.72): the QR code goes in the bottom-right corner, on shelf labels too (it opens the filament),
// and can be turned off in the Print labels window
const labelQrOn = () => state.settings.labelQr !== false;
// rectangular labels can be turned a quarter turn (2.73): remembered per label format
const labelRotKey = fmt => fmt.custom ? 'custom' : fmt.id;
const fmtIn = v => {   // inches as on the box: 2⅝, 1⅓, 0.9
  const n = Math.floor(v + 0.005), f = v - n;
  const fr = [[0, ''], [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'], [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞']].find(([x]) => Math.abs(f - x) < 0.01);
  return fr ? `${n || (fr[1] ? '' : '0')}${fr[1]}` : String(+v.toFixed(2));
};
const labelRotated = fmt =>!!(state.settings.labelRotate || {})[labelRotKey(fmt)];
function labelPages() {
  let fmt = labelFormat();
  if (LB.canRotate(fmt) && labelRotated(fmt)) fmt = { ...fmt, rotate: true, qrOpt: true, qr: fmt.qr && labelQrOn() };
  else if (LB.cornerQrFits(fmt)) fmt = { ...fmt, corner: true, qrOpt: true, qr: labelQrOn() };
  const items = labelItems();
  const groups = LB.groupByType(items.filter(i => !lbJob.offTypes.has(i.type || 'Other')));
  return { fmt, items, groups, pages: LB.paginate(fmt, groups, lbJob.startAt) };
}
// the text a spool is found by in the list
function spoolSearchText(s, f) { return `#${s.id} ${s.id} ${f.color} ${f.brand} ${f.line || ''} ${f.type} ${f.finish || ''} ${locName(s.loc) || ''}`; }
// the spools offered in "Choose": the ones on the shelf, plus any ticked ones that aren't (e.g. a used-up spool picked
// in the Spools list), filtered by the search
// (and the color and type chips; newest first, by spool number or by color)
function pickBase() {
  const fil = Object.fromEntries(allFilaments().map(f => [f.id, f]));
  return spoolList().filter(s => fil[s.fid] && (IN_STOCK.has(s.status) || lbJob.picked.has(s.id))).map(s => ({ s, f: fil[s.fid] }));
}
function pickRows() {
  const rows = pickBase().filter(({ s, f }) => LB.matches(spoolSearchText(s, f), lbJob.q) &&
    (!lbJob.fams.length || lbJob.fams.some(x => f.fams.includes(x))) && (!lbJob.ptype || f.type === lbJob.ptype));
  const by = {
    added: (a, b) => spoolAdded(b.s).localeCompare(spoolAdded(a.s)) || b.s.id.localeCompare(a.s.id),
    id: (a, b) => a.s.id.localeCompare(b.s.id),
    color: (a, b) => FAM_INDEX[primaryFam(a.f)] - FAM_INDEX[primaryFam(b.f)] || a.f.color.localeCompare(b.f.color) || a.s.id.localeCompare(b.s.id),
  };
  return rows.sort(by[lbJob.sort] || by.added);
}
// the color and type chips above the list: only the ones the spools on offer have
function renderPickChips() {
  const box = $('#lbchips'); if (!box) return;
  const base = pickBase();
  const fams = FAMS.map(([x]) => [x, base.filter(r => r.f.fams.includes(x)).length]).filter(([x, n]) => n || lbJob.fams.includes(x));
  const types = [...new Set(base.map(r => r.f.type))].sort();
  box.innerHTML = `${types.length > 1 ? `<select class="sel small" data-lb-ptype aria-label="Type"><option value="">All types</option>${types.map(t => `<option ${t === lbJob.ptype ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>` : ''}
    ${fams.map(([x, n]) => `<button type="button" class="chip ${lbJob.fams.includes(x) ? 'on' : ''}" data-lb-fam="${esc(x)}">${famDot(x)}${esc(x)}<small>${n}</small></button>`).join('')}
    ${lbJob.fams.length || lbJob.ptype ? '<button type="button" class="linkbtn" data-lb-clearf>clear</button>' : ''}`;
}
function renderPickList() {
  const box = $('#lbpick'); if (!box) return;
  renderPickChips();
  const rows = pickRows();
  box.innerHTML = rows.length ? rows.map(({ s, f }) => `<label class="lbprow ${lbJob.picked.has(s.id) ? 'on' : ''}"><input type="checkbox" data-lb-pick="${s.id}" ${lbJob.picked.has(s.id) ? 'checked' : ''}>
      ${itemSwatch(f, '')} <span class="sid">#${s.id}</span> <span class="grow"><b>${esc(f.color)}</b> <span class="muted">${esc([f.brand, f.line].filter(Boolean).join(' '))} · ${esc(f.type)}${s.loc ? ` · ${esc(locName(s.loc))}` : ''}</span></span>
      <span class="lbstate ${s.labeled ? '' : 'new'}">${s.labeled ? `Label printed ${fmtDate(s.labeled)}` : 'No label yet'}</span></label>`).join('')
    : `<p class="muted" style="margin:8px">No spools match “${esc(lbJob.q)}”.</p>`;
  const n = lbJob.picked.size;
  const c = $('#lbpickn'); if (c) c.textContent = `${n} ticked`;
}
// after printing: the user says whether the labels came out, and only then are the spools marked as labeled
function markLabeled(ids, on) {
  for (const id of ids) {
    const s = state.spools[id]; if (!s) continue;
    if (on) { s.labeled = nowISO(); logEv(s, 'label'); } else if (s.labeled) { delete s.labeled; logEv(s, 'unlabel'); }
  }
  persist();
  render();   // the count on the Print labels button
}
function renderLabelDlg() {
  const box = $('#lbdlg'); if (!box || !lbJob) return;
  const { fmt, items, groups, pages } = labelPages();
  const nudge = state.settings.labelNudge || { x: 0, y: 0 };
  const counts = LB.groupByType(items).map(g => [g.type, g.items.length]);
  const n = groups.reduce((t, g) => t + g.items.length, 0);
  const qrOn = !!BOOT.linkBase;
  // QR codes are made once per spool, only when this format has room for one
  if (fmt.qr && qrOn) for (const it of items) if (it.qr === undefined && (!it.shelf || fmt.qrOpt)) it.qr = labelQrUrl(it.shelf ? `f/${it.fid}` : `s/${it.id}`);
  const shelf = spoolList().filter(s => IN_STOCK.has(s.status));
  const perFil = lbJob.per === 'filament';
  const byFid = Object.fromEntries(allFilaments().map(f => [f.id, f])), shelfGroups = new Map();
  for (const s of shelf) if (byFid[s.fid]) { const k = shelfKey(byFid[s.fid]); shelfGroups.set(k, (shelfGroups.get(k) || false) || filLabeled(s.fid)); }
  const shelfFids = shelfGroups;
  const unlabeled = perFil ? [...shelfGroups.values()].filter(v => !v).length : shelf.filter(s => !s.labeled).length;
  const never = !perFil && !Object.values(state.spools).some(s => s.labeled || (s.log || []).some(e => e.type === 'label' || e.type === 'unlabel'));
  const modeBtn = (m, label) => `<button type="button" class="${lbJob.mode === m ? 'on' : ''}" data-lb-mode="${m}" aria-pressed="${lbJob.mode === m}">${label}</button>`;
  const sum = !items.length ? (lbJob.mode === 'new' ? (perFil ? 'Every filament on the shelf has a shelf label.' : 'Every spool on the shelf has a printed label.') : lbJob.mode === 'pick' ? 'Tick the spools to print labels for.' : 'No spools on the shelf.')
    : !n ? 'Tick at least one type.' : fmt.roll ? `${n} label${n === 1 ? '' : 's'}, one per ${perFil ? 'filament' : 'spool'}.`
    : `${n} label${n === 1 ? '' : 's'} on ${pages.length} sheet${pages.length === 1 ? '' : 's'}: ${groups.map(g => `${esc(g.type)} ${g.items.length}`).join(' · ')}.${groups.length > 1 ? ' The types follow each other on the same sheets; a label with the type’s name starts each one.' : ''}`;
  const ae = document.activeElement, fk = ae && ae.closest && ae.closest('#lbdlg') && Object.keys(ae.dataset || {})[0];
  const focus = fk ? `[data-${fk.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}${ae.dataset[fk] ? `="${CSS.escape(ae.dataset[fk])}"` : ''}]` : '';
  const pickScroll = $('#lbpick')?.scrollTop || 0;
  const pn = lbJob.printed ? lbJob.printedN || lbJob.printed.length : 0;   // labels printed (a shelf label can cover 2 sizes)
  box.innerHTML = `<h2>Print labels</h2>
    <div class="lbper" role="group" aria-label="What the labels are for">
      <button type="button" class="${perFil ? 'on' : ''}" data-lb-per="filament" aria-pressed="${perFil}"><b>Shelf labels</b><small>One per filament, for the spot where it's kept. Several spools of one filament get one label.</small></button>
      <button type="button" class="${perFil ? '' : 'on'}" data-lb-per="spool" aria-pressed="${!perFil}"><b>Spool labels</b><small>One per spool, to stick on the spool, with its #number${qrOn ? ' and a QR code that opens it on your phone' : ''}.</small></button></div>
    <p class="muted" style="margin:0;font-size:13.5px">Each type gets its own sheets, colors in rainbow order (white, natural, grey and black first, browns last).</p>
    ${lbJob.printed ? `<div class="lbask" role="status"><b>Did the ${pn} label${pn === 1 ? '' : 's'} print correctly?</b> Then the app remembers ${pn === 1 ? `that ${perFil ? 'filament' : 'spool'}` : `those ${perFil ? 'filaments' : 'spools'}`} as labeled, and “${perFil ? 'No shelf label yet' : 'Not labeled yet'}” leaves ${pn === 1 ? 'it' : 'them'} out next time.
      <span class="lbact2"><button class="btn primary small" data-lb-done="yes">Yes, mark ${pn === 1 ? 'it' : 'them'} as labeled</button><button class="btn small" data-lb-done="no">No, they didn’t print</button></span></div>` : ''}
    <div class="lbopts">
      <span class="lbtop">${perFil ? 'Filaments' : 'Spools'}</span><div><div class="lbmodes" role="group" aria-label="Which spools">${modeBtn('new', `${perFil ? 'No shelf label yet' : 'Not labeled yet'} <small>${unlabeled}</small>`)}${modeBtn('all', `All on the shelf <small>${perFil ? shelfFids.size : shelf.length}</small>`)}${modeBtn('pick', `Choose… <small>${lbJob.picked.size}</small>`)}</div>
        ${lbJob.mode === 'new' && never && unlabeled ? `<div class="lbfirst">The app has only just started keeping track of printed labels, so it doesn’t know yet which spools already have one. If your spools are already labeled, <button type="button" class="linkbtn" data-lb-markall>mark all ${unlabeled} as labeled</button>; from now on only new spools show up here.</div>` : ''}
        ${lbJob.mode === 'pick' ? `<div class="lbpickbar"><input type="search" class="lbq" placeholder="Search: color, brand, type, #spool, location…" value="${esc(lbJob.q)}" data-lb-q aria-label="Search spools">
          <select class="sel small" data-lb-sort aria-label="Sort the list"><option value="added" ${lbJob.sort === 'added' ? 'selected' : ''}>Newest added first</option><option value="id" ${lbJob.sort === 'id' ? 'selected' : ''}>Spool number</option><option value="color" ${lbJob.sort === 'color' ? 'selected' : ''}>Color</option></select>
          <button type="button" class="btn small" data-lb-pickall>Tick all shown</button><button type="button" class="btn small" data-lb-picknone>Untick all</button><span class="muted" id="lbpickn"></span></div>
          <div class="chips lbchips" id="lbchips"></div>
          <div class="lbpick" id="lbpick"></div>
          <div class="lbpickfoot muted">Ticked spools: <button type="button" class="linkbtn" data-lb-mark="yes">mark as labeled</button> · <button type="button" class="linkbtn" data-lb-mark="no">mark as not labeled</button> (without printing)</div>` : ''}</div>
      <span>Labels</span><select class="sel" data-lb-fmt>${LB.FORMATS.map(f => `<option value="${f.id}" ${f.id === fmt.id ? 'selected' : ''}>${esc(f.name)}: ${esc(f.size)}${f.roll ? '' : `, ${LB.perPage(f)} per sheet`}</option>`).join('')}<option value="custom" ${fmt.custom ? 'selected' : ''}>Custom sheet: enter its measurements…</option></select>
      ${fmt.custom ? customLabelRow(fmt) : ''}
      <span>Types</span><div class="lbtypes">${counts.map(([t, c]) => `<label class="${lbJob.offTypes.has(t) ? '' : 'on'}"><input type="checkbox" data-lb-type="${esc(t)}" ${lbJob.offTypes.has(t) ? '' : 'checked'}>${esc(t)} <small>${c}</small></label>`).join('')}</div>
      ${LB.canRotate(fmt) ? `<span>Turn</span><div><label style="font-size:13.5px"><input type="checkbox" data-lb-rot ${fmt.rotate ? 'checked' : ''}> stand the labels on end: ${fmtIn(fmt.w)} × ${fmtIn(fmt.h)} in labels become ${fmtIn(fmt.h)} in wide × ${fmtIn(fmt.w)} in tall</label></div>` : ''}
      ${fmt.qrOpt ? `<span>QR code</span><div><label style="font-size:13.5px"><input type="checkbox" data-lb-qr ${labelQrOn() ? 'checked' : ''}> ${fmt.corner ? 'in the bottom-right corner' : 'next to the swatch'}: scanning it opens the ${perFil ? 'filament (its spools, temperatures)' : 'spool'} on your phone</label></div>` : ''}
      ${fmt.roll ? '' : `<span>Start at</span><div>label <input type="number" class="lbnum" min="1" max="${LB.perPage(fmt)}" value="${lbJob.startAt}" data-lb-start> <span class="muted" style="font-size:13px">on the first sheet (to use up a partly used sheet: count across, then down)</span></div>`}
      <span>Line up</span><div>move <input type="number" class="lbnum" step="0.5" min="-10" max="10" value="${nudge.x}" data-lb-nx> mm right, <input type="number" class="lbnum" step="0.5" min="-10" max="10" value="${nudge.y}" data-lb-ny> mm down
        <label style="margin-left:12px;font-size:13.5px"><input type="checkbox" data-lb-outline ${lbJob.outline ? 'checked' : ''}> show label edges (test on plain paper)</label></div>
    </div>
    <div class="lbsum">${sum}${fmt.qr && !qrOn && (!perFil || fmt.qrOpt) ? ' <span class="muted">QR codes appear when Settings → Phone access is on.</span>' : ''}${!fmt.qr && !fmt.qrOpt ? ' <span class="muted">No QR code: these labels are too small.</span>' : ''}</div>
    <div class="lbprev" id="lbprev">${pages.map(p => `<div class="lbpw">${LB.pageHtml(fmt, p, { nudge, outline: lbJob.outline })}</div>`).join('') || '<p class="muted">Nothing to print.</p>'}</div>
    <p class="lbtip">In the print window choose <b>Scale: 100% / Actual size</b> (not “Fit to page”) and <b>Margins: None/Default</b>. First time with a new sheet? Print one page on plain paper with “show label edges”, hold it over a label sheet against a window, and move it with “Line up” if needed.</p>
    <div class="lbact"><button class="btn" data-close>Close</button><button class="btn primary" data-lb-print ${pages.length ? '' : 'disabled'}>🖨 Print ${fmt.roll ? `${n} label${n === 1 ? '' : 's'}` : `${pages.length} sheet${pages.length === 1 ? '' : 's'}`}</button></div>`;
  // scale the real-size pages to fit the preview, then shrink any text that doesn't fit its label
  const prev = $('#lbprev'), k = fmt.roll ? Math.min(1.6, 300 / (fmt.w * 96)) : Math.min(0.62, (prev.clientWidth - 64) / 2 / (8.5 * 96));
  for (const w of prev.querySelectorAll('.lbpw')) {
    const pg = w.firstElementChild; pg.style.transform = `scale(${k})`;
    w.style.width = pg.offsetWidth * k + 'px'; w.style.height = pg.offsetHeight * k + 'px';
  }
  LB.fitText(prev);
  renderPickList();
  if ($('#lbpick')) $('#lbpick').scrollTop = pickScroll;
  if (focus) { const el = box.querySelector(focus); el?.focus(); if (el && el.matches('[data-lb-q]')) el.setSelectionRange(el.value.length, el.value.length); }
}
// The custom sheet's measurements, from the sheet's template (its PDF or Word file lists them) or a ruler.
function customLabelRow(fmt) {
  const c = labelCustom(), round = c.shape === 'round';
  const num = (k, label, step = 0.0625, hint = '') => `<label title="${esc(hint)}">${label} <input type="number" class="lbnum" step="${step}" min="0" value="${esc(c[k])}" data-lb-c="${k}"></label>`;
  const right = fmt.x0 + (fmt.cols - 1) * fmt.dx + fmt.w, bottom = fmt.y0 + (fmt.rows - 1) * fmt.dy + fmt.h;
  const off = right > 8.5 + 0.01 || bottom > 11 + 0.01;
  return `<span>Sheet</span><div class="lbcustom">
      <label>Shape <select data-lb-c="shape"><option value="rect" ${round ? '' : 'selected'}>Rectangle / square</option><option value="round" ${round ? 'selected' : ''}>Round</option></select></label>
      ${num('w', round ? 'Diameter' : 'Width')} ${round ? '' : num('h', 'Height')} in ·
      ${num('cols', 'Across', 1)} ${num('rows', 'Down', 1)} ·
      ${num('x0', 'Left margin', 0.0625, 'Paper edge to the first label')} ${num('y0', 'Top margin', 0.0625, 'Paper edge to the first label')}
      ${num('gx', 'Gap across', 0.0625, 'Space between two labels side by side (0 if they touch)')} ${num('gy', 'Gap down', 0.0625, 'Space between two labels one above the other (0 if they touch)')} in
      <div class="muted" style="font-size:12.5px;margin-top:4px">${LB.perPage(fmt)} labels per sheet. The numbers are on the sheet's template (PDF or Word file) from the label maker, or measure a sheet with a ruler.${off ? ' <b style="color:var(--danger)">These labels run off the page: check the numbers.</b>' : ''}</div></div>`;
}
// path: 's/<spool>' (opens that spool on the phone) or 'f/<filament>' (opens the filament: its spools, temps)
function labelQrUrl(path) {
  if (!BOOT.linkBase || typeof window.qrcode !== 'function') return '';
  try { const q = window.qrcode(0, 'M'); q.addData(`${BOOT.linkBase}/${path}`); q.make(); return q.createDataURL(4, 0); } catch { return ''; }
}
$('#modal').addEventListener('change', e => {
  const t = e.target; if (!t.closest('#lbdlg') || !lbJob) return;
  if (t.matches('[data-lb-fmt]')) { state.settings.label = t.value; lbJob.startAt = 1; persist(); }
  else if (t.matches('[data-lb-c]')) {
    const k = t.dataset.lbC, c = labelCustom();
    c[k] = k === 'shape' ? (t.value === 'round' ? 'round' : 'rect') : Math.max(0, +t.value || 0);
    if (k === 'cols' || k === 'rows') c[k] = Math.max(1, Math.round(c[k]));
    if ((k === 'w' || k === 'h') && c[k] < 0.4) c[k] = 0.4;
    state.settings.labelCustom = c; lbJob.startAt = 1; persist();
  }
  else if (t.matches('[data-lb-type]')) t.checked ? lbJob.offTypes.delete(t.dataset.lbType) : lbJob.offTypes.add(t.dataset.lbType);
  else if (t.matches('[data-lb-pick]')) t.checked ? lbJob.picked.add(t.dataset.lbPick) : lbJob.picked.delete(t.dataset.lbPick);
  else if (t.matches('[data-lb-start]')) lbJob.startAt = Math.max(1, Math.min(LB.perPage(labelFormat()), Math.round(+t.value) || 1));
  else if (t.matches('[data-lb-nx],[data-lb-ny]')) {
    const v = Math.max(-10, Math.min(10, Math.round((+t.value || 0) * 2) / 2));
    state.settings.labelNudge = { ...(state.settings.labelNudge || { x: 0, y: 0 }), [t.matches('[data-lb-nx]') ? 'x' : 'y']: v }; persist();
  } else if (t.matches('[data-lb-outline]')) lbJob.outline = t.checked;
  else if (t.matches('[data-lb-qr]')) { state.settings.labelQr = t.checked; persist(); }
  else if (t.matches('[data-lb-rot]')) { state.settings.labelRotate = { ...(state.settings.labelRotate || {}), [labelRotKey(labelFormat())]: t.checked }; persist(); }
  else return;
  renderLabelDlg();
});
// the search, sort and color/type filters change the list only (the ticked spools stay ticked, the sheets don't change)
$('#modal').addEventListener('input', e => {
  if (!lbJob) return;
  if (e.target.matches('#lbdlg [data-lb-q]')) { lbJob.q = e.target.value; renderPickList(); }
  else if (e.target.matches('#lbdlg [data-lb-sort]')) { lbJob.sort = e.target.value; renderPickList(); }
  else if (e.target.matches('#lbdlg [data-lb-ptype]')) { lbJob.ptype = e.target.value; renderPickList(); }
});
$('#modal').addEventListener('click', e => {
  if (!lbJob || !e.target.closest('#lbdlg')) return;
  const c = e.target.closest('[data-lb-fam],[data-lb-clearf]'); if (!c) return;
  if (c.dataset.lbFam) { const x = c.dataset.lbFam; lbJob.fams = lbJob.fams.includes(x) ? lbJob.fams.filter(y => y !== x) : [...lbJob.fams, x]; }
  else { lbJob.fams = []; lbJob.ptype = ''; }
  renderPickList();
});
$('#modal').addEventListener('click', e => {
  const t = e.target; if (!t.closest('#lbdlg') || !lbJob) return;
  const b = t.closest('[data-lb-per],[data-lb-mode],[data-lb-markall],[data-lb-pickall],[data-lb-picknone],[data-lb-mark],[data-lb-done]');
  if (!b) return;
  if (b.dataset.lbPer) {
    lbJob.per = b.dataset.lbPer; state.settings.labelPer = lbJob.per; lbJob.printed = null; persist(); render();
  } else if (b.dataset.lbMode) {
    // "Choose" starts from what the other choice would print, so it's easy to add or leave out a few
    if (b.dataset.lbMode === 'pick' && lbJob.mode !== 'pick' && !lbJob.picked.size) lbJob.picked = new Set(labelItems().map(i => i.id));
    lbJob.mode = b.dataset.lbMode; lbJob.startAt = lbJob.startAt || 1;
  } else if (b.matches('[data-lb-markall]')) {
    const ids = spoolList().filter(s => IN_STOCK.has(s.status) && !s.labeled).map(s => s.id);
    markLabeled(ids, true); lbJob.mode = 'all';
    toast(`${ids.length} spool${ids.length === 1 ? '' : 's'} marked as labeled. New spools will show up under “Not labeled yet”.`, 5000);
  } else if (b.matches('[data-lb-pickall]')) { for (const { s } of pickRows()) lbJob.picked.add(s.id); }
  else if (b.matches('[data-lb-picknone]')) lbJob.picked.clear();
  else if (b.dataset.lbMark) {
    if (!lbJob.picked.size) return toast('Tick some spools first');
    if (lbJob.per === 'filament') markShelfLabeled([...new Set([...lbJob.picked].map(id => state.spools[id]?.fid).filter(Boolean))], b.dataset.lbMark === 'yes');
    else markLabeled([...lbJob.picked], b.dataset.lbMark === 'yes');
    toast(`${lbJob.picked.size} spool${lbJob.picked.size === 1 ? '' : 's'} marked as ${b.dataset.lbMark === 'yes' ? 'labeled' : 'not labeled'}.`, 3000);
  } else if (b.dataset.lbDone) {
    const ids = lbJob.printed || []; lbJob.printed = null;
    if (b.dataset.lbDone === 'yes') {
      if (lbJob.per === 'filament') {
        markShelfLabeled(ids, true);
        if (lbJob.mode === 'pick') for (const id of [...lbJob.picked]) if (ids.includes(state.spools[id]?.fid)) lbJob.picked.delete(id);
        toast('Marked as having a shelf label.', 3000);
      } else {
        markLabeled(ids, true);
        if (lbJob.mode === 'pick') for (const id of ids) lbJob.picked.delete(id);
        toast(`${ids.length} spool${ids.length === 1 ? '' : 's'} marked as labeled.`, 3000);
      }
    }
  }
  renderLabelDlg();
});
$('#modal').addEventListener('click', e => {
  if (!e.target.closest('[data-lb-print]') || !lbJob) return;
  const { fmt, groups } = labelPages();
  const printing = groups.flatMap(g => g.items.flatMap(i => i.shelf ? i.fids : [i.id]));
  const pages = [...document.querySelectorAll('#lbprev .lb-page')].map(pg => { const c = pg.cloneNode(true); c.style.transform = ''; return c.outerHTML; });
  const area = $('#printArea');
  area.innerHTML = `<style>${LB.pageCss(fmt)}</style>${pages.join('')}`;
  area.querySelectorAll('.lb-empty').forEach(x => x.remove());
  document.body.classList.add('printing');
  // the print window can't tell the app whether the labels came out: ask afterwards
  const done = () => { document.body.classList.remove('printing'); area.innerHTML = ''; window.removeEventListener('afterprint', done); if (lbJob) { lbJob.printed = printing; lbJob.printedN = groups.reduce((t, g) => t + g.items.length, 0); renderLabelDlg(); $('#lbdlg')?.scrollTo?.(0, 0); } };
  window.addEventListener('afterprint', done);
  setTimeout(() => window.print(), 50);
});

// ======================================================================
// Events
// ======================================================================
function clearFilters() { Object.assign(ui, { q:'', type:'All', brand:'', finish:'', fams:[], status:'stock', loc:'' }); persistUI(); render(); }
function go(view) { ui.view = view; history.replaceState(null, "", "#" + view); persistUI(); render(); window.scrollTo(0, 0); }
window.addEventListener('hashchange', () => { const v = location.hash.slice(1); if (['inventory','spools','dashboard','gaps','settings'].includes(v)) go(v); });
if (['inventory','spools','dashboard','gaps','settings'].includes(location.hash.slice(1))) ui.view = location.hash.slice(1);

$('#q').addEventListener('input', e => { ui.q = e.target.value; persistUI(); render(); });
$('#typeSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; ui.type = b.dataset.type; persistUI(); render(); });
for (const [sel, key] of [['#brandSel','brand'],['#finishSel','finish'],['#groupSel','group'],['#sortSel','sort'],['#statusSel','status'],['#locSel','loc']])
  $(sel).addEventListener('change', e => { ui[key] = e.target.value; persistUI(); render(); });
$('#famChips').addEventListener('click', e => {
  const b = e.target.closest('[data-fam]'); if (!b) return;
  const x = b.dataset.fam; ui.fams = ui.fams.includes(x) ? ui.fams.filter(y => y !== x) : [...ui.fams, x]; persistUI(); render();
});
document.addEventListener('click', e => { if (e.target.closest('[data-clear]')) clearFilters(); });

$('#view-inventory').addEventListener('click', e => {
  const c = e.target.closest('.card'); if (!c) return;
  const dq = e.target.closest('[data-dq]');
  if (dq) return quickStep(c.dataset.fid, +dq.dataset.dq);
  if (e.target.closest('[data-stop]')) return;
  openDetail(c.dataset.fid);
});

$('#view-spools').addEventListener('click', e => {
  const t = e.target;
  if (t.matches('[data-sel]')) { t.checked ? selected.add(t.dataset.sel) : selected.delete(t.dataset.sel); return render(); }
  if (t.matches('[data-selall]')) { document.querySelectorAll('[data-sel]').forEach(cb => t.checked ? selected.add(cb.dataset.sel) : selected.delete(cb.dataset.sel)); return render(); }
  const th = t.closest('[data-tsort]');
  if (th) { if (ui.tsort === th.dataset.tsort) ui.tasc = !ui.tasc; else { ui.tsort = th.dataset.tsort; ui.tasc = !['added','bought','used'].includes(th.dataset.tsort); } persistUI(); return render(); }
  if (t.closest('[data-export-csv]')) return exportCSV();
  if (t.closest('[data-bulk-labels]')) return printLabels([...selected]);
  if (t.closest('[data-bulk-clear]')) { selected.clear(); return render(); }
  const tr = t.closest('tr[data-fid]');
  if (tr) openDetail(tr.dataset.fid);
});
$('#view-spools').addEventListener('change', e => {
  const t = e.target;
  if (t.matches('[data-bulk-status]') && t.value) { selected.forEach(id => setStatus(state.spools[id], t.value, 'Bulk change')); persist(); toast(`Updated ${selected.size} spools`); render(); }
  if (t.matches('[data-bulk-loc]') && t.value) { selected.forEach(id => setLoc(state.spools[id], t.value === '-' ? '' : t.value)); persist(); toast(`Moved ${selected.size} spools`); render(); }
});

$('#view-dashboard').addEventListener('click', e => {
  const a = e.target.closest('[data-arrived]');
  if (a) { const s = state.spools[a.dataset.arrived]; setStatus(s, "new", "Delivered"); persist(); toast(`#${s.id} marked arrived`); return render(); }
  const pc = e.target.closest('[data-price-check-low]');
  if (pc) return runPriceCheck(pc.dataset.priceCheckLow.split(' '), pc);
  const o = e.target.closest('[data-open-fid]'); if (o) openDetail(o.dataset.openFid);
});
// tooltip for dashboard bars
document.addEventListener('mousemove', e => {
  const t = e.target.closest?.('[data-tip]'), tip = $('#tip');
  if (!t) { tip.style.display = 'none'; return; }
  tip.textContent = t.dataset.tip; tip.style.display = 'block';
  tip.style.left = Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8) + 'px'; tip.style.top = (e.clientY + 14) + 'px';
});

$('#view-settings').addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (t.matches('[data-nfc-on]')) return nfcSet({ enabled: t.checked });
  if (t.matches('[data-usage-track]')) { const on = t.checked; return api.usageTrack(on).then(v => { usageTrack = !!v; toast(v ? 'Filament tracking is on: after each print, the app asks which spools it used.' : 'Filament tracking is off.'); }).catch(e => { t.checked = usageTrack; toast(String(e.message || e)); }); }
  if (d.locname) { const l = state.locations.find(x => x.id === d.locname); l.name = t.value.trim() || l.name; }
  else if (d.locprinter) state.locations.find(x => x.id === d.locprinter).printer = t.checked;
  else if (d.emptyw !== undefined) { if (t.value === '') delete state.settings.empty[d.emptyw]; else state.settings.empty[d.emptyw] = +t.value; }
  else if (d.reusable !== undefined) state.settings.reusable = t.value === '' ? '' : +t.value;
  else if (d.lowth !== undefined) state.settings.low = Math.max(0, +t.value || 0);
  else if (t.matches('[data-theme-sel]')) state.settings.theme = t.value;
  else if (t.matches('[data-label-sel]')) state.settings.label = t.value;
  else return;
  persist(); render(); toast('Saved');
});
$('#view-settings').addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t) return;
  const d = t.dataset;
  if (d.locadd !== undefined) {
    const name = $('#newLoc').value.trim(); if (!name) return;
    const n = Math.max(0, ...state.locations.map(l => +l.id.slice(1))) + 1;
    state.locations.push({ id:'L' + n, name, printer:false }); persist(); render();
  } else if (d.locdel) {
    if (!d.armed) { t.dataset.armed = 1; t.textContent = 'Sure?'; return; }
    Object.values(state.spools).forEach(s => { if (s.loc === d.locdel) setLoc(s, ''); });
    state.locations = state.locations.filter(l => l.id !== d.locdel); persist(); render();
  } else if (d.backup !== undefined) backup();
  else if (d.restore !== undefined) $('#importFile').click();
  else if (d.exportCsv !== undefined) exportCSV();
  else if (d.labelsAll !== undefined) printLabels();
  else if (d.resetall !== undefined) {
    if (!d.armed) { t.dataset.armed = 1; t.textContent = 'This erases your changes. Click again to reset'; return; }
    backup(); state = blankState(); syncSources(); persist(); toast('Reset. A backup of the old data was downloaded'); render();
  }
});
// ---------- What's on hand, for the rest of the app (Color remix, the shopping check) ----------
// Saved with every change as filament\stock.json. total = all spools ever tracked, so the app can tell an
// inventory that's in use but has nothing on hand from one that was never set up.
function advisorStock() {
  const out = [];
  for (const f of [...BASE, ...state.custom]) {
    const sp = spoolsOf(f.id).filter(s => IN_STOCK.has(s.status));
    if (!sp.length) continue;
    const spec = f.spec || {};
    out.push({ id: f.id, brand: f.brand, type: f.type, line: f.line, finish: f.finish, color: f.color, fams: f.fams, hex: f.hex,
      grams: f.grams, spools: sp.length, remainingG: Math.round(sp.reduce((t, s) => t + (+s.rem || 0), 0)),
      loaded: [...new Set(sp.filter(s => s.status === 'active' || isPrinterLoc(s.loc)).map(s => locName(s.loc)).filter(Boolean))],
      preset: spec.preset || null, nozzle: spec.nz || null, bed: spec.bd || null });
  }
  return { app: 'filament-inventory', kind: 'print-advisor-stock', version: 1, updated: nowISO(), total: Object.keys(state.spools).length, filaments: out };
}

// ---------- For the main window (2.75): pick a filament for a toolhead, load the spool, take off what a print used ----------
// The main window calls these through the (possibly hidden) Filament frame, so every change goes through this
// screen's own rules (setLoc, setRem) and is saved like any other edit.
const printerSlotName = (printer, head) => `${printer} · Toolhead ${head}`;
function printerSlot(printer, head, create = false) {
  const name = printerSlotName(printer, head);
  let loc = state.locations.find(l => l.printer && l.name === name);
  if (!loc && create) {
    const n = Math.max(0, ...state.locations.map(l => +String(l.id).slice(1) || 0)) + 1;
    loc = { id: 'L' + n, name, printer: true };
    state.locations.push(loc);
  }
  return loc || null;
}
window.__filApi = {
  // the library: filaments with spools on hand (and any spool named in `keep`, e.g. one used up by a print)
  list(keep = []) {
    const want = new Set(keep);
    return allFilaments().map(f => {
      const sp = f.spools.filter(s => IN_STOCK.has(s.status) || want.has(s.id));
      if (!sp.length) return null;
      return { id: f.id, brand: f.brand, line: f.line || '', type: f.type, finish: f.finish || '', color: f.color, hex: f.hex, fams: f.fams,
        swatch: swatchStyle(f), preset: (f.spec && f.spec.preset) || null, remG: Math.round(f.remG),
        spools: sp.map(s => ({ id: s.id, rem: Math.round(s.rem), status: s.status, loc: locName(s.loc), printerLoc: isPrinterLoc(s.loc) })) };
    }).filter(Boolean);
  },
  // the spool on a printer's toolhead (by its location), or null
  spoolAt(printer, head) {
    const loc = printerSlot(printer, head);
    if (!loc) return null;
    const s = Object.values(state.spools).find(x => x.loc === loc.id && IN_STOCK.has(x.status));
    return s ? s.id : null;
  },
  // put a spool on a printer's toolhead (the spool that was there goes back to "opened", as when moved by hand)
  load(spoolId, printer, head) {
    const s = state.spools[spoolId];
    if (!s || !printer) return false;
    const loc = printerSlot(printer, head, true);
    setLoc(s, loc.id);
    persist(); render();
    return true;
  },
  // take what prints used off spools: [{ spool, grams, note }] → [{ spool, before, after }]
  use(items) {
    const out = [];
    for (const it of items || []) {
      const s = state.spools[it.spool], g = Math.round(+it.grams || 0);
      if (!s || !(g > 0)) continue;
      const before = s.rem;
      setRem(s, s.rem - g, 'use', { note: it.note || 'print' });
      out.push({ spool: s.id, before, after: s.rem });
    }
    if (out.length) { persist(); render(); }
    return out;
  },
  // give grams back (a print's filament reassigned to another spool, or undone)
  giveBack(items) {
    const out = [];
    for (const it of items || []) {
      const s = state.spools[it.spool], g = Math.round(+it.grams || 0);
      if (!s || !(g > 0)) continue;
      if (s.status === 'empty') setStatus(s, 'opened', 'Print usage undone');
      setRem(s, s.rem + g, 'weight', { note: `${g} g given back: ${it.note || 'print'}` });
      out.push({ spool: s.id, after: s.rem });
    }
    if (out.length) { persist(); render(); }
    return out;
  },
};

// ---------- Links from this screen into the app ----------
document.addEventListener('click', e => {
  if (e.target.closest('[data-app-settings]')) { e.preventDefault(); return window.parent.document.getElementById('settingsBtn')?.click(); }
  if (e.target.closest('[data-nfc-settings]')) { e.preventDefault(); return window.parent.__openNfcSettings?.(); }
  if (e.target.closest('[data-open-backups]')) { e.preventDefault(); return api.filamentOpenFolder().catch(err => toast(ipcMessage(err))); }
  const start = e.target.closest('[data-start]');
  if (start) return start.dataset.start === 'shot' ? openShot() : start.dataset.start === 'amazon' ? openAmazon() : openForm();
});

function backup() {
  download(`filament-backup-${today()}.json`, JSON.stringify({ app:'filament-inventory', version:2, exported:nowISO(), state }, null, 2), 'application/json');
  toast('Backup downloaded');
}
$('#importFile').addEventListener('change', async e => {
  const file = e.target.files[0]; if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    const s = data.state || data;
    if (s && s.v === 2 && s.spools) state = s;
    else if (s && 'qty' in s) state = migrateV1(s);
    else throw new Error('not a filament backup');
    syncSources(); persist(); render(); toast('Backup restored');
  } catch (err) { toast('Could not restore: ' + err.message); }
  e.target.value = '';
});

// modal interactions
$('#overlay').addEventListener('click', e => {
  if (e.target === e.currentTarget && mustConfirm()) return;
  if (e.target === e.currentTarget || e.target.closest('[data-close]')) return closeModal();
  const t = e.target, row = t.closest('.srow'), s = row && state.spools[row.dataset.sid];
  if (t.closest('[data-swclear]') && openFid) return setSwatch(filDefFull(openFid), { swatch: '' });
  const rate = t.closest('[data-rate]');
  if (rate && openFid) {
    const fx = (state.fil[openFid] ||= {}); const n = +rate.dataset.rate; fx.rating = fx.rating === n ? 0 : n; persist();
    document.querySelectorAll('[data-rate]').forEach(b => b.classList.toggle('on', fx.rating >= +b.dataset.rate)); return;
  }
  const ut = t.closest('[data-untag]');
  if (ut && s) { s.tags = (s.tags || []).filter(x => x !== ut.dataset.untag); if (!s.tags.length) delete s.tags; logEv(s, 'untag', { id:ut.dataset.untag }); persist(); renderSpoolBox(); return toast('Tag unlinked'); }
  if (t.closest('[data-price-check]') && openFid) return runPriceCheck([openFid], t.closest('[data-price-check]'));
  if (t.closest('[data-edit]')) return openForm(state.custom.find(c => c.id === openFid));
  if (t.closest('[data-delfil]')) {
    const b = t.closest('[data-delfil]');
    if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Deletes it and all its spools. Click again'; return; }
    spoolsOf(openFid).forEach(x => delete state.spools[x.id]); state.custom = state.custom.filter(c => c.id !== openFid); delete state.fil[openFid];
    persist(); toast('Deleted'); return closeModal();
  }
  if (t.closest('[data-arrived]') && s) { markArrived([s]); persist(); renderSpoolBox(); return toast(`Spool #${s.id} marked as sealed (in stock)`); }
  if (t.closest('[data-arrived-all]') && openFid) {
    const l = spoolsOf(openFid).filter(x => x.status === 'ordered'); markArrived(l); persist(); renderSpoolBox();
    return toast(`${l.length} spool${l.length === 1 ? '' : 's'} marked as sealed (in stock)`);
  }
  if (t.closest('[data-addspool]')) { newSpool(openFid, { how:'manual' }); persist(); renderSpoolBox(); return toast('Spool added'); }
  if (t.closest('[data-labels-fil]')) return printLabels(spoolsOf(openFid).filter(x => IN_STOCK.has(x.status)).map(x => x.id));
  const uc = t.closest('[data-unlink-card]');
  if (uc && openFid) { window.CardBatch.unlinkCard(state.fil, openFid, uc.dataset.unlinkCard); persist(); renderSpoolBox(); return toast('NFC card unlinked'); }
  if (t.closest('[data-toggle-arch]')) { openPanel = { ...(openPanel || {}), showArchived: !openPanel?.showArchived }; return renderSpoolBox(); }
  if (t.closest('[data-tagwrite-fil]')) {
    const sp = spoolsOf(openFid).filter(x => x.status !== 'archived');
    const pick = sp.find(x => IN_STOCK.has(x.status) && !x.tags?.length) || sp.find(x => IN_STOCK.has(x.status)) || sp[0];
    if (!pick) return toast('Add a spool first (+ Add spool), then write its tag.');
    openPanel = { sid:pick.id, kind:'tag' }; renderSpoolBox();
    $('#spoolbox')?.querySelector(`[data-sid="${pick.id}"]`)?.scrollIntoView({ block:'center', behavior:'smooth' });
    return;
  }
  if (t.closest('[data-tagw-start]') && s) return startTagWrite(s);
  if (t.closest('[data-tagw-over]') && s) return startTagWrite(s, tagWrite?.uid);
  if (t.closest('[data-tagw-link]') && s && tagWrite?.spoolId) {
    const id = tagWrite.spoolId, prev = T.spoolForTag(state.spools, id);
    if (prev && prev !== s) { prev.tags = prev.tags.filter(x => x !== id); if (!prev.tags.length) delete prev.tags; logEv(prev, 'untag', { id }); }
    if (!(s.tags || []).includes(id)) { s.tags = [...(s.tags || []), id]; logEv(s, 'tag', { id }); }
    persist();
    tagWrite = { sid:s.id, phase:'done', msg:`Sticker ${tagWrite.uid} linked to spool #${s.id} by its ID (nothing written). Scanning it here opens this spool.` };
    renderSpoolBox(); return toast(`Sticker linked to spool #${s.id}`, 3000);
  }
  if (t.closest('[data-tagw-cancel]') && s) { api.nfcWriteCancel?.(); tagWrite = null; renderSpoolBox(); return; }
  if (t.closest('[data-tagw-settings]')) return window.parent.__openNfcSettings?.();
  const p = t.closest('[data-panel]');
  if (p && s && openPanel?.kind === 'tag' && tagWrite) { api.nfcWriteCancel?.(); tagWrite = null; }
  if (p && s) { openPanel = openPanel?.sid === s.id && openPanel.kind === p.dataset.panel ? null : { sid:s.id, kind:p.dataset.panel }; renderSpoolBox(); $("#spoolbox").querySelector(`[data-sid="${s.id}"] [autofocus]`)?.focus(); return; }
  if (t.closest('[data-doweigh]') && s) {
    const gross = +row.querySelector('[data-gross]').value, ew = row.querySelector('[data-emptyg]').value;
    if (!gross) return toast('Enter the scale reading');
    if (ew === '') return toast('Enter the empty spool weight');
    if (row.querySelector('[data-remember]').checked) {
      const f = filDef(s.fid);
      if (/refill/i.test(f.note || '')) state.settings.reusable = +ew; else state.settings.empty[f.brand] = +ew;
    }
    setRem(s, gross - +ew, 'weigh', { gross, empty:+ew }); openPanel = null; persist(); renderSpoolBox(); return toast(`#${s.id}: ${s.rem} g left`);
  }
  if (t.closest('[data-douse]') && s) {
    const used = +row.querySelector('[data-used]').value; if (!used) return toast('Enter grams used');
    if (s.status === 'new' || s.status === 'ordered') setStatus(s, 'opened');
    setRem(s, s.rem - used, 'use', { note: row.querySelector('[data-usenote]').value.trim() }); openPanel = null; persist(); renderSpoolBox(); return toast(`#${s.id}: ${s.rem} g left`);
  }
  if (t.closest('[data-delspool]') && s) {
    const b = t.closest('[data-delspool]');
    if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Click again to delete (use Empty/Archived to keep history)'; return; }
    if (s.src) state.deletedSrc.push(s.src);
    delete state.spools[s.id]; openPanel = null; persist(); renderSpoolBox(); return toast('Spool deleted');
  }
});
$('#overlay').addEventListener('change', async e => {
  const t = e.target, row = t.closest('.srow'), s = row && state.spools[row.dataset.sid];
  if (t.matches('[data-swhex]') && openFid) return setSwatch(filDefFull(openFid), { hex: t.value });
  if (t.matches('[data-swfile]') && openFid && t.files[0]) {
    try { return setSwatch(filDefFull(openFid), { swatch: await swatchImage(t.files[0]) }); } catch { return toast('That file isn’t a picture the app can read.'); }
  }
  if (t.matches('[data-sstatus]') && s) { setStatus(s, t.value); if (t.value !== 'empty' && s.rem === 0) s.rem = filDef(s.fid).grams; }
  else if (t.matches('[data-sloc]') && s) setLoc(s, t.value);
  else if (t.matches('[data-srem]') && s) setRem(s, +t.value || 0);
  else return;
  persist(); renderSpoolBox();
});
$('#overlay').addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.fx && openFid) { const fx = (state.fil[openFid] ||= {}); fx[t.dataset.fx] = t.value; persist(); }
  if ((t.matches('[data-gross]') || t.matches('[data-emptyg]'))) {
    const row = t.closest('.srow'), g = +row.querySelector('[data-gross]').value, ew = row.querySelector('[data-emptyg]').value;
    row.querySelector('[data-weighout]').textContent = g && ew !== '' ? `= ${Math.max(0, g - +ew)} g of filament` : '';
  }
});
$('#overlay').addEventListener('keydown', e => {
  if (e.key !== 'Enter') return;
  if (e.target.matches('[data-gross],[data-emptyg]')) e.target.closest('.srow').querySelector('[data-doweigh]').click();
  if (e.target.matches('[data-used],[data-usenote]')) e.target.closest('.srow').querySelector('[data-douse]').click();
});

// ======================================================================
// Claude: "add filament from a screenshot" and "find missing photos online"
// The requests go through the app, which adds the API key from its Settings. The key never reaches this page.
// ======================================================================
const CLAUDE_MODEL = 'claude-opus-5-5';
const CLAUDE_PRICE = { in: 4, out: 20 };   // $ per million tokens for CLAUDE_MODEL, only for the cost shown after a read
let hasKey = !!BOOT.hasKey;
// the key can be added or removed in Settings while this screen is open
async function refreshKey() { try { hasKey = await api.filamentHasKey(); } catch {} return hasKey; }
async function callClaude(body) {
  try { return await api.filamentClaude(body); }
  catch (e) { throw new Error(ipcMessage(e)); }
}

// Screenshots are cut into pieces Claude reads at full detail: at most 1568 px wide, tall pages split into
// overlapping 1568 px slices (a long order-history page stays readable instead of being shrunk to a blur).
const TILE = 1568, OVERLAP = 120, MAX_TILES = 10;
// Product photos are kept with the filament (about 30-50 KB each at this size).
const PHOTO_PX = 480;
async function imageTiles(file) {
  const bmp = await createImageBitmap(file);
  const n = k => Math.max(1, Math.ceil((bmp.height * k - OVERLAP) / (TILE - OVERLAP)));
  let k = Math.min(1, TILE / bmp.width);
  while (n(k) > MAX_TILES) k *= 0.9;
  const W = Math.round(bmp.width * k), H = Math.round(bmp.height * k), count = n(k), tiles = [];
  for (let i = 0; i < count; i++) {
    const y = Math.min(i * (TILE - OVERLAP), Math.max(0, H - TILE)), h = Math.min(TILE, H);
    const c = document.createElement('canvas'); c.width = W; c.height = h;
    const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, h); ctx.drawImage(bmp, 0, -y, W, H);
    tiles.push({ data: c.toDataURL('image/jpeg', 0.9).split(',')[1], y, h });
  }
  bmp.close?.();
  return { k, W, tiles };
}
// Cut a product picture out of the ORIGINAL screenshot (sharper than the slice Claude saw).
// box = edges as fractions of the slice Claude saw; src = { file, k, W, y, h } for that slice.
async function cropPhoto(src, box, bitmaps) {
  const { left, top, right, bottom } = box;
  if (![left, top, right, bottom].every(v => Number.isFinite(v) && v >= -0.01 && v <= 1.01) || right <= left || bottom <= top) return null;
  let bmp = bitmaps.get(src.file);
  if (!bmp) { bmp = await createImageBitmap(src.file); bitmaps.set(src.file, bmp); }
  let x0 = left * src.W / src.k, x1 = right * src.W / src.k, y0 = (src.y + top * src.h) / src.k, y1 = (src.y + bottom * src.h) / src.k;
  const pad = 0.03 * Math.max(x1 - x0, y1 - y0);   // a little margin so a slightly-off box doesn't clip the spool
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(bmp.width, x1 + pad); y1 = Math.min(bmp.height, y1 + pad);
  if (x1 - x0 < 16 || y1 - y0 < 16) return null;
  const s = Math.min(1, PHOTO_PX / Math.max(x1 - x0, y1 - y0));
  const c = document.createElement('canvas'); c.width = Math.round((x1 - x0) * s); c.height = Math.round((y1 - y0) * s);
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(bmp, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.8);
}

const nullable = t => ({ anyOf:[{ type:t }, { type:'null' }] });
const SHOT_SCHEMA = { type:'object', additionalProperties:false, required:['items', 'notes'], properties:{
  items:{ type:'array', items:{ type:'object', additionalProperties:false,
    required:['brand', 'type', 'line', 'finish', 'color', 'families', 'hex', 'grams', 'spools', 'price_each', 'store', 'order_date', 'on_order', 'photo', 'note'],
    properties:{
      photo:{ anyOf:[{ type:'object', additionalProperties:false, required:['image', 'left', 'top', 'right', 'bottom'],
        properties:{ image:{ type:'integer' }, left:{ type:'number' }, top:{ type:'number' }, right:{ type:'number' }, bottom:{ type:'number' } } }, { type:'null' }] },
      brand:{ type:'string' }, type:{ type:'string', enum:FIL_TYPES }, line:{ type:'string' },
      finish:{ type:'string', enum:FINISHES }, color:{ type:'string' },
      families:{ type:'array', items:{ type:'string', enum:FAMS.map(f => f[0]) } },
      hex:{ type:'array', items:{ type:'string' } },
      grams:{ type:'integer' }, spools:{ type:'integer' }, price_each:nullable('number'),
      store:{ type:'string' }, order_date:nullable('string'), on_order:{ type:'boolean' }, note:{ type:'string' } } } },
  notes:{ type:'string' } } };
const SHOT_SYSTEM = `You read screenshots of 3D-printer filament purchases (order history pages, receipts, order confirmation emails, shopping carts, product pages, or photos of spool labels) and list the filament in them, so it can be added to a home filament inventory.

Return one item per distinct filament color:
- spools: the total number of spools of that color. Multiply pack sizes by the quantity ordered (2 × a 4-pack = 8). For a bundle of several colors, make one item per color with its own spool count.
- grams: filament per spool (1 kg = 1000). Use 1000 when the size isn't shown.
- price_each: the price per spool, after splitting pack or bundle prices across their spools. null when no price is visible.
- brand is the manufacturer (for example "Polymaker", not the store). line is the product line without the brand, type or color (for example "Panchroma Matte", "PLA+ HS", "Rapid PETG"); use the type itself when there is no line name. finish is the closest allowed value ("Standard" when nothing special is stated).
- color: the color name as the seller writes it.
- families: one or more color groups that describe it. "Clear" for transparent, "Multicolor" for gradient, dual- or tri-color filament.
- hex: your best estimate of the color as "#rrggbb", from the product photo or the color name. Two or three values for gradient or multi-color filament, otherwise one.
- store: the shop (for example "Amazon"). order_date: the order date as YYYY-MM-DD when shown, otherwise null.
- on_order: true when the screenshot shows it hasn't been delivered yet (ordered, shipped, arriving), otherwise false.
- photo: where this product's own picture is, so it can be cut out and kept as the product photo. image is the number from the "Image N" label before that image. left, top, right and bottom are the edges of the picture as fractions of that image's width and height (0 = left or top edge, 1 = right or bottom edge). Box the product picture only, not the text next to it. When several colors share one picture (a bundle), give each of them that same box. null when there is no picture of it.
- note: anything the person should double-check, such as an unreadable quantity or a guessed spool size; otherwise "".

Skip everything that isn't filament (printers, nozzles, dryers, tools). When the same filament shows up in overlapping parts of one screenshot or in several screenshots of the same order, list it once. When there is no filament, return no items and say why in notes. notes: one short sentence about anything you skipped or weren't sure of, otherwise "".

When a brand and product line match one in the known list in the message, use exactly that spelling.`;

async function readScreenshots(files) {
  if (!await refreshKey()) throw new Error('Add your Anthropic API key in Settings first (the gear at the top right).');
  const content = [], sent = [];   // sent[n - 1] = where "Image n" came from, for cutting out product photos
  for (const [i, f] of files.entries()) {
    const { k, W, tiles } = await imageTiles(f);
    tiles.forEach((t, j) => {
      sent.push({ file: f, k, W, y: t.y, h: t.h });
      content.push({ type:'text', text: `Image ${sent.length}: screenshot ${i + 1}` + (tiles.length > 1 ? `, part ${j + 1} of ${tiles.length} (the parts overlap a little)` : '') });
      content.push({ type:'image', source:{ type:'base64', media_type:'image/jpeg', data: t.data } });
    });
  }
  const known = [...new Set([...Object.keys(typeof SPECS !== 'undefined' ? SPECS : {}).map(k => k.split('|').slice(0, 2).join(' | ')),
    ...allFilaments().map(f => `${f.brand} | ${f.line}`)])].sort();
  content.push({ type:'text', text: 'List the filament in these screenshots.' + (known.length ? '\n\nKnown brand | product line names:\n' + known.join('\n') : '') });
  const t0 = performance.now();
  const resp = await callClaude({
    model: CLAUDE_MODEL, max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',   // if a safety check declines, another model retries
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: SHOT_SCHEMA } },
    system: SHOT_SYSTEM, messages: [{ role:'user', content }],
  });
  if (resp.stop_reason === 'refusal') throw new Error('Claude declined to read these screenshots.');
  if (resp.stop_reason === 'max_tokens') throw new Error('Too much to read in one go. Try fewer screenshots at a time.');
  let out;
  try { out = JSON.parse(resp.content.filter(b => b.type === 'text').map(b => b.text).join('')); }
  catch { throw new Error('Claude’s answer couldn’t be read. Try again.'); }
  const u = resp.usage || {};
  const cost = ((u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0) * 0.1) * CLAUDE_PRICE.in / 1e6
             + (u.output_tokens || 0) * CLAUDE_PRICE.out / 1e6;
  const isHex = h => /^#[0-9a-f]{6}$/i.test(h);
  const items = (out.items || []).map(it => ({
    ...it, on: true, hex: (it.hex || []).filter(isHex).length ? it.hex.filter(isHex).slice(0, 3) : ['#888888'],
    families: (it.families || []).filter(f => f in FAM_INDEX), grams: it.grams > 0 ? it.grams : 1000,
    spools: Math.max(0, it.spools | 0), price: it.price_each ?? '', status: it.on_order ? 'ordered' : 'new' }));
  const bitmaps = new Map();
  for (const it of items) {
    const src = it.photo && sent[it.photo.image - 1];
    it.photo = src ? await cropPhoto(src, it.photo, bitmaps).catch(() => null) : null;
    it.usePhoto = !!it.photo;
  }
  bitmaps.forEach(b => b.close?.());
  return { items, notes: out.notes || '', secs: (performance.now() - t0) / 1000, cost };
}

// ---------- Prices: what you paid per roll over time, average per roll, and current prices ----------
// Paid prices come from the spools themselves (price + bought date). Current prices come from "Check prices now":
// Claude searches the web (the app's API key, a few cents) for this exact product at Amazon, the brand's own store
// and other filament shops; they're kept with the filament (fx.prices) so the graph shows them over time.
// camelcamelcamel and Keepa have no free API (and don't allow programs to read their pages), so they're links:
// they open the Amazon price history in the browser.
const PRICE_KEEP = 80;   // checked prices kept per filament
const PRICE_FRESH_DAYS = 30;   // "cheaper now" only from checks this recent
function priceStats(f) {
  const paid = spoolsOf(f.id).filter(s => s.price > 0)
    .map(s => ({ d: s.bought || '', p: +s.price, id: s.id })).sort((a, b) => a.d.localeCompare(b.d));
  const rolls = spoolsOf(f.id).length;
  const spent = paid.reduce((t, x) => t + x.p, 0);
  const checks = ((state.fil[f.id] || {}).prices || []).filter(c => c && c.p > 0);
  const last = paid.length ? paid[paid.length - 1] : null;
  const cutoff = new Date(Date.now() - PRICE_FRESH_DAYS * 864e5).toISOString().slice(0, 10);
  const fresh = checks.filter(c => c.d >= cutoff);
  const lastCheck = checks.map(c => c.d).sort().pop() || null;
  const latest = lastCheck ? checks.filter(c => c.d === lastCheck).sort((a, b) => a.p - b.p) : [];
  const best = fresh.slice().sort((a, b) => a.p - b.p)[0] || null;
  return { paid, rolls, unpriced: rolls - paid.length, spent, avg: paid.length ? spent / paid.length : null, last,
    low: paid.length ? Math.min(...paid.map(x => x.p)) : null, checks, latest, lastCheck, best,
    cheaper: best && last && best.p < last.p - 0.005 ? best : null };
}
function asinOf(f) {
  const s = (f.sources || []).find(x => /^[A-Z0-9]{10}$/.test(x.asin || '') && /amazon/i.test(x.store || 'Amazon'));
  return s ? s.asin : null;
}
function trackerLinks(f) {
  const asin = asinOf(f), q = encodeURIComponent(`${f.brand} ${f.line} ${f.type} ${f.color}`.replace(/\s+/g, ' ').trim());
  return `<a class="btn small" href="${asin ? `https://camelcamelcamel.com/product/${asin}` : `https://camelcamelcamel.com/search?sq=${q}`}" target="_blank" rel="noopener" title="Amazon price history">camelcamelcamel ↗</a>
    <a class="btn small" href="${asin ? `https://keepa.com/#!product/1-${asin}` : `https://keepa.com/#!search/1-${q}`}" target="_blank" rel="noopener" title="Amazon price history">Keepa ↗</a>`;
}
// The price graph: dots for each roll you bought (joined by a line), diamonds for checked prices, a dashed line at
// your average per roll.
function priceChart(st) {
  const pts = [...st.paid.map(x => ({ ...x, k: 'paid' })), ...st.checks.map(c => ({ d: c.d, p: c.p, k: 'check', store: c.store }))].filter(x => x.d);
  if (!pts.length) return '';
  const W = 520, H = 170, L = 44, R = 10, T = 10, B = 24;
  const t = d => new Date(d + 'T12:00:00').getTime();
  let x0 = Math.min(...pts.map(x => t(x.d))), x1 = Math.max(...pts.map(x => t(x.d)));
  if (x1 - x0 < 864e5 * 14) { x0 -= 864e5 * 7; x1 += 864e5 * 7; }
  const ps = pts.map(x => x.p);
  let y0 = Math.min(...ps), y1 = Math.max(...ps);
  const pad = Math.max(1, (y1 - y0) * 0.15); y0 = Math.max(0, y0 - pad); y1 += pad;
  const X = v => L + (t(v) - x0) / (x1 - x0) * (W - L - R), Y = v => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const ticks = [y0, (y0 + y1) / 2, y1];
  const long = x1 - x0 > 864e5 * 300;
  const fmtM = ms => new Date(ms).toLocaleDateString(undefined, long ? { month: 'short', year: 'numeric' } : { month: 'short', day: 'numeric' });
  // rolls bought together (same day, same price) are one dot with a count
  const groups = [...st.paid.filter(x => x.d).reduce((m, x) => { const k = `${x.d}|${x.p}`; const g = m.get(k) || { d: x.d, p: x.p, ids: [] }; g.ids.push(x.id); return m.set(k, g); }, new Map()).values()];
  const line = st.paid.filter(x => x.d).map((x, i) => `${i ? 'L' : 'M'}${X(x.d).toFixed(1)},${Y(x.p).toFixed(1)}`).join('');
  return `<svg class="pchart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Price per roll over time">
    ${ticks.map(v => `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" class="grid"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end">$${v.toFixed(v < 100 ? 2 : 0)}</text>`).join('')}
    <text x="${L}" y="${H - 6}">${fmtM(x0)}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${fmtM(x1)}</text>
    ${st.avg != null ? `<line x1="${L}" x2="${W - R}" y1="${Y(st.avg)}" y2="${Y(st.avg)}" class="avg"><title>Your average: ${fmt$(st.avg)} per roll</title></line>` : ''}
    ${line ? `<path d="${line}" class="paidline"/>` : ''}
    ${groups.map(g => `<circle cx="${X(g.d)}" cy="${Y(g.p)}" r="${g.ids.length > 1 ? 6.5 : 4.5}" class="paid"><title>${g.ids.length > 1 ? `${g.ids.length} rolls` : `#${esc(g.ids[0])}`}: paid ${fmt$(g.p)}${g.ids.length > 1 ? ' each' : ''} on ${esc(fmtDate(g.d))}</title></circle>${g.ids.length > 1 ? `<text x="${X(g.d) + 9}" y="${Y(g.p) + 4}" class="cnt">×${g.ids.length}</text>` : ''}`).join('')}
    ${st.checks.map(c => { const cx = X(c.d), cy = Y(c.p); return `<path d="M${cx},${cy - 5.5}L${cx + 5.5},${cy}L${cx},${cy + 5.5}L${cx - 5.5},${cy}Z" class="check"><title>${esc(c.store || 'Store')}: ${fmt$(c.p)} on ${esc(fmtDate(c.d))}${c.sale ? ' (on sale)' : ''}</title></path>`; }).join('')}
  </svg>
  <div class="plegend"><span><i class="lp"></i>You paid</span><span><i class="lc"></i>Price found</span>${st.avg != null ? '<span><i class="la"></i>Your average</span>' : ''}</div>`;
}
function priceBox(f) {
  const st = priceStats(f);
  const kpi = (v, l) => `<div class="pk"><b>${v}</b><span>${l}</span></div>`;
  const latest = st.latest.length ? `<div class="plist"><div class="muted" style="font-size:12px">Prices found ${esc(fmtDate(st.lastCheck))} (per ${fmtKg(f.grams)} roll; check the store before buying):</div>
    ${st.latest.map(c => {
      const diff = st.last ? c.p - st.last.p : null;
      const badge = diff == null ? '' : diff < -0.005 ? `<span class="badge good">${fmt$(-diff)} less than you last paid</span>` : diff > 0.005 ? `<span class="muted">${fmt$(diff)} more</span>` : '<span class="muted">same as you paid</span>';
      return `<div><span><b>${fmt$(c.p)}</b> · ${c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.store || 'Store')} ↗</a>` : esc(c.store || 'Store')}${c.sale ? ' <span class="badge sale">Sale</span>' : ''}${c.note ? ` <span class="muted">${esc(c.note)}</span>` : ''}</span>${badge}</div>`;
    }).join('')}</div>` : '';
  return `<div class="prices"><strong>Prices</strong>
    <div class="pkpis">${kpi(st.avg != null ? fmt$(st.avg) : '—', `Average per roll${st.paid.length ? ` (${fmt$(st.spent)} ÷ ${st.paid.length} roll${st.paid.length === 1 ? '' : 's'})` : ''}`)}
      ${kpi(st.last ? fmt$(st.last.p) : '—', st.last ? `Last paid · ${esc(fmtDate(st.last.d))}` : 'Last paid')}
      ${kpi(st.low != null ? fmt$(st.low) : '—', 'Lowest you paid')}
      ${kpi(st.best ? fmt$(st.best.p) : '—', st.best ? `Best found · ${esc(st.best.store || '')}` : 'Best price found')}</div>
    ${st.unpriced > 0 ? `<div class="muted" style="font-size:12px">${st.unpriced} roll${st.unpriced === 1 ? ' has' : 's have'} no price; open a spool’s details to add what you paid.</div>` : ''}
    ${priceChart(st) || '<div class="muted" style="font-size:13px;margin:6px 0">No prices yet. Add what you paid to a spool, or check current prices.</div>'}
    ${latest}
    <div class="actions" style="margin-top:8px"><button class="btn small primary" data-price-check>Check prices now</button>${trackerLinks(f)}</div>
    <div class="muted" style="font-size:12px">Check prices now uses Claude with web search (your API key, usually a few cents). camelcamelcamel and Keepa show Amazon’s price history${asinOf(f) ? '' : ' (a search, since this filament has no Amazon order)'}.</div>
  </div>`;
}
function renderPriceBox() {
  const f = allFilaments().find(x => x.id === openFid), el = $('#pricebox');
  if (f && el) el.innerHTML = priceBox(f);
}

const PRICE_TOOL = {
  name: 'report_prices', strict: true,
  description: 'Report the current prices you found for each numbered item. Call this once, at the end, with every item number.',
  input_schema: { type:'object', additionalProperties:false, required:['items'], properties:{
    items:{ type:'array', items:{ type:'object', additionalProperties:false, required:['item', 'offers'], properties:{
      item:{ type:'integer' },
      offers:{ type:'array', items:{ type:'object', additionalProperties:false, required:['store', 'price_per_spool', 'url', 'on_sale', 'note'], properties:{
        store:{ type:'string' }, price_per_spool:{ type:'number' }, url:nullable('string'), on_sale:{ type:'boolean' }, note:nullable('string') } } } } } } } },
};
const PRICE_SYSTEM = `You check current prices of 3D-printer filament for someone's home filament inventory, so they can see whether it's cheaper than what they last paid.

For each numbered item, use web search (and web fetch, to open a product page) to find the current price of that exact product: the same brand, product line, material, color and spool size. Look at Amazon (when an ASIN is given, that's the product they bought), the brand's own online store, and other well-known filament sellers. Give at most 4 offers per item, cheapest first.

Rules:
- Only report a price you actually saw on a page or in a search result during this task. Never guess or estimate. If you can't find a price for an item, give it no offers.
- price_per_spool is in US dollars for ONE spool of the given size: split multi-packs and bundles across their spools, and say so in note (for example "4-pack, $79.96"). Skip offers for a different color, material or spool size.
- on_sale is true when the page shows a discount, sale, coupon or "was" price; put the details (for example "was $24.99", "20% coupon") in note. note is null when there's nothing to add.
- url is the product page, or null if you only have a search result.
When you're done, call report_prices once with every item.`;

async function checkPrices(fids) {
  if (!await refreshKey()) throw new Error('Add your Anthropic API key in Settings first (the gear at the top right).');
  const fils = fids.map(id => allFilaments().find(f => f.id === id)).filter(Boolean);
  if (!fils.length) return { found: 0, cost: 0 };
  const messages = [{ role:'user', content: 'Find current prices for these filaments:\n' + fils.map((f, i) => {
    const st = priceStats(f), asin = asinOf(f);
    return `${i + 1}. ${f.brand} ${f.line} (${f.type}), color "${f.color}", ${f.grams} g spool${asin ? `, Amazon ASIN ${asin}` : ''}${st.last ? `. They last paid ${fmt$(st.last.p)} per spool` : ''}`;
  }).join('\n') }];
  let resp, cost = 0;
  for (let turn = 0; turn < 5; turn++) {
    resp = await callClaude({
      model: CLAUDE_MODEL, max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      output_config: { effort: 'medium' }, system: PRICE_SYSTEM, messages,
      tools: [{ type:'web_search_20260209', name:'web_search', max_uses: Math.min(20, fils.length * 3 + 2) },
              { type:'web_fetch_20260209', name:'web_fetch', max_uses: Math.min(20, fils.length * 3) }, PRICE_TOOL],
    });
    const u = resp.usage || {};
    cost += ((u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0) * 0.1) * CLAUDE_PRICE.in / 1e6
          + (u.output_tokens || 0) * CLAUDE_PRICE.out / 1e6 + (u.server_tool_use?.web_search_requests || 0) * SEARCH_PRICE;
    if (resp.stop_reason !== 'pause_turn') break;
    messages.push({ role:'assistant', content: resp.content });
  }
  if (resp.stop_reason === 'refusal') throw new Error('Claude declined this search.');
  const call = resp.content.find(b => b.type === 'tool_use' && b.name === PRICE_TOOL.name);
  if (!call || !Array.isArray(call.input?.items)) throw new Error('Claude didn’t come back with prices. Try again.');
  const d = today();
  let found = 0;
  for (const it of call.input.items) {
    const f = fils[(it.item | 0) - 1];
    if (!f || !Array.isArray(it.offers)) continue;
    const fx = (state.fil[f.id] ||= {});
    const offers = it.offers.filter(o => Number.isFinite(o.price_per_spool) && o.price_per_spool > 0 && o.price_per_spool < 1000).slice(0, 4)
      .map(o => ({ d, p: Math.round(o.price_per_spool * 100) / 100, store: String(o.store || '').slice(0, 60),
        url: /^https:\/\//.test(o.url || '') ? String(o.url).slice(0, 500) : null, sale: !!o.on_sale, note: o.note ? String(o.note).slice(0, 120) : null }));
    // today's check replaces an earlier one from today
    fx.prices = [...(fx.prices || []).filter(c => c.d !== d), ...offers].slice(-PRICE_KEEP);
    found += offers.length;
  }
  persist();
  return { found, cost };
}
async function runPriceCheck(fids, btn) {
  const was = btn && btn.textContent;
  if (btn) { btn.disabled = true; btn.textContent = 'Checking prices…'; }
  try {
    const { found, cost } = await checkPrices(fids);
    toast(found ? `Found ${found} price${found === 1 ? '' : 's'} · cost about ${fmt$(cost)}` : `No current prices found · cost about ${fmt$(cost)}`, 5000);
  } catch (e) { toast(e.message || String(e), 6000); }
  finally { if (btn) { btn.disabled = false; btn.textContent = was; } }
  render();
  if (openFid) renderPriceBox();
}

// ---------- "Find missing photos online": Claude finds the brand's own store page, the app takes the photo from it ----------
// Claude (web search) only finds the product page. The photo itself comes from the store: most filament brands'
// shops run on Shopify, which publishes every product with a photo per color at <shop>/products/<name>.js; the app
// fetches it. The app picks the variant for this color and keeps a small copy, like a screenshot cut-out.
const SEARCH_PRICE = 0.01;   // $ per web search
const PAGES_TOOL = {
  name: 'report_product_pages', strict: true,
  description: 'Report the product page you found for each numbered item. Call this once, at the end, with every item number.',
  input_schema: { type:'object', additionalProperties:false, required:['products'], properties:{
    products:{ type:'array', items:{ type:'object', additionalProperties:false, required:['item', 'page_url', 'store_color'],
      properties:{ item:{ type:'integer' }, page_url:nullable('string'), store_color:nullable('string') } } } } },
};
const PAGES_SYSTEM = `You find the official product page for 3D-printer filament so its product photo can be shown in a home filament inventory.

For each numbered item, use web search to find the page for that exact product line on the manufacturer's own online store. Prefer pages whose address looks like https://<store>/products/<product-name>; most filament brands' stores work that way. Don't use Amazon, eBay, AliExpress, Walmart or other marketplaces, reviews, videos or forums. Several colors of the same product line usually share one page, so search once per product line, not once per color.

store_color is the color as that store names it (for example "Translucent Red"), or null if you can't tell. Give page_url null when you can't find a page on the manufacturer's own store. When you're done, call report_product_pages once with every item.`;

async function findProductPages(list) {
  if (!await refreshKey()) throw new Error('Add your Anthropic API key in Settings first (the gear at the top right).');
  const messages =[{ role:'user', content: 'Find the manufacturer’s product page for each of these filaments:\n'
    + list.map((it, i) => `${i + 1}. ${it.brand} ${it.line} (${it.type}), color "${it.color}", ${it.grams} g spool`).join('\n') }];
  const lines = new Set(list.map(it => norm(it.brand + it.line))).size;
  let resp, cost = 0;
  for (let turn = 0; turn < 5; turn++) {   // the server pauses long search runs (pause_turn); send its work back to continue
    resp = await callClaude({
      model: CLAUDE_MODEL, max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
      output_config: { effort: 'medium' }, system: PAGES_SYSTEM, messages,
      tools: [{ type:'web_search_20260209', name:'web_search', max_uses: Math.min(15, lines * 2 + 2) }, PAGES_TOOL],
    });
    const u = resp.usage || {};
    cost += ((u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0) * 0.1) * CLAUDE_PRICE.in / 1e6
          + (u.output_tokens || 0) * CLAUDE_PRICE.out / 1e6 + (u.server_tool_use?.web_search_requests || 0) * SEARCH_PRICE;
    if (resp.stop_reason !== 'pause_turn') break;
    messages.push({ role:'assistant', content: resp.content });
  }
  if (resp.stop_reason === 'refusal') throw new Error('Claude declined this search.');
  const call = resp.content.find(b => b.type === 'tool_use' && b.name === PAGES_TOOL.name);
  if (!call || !Array.isArray(call.input?.products)) throw new Error('Claude didn’t come back with product pages. Try again.');
  return { pages: call.input.products, cost };
}
// A store image -> small JPEG data URL kept with the filament (works offline, survives the store changing its site).
async function photoFromUrl(src, px = PHOTO_PX) {
  const u = new URL(src.startsWith('//') ? 'https:' + src : src);
  if (u.hostname === 'cdn.shopify.com' || u.hostname.endsWith('.shopify.com')) u.searchParams.set('width', '800');   // Shopify's image CDN: ask for a smaller copy
  const img = await api.filamentFetch({ url: u.href, as: 'image' });   // fetched by the app (no browser CORS limits)
  const bytes = Uint8Array.from(atob(img.base64), c => c.charCodeAt(0));
  const bmp = await createImageBitmap(new Blob([bytes], { type: img.type }));
  const s = Math.min(1, px / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return c.toDataURL('image/jpeg', 0.8);
}
// The photo for this color from a Shopify product page; { photo, page, exact } or null when the store isn't Shopify.
// Three ways in, best first: the store's /products/<name>.js (photo per variant), its /products/<name>.json (some
// stores turn the .js off), and finally the page's own preview picture (og:image: the product line, not the color).
async function storePhoto(pageUrl, color, storeColor) {
  let u; try { u = new URL(pageUrl); } catch { return null; }
  const m = u.pathname.match(/\/products\/([^/?#]+)/);
  const page = m ? u.origin + '/products/' + m[1] : u.href;
  let p = m ? await api.filamentFetch({ url: `${u.origin}/products/${m[1]}.js`, as: 'json' }).catch(() => null) : null;
  if (!p && m) {
    const j = await api.filamentFetch({ url: `${u.origin}/products/${m[1]}.json`, as: 'json' }).catch(() => null);
    const pr = j && j.product;
    if (pr) {
      const imgById = new Map((pr.images || []).map(i => [i.id, i.src]));
      p = { featured_image: (pr.image && pr.image.src) || (pr.images && pr.images[0] && pr.images[0].src),
        variants: (pr.variants || []).map(v => ({ title: v.title, featured_image: imgById.get(v.image_id) ? { src: imgById.get(v.image_id) } : null })) };
    }
  }
  if (!p) {
    const html = await api.filamentFetch({ url: u.href, as: 'text' }).catch(() => null);
    // the page's preview picture: og:image, twitter:image, or a schema.org Product "image"
    const og = html && (/<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image)["'][^>]+content=["']([^"']+)["']/i.exec(html)
      || /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["'](?:og:image|twitter:image)["']/i.exec(html)
      || /"@type"\s*:\s*"Product"[\s\S]{0,2000}?"image"\s*:\s*\[?\s*"([^"]+)"/.exec(html));
    if (!og) return null;
    const src = og[1].replace(/&amp;/g, '&');
    return { photo: await photoFromUrl(src.startsWith('//') ? 'https:' + src : new URL(src, u).href), page: u.href, exact: false };
  }
  const words = s => String(s || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  let best = null, bestScore = 0;
  for (const v of p.variants || []) {
    if (!v.featured_image?.src) continue;
    const have = new Set(words(v.title));
    for (const want of [storeColor, color].filter(Boolean)) {
      const w = words(want); if (!w.length) continue;
      const score = w.filter(x => have.has(x)).length / w.length + (have.has('1') && have.has('75') ? 0.001 : 0);   // prefer 1.75 mm
      if (score > bestScore) { best = v; bestScore = score; }
    }
  }
  const exact = bestScore >= 1;
  const src = exact ? best.featured_image.src : (p.featured_image || p.images?.[0]);
  if (!src) return null;
  return { photo: await photoFromUrl(src), page, exact };
}

const norm = s => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
function findExisting(it, fil) {
  return fil.find(f => norm(f.brand) === norm(it.brand) && f.type === it.type && norm(f.color) === norm(it.color)
    && +f.grams === +it.grams && norm(f.line) === norm(it.line || it.type));
}

let shot = null;   // the open "From screenshot" window: { files, urls, busy, err, result }
function openShot(files = []) {
  if (shot) shot.urls.forEach(u => URL.revokeObjectURL(u));
  shot = { files:[], urls:[], busy:false, err:'', result:null };
  openFid = null;
  addShotFiles(files);
  $('#overlay').classList.add('open');
  renderShot();
  refreshKey().then(() => { if (shot) renderShot(); });   // the key may have been set in Settings meanwhile
}
function addShotFiles(files) {
  for (const f of files) if (f.type.startsWith('image/')) { shot.files.push(f); shot.urls.push(URL.createObjectURL(f)); }
}
function renderShot() {
  if (!shot) return;
  if (shot.amazon) return shot.amazon.found ? renderAmazonFound() : renderAmazon();
  const r = shot.result, ready = shot.files.length && !shot.busy && hasKey;
  $('#modal').innerHTML = `<button class="x" data-close>×</button><div class="shot">
    <h2>Add filament from a screenshot</h2>
    <p class="muted" style="margin:0">Drop, paste (Ctrl+V) or choose screenshots of an order page, receipt, cart or product page. Claude reads them, and you check the list before anything is added.</p>
    ${hasKey ? '' : PHONE ? `<div class="mfr" style="margin-top:12px">To read screenshots, first add your Anthropic API key in the app on your PC: <b>Settings</b> (the gear at the top right). This phone then uses it from there.</div>`
      : `<div class="mfr" style="margin-top:12px">To read screenshots, first add your Anthropic API key in the app's <a href="#" data-app-settings>Settings</a>.</div>`}
    <div class="drop" data-drop>Drop screenshots here, paste with Ctrl+V, or <u>choose files</u><input type="file" accept="image/*" multiple hidden data-shotfile></div>
    ${shot.files.length ? `<div class="thumbs">${shot.urls.map((u, i) => `<figure><img src="${u}" alt="Screenshot ${i + 1}"><button class="btn small" data-shotdel="${i}" title="Remove this screenshot">✕</button></figure>`).join('')}</div>` : ''}
    <div class="actions" style="margin-top:4px;align-items:center">
      <button class="btn primary" data-shotread ${ready ? '' : 'disabled'}>${shot.busy ? '<span class="spin"></span> Reading… (usually under a minute)' : r ? 'Read again' : 'Read with Claude'}</button>
      ${shot.err ? `<span style="color:var(--danger);font-size:14px">${esc(shot.err)}</span>` : ''}
    </div>
    ${r ? reviewHtml(r) : ''}
  </div>`;
}
const missingPhotos = r => r.items.filter(it => it.on && !(it.photo && it.usePhoto) && String(it.brand).trim() && String(it.color).trim());
// Amazon list: "Only show filament not in my library" hides the rows already added (this order's product, or probably
// added by hand), so filament missed by earlier imports is easy to find. Remembered; hidden rows are never added.
const onlyMissing = () => { try { return localStorage.getItem('aipa.amzOnlyMissing') === '1'; } catch { return false; } };
const rowHidden = (it) => !!(it.inLib && onlyMissing());
function reviewHtml(r) {
  if (!r.items.length) return `<div class="empty" style="padding:30px 10px">No filament found.${r.notes ? '<br>' + esc(r.notes) : ''}</div>`;
  const fil = allFilaments();
  const opt = (list, v) => list.map(x => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('');
  const brands = [...new Set(fil.map(f => f.brand))].sort();
  const amz = r.items.some(it => 'inLib' in it), had = r.items.filter(it => it.inLib).length, hidden = r.items.filter(rowHidden).length;
  const shown = r.items.length - hidden;
  return `${amz ? `<div class="actions" style="margin-top:12px;align-items:center"><label style="font-size:14px" title="Hides the rows already in your library (added from this order before, or probably added by hand), so filament missed by earlier imports stands out"><input type="checkbox" data-amzmissing ${onlyMissing() ? 'checked' : ''}> Only show filament not already in my library</label>
    <span class="muted" style="font-size:13px">${had ? `${had} of ${r.items.length} already in your library${hidden ? ', hidden' : ''}` : 'None of these are in your library yet'}</span></div>` : ''}
  ${amz && !shown ? '<div class="empty" style="padding:24px 10px">Everything in these orders is already in your library. Untick the box above to see it.</div>' : ''}
  <datalist id="shotBrands">${brands.map(b => `<option value="${esc(b)}">`).join('')}</datalist>
  <div class="tablewrap" style="margin-top:14px;overflow:auto"><table class="review"><thead><tr>
    <th></th><th>Photo</th><th></th><th style="width:20%">Color</th><th>Brand</th><th>Type</th><th>Product line</th><th>Finish</th><th>g / spool</th><th>Spools</th><th>$ each</th><th>Status</th></tr></thead><tbody>
  ${r.items.map((it, i) => { if (rowHidden(it)) return ''; const ex = findExisting(it, fil); return `<tr data-i="${i}">
    <td><input type="checkbox" data-k="on" ${it.on ? 'checked' : ''} title="Add this one"></td>
    <td>${it.photo ? `<label class="ph" title="${it.photoPage ? (it.photoExact ? 'Product photo from the brand’s store' : 'Photo of the product line from the brand’s store (no photo of this exact color)') : 'Product photo cut from the screenshot'}. Untick to leave it out."><img src="${it.photo}" alt=""><span><input type="checkbox" data-k="usePhoto" ${it.usePhoto ? 'checked' : ''}> use</span></label>
      ${it.photoPage ? `<a class="phsrc" href="${esc(it.photoPage)}" target="_blank" rel="noopener">${it.photoExact ? 'from store' : 'store · line photo'}</a>` : ''}` : '<span class="muted" style="font-size:12px">none</span>'}</td>
    <td><input type="color" data-k="hex0" value="${esc(it.hex[0])}" title="Swatch color (approximate)"></td>
    <td><input data-k="color" value="${esc(it.color)}">${ex ? `<div class="match">Adds spools to your existing ${esc(ex.color)}</div>` : ''}${it.note ? `<div class="note">${esc(it.note)}</div>` : ''}${it.url ? `<a class="phsrc" href="${esc(it.url)}" target="_blank" rel="noopener" title="${esc(it.src?.title || '')}">product ↗</a>` : ''}</td>
    <td><input data-k="brand" list="shotBrands" value="${esc(it.brand)}"></td>
    <td><select data-k="type">${opt(FIL_TYPES, it.type)}</select></td>
    <td><input data-k="line" value="${esc(it.line)}"></td>
    <td><select data-k="finish">${opt(FINISHES, it.finish)}</select></td>
    <td><input type="number" min="1" step="1" data-k="grams" value="${esc(it.grams)}" style="width:76px"></td>
    <td><input type="number" min="0" step="1" data-k="spools" value="${esc(it.spools)}" style="width:60px"></td>
    <td><input type="number" min="0" step="0.01" data-k="price" value="${esc(it.price)}" style="width:76px"></td>
    <td><select data-k="status">${[['new', 'Sealed'], ['opened', 'Opened'], ['ordered', 'On order']].map(([k, l]) => `<option value="${k}" ${k === it.status ? 'selected' : ''}>${l}</option>`).join('')}</select></td>
  </tr>`; }).join('')}
  </tbody></table></div>
  <div class="actions" style="align-items:center">
    <label class="muted" style="font-size:13px">Put in-stock spools in
      <select class="sel" data-shotloc><option value="">— no location —</option>${state.locations.map(l => `<option value="${l.id}">${esc(l.name)}</option>`).join('')}</select></label>
    <span style="flex:1"></span>
    <span class="muted" style="font-size:13px">${r.items.length} found${hidden ? ` · ${shown} shown` : ''} · read in ${Math.round(r.secs)} s · cost about ${fmt$(r.cost)}</span>
    <button class="btn primary" data-shotadd>Add checked filament</button>
  </div>
  <div class="actions" style="align-items:center;margin-top:8px">
    ${(() => { const n = missingPhotos(r).length; return `<button class="btn" data-shotweb ${n && !shot.webBusy && !shot.busy ? '' : 'disabled'} title="Claude searches the web for each brand’s own store page, then the photo for that color is copied from the store. About 1 cent per search plus Claude’s time.">${shot.webBusy ? '<span class="spin"></span> Searching the brands’ stores…' : `🔎 Find missing photos online${n ? ` (${n})` : ''}`}</button>`; })()}
    <span style="font-size:13px;color:${shot.photoErr ? 'var(--danger)' : 'var(--muted)'}">${esc(shot.photoMsg || '')}</span>
  </div>
  ${r.notes ? `<p class="muted" style="font-size:13px;margin:8px 0 0">Claude’s note: ${esc(r.notes)}</p>` : ''}`;
}
function addFromShot() {
  const loc = $('[data-shotloc]')?.value || '';
  let newFil = 0, spools = 0, skipped = 0;
  const added = [];   // for the summary: { fid, n, status, isNew }
  shot.result.items.forEach((it, n) => {
    if (!it.on || rowHidden(it)) return;
    if (!String(it.color).trim() || !String(it.brand).trim()) { skipped++; return; }
    let f = findExisting(it, allFilaments());
    if (!f) {
      f = { id: 'c-' + Date.now().toString(36) + n, brand: it.brand.trim(), type: it.type, line: it.line.trim() || it.type, finish: it.finish,
            color: it.color.trim(), fams: it.families.length ? it.families : ['Multicolor'], hex: it.hex.length > 1 ? it.hex : it.hex[0],
            grams: +it.grams || 1000, img: it.usePhoto && it.photo || '', note: it.store ? `Bought from ${it.store}${it.order_date ? ' on ' + fmtDate(it.order_date) : ''}` : '', added: today() };
      state.custom.push(f); newFil++; f.isNewHere = true;
    } else if (f.custom && !f.img && it.usePhoto && it.photo) {
      state.custom.find(c => c.id === f.id).img = it.photo;   // an existing filament without a photo gets this one
    }
    const price = it.price === '' || it.price == null ? null : +it.price;
    for (let i = 0; i < (+it.spools || 0); i++) {
      const s = newSpool(f.id, { how: 'order', status: it.status === 'ordered' ? 'ordered' : 'new', price, bought: it.order_date || today(), note: shot.amazon ? 'Added from an Amazon order' : 'Added from a screenshot' });
      if (it.amz) s.amz = it.amz;   // this order's product, so a later import knows it's in
      if (it.status === 'opened') setStatus(s, 'opened');
      if (loc && it.status !== 'ordered') setLoc(s, loc);
      spools++;
    }
    const cnt = +it.spools || 0, isNew = !!f.isNewHere; delete f.isNewHere;
    const st = it.status === 'ordered' ? 'ordered' : it.status === 'opened' ? 'opened' : 'new';
    const same = added.find(a => a.fid === f.id && a.status === st);
    if (same) same.n += cnt; else added.push({ fid: f.id, n: cnt, status: st, isNew });
  });
  if (!newFil && !spools) return toast(skipped ? 'Each checked row needs a color and a brand' : 'Nothing checked to add');
  if (shot.amazon && !shot.amazon.found) state.amazon = { store: shot.amazon.domain, last: today() };   // "only orders since my last import" next time
  if (shot.amazon?.found) { const ids = shot.amazon.found; api.amazonWatchDone({ orders: ids }).catch(() => {}); amzFound = amzFound.filter(o => !ids.includes(o.order)); setTimeout(renderAmazonBanner, 0); }
  persist();
  const fromAmazon = !!shot.amazon;
  shot.urls.forEach(u => URL.revokeObjectURL(u)); shot = null;
  render();
  showImportSummary(added.filter(a => a.n > 0), { fromAmazon, spools, newFil, skipped });
}
// What an import added: stays open until it's confirmed (no ×, Escape or click outside closes it)
function showImportSummary(added, { fromAmazon, spools, newFil, skipped }) {
  const byId = Object.fromEntries(allFilaments().map(f => [f.id, f]));
  const stLabel = { new: 'Sealed (in stock)', opened: 'Opened', ordered: 'On order' };
  const ordered = added.filter(a => a.status === 'ordered').reduce((t, a) => t + a.n, 0);
  $('#modal').innerHTML = `<div class="mustconfirm ordbox">
    <h2>✓ Filament added${fromAmazon ? ' from your Amazon orders' : ''}</h2>
    <p class="muted" style="margin:0 0 8px">${spools} spool${spools === 1 ? '' : 's'} of ${added.length} filament${added.length === 1 ? '' : 's'}${newFil ? `, ${newFil} of them new to your library` : ''}.${ordered ? ` ${ordered} ${ordered === 1 ? 'is' : 'are'} on order: when ${ordered === 1 ? 'it arrives' : 'they arrive'}, mark ${ordered === 1 ? 'it' : 'them'} 📦 Arrived, or answer the app’s check a week after the order.` : ''}</p>
    <div class="list">${added.map(a => { const f = byId[a.fid]; if (!f) return '';
      return `<div class="it">${itemSwatch(f, '')}<span class="grow"><b>${esc(f.color)}</b> <span class="muted">${esc(f.brand)} ${esc(f.line || f.type)}${f.line && f.line !== f.type ? ' · ' + esc(f.type) : ''}</span></span>
        ${a.isNew ? '<span class="badge good">New</span>' : ''}<span class="badge ${a.status === 'ordered' ? 'warn' : 'good'}">${a.n} × ${stLabel[a.status]}</span></div>`; }).join('')}</div>
    ${skipped ? `<p style="color:var(--danger);font-size:14px">${skipped} checked row${skipped === 1 ? ' was' : 's were'} skipped: ${skipped === 1 ? 'it has' : 'they have'} no color or brand.</p>` : ''}
    <div class="actions" style="justify-content:flex-end"><button class="btn primary" data-close>OK</button></div></div>`;
  openFid = null;
  $('#overlay').classList.add('open');
  $('#modal [data-close]')?.focus();
}

// ---------- 🛒 From your Amazon orders ----------
// The app reads your Amazon order history in its own Amazon window (you sign in there yourself; main.js "amazon-*"),
// finds the filament orders, and Claude turns each product title and picture into brand, line, color and spools (a
// bundle's colors from its picture). The same check list as screenshots, before anything is added.
// state.amazon = { store, last }: the store last used and the day of the last import (for "only newer orders").
function openAmazon() {
  if (shot) shot.urls.forEach(u => URL.revokeObjectURL(u));
  const y = new Date().getFullYear(), a = state.amazon || {};
  shot = { files:[], urls:[], busy:false, err:'', result:null,
    amazon: { stores:[], domain: a.store || 'amazon.com', from: a.last || `${y}-01-01`, to: today(), onlyNew: !!a.last, phase:'setup', msg:'' } };
  openFid = null;
  $('#overlay').classList.add('open');
  renderShot();
  api.amazonStores().then(l => { if (shot?.amazon) { shot.amazon.stores = l; renderShot(); } });
  refreshKey().then(() => { if (shot) renderShot(); });
}
function renderAmazon() {
  const A = shot.amazon, r = shot.result, y = new Date().getFullYear(), last = (state.amazon || {}).last;
  const busy = A.phase === 'reading' || A.phase === 'claude';
  $('#modal').innerHTML = `<button class="x" data-close>×</button><div class="shot">
    <h2>Add filament from your Amazon orders</h2>
    <p class="muted" style="margin:0">The app opens Amazon in its own window. You sign in there yourself (the app never sees or keeps your password).
      It then reads your order history, only reading, never buying or changing anything, and finds your filament orders. You check the list before anything is added.</p>
    ${hasKey ? '' : `<div class="mfr" style="margin-top:12px">Without an Anthropic API key the list has the product titles, prices and pictures, but you fill in each color yourself. With a key in the app's <a href="#" data-app-settings>Settings</a>, Claude reads each product (a few cents) and fills in brand, line, color and spools, including each color of a bundle.</div>`}
    <div class="amzform">
      <label>Amazon store <select class="sel" data-amz="domain" ${busy ? 'disabled' : ''}>${(A.stores.length ? A.stores : [{ domain: A.domain, name: A.domain }]).map(s => `<option value="${esc(s.domain)}" ${s.domain === A.domain ? 'selected' : ''}>${esc(s.name)} · ${esc(s.domain)}</option>`).join('')}</select></label>
      <label title="The day the first order you want was placed">Orders placed from <input type="date" class="sel" data-amz="from" value="${esc(A.onlyNew && last ? last : A.from)}" min="1995-01-01" max="${today()}" ${busy || (A.onlyNew && last) ? 'disabled' : ''}></label>
      <label>to <input type="date" class="sel" data-amz="to" value="${esc(A.to)}" min="1995-01-01" max="${today()}" ${busy ? 'disabled' : ''}></label>
      ${last ? `<label><input type="checkbox" data-amz="onlyNew" ${A.onlyNew ? 'checked' : ''} ${busy ? 'disabled' : ''}> Only orders since my last import (${fmtDate(last)})</label>` : ''}
      <span class="muted" style="font-size:12px;flex-basis:100%">A short range is quicker: the app skips orders outside these dates without opening them.</span>
    </div>
    <div class="actions" style="margin-top:4px;align-items:center">
      <button class="btn primary" data-amzgo ${busy ? 'disabled' : ''}>${busy ? '<span class="spin"></span> Working…' : r ? 'Read again' : 'Read my orders'}</button>
      ${busy ? '<button class="btn" data-amzcancel>Cancel</button><button class="btn" data-amzshow title="See what the app is reading">Show the Amazon window</button>' : ''}
      <span class="muted" style="font-size:13px">${esc(A.msg)}</span>
      ${shot.err ? `<span style="color:var(--danger);font-size:14px">${esc(shot.err)}</span>` : ''}
      <span style="flex:1"></span>
      ${busy ? '' : '<button class="btn small" data-amzout title="Forget the Amazon sign-in kept by this app (the next import asks you to sign in again)">Sign out of Amazon</button>'}
    </div>
    ${r ? reviewHtml(r) : ''}
  </div>`;
}
// already added (this order's product, or the same product bought the same day in the order list that came with the app)
function amazonHad(src) {
  const key = `${src.order}|${src.asin}`;
  return Object.values(state.spools).some(s => s.amz === key) || allFilaments().some(f => (f.sources || []).some(x => x.asin === src.asin && x.date === src.date));
}
// order lines + rows read from them (Claude's, or guessed from the titles) → review rows
// Spools added from a screenshot or by hand carry no Amazon order, so they can't be matched exactly. A row is
// "probably added already" when you have that filament (same brand, type and color) with spools that aren't from an
// Amazon import, bought from 3 days before the order to 3 weeks after it (by hand, people often add spools when they
// arrive). Each such spool counts for one row only.
const dayNum = d => (/^\d{4}-\d{2}-\d{2}/.test(d || '') ? Math.round(Date.parse(String(d).slice(0, 10) + 'T12:00:00Z') / 864e5) : null);
function probablyAdded(it, date, claimed) {
  const od = dayNum(date);
  if (od == null || !String(it.color || '').trim()) return 0;
  const fids = new Set(allFilaments().filter(f => norm(f.brand) === norm(it.brand) && f.type === it.type && norm(f.color) === norm(it.color)).map(f => f.id));
  if (!fids.size) return 0;
  const near = Object.values(state.spools).filter(sp => fids.has(sp.fid) && !sp.amz && !sp.src && !claimed.has(sp.id)
    && (() => { const b = dayNum(sp.bought); return b != null && b >= od - 3 && b <= od + 21; })());
  near.slice(0, Math.max(1, +it.spools || 1)).forEach(sp => claimed.add(sp.id));
  return near.length;
}
function amazonRows(lines, rows, storeDomain) {
  const claimed = new Set();
  return rows.map(it => {
    const s = lines[it.line_no], had = amazonHad(s), gone = !had && (state.amzCancelled || []).includes(`${s.order}|${s.asin}`);
    const maybe = had || gone ? 0 : probablyAdded(it, s.date, claimed);
    return { ...it, src: s, on: !had && !maybe && !gone, inLib: had ? 'order' : gone ? 'cancelled' : maybe ? 'maybe' : '', store: `Amazon (${String(storeDomain).replace(/^amazon\./, '')})`, order_date: s.date, status: s.ordered ? 'ordered' : 'new',
      photo: s.photo, usePhoto: !!s.photo, amz: `${s.order}|${s.asin}`, asin: s.asin, url: s.url,
      note: [had ? 'Already in your inventory (this order). Tick it to add it again.'
        : gone ? 'You said this order was cancelled. Tick it to add it anyway.'
        : maybe ? `Probably added already (from a screenshot or by hand): you have ${maybe} spool${maybe === 1 ? '' : 's'} of it bought around ${fmtDate(s.date)}. Tick it to add it anyway.` : '', it.note].filter(Boolean).join(' ') };
  });
}
const knownLines = () => [...new Set([...Object.keys(typeof SPECS !== 'undefined' ? SPECS : {}).map(k => k.split('|').slice(0, 2).join(' | ')),
  ...allFilaments().map(f => `${f.brand} | ${f.line}`)])].sort();
async function runAmazon() {
  const mine = shot, A = mine.amazon;
  A.phase = 'reading'; A.msg = 'Opening Amazon…'; mine.err = ''; mine.result = null; renderShot();
  const off = api.onAmazonProgress(m => { if (shot === mine && A.phase === 'reading') { A.msg = m.text || ''; renderShot(); } });
  try {
    const last = (state.amazon || {}).last;
    const got = await api.amazonImport({ domain: A.domain, fromDate: A.onlyNew && last ? last : A.from, toDate: A.to });
    off();
    if (shot !== mine) return;
    if (!got.items.length) { A.phase = 'setup'; A.msg = got.cancelled ? 'Cancelled.' : `Read ${got.orders} order${got.orders === 1 ? '' : 's'}: no filament found.`; return renderShot(); }
    A.phase = 'claude'; A.msg = hasKey ? `Claude is reading ${got.items.length} product${got.items.length === 1 ? '' : 's'}…` : ''; renderShot();
    const t0 = performance.now();
    const read = await api.amazonReadItems({ items: got.items, currency: got.currency, known: knownLines() });
    const r = { items: amazonRows(got.items, read.items, got.store), notes: read.notes, secs: (performance.now() - t0) / 1000, cost: read.cost };
    r.notes = [got.currency !== 'USD' ? `Prices are in ${got.currency}, as Amazon shows them.` : '', r.notes].filter(Boolean).join(' ');
    mine.result = r;
    A.phase = 'done';
    A.msg = `${got.cancelled ? 'Stopped early: ' : ''}read ${got.orders} order${got.orders === 1 ? '' : 's'}, ${got.items.length} filament order line${got.items.length === 1 ? '' : 's'}.`;
  } catch (err) { off(); A.phase = 'setup'; mine.err = ipcMessage(err); A.msg = ''; }
  if (shot === mine) renderShot();
}
// ---------- The daily check's finds (Settings → Filament → Amazon filament orders) ----------
// New filament orders wait here until the person adds them or says they aren't filament; spools Amazon says arrived
// are switched from On order to Sealed as soon as this screen is open (the app opens it in the background for that).
let amzFound = [];
async function syncAmazonWatch() {
  if (PHONE || !api.amazonWatchFound) return;
  let w; try { w = await api.amazonWatchFound(); } catch { return; }
  amzFound = w.found || [];
  const done = [];
  for (const key of w.arrived || []) {
    const list = Object.values(state.spools).filter(s => s.amz === key && s.status === 'ordered');
    list.forEach(s => setStatus(s, 'new', 'Delivered (Amazon)'));
    done.push(key);
    if (list.length) toast(`Filament arrived: ${list.length} spool${list.length === 1 ? '' : 's'} marked as sealed (in stock)`, 5000);
  }
  if (done.length) { persist(); api.amazonWatchDone({ arrived: done }).catch(() => {}); }
  renderAmazonBanner();
}
function renderAmazonBanner() {
  let el = $('#amzBanner');
  if (!amzFound.length) { el?.remove(); return; }
  if (!el) { el = document.createElement('div'); el.id = 'amzBanner'; el.className = 'amzbanner'; $('#filterBar')?.before(el); }
  const spools = amzFound.reduce((t, o) => t + o.rows.reduce((u, x) => u + (+x.spools || 0), 0), 0);
  el.innerHTML = `🛒 <b>New filament from your Amazon orders:</b> ${amzFound.length} order${amzFound.length === 1 ? '' : 's'}${spools ? `, ${spools} spool${spools === 1 ? '' : 's'}` : ''}.
    <button class="btn small primary" data-amzfound>Check and add</button>`;
}
function openAmazonFound() {
  if (!amzFound.length) return toast('No new filament orders from Amazon');
  if (shot) shot.urls.forEach(u => URL.revokeObjectURL(u));
  const items = [], notes = [];
  let cost = 0;
  for (const o of amzFound) {
    items.push(...amazonRows(o.lines, o.rows, o.store));
    cost += o.cost || 0;
    if (o.notes && !notes.includes(o.notes)) notes.push(o.notes);
    if (o.currency && o.currency !== 'USD' && !notes.some(n => n.includes(o.currency))) notes.unshift(`Prices are in ${o.currency}, as Amazon shows them.`);
  }
  shot = { files:[], urls:[], busy:false, err:'', result: { items, notes: notes.join(' '), secs: 0, cost },
    amazon: { stores:[], domain: amzFound[0].store, phase:'done', msg:'', found: amzFound.map(o => o.order) } };
  openFid = null;
  $('#overlay').classList.add('open');
  renderShot();
}
function renderAmazonFound() {
  const r = shot.result, A = shot.amazon;
  const orders = amzFound.filter(o => A.found.includes(o.order));
  $('#modal').innerHTML = `<button class="x" data-close>×</button><div class="shot">
    <h2>New filament from your Amazon orders</h2>
    <p class="muted" style="margin:0">The daily check found ${orders.length === 1 ? 'this order' : `these ${orders.length} orders`}${orders.some(o => o.rows.some(x => x.claude)) ? ', and Claude read the products' : ''}. Check the list, then add it, or tell the app it isn’t filament.</p>
    <ul class="amzorders">${orders.map(o => `<li>Order ${esc(o.order)} · ${fmtDate(o.date)} · ${o.lines.length} product${o.lines.length === 1 ? '' : 's'}</li>`).join('')}</ul>
    ${reviewHtml(r)}
    <div class="actions" style="margin-top:8px;align-items:center">
      <span class="muted" style="font-size:13px">Not filament, or added already?</span>
      <button class="btn small" data-amzdismiss title="Forget these orders (nothing is added)">Not filament: dismiss</button>
      <button class="btn small" data-close title="Keep them here for later">Later</button>
    </div>
  </div>`;
}
if (!PHONE && api.onAmazonWatch) {
  api.onAmazonWatch(() => syncAmazonWatch());
  setTimeout(() => syncAmazonWatch().then(() => { if (window.parent !== window && window.parent.__takeAmazonOpen?.()) openAmazonFound(); }), 0);
}
window.__openAmazonFound = () => syncAmazonWatch().then(() => openAmazonFound());
document.addEventListener('click', e => { if (e.target.closest('[data-amzfound]')) openAmazonFound(); });

$('#shotBtn').addEventListener('click', () => openShot());
if (PHONE || !api.amazonImport) $('#amzBtn')?.remove();
else $('#amzBtn')?.addEventListener('click', () => openAmazon());
$('#overlay').addEventListener('click', async e => {
  if (!shot) return;
  const t = e.target;
  if (t.closest('[data-drop]') && !t.matches('input')) return $('[data-shotfile]').click();
  const del = t.closest('[data-shotdel]');
  if (del) { const i = +del.dataset.shotdel; URL.revokeObjectURL(shot.urls[i]); shot.files.splice(i, 1); shot.urls.splice(i, 1); return renderShot(); }
  if (t.closest('[data-shotadd]')) return addFromShot();
  if (t.closest('[data-amzgo]')) return runAmazon();
  if (t.closest('[data-amzdismiss]')) { const ids = shot.amazon.found; await api.amazonWatchDone({ orders: ids }).catch(() => {}); amzFound = amzFound.filter(o => !ids.includes(o.order)); closeModal(); renderAmazonBanner(); return toast('Dismissed'); }
  if (t.closest('[data-amzcancel]')) { api.amazonCancel(); shot.amazon.msg = 'Stopping…'; return renderShot(); }
  if (t.closest('[data-amzshow]')) return api.amazonShow();
  if (t.closest('[data-amzout]')) { try { await api.amazonSignOut(); toast('Signed out of Amazon in this app'); } catch (err) { toast(ipcMessage(err), 4000); } return; }
  if (t.closest('[data-shotweb]')) {
    const mine = shot, list = missingPhotos(mine.result);
    if (!list.length) return;
    mine.webBusy = true; mine.photoMsg = ''; mine.photoErr = false; renderShot();
    try {
      const { pages, cost } = await findProductPages(list);
      let found = 0, lineOnly = 0;
      await Promise.all(pages.map(async p => {
        const it = list[p.item - 1];
        if (!it || !p.page_url) return;
        const got = await storePhoto(p.page_url, it.color, p.store_color).catch(() => null);
        if (!got) return;
        Object.assign(it, { photo: got.photo, usePhoto: true, photoPage: got.page, photoExact: got.exact });
        found++; if (!got.exact) lineOnly++;
      }));
      mine.photoMsg = `Found ${found} of ${list.length} photo${list.length === 1 ? '' : 's'}`
        + (lineOnly ? ` (${lineOnly} show${lineOnly === 1 ? 's' : ''} the product line, not that exact color)` : '')
        + (found < list.length ? '. The rest aren’t on a brand store the app can read.' : '')
        + ` · cost about ${fmt$(cost)}`;
    } catch (err) { mine.photoMsg = err.message; mine.photoErr = true; }
    mine.webBusy = false;
    if (shot === mine) renderShot();
  }
  if (t.closest('[data-shotread]')) {
    const mine = shot;
    mine.busy = true; mine.err = ''; renderShot();
    try { mine.result = await readScreenshots(mine.files); } catch (err) { mine.err = err.message; }
    mine.busy = false;
    if (shot === mine) renderShot();
  }
});
function updateShotItem(t) {
  const row = t.closest('table.review tr[data-i]'), k = t.dataset.k;
  if (!shot?.result || !row || !k) return;
  const it = shot.result.items[+row.dataset.i];
  if (t.type === 'checkbox') it[k] = t.checked;
  else if (k === 'hex0') it.hex[0] = t.value;
  else it[k] = t.type === 'number' ? (t.value === '' ? '' : +t.value) : t.value;
}
$('#overlay').addEventListener('input', e => { if (shot) updateShotItem(e.target); });
$('#overlay').addEventListener('change', e => {
  if (!shot) return;
  const a = e.target.dataset.amz;
  if (a && shot.amazon) { if (e.target.type === 'date' && !e.target.value) return renderShot(); shot.amazon[a] = e.target.type === 'checkbox' ? e.target.checked : e.target.value; return renderShot(); }
  if (e.target.matches('[data-amzmissing]')) { try { localStorage.setItem('aipa.amzOnlyMissing', e.target.checked ? '1' : '0'); } catch {} return renderShot(); }
  if (e.target.matches('[data-shotfile]')) { addShotFiles(e.target.files); renderShot(); }
  else updateShotItem(e.target);
});
// Drop or paste an image anywhere: opens the screenshot reader (or adds to it when it's already open).
const imageFiles = list => [...(list || [])].filter(f => f.type.startsWith('image/'));
const draggingImage = e => [...(e.dataTransfer?.items || [])].some(i => i.kind === 'file' && i.type.startsWith('image/'));
const formOpen = () => $('#overlay').classList.contains('open') && !shot;   // another window (Add filament, details) is open
document.addEventListener('dragover', e => {
  if (!draggingImage(e) || e.target.closest?.('input[type=file]') || formOpen()) return;
  e.preventDefault(); $('[data-drop]')?.classList.add('over');
});
document.addEventListener('dragleave', e => { if (!e.relatedTarget) $('[data-drop]')?.classList.remove('over'); });
document.addEventListener('drop', e => {
  if (e.target.closest?.('input[type=file]') || formOpen()) return;
  const files = imageFiles(e.dataTransfer?.files);
  if (!files.length) return;
  e.preventDefault();
  if (shot) { addShotFiles(files); renderShot(); } else openShot(files);
});
document.addEventListener('paste', e => {
  const files = imageFiles(e.clipboardData?.files);
  if (!files.length || formOpen()) return;
  e.preventDefault();
  if (shot) { addShotFiles(files); renderShot(); } else openShot(files);
});

$('#addBtn').addEventListener('click', () => openForm());
$('#labelsBtn')?.addEventListener('click', () => printLabels());
$('#themeBtn').addEventListener('click', () => {
  const order = ['auto','light','dark']; state.settings.theme = order[(order.indexOf(state.settings.theme) + 1) % 3];
  persist(); render(); toast('Theme: ' + state.settings.theme);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && $('#overlay').classList.contains('open')) { if (!mustConfirm()) closeModal(); }
  else if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) {
    e.preventDefault(); if (!['inventory','spools'].includes(ui.view)) go('inventory'); $('#q').focus();
  }
});

// ======================================================================
// Color gaps: holes in the on-hand colors (renderer/filament/gaps.js, free) and, on request, products that fill
// them (Claude searches Amazon first, then the makers' own stores; the app opens every link to check it and fetches
// the product photo). The last report is kept in this browser so it isn't paid for twice.
// ======================================================================
const GAP_KEY = 'fil-gap-report', GAP_TOP = 10;
const GAP = { busy: false, step: '', err: '' };
let gapReport = null; try { gapReport = JSON.parse(localStorage.getItem(GAP_KEY) || 'null'); } catch {}
const gapMat = () => ui.gapMat || 'PLA';
const gapFins = () => Array.isArray(ui.gapFins) ? ui.gapFins : FINISHES.slice();
const gapSig = () => JSON.stringify([gapMat(), [...gapFins()].sort()]);
const gapOwned = fil => fil.filter(f => f.qty > 0 && f.type === gapMat() && gapFins().includes(f.finish));
const gapFind = fil => ColorGaps.findGaps(gapOwned(fil).map(f => ({ hex: f.hex, name: `${f.brand} ${f.line} ${f.color}`.replace(/\s+/g, ' ') })), { max: 15 });
function gapFinText() {
  const fins = gapFins();
  return fins.length === FINISHES.length ? 'any finish (plain/standard preferred)' : fins.length === 1 ? `${fins[0]} finish` : `one of these finishes: ${fins.join(', ')}`;
}

function renderGaps(fil) {
  const owned = gapOwned(fil);
  const res = gapFind(fil);
  const mats = [...new Set([...FIL_TYPES.filter(t => t !== 'Other'), ...fil.filter(f => f.qty > 0).map(f => f.type)])];
  const rep = gapReport && gapReport.sig === gapSig() ? gapReport : null;
  const top = res.gaps.slice(0, GAP_TOP);
  const topFill = top.reduce((t, g) => t + g.fills, 0);
  const est = [0.08 * top.length, 0.25 * top.length];
  const prodsFor = g => rep && (rep.items.find(it => it.hex === g.hex) || {}).products;
  $('#view-gaps').innerHTML = `
    <div class="section">
      <h2>Color gaps <small>where the colors you have on hand leave holes, and which colors would fill the most</small></h2>
      <div class="panel gap-filters">
        <label>Material <select class="sel" id="gapMat">${mats.map(t => `<option ${t === gapMat() ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>
        <div class="gap-fins"><b>Finishes</b>
          ${FINISHES.map(x => `<label class="gap-fin"><input type="checkbox" data-gapfin="${esc(x)}" ${gapFins().includes(x) ? 'checked' : ''}> ${esc(x)}</label>`).join('')}
          <button class="btn small" data-gapall="1">All</button><button class="btn small" data-gapall="0">None</button>
        </div>
      </div>
      <div class="panel gap-yours"><h3>Your ${esc(gapMat())} on hand <small>${owned.length} filament${owned.length === 1 ? '' : 's'} in the chosen finishes${res.owned > owned.length ? ` · ${res.owned} colors (multicolor spools count each color)` : ''}</small></h3>
        <div class="gap-chips">${owned.length ? owned.map(f => `<span class="gap-chip" data-tip="${esc(`${f.brand} ${f.line} ${f.color} · ${f.finish}`)}">${itemSwatch(f, '')}</span>`).join('') : '<span class="muted">None on hand, so every color is a gap.</span>'}</div>
      </div>
      ${!res.gaps.length ? `<div class="empty" style="padding:40px 20px">No medium or large color gaps in your ${esc(gapMat())}: every color has something you own close to it.</div>` : `
      <div class="panel gap-search">
        <div><b>${res.gaps.length} gap${res.gaps.length === 1 ? '' : 's'} found.</b> The top ${top.length} would fill <b>${Math.round(topFill * 100)}%</b> of the color range you’re missing.</div>
        ${GAP.busy ? `<div class="gap-busy"><span class="spin"></span> ${esc(GAP.step)}</div>`
          : `<div class="row-btns"><button class="btn primary" id="gapFind">${rep ? 'Search again' : 'Find products'} for the top ${top.length}</button>
             <span class="muted">Claude searches Amazon first, then the makers’ own stores: about ${fmt$(est[0])}–${fmt$(est[1])} with your API key. The app opens every link to check it.</span></div>`}
        ${GAP.err ? `<div class="gap-err">${esc(GAP.err)}</div>` : ''}
        ${rep ? `<div class="muted small">Products found ${esc(fmtDate(rep.at.slice(0, 10)))}${rep.cost ? ` · cost ${fmt$(rep.cost)}` : ''}. Prices change; check the store before buying.</div>` : ''}
      </div>
      <ol class="gap-list">${res.gaps.map((g, i) => gapRow(g, i, prodsFor(g), i < top.length)).join('')}</ol>`}
    </div>`;
}
function gapRow(g, i, prods, inTop) {
  const pct = Math.round(g.fills * 1000) / 10;
  const near = g.nearest ? `Closest you have: <span class="dot" style="width:12px;height:12px;vertical-align:-1px;background:${esc(g.nearest.hex)}"></span> ${esc(g.nearest.name)} <span class="muted">(ΔE ${g.nearest.deltaE}: ${g.nearest.deltaE >= ColorGaps.LARGE ? 'a different color' : 'a noticeably different shade'})</span>` : 'You have nothing close.';
  return `<li class="gap-row">
    <div class="gap-head">
      <span class="gap-sw" style="background:${esc(g.hex)}" data-tip="${esc(g.hex)}"></span>
      <div class="grow">
        <div><b>#${i + 1} · ${esc(g.words[0].toUpperCase() + g.words.slice(1))}</b> <span class="badge ${g.size === 'large' ? 'crit' : 'warn'}">${g.size === 'large' ? 'Large gap' : 'Medium gap'}</span></div>
        <div class="gap-fill"><div class="track"><div class="fill" style="width:${Math.min(100, pct * 4)}%;background:${esc(g.hex)}"></div></div><span>Fills <b>${pct}%</b> of the missing color range</span></div>
        <div class="muted small">${near}</div>
      </div>
    </div>
    ${prods ? (prods.length ? `<div class="gap-prods">${prods.map(gapProduct).join('')}</div>` : '<div class="muted small gap-none">No product with a working link was found for this color.</div>')
      : inTop ? '' : '<div class="muted small gap-none">Outside the top 10, so not searched.</div>'}
  </li>`;
}
function gapProduct(p) {
  const check = p.link === 'ok' ? `<span class="gap-ok" title="The app opened this page and it works">✓ Link checked</span>`
    : `<span class="gap-unchk" title="The store blocks automatic checks, so the app couldn’t open it. The search found it.">Link not checked</span>`;
  return `<div class="gap-prod">
    ${p.photo ? `<button class="gap-thumb" data-gapimg="${esc(p.photo)}" title="Click to enlarge"><img src="${esc(p.photo)}" alt=""></button>` : `<span class="gap-thumb none">No photo</span>`}
    <div class="grow">
      <a href="${esc(p.url)}" target="_blank" rel="noopener"><b>${esc(p.title)}</b> ↗</a>
      <div class="small">${esc(p.brand)}${p.color_name ? ` · ${esc(p.color_name)}` : ''}${p.finish ? ` · ${esc(p.finish)}` : ''}</div>
      <div class="small"><b>${p.price_usd != null ? fmt$(p.price_usd) : 'Price not seen'}</b> at ${esc(p.store)} · <span class="muted">${esc({ exact: 'exact color', close: 'close color', approximate: 'nearest color found' }[p.match] || p.match)}</span>${p.unavailable ? ' · <span class="gap-err">shows as unavailable</span>' : ''}</div>
      <div class="small">${check}${p.note ? ` <span class="muted">${esc(p.note)}</span>` : ''}</div>
    </div>
  </div>`;
}

const GAP_TOOL = {
  name: 'report_gap_products', strict: true,
  description: 'Report the products you found for each numbered color. Call this once, at the end, with every item number.',
  input_schema: { type:'object', additionalProperties:false, required:['items'], properties:{
    items:{ type:'array', items:{ type:'object', additionalProperties:false, required:['item', 'products'], properties:{
      item:{ type:'integer' },
      products:{ type:'array', items:{ type:'object', additionalProperties:false,
        required:['title', 'brand', 'store', 'url', 'price_usd', 'color_name', 'finish', 'image_url', 'match', 'note'], properties:{
          title:{ type:'string' }, brand:{ type:'string' }, store:{ type:'string' }, url:{ type:'string' }, price_usd:nullable('number'),
          color_name:{ type:'string' }, finish:{ type:'string' }, image_url:nullable('string'),
          match:{ type:'string', enum:['exact', 'close', 'approximate'] }, note:nullable('string') } } } } } } } },
};
const GAP_SYSTEM = `You help someone fill the gaps in their 3D-printer filament color collection. For each numbered color, find 1 to 3 real, currently sold 1.75 mm filament spools (1 kg preferred) in the given material and finish whose color is as close as possible to the target color.

Where to look: Amazon first (amazon.com product pages). Then the manufacturers' own online stores (for example Bambu Lab, Polymaker, eSUN, Elegoo, SUNLU, Overture, Prusament, Jayo, Kingroon, Sovol, Creality) and other well-known filament shops. Use web search, and web fetch to open product pages and check them.

Rules:
- url must be the page of that exact product (the right color) that you actually saw in this task: a product page, never a search, category or review page. For Amazon use https://www.amazon.com/dp/<ASIN>.
- price_usd: the price for one spool that you saw in this task (split multi-packs and say so in note), or null if you didn't see one. Never guess.
- image_url: the product's main photo if you saw its address (on Amazon an https://m.media-amazon.com/images/I/... address; on a store, its image address), else null.
- Check the color from the product's color name, photos and description; match says how close it is to the target (exact, close or approximate). The material and finish must be right.
- Don't list the same product for two colors. Prefer well-known brands and well-reviewed listings.
When you're done, call report_gap_products once with every item.`;

// Open a product link the way a browser would: 'ok' (the page works), 'broken' (gone / not found) or 'unchecked'
// (the store blocks automatic checks, e.g. Amazon's robot check).
async function gapLink(url) {
  let u; try { u = new URL(url); } catch { return { state: 'broken' }; }
  if (u.protocol !== 'https:') return { state: 'broken' };
  try {
    const html = await api.filamentFetch({ url: u.href, as: 'text' });
    if (/validateCaptcha|Type the characters you see|Robot Check|api-services-support@amazon\.com/i.test(html)) return { state: 'unchecked' };
    if (/<title>[^<]*(page not found|404|not found)[^<]*<\/title>/i.test(html) || /Sorry! We couldn['’]t find that page/i.test(html)) return { state: 'broken' };
    const amazon = /(^|\.)amazon\./i.test(u.hostname);
    return { state: 'ok', html, unavailable: amazon && /id=["']availability["'][\s\S]{0,600}(Currently unavailable|We don['’]t know when or if this item will be back)/i.test(html) };
  } catch (e) { return { state: /HTTP (404|410)\b/.test(String(e.message)) ? 'broken' : 'unchecked' }; }
}
// The product photo: the address Claude saw, else the page's own main picture (Amazon's hi-res image, og:image),
// else a Shopify store's photo for that color. Kept as a small JPEG (800 px) so it can be enlarged.
async function gapPhoto(p, html) {
  const tries = [];
  if (p.image_url) tries.push(p.image_url);
  if (html) {
    const m = /"hiRes"\s*:\s*"(https:[^"]+)"/.exec(html) || /data-old-hires=["'](https:[^"']+)["']/.exec(html) || /id=["']landingImage["'][^>]+src=["'](https:[^"']+)["']/.exec(html)
      || /<meta[^>]+(?:property|name)=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i.exec(html) || /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']og:image["']/i.exec(html);
    if (m) { try { tries.push(new URL(m[1].replace(/&amp;/g, '&'), p.url).href); } catch {} }
  }
  for (const src of tries) { try { return await photoFromUrl(src, 800); } catch {} }
  if (/\/products\//.test(p.url)) { try { const r = await storePhoto(p.url, p.color_name, p.color_name); if (r) return r.photo; } catch {} }
  return null;
}
async function findGapProducts() {
  if (GAP.busy) return;
  const top = gapFind(allFilaments()).gaps.slice(0, GAP_TOP);
  if (!top.length) return;
  GAP.err = '';
  if (!await refreshKey()) { GAP.err = 'Add your Anthropic API key in Settings first (the gear at the top right).'; render(); return; }
  const sig = gapSig(), mat = gapMat(), finTxt = gapFinText();
  GAP.busy = true; GAP.step = `Claude is searching Amazon and filament stores for ${top.length} colors (this takes a few minutes)…`; render();
  try {
    const messages = [{ role:'user', content: `Material: ${mat}. Finish: ${finTxt}.\nFind filament for each of these colors:\n`
      + top.map((g, i) => `${i + 1}. ${g.words} (target ${g.hex})${g.nearest ? `; they already have ${g.nearest.name} (${g.nearest.hex}), so it must look clearly different from that` : ''}`).join('\n') }];
    let resp, cost = 0;
    for (let turn = 0; turn < 6; turn++) {   // long searches pause (pause_turn); send the work back to continue
      resp = await callClaude({
        model: CLAUDE_MODEL, max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
        output_config: { effort: 'medium' }, system: GAP_SYSTEM, messages,
        tools: [{ type:'web_search_20260209', name:'web_search', max_uses: Math.min(30, top.length * 3 + 2) },
                { type:'web_fetch_20260209', name:'web_fetch', max_uses: Math.min(30, top.length * 3) }, GAP_TOOL],
      });
      const u = resp.usage || {};
      cost += ((u.input_tokens || 0) + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0) * 0.1) * CLAUDE_PRICE.in / 1e6
            + (u.output_tokens || 0) * CLAUDE_PRICE.out / 1e6 + (u.server_tool_use?.web_search_requests || 0) * SEARCH_PRICE;
      if (resp.stop_reason !== 'pause_turn') break;
      messages.push({ role:'assistant', content: resp.content });
    }
    if (resp.stop_reason === 'refusal') throw new Error('Claude declined this search.');
    const call = resp.content.find(b => b.type === 'tool_use' && b.name === GAP_TOOL.name);
    if (!call || !Array.isArray(call.input?.items)) throw new Error('Claude didn’t come back with products. Try again.');
    const all = call.input.items.flatMap(it => (it.products || []).map(p => ({ ...p, item: it.item | 0 }))).filter(p => top[p.item - 1] && /^https:\/\//i.test(p.url || ''));
    let done = 0;
    GAP.step = `Checking ${all.length} links and fetching product photos…`; render();
    const queue = all.slice();
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let p; (p = queue.shift());) {
        const l = await gapLink(p.url);
        p.link = l.state; p.unavailable = !!l.unavailable;
        if (l.state !== 'broken') p.photo = await gapPhoto(p, l.html).catch(() => null);
        GAP.step = `Checking links and fetching product photos (${++done} of ${all.length})…`; if (ui.view === 'gaps') render();
      }
    }));
    const rank = p => (p.link === 'ok' ? 0 : 2) + (p.unavailable ? 1 : 0) + ({ exact: 0, close: 0.3, approximate: 0.6 }[p.match] ?? 0.6);
    gapReport = { sig, at: new Date().toISOString(), cost: Math.round(cost * 100) / 100,
      items: top.map((g, i) => ({ hex: g.hex, products: all.filter(p => p.item === i + 1 && p.link !== 'broken').sort((a, b) => rank(a) - rank(b))
        .map(({ item, ...p }) => p) })) };
    const broken = all.filter(p => p.link === 'broken').length;
    try { localStorage.setItem(GAP_KEY, JSON.stringify(gapReport)); }
    catch { try { localStorage.setItem(GAP_KEY, JSON.stringify({ ...gapReport, items: gapReport.items.map(it => ({ ...it, products: it.products.map(p => ({ ...p, photo: null })) })) })); } catch {} }
    toast(`Found ${gapReport.items.reduce((t, it) => t + it.products.length, 0)} products${broken ? ` (${broken} with a broken link left out)` : ''} · cost ${fmt$(cost)}`, 6000);
  } catch (e) { GAP.err = e.message || String(e); }
  finally { GAP.busy = false; GAP.step = ''; if (ui.view === 'gaps') render(); }
}
$('#view-gaps').addEventListener('change', e => {
  if (e.target.id === 'gapMat') { ui.gapMat = e.target.value; persistUI(); render(); }
  else if (e.target.dataset.gapfin) {
    const set = new Set(gapFins()); if (e.target.checked) set.add(e.target.dataset.gapfin); else set.delete(e.target.dataset.gapfin);
    ui.gapFins = FINISHES.filter(x => set.has(x)); persistUI(); render();
  }
});
$('#view-gaps').addEventListener('click', e => {
  const all = e.target.closest('[data-gapall]');
  if (all) { ui.gapFins = all.dataset.gapall === '1' ? FINISHES.slice() : []; persistUI(); render(); return; }
  if (e.target.closest('#gapFind')) { findGapProducts(); return; }
  const th = e.target.closest('[data-gapimg]');
  if (th) { $('#gapBox img').src = th.dataset.gapimg; $('#gapBox').classList.add('open'); }
});
$('#gapBox').addEventListener('click', () => $('#gapBox').classList.remove('open'));
document.addEventListener('keydown', e => { if (e.key === 'Escape') $('#gapBox').classList.remove('open'); });

// ---------- "When did I last add spools?": from an order (screenshot of an order, or the imported order list) or by hand ----------
// Helps spot orders that haven't been added yet. Spools made since 2.39.0 record how (s.how); older ones are told
// apart by the note on their "created" entry.
function spoolHow(s) {
  if (s.how) return s.how;
  if (s.src) return 'order';
  const c = (s.log || []).find(e => e.type === 'created'), n = c && c.note || '';
  if (/^(Imported from order|Added from a screenshot|Added from an Amazon order)$/.test(n)) return 'order';
  if (/^(Added|Added with \+|Added by scanning its tag)$/.test(n)) return 'manual';
  return null;   // carried over from the old version, etc.
}
const addedAt = s => ((s.log || []).find(e => e.type === 'created') || {}).t || '';
function addedSpools(how) {
  return Object.values(state.spools).filter(s => spoolHow(s) === how && addedAt(s)).sort((a, b) => addedAt(b).localeCompare(addedAt(a)) || b.id.localeCompare(a.id));
}
function addedKpi(how) {
  const list = addedSpools(how), last = list[0];
  const label = how === 'order' ? 'Last added from an order' : 'Last spool added by hand';
  if (!last) return `<div class="kpi kpi-btn" data-added="${how}" role="button" tabindex="0" title="${how === 'order' ? 'No spools added from an order yet' : 'No spools added by hand yet'}"><div class="v">—</div><div class="l">${label}</div></div>`;
  const newestOrder = how === 'order' ? list.map(s => s.bought || '').filter(Boolean).sort().pop() : '';
  const sub = how === 'order' ? (newestOrder ? ` · newest order ${esc(fmtDate(newestOrder))}` : '') : ` · #${esc(last.id)}`;
  return `<div class="kpi kpi-btn" data-added="${how}" role="button" tabindex="0" title="Click to see which spools were added">
    <div class="v">${esc(fmtDate(addedAt(last)))}</div><div class="l">${label}${sub}</div></div>`;
}
function openAdded(how) {
  const fil = allFilaments(), byId = Object.fromEntries(fil.map(f => [f.id, f]));
  const list = addedSpools(how);
  const day = s => new Date(addedAt(s)).toLocaleDateString([], { month:'short', day:'numeric', year:'numeric' });
  const groups = [];
  for (const s of list.slice(0, 60)) { const d = day(s); const g = groups[groups.length - 1]; if (g && g.d === d) g.items.push(s); else groups.push({ d, items: [s] }); }
  const howWords = s => { const n = ((s.log || []).find(e => e.type === 'created') || {}).note || ''; return n && n !== 'Added' ? n : (how === 'order' ? 'From an order' : 'Added by hand'); };
  const row = s => { const f = byId[s.fid]; if (!f) return '';
    return `<div class="it">${itemSwatch(f, '')}<span class="grow"><b>${esc(f.color)}</b> <span class="muted">${esc(f.brand)} ${esc(f.type)}${f.finish && f.finish !== 'Basic' ? ' ' + esc(f.finish) : ''} · #${esc(s.id)}</span>
      <br><span class="muted" style="font-size:12.5px">${esc(howWords(s))}${how === 'order' && s.bought ? ` · ordered ${esc(fmtDate(s.bought))}` : ''}${s.price ? ` · ${fmt$(s.price)}` : ''} · added ${esc(new Date(addedAt(s)).toLocaleString([], { month:'short', day:'numeric', hour:'numeric', minute:'2-digit' }))}</span></span></div>`; };
  const title = how === 'order' ? 'Spools added from orders' : 'Spools added by hand';
  const intro = how === 'order'
    ? 'Spools added from a screenshot of an order or receipt, or from the imported order list. Compare the newest order date with your Amazon orders to see what hasn’t been added yet.'
    : 'Spools added with +, Add filament, “Add a spool” or by scanning a spool’s tag.';
  $('#modal').innerHTML = `<button class="x" data-close>×</button><div class="added-box"><h2>${title}</h2><p class="muted">${intro}</p>
    ${groups.length ? groups.map((g, i) => `<h3>${i === 0 ? 'Last added: ' : ''}${esc(g.d)} <small class="muted">· ${g.items.length} spool${g.items.length === 1 ? '' : 's'}</small></h3><div class="list">${g.items.map(row).join('')}</div>`).join('')
      + (list.length > 60 ? `<p class="muted">Showing the newest 60 of ${list.length}.</p>` : '')
      : '<p>None yet.</p>'}</div>`;
  openFid = null;
  $('#overlay').classList.add('open');
}
document.addEventListener('click', e => { const k = e.target.closest('[data-added]'); if (k) openAdded(k.dataset.added); });
document.addEventListener('keydown', e => { const k = e.target.closest && e.target.closest('[data-added]'); if (k && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openAdded(k.dataset.added); } });

// ---------- On order for a week: has it arrived? ----------
// A spool that has been On order for 7 days or more gets asked about: Yes (it's marked Sealed), Not yet (asked again a
// week later: s.askAfter) or Order was cancelled (the spool is removed). Asked when the Filament screen is shown
// (the app shows it at start-up when something is due, see app.js); the dialog stays open until each one is answered.
const ORDER_WAIT_DAYS = 7;
function orderedSince(s) {
  for (let i = (s.log || []).length - 1; i >= 0; i--) { const e = s.log[i]; if (e.type === 'status' && e.to === 'ordered') return String(e.t).slice(0, 10); }
  return s.bought || String(s.log?.[0]?.t || '').slice(0, 10) || today();
}
function ordersDue() {
  const t = dayNum(today());
  return Object.values(state.spools).filter(s => s.status === 'ordered' && t - (dayNum(orderedSince(s)) ?? t) >= ORDER_WAIT_DAYS && !(s.askAfter && s.askAfter > today()));
}
function markArrived(list, note = 'Arrived') { list.forEach(s => { setStatus(s, 'new', note); delete s.askAfter; }); }
let orderCheck = null, orderAskPending = false;
// manual: opened from a "Mark arrived" button: every spool on order, all ticked, closes like any window
function askOrders(manual = false) {
  if (!manual) orderAskPending = false;
  if (manual) { if (orderCheck && !orderCheck.manual) return; orderCheck = null; }
  else if (PHONE || orderCheck || (api && api.tour)) return;   // the tour's sample spools on order aren't asked about
  const due = manual ? Object.values(state.spools).filter(s => s.status === 'ordered') : ordersDue();
  if (!due.length) return manual ? toast('Nothing is on order') : undefined;
  if (!manual && $('#overlay').classList.contains('open')) { orderAskPending = true; return; }   // after the open dialog
  const groups = new Map();
  for (const s of due) {
    const order = s.amz ? s.amz.split('|')[0] : '', since = orderedSince(s), key = `${s.fid}|${order || since}`;
    if (!groups.has(key)) groups.set(key, { key, fid: s.fid, order, since, ids: [], on: true });
    groups.get(key).ids.push(s.id);
  }
  orderCheck = { manual, groups: [...groups.values()].sort((a, b) => a.since.localeCompare(b.since)), armed: false, done: { yes: 0, no: 0, gone: 0 } };
  openFid = null;
  renderOrderCheck();
  $('#overlay').classList.add('open');
}
function renderOrderCheck() {
  const byId = Object.fromEntries(allFilaments().map(f => [f.id, f])), t = dayNum(today());
  const g = orderCheck.groups, picked = g.filter(x => x.on), n = picked.reduce((a, x) => a + x.ids.length, 0);
  const man = orderCheck.manual, allOn = g.every(x => x.on);
  $('#modal').innerHTML = `${man ? '<button class="x" data-close aria-label="Close">×</button>' : ''}<div class="${man ? '' : 'mustconfirm '}ordbox">
    <h2>📦 ${man ? 'Filament on order' : 'Has this filament arrived?'}</h2>
    <p class="muted" style="margin:0 0 8px">${man ? `Tick the ones that arrived and click <b>Mark arrived</b>: they become Sealed (in stock). All ${g.length === 1 ? 'is' : 'are'} ticked.` : `${g.length === 1 ? 'This has' : 'These have'} been on order for over a week. Tick the ones your answer is for; you’re asked about the rest next.`}</p>
    ${g.length > 1 ? `<label style="font-size:13.5px;cursor:pointer;display:inline-flex;gap:6px;align-items:center;margin-bottom:6px"><input type="checkbox" data-ocall ${allOn ? 'checked' : ''}> Tick all</label>` : ''}
    <div class="list">${g.map(x => { const f = byId[x.fid]; if (!f) return ''; const days = t - (dayNum(x.since) ?? t);
      return `<label class="it" style="cursor:pointer"><input type="checkbox" data-ocpick="${esc(x.key)}" ${x.on ? 'checked' : ''}>${itemSwatch(f, '')}<span class="grow"><b>${esc(f.color)}</b> <span class="muted">${esc(f.brand)} ${esc(f.line || f.type)} · ${x.ids.length} spool${x.ids.length === 1 ? '' : 's'}</span>
        <br><span class="muted" style="font-size:12.5px">Ordered ${esc(fmtDate(x.since))} (${days} days ago)${x.order ? ` · Amazon order ${esc(x.order)}` : ''}</span></span></label>`; }).join('')}</div>
    <div class="actions" style="flex-wrap:wrap;margin-top:12px">
      <button class="btn primary" data-ocyes ${n ? '' : 'disabled'} title="Marks ${n === 1 ? 'it' : 'them'} Sealed (in stock)">${man ? `📦 Mark ${n} spool${n === 1 ? '' : 's'} arrived` : 'Yes, it arrived'}</button>
      ${man ? '<button class="btn" data-close>Close</button>' : `<button class="btn" data-ocno ${n ? '' : 'disabled'} title="Asks again in a week">Not yet</button>`}
      <span style="flex:1"></span>
      <button class="btn danger" data-occancel ${n ? '' : 'disabled'}>${orderCheck.armed ? `Click again to remove ${n} spool${n === 1 ? '' : 's'} on order` : 'Order was cancelled'}</button>
    </div></div>`;
}
function answerOrders(how) {
  const picked = orderCheck.groups.filter(x => x.on), spools = picked.flatMap(x => x.ids).map(id => state.spools[id]).filter(Boolean);
  if (!spools.length) return;
  if (how === 'yes') { markArrived(spools, 'Arrived (answered the order check)'); orderCheck.done.yes += spools.length; }
  else if (how === 'no') {
    const next = new Date(Date.now() + ORDER_WAIT_DAYS * 864e5).toISOString().slice(0, 10);   // same calendar as today()
    spools.forEach(s => { s.askAfter = next; logEv(s, 'ordercheck', { note: 'Not delivered yet: ask again ' + fmtDate(next) }); });
    orderCheck.done.no += spools.length;
  } else {
    const gone = (state.amzCancelled ||= []);
    spools.forEach(s => { if (s.amz && !gone.includes(s.amz)) gone.push(s.amz); if (s.src) state.deletedSrc.push(s.src); delete state.spools[s.id]; });
    if (gone.length > 500) gone.splice(0, gone.length - 500);
    orderCheck.done.gone += spools.length;
  }
  persist(); render();
  orderCheck.groups = orderCheck.groups.filter(x => !x.on);
  if (!orderCheck.manual) orderCheck.groups.forEach(x => { x.on = true; });   // the rest are asked about next
  orderCheck.armed = false;
  if (orderCheck.groups.length) return renderOrderCheck();
  const d = orderCheck.done; orderCheck = null;
  closeModal();
  toast([d.yes && `${d.yes} marked as sealed`, d.no && `${d.no} asked about again in a week`, d.gone && `${d.gone} cancelled spool${d.gone === 1 ? '' : 's'} removed`].filter(Boolean).join(' · '), 5000);
}
$('#overlay').addEventListener('click', e => {
  if (!orderCheck) return;
  const t = e.target;
  if (t.closest('[data-ocyes]')) return answerOrders('yes');
  if (t.closest('[data-ocno]')) return answerOrders('no');
  if (t.closest('[data-occancel]')) { if (!orderCheck.armed) { orderCheck.armed = true; return renderOrderCheck(); } return answerOrders('gone'); }
});
$('#overlay').addEventListener('change', e => {
  if (orderCheck && e.target.matches('[data-ocall]')) { orderCheck.groups.forEach(x => { x.on = e.target.checked; }); orderCheck.armed = false; return renderOrderCheck(); }
  const k = e.target.dataset?.ocpick;
  if (!orderCheck || k == null) return;
  const g = orderCheck.groups.find(x => x.key === k); if (g) g.on = e.target.checked;
  orderCheck.armed = false; renderOrderCheck();
});
// asked when this screen is showing: by itself when it opens showing, and by the app each time Filament is opened
const screenShown = () => { try { return window.parent === window || window.parent.document.body.classList.contains('filament-open'); } catch { return true; } };
window.__askOrders = () => askOrders();
document.addEventListener('click', e => { if (e.target.closest('[data-ordall]')) askOrders(true); });
if (!PHONE) {
  setTimeout(() => { if (screenShown()) askOrders(); }, 800);
  setInterval(() => { if (screenShown() && !document.hidden) askOrders(); }, 6 * 3600e3);
}

// ======================================================================
// Batch NFC card writer (2.83): one NFC card (NTAG215/216) for each filament in stock, written and then checked by
// reading it back, one after the other with no clicks: hold a blank card on the reader (written), lift it, tap it again
// (checked), and the next filament comes up. Rack order: type, then rainbow color (the shelf label order). A card is
// linked to its filament (state.fil[fid].cards, cardbatch.js): scanning it later opens that filament.
// ======================================================================
const CB = window.CardBatch;
let cb = null;   // the open batch: { items, i, phase, msg, started, tries, cards, paused, token, fmap, already }
const CB_ICON_CHECK = '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11"/><path d="M6.5 12.5l3.6 3.6 7.4-8"/></svg>';
const cbItem = () => (cb ? cb.items[cb.i] : null);
const cbFil = (it) => cb.fmap[it.fid];
const cbName = (f) => `${f.brand} ${f.line}${f.line.includes(f.type) ? '' : ' ' + f.type} · ${f.color}`;
// can this filament be written? → null, or why not (it's skipped and listed)
function cbProblem(f) {
  if (f.type === 'Other') return 'No material type: set it with Edit filament';
  const tf = tagFilament(f);
  if (!tf.nozzleMin) return 'No nozzle temperature: add it on the filament’s card';
  if (!/^#?[0-9a-f]{6}$/i.test(String(tf.hex || ''))) return 'No swatch color';
  return null;
}
function openCardBatch() {
  if (PHONE) return;
  if (nfc.tour) return toast('Writing NFC cards is off in the guided tour.', 4000);
  const fils = allFilaments();
  const fmap = Object.fromEntries(fils.map(f => [f.id, f]));
  const plan = CB.plan(fils, state.fil, LB.groupByType);
  const items = plan.map(p => {
    const why = cbProblem(fmap[p.fid]);
    return { fid: p.fid, type: p.type, state: why ? 'skip' : p.resume ? 'written' : 'todo', uid: p.resume || null, why, fails: 0 };
  });
  cb = { items, i: -1, phase: 'ready', msg: '', started: 0, tries: 0, cards: 0, paused: false, token: 0, fmap, first: true,
    already: CB.carded(fils, state.fil) };
  let box = $('#cardBatch');
  if (!box) { box = document.createElement('div'); box.id = 'cardBatch'; box.className = 'cbwrap'; document.body.appendChild(box); }
  box.classList.add('open');
  cbRenderAll();
  if (!nfc.enabled || nfc.state !== 'watching') { cb.phase = 'noreader'; cbStage(); return; }
  cbNext(true);
  cb.tick = setInterval(() => { if (cb && !document.hidden) cbKpis(); }, 1000);
}
function closeCardBatch() {
  if (!cb) return;
  cb.token++;
  api.nfcWriteCancel?.();
  clearInterval(cb.tick); clearTimeout(cb.later);
  cb = null;
  $('#cardBatch')?.classList.remove('open');
  render();
}
// the next filament to do (from the current one on), or the end
function cbNext(fromStart) {
  clearTimeout(cb.later);
  const n = cb.items.length;
  const start = fromStart ? 0 : cb.i + 1;
  let k = -1;
  for (let j = 0; j < n; j++) { const x = (start + j) % n; if (cb.items[x].state === 'todo' || cb.items[x].state === 'written') { k = x; break; } }
  const prev = cb.i;
  if (k < 0) { cb.i = -1; cb.phase = 'finished'; api.nfcWriteCancel?.(); if (prev >= 0) cbRow(prev); cbStage(); cbKpis(); return; }
  cb.i = k;
  if (prev >= 0 && prev !== k) cbRow(prev);
  cbGo();
}
// start (or restart) the current filament's step: write, or check a card already written
function cbGo() {
  const it = cbItem(); if (!it || cb.paused) return;
  if (!cb.started) cb.started = Date.now();
  it.t0 ||= Date.now();
  cb.msg = '';
  if (it.state === 'written') { cb.phase = 'verify'; api.nfcWriteCancel?.(); }
  else cbArm();
  cbRow(cb.i); cbStage(); cbKpis(); cbButtons();
  $('#cardBatch')?.querySelector(`[data-cbi="${cb.i}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
}
// wait for a card and write it (overwriteUid: this card may be written over: a failed write or check of this filament)
async function cbArm(overwriteUid = null) {
  const it = cbItem(), f = cbFil(it), token = ++cb.token;
  cb.phase = 'arm';
  const first = cb.first || !!overwriteUid; cb.first = false;
  let r;
  try { r = await api.nfcWrite({ filament: tagFilament(f), fid: f.id, batch: true, first, overwriteUid }); }
  catch (e) { r = { status: 'error', message: ipcMessage(e) }; }
  if (!cb || token !== cb.token || cbItem() !== it) return;   // closed, paused, skipped meanwhile
  r = r || { status: 'error' };
  if (r.status === 'written') {
    const id = r.spoolId || `uid:${r.uid}`;
    CB.linkCard(state.fil, state.spools, f.id, id, nowISO());
    persist();
    Object.assign(it, { state: 'written', uid: id });
    cb.cards++;
    cb.phase = 'written'; cb.msg = '';
    cbRow(cb.i); cbStage(); cbKpis();
    cb.later = setTimeout(() => { if (cb && cbItem() === it && cb.phase === 'written') { cb.phase = 'verify'; cbStage(); cbRow(cb.i); } }, 1100);
    return;
  }
  if (r.status === 'timeout') return cbArm(overwriteUid);   // still waiting: keep going
  if (r.status === 'cancelled') return;
  if (r.status === 'confirm') {
    const own = CB.filamentForTag(state.fil, `uid:${r.uid}`), of = own && cb.fmap[own.fid];
    cb.msg = of ? `That card is already ${of.color} (${of.brand} ${of.type}). Put it aside and use a blank card.` : `That card already has data on it (${r.existing || 'something'}). Use a blank card.`;
  } else if (r.status === 'too-small') cb.msg = 'That card is too small for the filament’s details (an NTAG213?). Use an NTAG215 or NTAG216 card.';
  else if (r.uid) {
    // a write that failed half way: the same card may be written over (it holds a broken record now)
    it.fails++; cb.tries++;
    if (it.fails < 3) { cb.msg = `Writing didn’t finish (${r.message || 'the card moved'}). Hold the card flat and still on the reader.`; cbStage(); cbKpis(); return cbArm(r.uid); }
    cb.msg = `This card keeps failing (${r.message || 'error'}). Put it aside and use another blank card.`;
    it.fails = 0;
  } else {
    // the filament itself can't be written (e.g. a material other readers don't know): skip it and say why
    Object.assign(it, { state: 'skip', why: r.message || 'Couldn’t be written' });
    cbRow(cb.i);
    toast(`Skipped ${f.color}: ${it.why}`, 5000);
    return cbNext();
  }
  cbStage();
  cbArm();
}
function cbWriteProgress(p) {
  if (!cb || !p || cb.phase !== 'arm') return;
  if (p.status === 'writing') { cb.phase = 'writing'; cb.msg = ''; cbRow(cb.i); cbStage(); }
  else if (p.status === 'not-writable') { cb.msg = p.message || 'That tag can’t be written.'; cbStage(); }
}
// a card was tapped while the batch is open (only checks reach here: while waiting to write, the reader writes)
function cbScan(scan) {
  const it = cbItem();
  if (!it || cb.phase !== 'verify') {
    if (cb.phase === 'written') return;   // the card still on the reader right after writing
    return;
  }
  const f = cbFil(it);
  const v = CB.verifyScan(scan, { id: it.uid, fid: f.id, tag: tagFilament(f) }, CB.filamentForTag(state.fil, scan && scan.spoolId));
  if (v.ok) {
    CB.markVerified(state.fil, f.id, it.uid, nowISO());
    persist();
    Object.assign(it, { state: 'done', ms: Date.now() - (it.t0 || Date.now()) });
    cb.phase = 'success'; cb.msg = '';
    cbRow(cb.i); cbStage(); cbKpis();
    cb.later = setTimeout(() => { if (cb && cb.phase === 'success' && cbItem() === it) cbNext(); }, 1600);
    return;
  }
  if (v.other) { cb.msg = v.why; return cbStage(); }
  // it reads back wrong: write this card again
  cb.tries++;
  cb.msg = `${v.why} Writing it again: keep it on the reader.`;
  cbArm(it.uid);
  cbRow(cb.i); cbStage(); cbKpis();
}
function cbSkip() {
  const it = cbItem(); if (!it) return;
  cb.token++; api.nfcWriteCancel?.();
  Object.assign(it, { state: 'skip', why: 'Skipped' });
  cbRow(cb.i);
  cbNext();
}
function cbPause(on) {
  if (!cb) return;
  cb.paused = on;
  if (on) { cb.token++; api.nfcWriteCancel?.(); clearTimeout(cb.later); cbStage(); }
  else if (cb.phase === 'finished') cbStage();
  else cbGo();
  cbButtons();
}
function cbJump(i) {
  const it = cb.items[i]; if (!it || i === cb.i) return;
  if (it.state === 'skip') Object.assign(it, { state: it.uid ? 'written' : 'todo', why: null });
  if (it.state === 'done') return;
  cb.token++; api.nfcWriteCancel?.();
  const prev = cb.i; cb.i = i; if (prev >= 0) cbRow(prev);
  if (cb.phase === 'finished') cb.phase = 'arm';
  cb.paused = false; cbButtons();
  cbGo();
}

// ---- drawing ------------------------------------------------------------------------------------------------------
// a row's own progress: 0 waiting · 12 hold a card · 55 writing · 60 written · 80 checking · 100 checked
function cbRowPct(it, cur) {
  if (it.state === 'done') return 100;
  if (it.state === 'skip') return 0;
  if (!cur) return it.state === 'written' ? 60 : 0;
  return { arm: 12, writing: 50, written: 60, verify: 78, success: 100 }[cb.phase] ?? (it.state === 'written' ? 60 : 0);
}
function cbRowHtml(it, i) {
  const f = cbFil(it), cur = i === cb.i && cb.phase !== 'finished';
  const w = it.state === 'written' || it.state === 'done', v = it.state === 'done';
  const pct = cbRowPct(it, cur);
  const busy = cur && (cb.phase === 'writing' || cb.phase === 'verify');
  return `<div class="cbrow st-${it.state}${cur ? ' cur' : ''}" data-cbi="${i}" title="${esc(it.why || (it.state === 'done' ? 'Written and checked' : 'Click to do this one now'))}">
    <span class="cbthumb">${f.img ? `<img loading="lazy" src="${esc(f.img)}" alt="">` : ''}${itemSwatch(f, 'cbsw')}</span>
    <span class="cbname"><b>${esc(f.color)}</b><span class="muted">${esc(f.brand)} ${esc(f.line)}${it.state === 'skip' ? ` · <span class="cbwhy">${esc(it.why || 'Skipped')}</span>` : ''}</span>
      <span class="cbbar${busy ? ' busy' : ''}"><i style="width:${pct}%"></i></span></span>
    <span class="cbchk${w ? ' on' : ''}${cur && cb.phase === 'writing' ? ' spin' : ''}" title="Written">${CB_ICON_CHECK}</span>
    <span class="cbchk${v ? ' on' : ''}${cur && cb.phase === 'verify' ? ' spin' : ''}" title="Read back and checked">${CB_ICON_CHECK}</span>
  </div>`;
}
function cbRow(i) {
  const el = $('#cardBatch')?.querySelector(`[data-cbi="${i}"]`); if (!el || !cb.items[i]) return;
  const tmp = document.createElement('div'); tmp.innerHTML = cbRowHtml(cb.items[i], i);
  el.replaceWith(tmp.firstElementChild);
}
function cbRenderAll() {
  const groups = [];
  cb.items.forEach((it, i) => { const g = groups[groups.length - 1]; if (g && g.type === it.type) g.idx.push(i); else groups.push({ type: it.type, idx: [i] }); });
  $('#cardBatch').innerHTML = `<div class="cbpanel" role="dialog" aria-label="Write NFC cards" data-no-gloss>
    <div class="cbhead"><h2>📶 Write NFC cards <span class="muted">· one for each filament, in rack order</span></h2><span class="spacer"></span>
      <span id="cbBtns"></span><button class="btn icon" data-cb-close title="Close (your progress is kept: open it again to carry on)">×</button></div>
    <div class="cbkpis" id="cbKpis"></div>
    <div class="cbtotal"><div class="cbtbar"><i class="w" id="cbBarW"></i><i class="v" id="cbBarV"></i></div><span id="cbBarTxt"></span></div>
    <div class="cbbody">
      <div class="cbstage" id="cbStage"></div>
      <div class="cblist" id="cbList">${cb.items.length ? groups.map(g => `<div class="cbgroup"><h4>${esc(g.type)} <span class="muted">${g.idx.length}</span></h4>${g.idx.map(i => cbRowHtml(cb.items[i], i)).join('')}</div>`).join('')
        : '<div class="empty">Every filament in stock already has a checked NFC card.</div>'}</div>
    </div></div>`;
  cbButtons(); cbStage(); cbKpis();
}
function cbButtons() {
  const b = $('#cbBtns'); if (!b || !cb) return;
  const live = cb.phase !== 'finished' && cb.phase !== 'noreader' && cb.i >= 0;
  b.innerHTML = live ? `${cb.paused ? '<button class="btn primary" data-cb-pause="0">▶ Resume</button>' : '<button class="btn" data-cb-pause="1">⏸ Pause</button>'}<button class="btn" data-cb-skip title="Skip this filament (no card for it now)">Skip this one</button>` : '';
}
function cbKpis() {
  if (!cb) return;
  const s = CB.stats(cb.items, { started: cb.started, now: Date.now(), tries: cb.tries, cards: cb.cards });
  const k = (v, l, cls = '', tip = '') => `<div class="cbk ${cls}" title="${esc(tip)}"><b>${v}</b><span>${l}</span></div>`;
  $('#cbKpis').innerHTML = [
    k(`${s.verified}<small>/${s.total - s.skipped}</small>`, 'Verified', 'good', 'Written, read back and checked'),
    k(s.written, 'Written', '', 'Cards written in this batch (checked or waiting for their check)'),
    k(s.todo, 'To go'),
    k(`${s.pct}%`, 'Done', 'accent'),
    k(s.perCardMs ? CB.dur(s.perCardMs) : '—', 'Per card', '', 'Typical time per filament (write + check), from the last 10'),
    k(s.etaMs ? CB.dur(s.etaMs) : '—', 'Time left', '', 'At the time per card so far'),
    k(s.elapsedMs >= 1000 ? CB.dur(s.elapsedMs) : '—', 'Elapsed'),
    k(s.perHour || '—', 'Per hour'),
    k(`${s.firstTry}%`, 'First try', s.tries ? 'warn' : '', `${s.tries} card${s.tries === 1 ? '' : 's'} had to be written or checked again`),
    k(s.cards, 'Cards used', '', 'Blank cards written this session'),
    ...(s.skipped ? [k(s.skipped, 'Skipped', 'warn', 'Not written (see the reason on each one): fix it and open this again, or click one to do it now')] : []),
    ...(cb.already ? [k(cb.already, 'Had cards', '', 'Filaments in stock that already had a checked card before this batch')] : []),
  ].join('');
  const den = Math.max(1, s.total - s.skipped);
  $('#cbBarW').style.width = `${100 * s.written / den}%`;
  $('#cbBarV').style.width = `${100 * s.verified / den}%`;
  $('#cbBarTxt').textContent = `${s.verified} of ${s.total - s.skipped} filaments done${s.etaMs ? ` · about ${CB.dur(s.etaMs)} to go` : ''}`;
}
// the big panel: the filament being written, a picture of the reader and the one thing to do now
function cbStage() {
  const box = $('#cbStage'); if (!box || !cb) return;
  if (cb.phase === 'noreader') {
    box.innerHTML = `<div class="cbmsg"><div class="cbbig">📶</div><h3>The NFC reader isn’t ready</h3>
      <p>${esc(!nfc.enabled ? 'Turn on spool tags in Settings, and pick your reader (the Arduino or a USB NFC reader).' : nfc.error || NFC_TEXT[nfc.state] || 'Waiting for the reader.')}</p>
      <button class="btn primary" data-cb-settings>Reader settings…</button> <button class="btn" data-cb-retry>Try again</button></div>`;
    return;
  }
  if (cb.phase === 'finished') {
    const s = CB.stats(cb.items, { started: cb.started, now: Date.now(), tries: cb.tries });
    const skipped = cb.items.filter(x => x.state === 'skip');
    box.innerHTML = `<div class="cbmsg cbdone"><div class="cbconfetti">${Array.from({ length: 28 }, (_, i) => `<i style="--x:${(i * 37) % 100}%;--d:${(i % 7) * 0.12}s;--c:${['#e53e3e','#dd6b20','#d69e2e','#38a169','#3182ce','#805ad5','#d53f8c'][i % 7]}"></i>`).join('')}</div>
      <div class="cbburst">${CB_ICON_CHECK}</div>
      <h3>${s.verified ? 'All done!' : 'Nothing left to write'}</h3>
      <p>${s.verified} card${s.verified === 1 ? '' : 's'} written and checked${s.elapsedMs >= 1000 ? ` in ${CB.dur(s.elapsedMs)}` : ''}.${cb.already ? ` ${cb.already} filament${cb.already === 1 ? '' : 's'} already had one.` : ''}</p>
      ${skipped.length ? `<p class="muted">${skipped.length} skipped: ${skipped.slice(0, 6).map(x => esc(cbFil(x).color)).join(', ')}${skipped.length > 6 ? '…' : ''}. Click one in the list to write it now.</p>` : ''}
      <p class="muted">Scanning a card on the reader, or with your phone, opens its filament.</p>
      <button class="btn primary" data-cb-close>Close</button></div>`;
    cbButtons();
    return;
  }
  const it = cbItem(); if (!it) return;
  const f = cbFil(it), tf = tagFilament(f);
  const deg = (a, b) => (a ? `${a}${b && b !== a ? '–' + b : ''} °C` : '');
  const idx = cb.items.filter(x => x.state !== 'skip').indexOf(it) + 1, of = cb.items.filter(x => x.state !== 'skip').length;
  const ph = cb.paused ? 'paused' : cb.phase;
  const STEP = {
    arm: ['Hold a blank card on the reader', 'It’s written as soon as it touches the reader.'],
    writing: ['Writing…', 'Keep the card still on the reader.'],
    written: ['Written ✓', 'Now let’s check it.'],
    verify: ['Lift the card off, then tap it again', 'Reading it back to check it opens this filament.'],
    success: ['Verified ✓', 'Next filament coming up…'],
    paused: ['Paused', 'Click Resume to carry on.'],
  }[ph] || ['', ''];
  const nxt = cb.items.slice(cb.i + 1).find(x => x.state === 'todo' || x.state === 'written');
  box.innerHTML = `<div class="cbfil">
      <div class="cbphoto">${f.img ? `<img src="${esc(f.img)}" alt="">` : itemSwatch(f, 'big-swatch')}<span class="cbsw2">${itemSwatch(f, '')}</span></div>
      <div class="cbinfo"><div class="muted">Card ${idx} of ${of} · ${esc(f.type)}</div>
        <h3>${esc(f.color)}</h3><div class="cbsub">${esc(cbName(f))}</div>
        <div class="cbfacts">${[f.finish, fmtKg(f.grams), tf.nozzleMin ? `nozzle ${deg(tf.nozzleMin, tf.nozzleMax)}` : '', tf.bedMin ? `bed ${deg(tf.bedMin, tf.bedMax)}` : '', f.qty ? `${f.qty} spool${f.qty === 1 ? '' : 's'}` : ''].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('')}</div>
        <div class="cbsteps"><span class="${it.state === 'written' || it.state === 'done' ? 'on' : ph === 'arm' || ph === 'writing' ? 'now' : ''}">${CB_ICON_CHECK} Write</span><span class="${it.state === 'done' ? 'on' : ph === 'verify' ? 'now' : ''}">${CB_ICON_CHECK} Read back</span></div>
      </div></div>
    <div class="cbanim ph-${ph}">
      <div class="cbreader"><span class="cbwaves"><i></i><i></i><i></i></span><span class="cbcard"><span class="cbcardsw" style="background:${swatchBg(f.hex)}"></span><span class="cbchip"></span></span><span class="cbpad">NFC</span>
        ${ph === 'success' ? `<span class="cbok">${CB_ICON_CHECK}</span>` : ''}</div>
      <div class="cbstep"><h3>${STEP[0]}</h3><p class="muted">${STEP[1]}</p>${cb.msg ? `<div class="cbwarn">${esc(cb.msg)}</div>` : ''}</div>
    </div>
    ${nxt && nxt !== it ? `<div class="cbnext muted">Next: ${itemSwatch(cbFil(nxt), '')} ${esc(cbFil(nxt).color)} <span>(${esc(cbFil(nxt).brand)} ${esc(cbFil(nxt).type)})</span></div>` : ''}`;
}
document.addEventListener('click', e => {
  if (!cb || !e.target.closest('#cardBatch')) return;
  const t = e.target;
  if (t.closest('[data-cb-close]')) return closeCardBatch();
  if (t.closest('[data-cb-skip]')) return cbSkip();
  const p = t.closest('[data-cb-pause]'); if (p) return cbPause(p.dataset.cbPause === '1');
  if (t.closest('[data-cb-settings]')) return window.parent.__openNfcSettings?.();
  if (t.closest('[data-cb-retry]')) { closeCardBatch(); return openCardBatch(); }
  const r = t.closest('[data-cbi]'); if (r) return cbJump(+r.dataset.cbi);
});
document.addEventListener('keydown', e => { if (cb && e.key === 'Escape') { e.stopPropagation(); closeCardBatch(); } }, true);
if (PHONE) $('#cardsBtn')?.remove();
else $('#cardsBtn')?.addEventListener('click', () => openCardBatch());

// ======================================================================
// 📄 Library PDF (2.84): the library as a printed catalog (catalogpdf.js), with a live preview, ten themes or one
// made from the person's logo, and a copy in Google Drive the app keeps up to date (src/gdrive.js)
// ======================================================================
const CP = window.CatalogPDF;
// every filament as the PDF shows it: saved with each change (filament\library.json), so the app can make the PDF
// (and update the Drive copy) when this screen isn't open
function catalogLibrary() {
  const items = allFilaments().filter(f => f.spools.length || f.custom).map(f => {
    const typ = TYPICAL[f.type] || {}, sp = f.spec || {}, fx = f.fx || {}, ps = priceStats(f);
    const img = f.custom ? (/^data:image\//.test(f.img || '') ? 'c' : null) : (f.img ? 'f:' + decodeURIComponent(String(f.img).split('/').pop()) : null);
    return { id: f.id, brand: f.brand, type: f.type, line: f.line, finish: f.finish, color: f.color, fams: f.fams, hex: f.hex,
      sw: swatchStyle({ ...f, swatch: f.swatch ? 'SWATCH' : '' }), grams: +f.grams || 0, qty: f.qty, ordered: f.ordered, remG: Math.round(f.remG || 0),
      price: ps.last ? ps.last.p : null, nozzle: fx.nozzle || sp.n || typ.nozzle || TAG_NOZZLE[f.type] || '', bed: fx.bed || sp.b || typ.bed || '',
      dry: fx.dry || sp.d || typ.dry || '', speed: sp.spd || '', notes: String(fx.notes || f.note || '').slice(0, 160), img };
  });
  return { updated: nowISO(), items };
}
let pdf = null;   // the open Export window: { s (settings), drive (status), busy, msg, logoBusy, offs: [] }
const pdfCtx = () => {
  const photos = {}, swatches = {};
  for (const c of state.custom) if (/^data:image\//.test(c.img || '')) photos[c.id] = c.img;
  for (const [id, fx] of Object.entries(state.fil)) if (fx && /^data:image\//.test(fx.swatch || '')) swatches[id] = fx.swatch;
  return { photos, swatches, imagesBase: BOOT.imagesBase || 'app://filament/images/' };
};
async function openLibraryPdf() {
  if (PHONE || !api.catalogSettings) return;
  let s = CP.defaults();
  try { s = await api.catalogSettings(); } catch {}
  let drive = null;
  try { drive = await api.gdriveStatus(); } catch {}
  pdf = { s, drive, busy: false, msg: '', logoBusy: false, offs: [], clientForm: !(drive && drive.clientId) };
  if (api.onGdriveStatus) pdf.offs.push(api.onGdriveStatus(st => { if (!pdf) return; pdf.drive = st; pdfDrive(); }));
  let box = $('#pdfWin');
  if (!box) { box = document.createElement('div'); box.id = 'pdfWin'; box.className = 'pdfwrap'; document.body.appendChild(box); }
  box.innerHTML = `<div class="pdfpanel" data-no-gloss role="dialog" aria-label="Export library PDF">
    <div class="pdfhead"><b>📄 Export library PDF</b><span class="muted" id="pdfCount"></span><span style="flex:1"></span>
      <button class="btn primary" data-pdf-export>⬇ Export PDF</button><button class="btn" data-pdf-close aria-label="Close">✕</button></div>
    <div class="pdfbody"><div class="pdfopts" id="pdfOpts"></div><div class="pdfprev"><div class="pdfprevhead"><span id="pdfPages"></span><span class="muted">Preview of the first pages</span></div><div class="pdfpages" id="pdfPrev"></div></div></div>
    <div class="pdfmsg" id="pdfMsg"></div></div>`;
  pdfOpts(); pdfPreview(); pdfDrive();
  // keep the Drive countdown fresh
  const tick = setInterval(() => { if (!pdf) return clearInterval(tick); if (pdf.drive && pdf.drive.dueAt) pdfDrive(); }, 30000);
  pdf.offs.push(() => clearInterval(tick));
}
function closeLibraryPdf() {
  if (!pdf) return;
  if (pdfSaveTimer) { clearTimeout(pdfSaveTimer); pdfSaveTimer = null; api.catalogSettings(pdf.s).catch(() => {}); }   // the last change still gets saved
  pdf.offs.forEach(f => { try { f(); } catch {} }); pdf = null; $('#pdfWin')?.remove(); }
let pdfSaveTimer = null;
function pdfChanged(redrawOpts = false) {
  if (redrawOpts) pdfOpts();
  clearTimeout(pdfSaveTimer);
  pdfSaveTimer = setTimeout(() => { pdfSaveTimer = null; if (!pdf) return; pdfPreview(); api.catalogSettings(pdf.s).catch(() => {}); }, 180);
}
function themeTile(t, on) {
  const n = CP.normalizeTheme(t), cv = n.cover.colors;
  const bg = n.cover.style === 'gradient' ? `linear-gradient(160deg,${cv.join(',')})` : n.cover.style === 'split' ? `linear-gradient(180deg,${cv[0]} 0 62%,${cv[1] || cv[0]} 62%)` : n.cover.style === 'diagonal' ? `linear-gradient(135deg,${cv[0]} 0 58%,${cv[1] || cv[0]} 58%)` : n.cover.style === 'radial' ? `radial-gradient(circle at 30% 20%,${cv[0]},${cv[1] || cv[0]} 80%)` : cv[0];
  return `<button type="button" class="pdftheme ${on ? 'on' : ''}" data-pdf-theme="${esc(t.id)}" title="${esc(t.blurb || '')}">
    <span class="pdfthumb" style="background:${bg};color:${n.cover.ink};font-family:${CP.FONTS[n.headFont].replace(/"/g, "'")}"><i style="background:${n.paper}"><u style="background:${n.primary}"></u><u style="background:${n.accent}"></u><u style="background:${n.card};border:1px solid ${n.line}"></u></i><em>Aa</em></span>
    <span class="pdftname">${esc(t.name)}</span></button>`;
}
function pdfOpts() {
  const s = pdf.s, box = $('#pdfOpts'); if (!box) return;
  const chk = (grp, [k, l]) => `<label class="pdfchk"><input type="checkbox" data-pdf-chk="${grp}.${k}" ${s[grp][k] ? 'checked' : ''}> ${esc(l)}</label>`;
  const seg = (key, list) => `<div class="pdfseg">${list.map(([k, l, tip]) => `<button type="button" class="${s[key] === k ? 'on' : ''}" data-pdf-set="${key}" data-v="${k}" ${tip ? `title="${esc(tip)}"` : ''}>${esc(l)}</button>`).join('')}</div>`;
  const sel = (key, list) => `<select data-pdf-sel="${key}">${list.map(([k, l]) => `<option value="${k}" ${s[key] === k ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  const logoT = s.logoTheme ? { ...s.logoTheme, id: 'logo' } : null;
  box.innerHTML = `
    <section><h4>Cover</h4>
      <label class="pdflbl">Title<input type="text" data-pdf-text="title" value="${esc(s.title)}" maxlength="80"></label>
      <label class="pdflbl">Subtitle <span class="muted">(your shop or name)</span><input type="text" data-pdf-text="subtitle" value="${esc(s.subtitle)}" maxlength="120" placeholder="e.g. Maker Studio · Filament on hand"></label>
      <div class="pdflogo">${s.logo ? `<img src="${esc(s.logo)}" alt="Your logo">` : '<span class="muted">No logo</span>'}
        <div><button class="btn" data-pdf-logo>${s.logo ? 'Change logo…' : '🖼 Add your logo…'}</button>${s.logo ? ' <button class="btn" data-pdf-nologo>Remove</button>' : ''}</div></div>
      ${s.logo ? `<button class="btn ${s.themeId === 'logo' ? '' : 'primary'} pdfmatch" data-pdf-match ${pdf.logoBusy ? 'disabled' : ''}>${pdf.logoBusy ? '<span class="pdfspin"></span> Designing a theme from your logo…' : hasKey ? '✨ Match the theme to my logo (AI)' : '🎨 Match the colors to my logo'}</button>
        <div class="muted small">${hasKey ? 'Claude looks at your logo and designs the colors, fonts and style to match (a few cents).' : 'Picks the colors from your logo. Add an Anthropic API key in Settings and Claude designs the whole look (fonts and style too).'}</div>` : ''}
    </section>
    <section><h4>Theme</h4>
      ${logoT ? `<div class="pdftgrp">From your logo</div><div class="pdfthemes">${themeTile(logoT, s.themeId === 'logo')}</div>${s.logoTheme.blurb ? `<div class="muted small">${esc(s.logoTheme.blurb)}</div>` : ''}` : ''}
      <div class="pdftgrp">Professional</div><div class="pdfthemes">${CP.THEMES.filter(t => t.kind === 'pro').map(t => themeTile(t, s.themeId === t.id)).join('')}</div>
      <div class="pdftgrp">Fun</div><div class="pdfthemes">${CP.THEMES.filter(t => t.kind === 'fun').map(t => themeTile(t, s.themeId === t.id)).join('')}</div>
    </section>
    <section><h4>Layout</h4>${seg('layout', CP.LAYOUTS)}
      <div class="pdfrow"><label class="pdflbl">Paper ${sel('paper', [['letter', 'Letter (8.5 × 11 in)'], ['a4', 'A4']])}</label></div>
      <div class="pdfrow"><label class="pdflbl">Filaments ${sel('include', CP.INCLUDE)}</label><label class="pdflbl">Sections by ${sel('groupBy', CP.GROUPS)}</label></div>
    </section>
    <section><h4>Show on each filament</h4>
      <div class="pdfchks">${CP.LOOKS.map(x => chk('looks', x)).join('')}</div>
      <div class="pdfchks">${CP.FIELDS.map(([k, l]) => chk('fields', [k, { type: 'Material (type)', qty: 'Quantity in stock', remaining: 'Filament left', weight: 'Spool size', nozzle: 'Nozzle temperature', bed: 'Bed temperature', dry: 'Drying', speed: 'Max speed', hex: 'Color code (hex)' }[k] || l])).join('')}</div>
      ${s.fields.price ? `<label class="pdflbl pdfcur">Currency symbol<input type="text" data-pdf-text="currency" value="${esc(s.currency)}" maxlength="4"></label>` : ''}
    </section>
    <section><h4>Pages</h4><div class="pdfchks">${chk('pages', ['cover', 'Cover'])}${chk('pages', ['contents', 'Contents'])}${chk('pages', ['index', 'Color index'])}</div></section>
    <section id="pdfDrive"></section>`;
}
function pdfPreview() {
  if (!pdf) return;
  const lib = catalogLibrary();
  const r = CP.build(lib.items, pdf.s, { ...pdfCtx(), now: Date.now() });
  const host = $('#pdfPrev'); if (!host) return;
  $('#pdfCount').textContent = `${r.count} filament${r.count === 1 ? '' : 's'}`;
  $('#pdfPages').textContent = `${r.pages} page${r.pages === 1 ? '' : 's'} · ${r.paper.w === 816 ? 'Letter' : 'A4'}`;
  const scale = Math.min(0.5, (host.clientWidth - 30) / r.paper.w) || 0.45;
  const tpl = document.createElement('template');
  tpl.innerHTML = r.html;   // a template: nothing loads until it's in the page, so only the shown pages fetch photos
  const pages = [...tpl.content.querySelectorAll('.pg')];
  const shown = pages.slice(0, 8);
  host.innerHTML = '';
  for (const pg of shown) {
    const wrap = document.createElement('div');
    wrap.className = 'pdfpagewrap'; wrap.style.width = `${r.paper.w * scale}px`; wrap.style.height = `${r.paper.h * scale}px`;
    const root = wrap.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>${r.css}\n.cpdf{transform:scale(${scale});transform-origin:0 0;width:${r.paper.w}px}</style><div class="cpdf"></div>`;
    root.querySelector('.cpdf').appendChild(pg);
    host.appendChild(wrap);
  }
  if (pages.length > shown.length) { const m = document.createElement('div'); m.className = 'pdfmore muted'; m.textContent = `…and ${pages.length - shown.length} more page${pages.length - shown.length === 1 ? '' : 's'} in the PDF`; host.appendChild(m); }
}
const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
function pdfDrive() {
  const box = $('#pdfDrive'); if (!box || !pdf) return;
  const d = pdf.drive;
  if (!d) { box.innerHTML = ''; return; }
  const head = `<h4><span class="gdlogo" aria-hidden="true"></span> Google Drive copy</h4>`;
  if (pdf.clientForm || !d.clientId) {
    box.innerHTML = `${head}<p class="small">Keep this PDF in your Google Drive, updated by itself ${d.quietMin} minutes after your last filament change. Its share link stays the same, so anyone you share it with always sees your current library.</p>
      <details class="pdfhow"><summary>One-time setup (about 5 minutes)</summary><ol class="small">
        <li>Open <b>console.cloud.google.com</b>, sign in, and create a project (any name, e.g. “Filament PDF”).</li>
        <li><b>APIs &amp; Services → Library</b>: find <b>Google Drive API</b> and click <b>Enable</b>.</li>
        <li><b>Google Auth Platform</b> (OAuth consent screen): click <b>Get started</b>, give an app name and your email, choose <b>External</b>, finish. Then under <b>Audience</b> click <b>Publish app</b> (so access doesn’t expire after 7 days; the app only asks for its own files, so Google doesn’t need to review it).</li>
        <li><b>Clients → Create client</b>: type <b>Desktop app</b>, any name. Copy the <b>Client ID</b> and <b>Client secret</b> into the boxes below.</li></ol></details>
      <label class="pdflbl">Client ID<input type="text" id="gdId" value="${esc(d.clientId)}" placeholder="…apps.googleusercontent.com" spellcheck="false" autocomplete="off"></label>
      <label class="pdflbl">Client secret<input type="password" id="gdSecret" placeholder="${d.hasSecret ? '(saved: paste to change)' : 'GOCSPX-…'}" spellcheck="false" autocomplete="off"></label>
      <div class="pdfrow"><button class="btn primary" data-gd-client>Save</button>${d.clientId ? '<button class="btn" data-gd-cancelclient>Cancel</button>' : ''}</div>`;
    return;
  }
  if (!d.connected) {
    box.innerHTML = `${head}<p class="small">Sign in with Google to let the app keep this PDF in your Drive. It can only see and change files it makes itself, nothing else in your Drive.</p>
      <div class="pdfrow"><button class="btn primary" data-gd-connect ${d.busy || pdf.connecting ? 'disabled' : ''}>${pdf.connecting ? '<span class="pdfspin"></span> Waiting for Google in your browser…' : 'Sign in with Google'}</button><button class="btn" data-gd-editclient>Change client</button></div>
      ${d.lastError ? `<div class="pdferr small">${esc(d.lastError)}</div>` : ''}`;
    return;
  }
  const due = d.dueAt ? Math.max(0, Math.ceil((d.dueAt - Date.now()) / 60000)) : 0;
  box.innerHTML = `${head}<div class="small">Signed in${d.name || d.email ? ` as <b>${esc(d.name || d.email)}</b>` : ''}.</div>
    <label class="pdftoggle"><input type="checkbox" data-gd-auto ${d.auto ? 'checked' : ''}> Update the Drive copy ${d.quietMin} minutes after my last library change</label>
    <div class="pdfgd">
      ${d.fileId ? `<div><b>${esc(d.fileName || 'Filament library.pdf')}</b> <span class="muted small">${d.lastUpload ? `updated ${esc(ago(d.lastUpload))}` : ''}</span></div>
        <div class="pdflink"><input type="text" readonly value="${esc(d.link)}" id="gdLink"><button class="btn" data-gd-copy>Copy link</button><button class="btn" data-gd-open>Open in Drive</button></div>
        <div class="muted small">Share it from Drive (Share → anyone with the link). Every update keeps this link.</div>`
      : `<div class="muted small">Not in your Drive yet: click Upload now to put it there.</div>`}
      ${d.busy ? '<div class="small"><span class="pdfspin"></span> Making the PDF and uploading…</div>' : due && d.auto ? `<div class="small gdwait">⏱ Your library changed: the Drive copy updates in about ${due} min (each new change restarts the wait).</div>` : ''}
      ${d.linkChanged ? '<div class="pdfwarn small">The old Drive file was deleted, so this is a new file with a new link. Share the new one.</div>' : ''}
      ${d.lastError ? `<div class="pdferr small">Last try: ${esc(d.lastError)}</div>` : ''}
    </div>
    <div class="pdfrow"><button class="btn primary" data-gd-upload ${d.busy ? 'disabled' : ''}>⬆ Upload now</button><button class="btn" data-gd-disconnect>Sign out</button></div>`;
}
function pdfMsg(text, kind = '') { const m = $('#pdfMsg'); if (m) { m.className = 'pdfmsg ' + kind; m.innerHTML = text; } }
// a logo, at most 640 px, as a PNG (keeps transparency)
function logoImage(file) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => {
      const k = Math.min(1, 640 / Math.max(im.naturalWidth || 640, im.naturalHeight || 640));
      const c = document.createElement('canvas'); c.width = Math.max(1, Math.round((im.naturalWidth || 640) * k)); c.height = Math.max(1, Math.round((im.naturalHeight || 640) * k));
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(url); res(c.toDataURL('image/png'));
    };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('That picture couldn’t be opened.')); };
    im.src = url;
  });
}
// the logo's main colors, most used first (no AI): opaque, not near-white
function logoPalette(dataUrl) {
  return new Promise((res) => {
    const im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas'); c.width = 96; c.height = Math.max(1, Math.round(96 * im.naturalHeight / im.naturalWidth));
      const g = c.getContext('2d'); g.drawImage(im, 0, 0, c.width, c.height);
      const px = g.getImageData(0, 0, c.width, c.height).data, count = new Map();
      for (let i = 0; i < px.length; i += 4) {
        if (px[i + 3] < 200) continue;
        const [r, gg, b] = [px[i], px[i + 1], px[i + 2]];
        if (r > 235 && gg > 235 && b > 235) continue;
        const k = ((r >> 4) << 8) | ((gg >> 4) << 4) | (b >> 4);
        count.set(k, (count.get(k) || 0) + 1);
      }
      res([...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k]) => '#' + [k >> 8, (k >> 4) & 15, k & 15].map(v => (v * 17).toString(16).padStart(2, '0')).join('')));
    };
    im.onerror = () => res([]);
    im.src = dataUrl;
  });
}
async function pdfMatchLogo() {
  if (!pdf || !pdf.s.logo || pdf.logoBusy) return;
  pdf.logoBusy = true; pdfOpts(); pdfDrive();
  try {
    await refreshKey();
    if (hasKey) {
      const resp = await callClaude({ model: CLAUDE_MODEL, max_tokens: 4000,
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
        output_config: { effort: 'medium', format: { type: 'json_schema', schema: CP.LOGO_SCHEMA } }, system: CP.LOGO_SYSTEM,
        messages: [{ role: 'user', content: [
          { type: 'image', source: { type: 'base64', media_type: 'image/png', data: pdf.s.logo.split(',')[1] } },
          { type: 'text', text: `Design the catalog theme from this logo.${pdf.s.title ? ` The catalog is called “${pdf.s.title}”` : ''}${pdf.s.subtitle ? `, for ${pdf.s.subtitle}` : ''}.` }] }] });
      if (resp.stop_reason === 'refusal') throw new Error('Claude declined to design from this picture.');
      let out; try { out = JSON.parse(resp.content.filter(b => b.type === 'text').map(b => b.text).join('')); } catch { throw new Error('Claude’s answer couldn’t be read. Try again.'); }
      const u = resp.usage || {};
      const cost = ((u.input_tokens || 0) + (u.cache_creation_input_tokens || 0)) * CLAUDE_PRICE.in / 1e6 + (u.output_tokens || 0) * CLAUDE_PRICE.out / 1e6;
      pdf.s.logoTheme = CP.logoTheme(out);
      pdfMsg(`✨ Made the “${esc(pdf.s.logoTheme.name)}” theme from your logo${cost ? ` (about $${cost.toFixed(2)})` : ''}.`, 'good');
    } else {
      pdf.s.logoTheme = CP.paletteTheme(await logoPalette(pdf.s.logo));
      pdfMsg('🎨 Made a theme from your logo’s colors.', 'good');
    }
    pdf.s.themeId = 'logo';
  } catch (e) { pdfMsg(esc(e.message || String(e)), 'bad'); }
  finally { if (pdf) { pdf.logoBusy = false; pdfChanged(true); pdfDrive(); } }
}
async function pdfExport() {
  if (!pdf || pdf.busy) return;
  pdf.busy = true; pdfMsg('<span class="pdfspin"></span> Making your PDF…');
  try {
    const r = await api.catalogExport({ settings: pdf.s, library: catalogLibrary() });
    if (!r) { pdfMsg(''); return; }
    pdfMsg(`✅ Saved <b>${esc(r.file.split(/[\\/]/).pop())}</b>: ${r.pages} pages, ${r.count} filaments (${r.kb >= 1024 ? (r.kb / 1024).toFixed(1) + ' MB' : r.kb + ' KB'}). <button class="btn" data-pdf-openfile="${esc(r.file)}">Open it</button>`, 'good');
  } catch (e) { pdfMsg('Couldn’t make the PDF: ' + esc(ipcMessage(e)), 'bad'); }
  finally { if (pdf) pdf.busy = false; }
}
document.addEventListener('input', e => {
  if (!pdf) return;
  const t = e.target;
  if (t.dataset.pdfText) { pdf.s[t.dataset.pdfText] = t.value; pdfChanged(); }
});
document.addEventListener('change', async e => {
  if (!pdf) return;
  const t = e.target;
  if (t.dataset.pdfChk) { const [g, k] = t.dataset.pdfChk.split('.'); pdf.s[g][k] = t.checked; pdfChanged(k === 'price'); }
  else if (t.dataset.pdfSel) { pdf.s[t.dataset.pdfSel] = t.value; pdfChanged(); }
  else if (t.matches('[data-gd-auto]')) { try { pdf.drive = await api.gdriveAuto(t.checked); if (t.checked) { await api.catalogSettings(pdf.s); } pdfDrive(); } catch (err) { pdfMsg(esc(ipcMessage(err)), 'bad'); } }
});
document.addEventListener('click', async e => {
  if (!pdf) return;
  const t = e.target;
  if (t.closest('[data-pdf-close]') || t.classList.contains('pdfwrap')) return closeLibraryPdf();
  if (t.closest('[data-pdf-export]')) return pdfExport();
  const th = t.closest('[data-pdf-theme]'); if (th) { pdf.s.themeId = th.dataset.pdfTheme; return pdfChanged(true); }
  const sg = t.closest('[data-pdf-set]'); if (sg) { pdf.s[sg.dataset.pdfSet] = sg.dataset.v; return pdfChanged(true); }
  if (t.closest('[data-pdf-logo]')) {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/png,image/jpeg,image/webp,image/gif,image/svg+xml';
    inp.onchange = async () => {
      const f = inp.files && inp.files[0]; if (!f || !pdf) return;
      try { pdf.s.logo = await logoImage(f); pdf.s.logoTheme = null; if (pdf.s.themeId === 'logo') pdf.s.themeId = 'studio'; pdfChanged(true); pdfDrive(); pdfMsg(hasKey ? 'Logo added. Click “Match the theme to my logo” to have Claude design a theme from it.' : 'Logo added.'); }
      catch (err) { pdfMsg(esc(err.message), 'bad'); }
    };
    return inp.click();
  }
  if (t.closest('[data-pdf-nologo]')) { pdf.s.logo = null; pdf.s.logoTheme = null; if (pdf.s.themeId === 'logo') pdf.s.themeId = 'studio'; pdfChanged(true); return pdfDrive(); }
  if (t.closest('[data-pdf-match]')) return pdfMatchLogo();
  const of = t.closest('[data-pdf-openfile]'); if (of) return api.catalogOpen(of.dataset.pdfOpenfile);
  // Google Drive
  if (t.closest('[data-gd-editclient]')) { pdf.clientForm = true; return pdfDrive(); }
  if (t.closest('[data-gd-cancelclient]')) { pdf.clientForm = false; return pdfDrive(); }
  try {
    if (t.closest('[data-gd-client]')) {
      const id = $('#gdId').value.trim(), secret = $('#gdSecret').value.trim();
      if (!secret && pdf.drive.hasSecret && id === pdf.drive.clientId) { pdf.clientForm = false; return pdfDrive(); }
      pdf.drive = await api.gdriveClient({ clientId: id, clientSecret: secret }); pdf.clientForm = false; pdfDrive();
      return pdfMsg('Saved. Now click “Sign in with Google”.');
    }
    if (t.closest('[data-gd-connect]')) {
      pdf.connecting = true; pdfDrive(); pdfMsg('Google’s sign-in page opened in your browser. Finish there, then come back.');
      try { pdf.drive = await api.gdriveConnect(); pdfMsg('✅ Connected to Google Drive. Turn on automatic updates, or click Upload now.', 'good'); }
      finally { if (pdf) { pdf.connecting = false; pdfDrive(); } }
      return;
    }
    if (t.closest('[data-gd-upload]')) {
      await api.catalogSettings(pdf.s);
      pdfMsg('<span class="pdfspin"></span> Making the PDF and uploading it to Google Drive…');
      pdf.drive = await api.gdriveUpload({ library: catalogLibrary() }); pdfDrive();
      return pdfMsg(`✅ Your Drive copy is up to date.`, 'good');
    }
    if (t.closest('[data-gd-copy]')) { const l = $('#gdLink'); l.select(); await navigator.clipboard.writeText(l.value).catch(() => document.execCommand('copy')); return pdfMsg('Link copied.'); }
    if (t.closest('[data-gd-open]')) return api.gdriveOpen();
    if (t.closest('[data-gd-disconnect]')) {
      if (!t.closest('[data-gd-disconnect]').dataset.armed) { t.closest('[data-gd-disconnect]').dataset.armed = 1; t.closest('[data-gd-disconnect]').textContent = 'Click again to sign out'; return; }
      pdf.drive = await api.gdriveDisconnect(); pdfDrive(); return pdfMsg('Signed out of Google Drive. The PDF already in your Drive stays there.');
    }
  } catch (err) { pdfMsg(esc(ipcMessage(err)), 'bad'); }
});
window.addEventListener('resize', () => { if (pdf) { clearTimeout(pdfSaveTimer); pdfSaveTimer = setTimeout(pdfPreview, 200); } });
document.addEventListener('keydown', e => { if (pdf && e.key === 'Escape') { e.stopPropagation(); closeLibraryPdf(); } }, true);
if (PHONE || !api.catalogSettings) $('#pdfBtn')?.remove();
else $('#pdfBtn')?.addEventListener('click', () => openLibraryPdf());

render();
startTagScanning();
// for the phone page: open a spool from a link (/s/054), handle a scan made with the phone
window.__openFilament = (fid) => { const f = allFilaments().find(x => x.id === fid); if (!f) return false; openDetail(f.id); return true; };
window.__openSpool = (id) => { const s = state.spools[id] || state.spools[String(id).padStart(3, '0')]; if (s) showScannedSpool(s); return !!s; };
window.__onTag = (scan) => onTag(scan);
window.__toast = (m, ms) => toast(m, ms);
