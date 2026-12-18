// Prints Library: file kinds, readable names and the "similar name" key used to group related files.
// Pure functions (tested in test/library.test.js).

function kindOf(p) {
  const n = String(p || '').toLowerCase();
  if (n.endsWith('.gcode.3mf')) return 'gcode3mf';
  if (n.endsWith('.3mf')) return '3mf';
  if (n.endsWith('.stl')) return 'stl';
  if (n.endsWith('.gcode')) return 'gcode';
  return null;
}
const fileOf = (p) => String(p || '').split(/[\\/]/).pop().replace(/^.*::/, '');
const baseOf = (p) => fileOf(p).replace(/\.(gcode\.3mf|3mf|stl|gcode)$/i, '');

function decodeName(s) {
  let out = s;
  if (/%[0-9a-f]{2}/i.test(out)) { try { out = decodeURIComponent(out); } catch {} }
  if (out.includes('+') && !/\s/.test(out)) out = out.replace(/\+/g, ' ');   // "Basketball+Clicker" (web downloads)
  return out.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
}

// Meshy names are "Meshy_AI_<title>_<yyyymmdd>_<mode>": keep the title
const MESHY = /^meshy ai\s+/i;
const MESHY_TAIL = /\s+(?:\d{8}|\d{10,})(?:\s+[a-z0-9-]+)*\s*$/i;

function displayName(p) {
  const raw = baseOf(p);
  let s = decodeName(raw).replace(/\s*\(advisor[^)]*\)\s*/gi, ' ').replace(/\s+/g, ' ').trim();
  if (MESHY.test(s)) {
    const t = s.replace(MESHY, '').replace(MESHY_TAIL, '').trim();
    if (t) s = t;
  }
  return s || raw;
}

// "Dragon (1)", "Dragon - Copy", "Dragon copy 2" -> "Dragon"
function copyStrip(s) {
  let prev;
  do {
    prev = s;
    s = s.replace(/\s*\(\d+\)\s*$/, '').replace(/\s*-\s*copy(?:\s*\(\d+\))?\s*$/i, '').replace(/\s+copy(?:\s+\d+)?\s*$/i, '').trim();
  } while (s !== prev);
  return s;
}

// names that say nothing about the model: never grouped by name
const GENERIC = new Set(['meshy ai', 'multi color', 'model', 'models', 'untitled', 'object', 'objects', 'export', 'exported', 'download',
  'all files', 'files', 'plate', 'part', 'parts', 'print', 'prints', 'new project', 'project', 'test', 'file', 'mesh', 'scan', 'body',
  'stl', 'thing', 'thingiverse', 'printables', 'makerworld', 'gcode', 'output', 'result', 'texture', 'textured model', 'tripo', 'base']);
function isGeneric(s) {
  const n = String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return !n || n.length < 3 || /^[\d ]+$/.test(n) || /^[0-9a-f]{16,}$/.test(n.replace(/ /g, '')) || GENERIC.has(n) || GENERIC.has(copyStrip(n));
}

const NOISE = new Set(['no', 'ams', 'noams', 'multicolor', 'multi', 'color', 'colour', 'single', 'mono', 'u1', 'h2c', 'h2d', 'h2s', 'x1c', 'p1s', 'p2s', 'a1', 'mini', 'bambu', 'snapmaker', 'orca', 'pla', 'petg', 'tpu']);
const CUT = /^(?:v\d+[a-z]?|ver|version|rev\d*|final|plate|plates|part|parts|remix|fixed|updated|new)$/;
// The key that related files share: "Back port tube v2 1 dots - PETG" and "Back port tube v3b - 1 dot (PETG)" -> "back port tube"
function groupKey(p) {
  let s = copyStrip(displayName(p)).toLowerCase();
  s = s.replace(/\([^)]*\)|\[[^\]]*\]/g, ' ');
  // "01. NoAMS - X-Mas Pinguin - by ProjecTS": the first part that names the model
  const segs = s.split(/\s[-–—|]\s|\s*[–—|]\s*/);
  const tokens = (x) => x.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  let toks = tokens(segs[0]);
  for (const seg of segs) {
    const t = tokens(seg);
    if (t.length && t[0] !== 'by' && t.some(w => !NOISE.has(w) && !/^\d+$/.test(w))) { toks = t; break; }
  }
  while (toks.length > 1 && /^\d+$/.test(toks[0])) toks.shift();
  const cut = toks.findIndex((t, i) => i > 0 && CUT.test(t));
  if (cut > 0) toks = toks.slice(0, cut);
  while (toks.length > 1 && /^\d+$/.test(toks[toks.length - 1])) toks.pop();
  const key = toks.slice(0, 4).join(' ');
  return isGeneric(key) ? null : key;
}

// print-history style stem: matches what a printer lists ("Pink Vase_plate_1.gcode" -> "pink vase")
const jobStem = (s) => fileOf(s).replace(/\.(gcode\.3mf|gcode|3mf|stl)$/i, '').replace(/_plate_\d+$/i, '').replace(/\s*\(advisor[^)]*\)\s*/i, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

module.exports = { kindOf, fileOf, baseOf, decodeName, displayName, copyStrip, isGeneric, groupKey, jobStem };
