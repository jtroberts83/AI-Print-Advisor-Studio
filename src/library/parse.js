// Prints Library: reads one print file (3MF, STL, G-code, sliced .gcode.3mf; also inside a zip) and returns what the
// library shows: plates, objects, filaments, size, print time, embedded pictures, a geometry fingerprint and a small
// mesh to draw the thumbnail from. Runs in a worker (src/library/worker.js).
const crypto = require('crypto');
const fs = require('fs/promises');
const JSZip = require('jszip');
const { load3mf, clusterTris, plateFilaments, parseSliceInfo, parseModelSettings, dominantState } = require('../threemf');
const { decode: decodePaint } = require('../paint');
const { headerInfo } = require('../gcodeinfo');
const { kindOf } = require('./names');

const RENDER_TRIS = 60000;      // thumbnail mesh
const MAX_MESH_BYTES = 450e6;    // bigger files: pictures and facts only

// ---------- STL ----------
function parseStl(buf) {
  const b = Buffer.isBuffer(buf) ? buf : Buffer.from(buf);
  const n = b.length >= 84 ? b.readUInt32LE(80) : 0;
  if (b.length >= 84 && 84 + n * 50 === b.length) {
    const pos = new Float32Array(n * 9);
    for (let t = 0; t < n; t++) { const o = 84 + t * 50 + 12; for (let k = 0; k < 9; k++) pos[t * 9 + k] = b.readFloatLE(o + k * 4); }
    return pos;
  }
  const text = b.toString('latin1');
  if (!/^\s*solid/i.test(text) || !/facet/i.test(text.slice(0, 4096))) {
    if (b.length >= 84 && n > 0 && 84 + n * 50 <= b.length) return parseStl(b.subarray(0, 84 + n * 50));
    throw new Error('Not an STL file');
  }
  const v = [];
  const re = /vertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/g;
  let m;
  while ((m = re.exec(text))) v.push(+m[1], +m[2], +m[3]);
  return new Float32Array(v.slice(0, v.length - (v.length % 9)));
}

// ---------- fingerprint: the same mesh gives the same text, wherever it sits ----------
function meshStats(pos) {
  const n = pos.length / 9;
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  let area = 0;
  for (let t = 0; t < n; t++) {
    const o = t * 9;
    for (let c = 0; c < 9; c += 3) for (let k = 0; k < 3; k++) { const x = pos[o + c + k]; if (x < min[k]) min[k] = x; if (x > max[k]) max[k] = x; }
    const ax = pos[o + 3] - pos[o], ay = pos[o + 4] - pos[o + 1], az = pos[o + 5] - pos[o + 2];
    const bx = pos[o + 6] - pos[o], by = pos[o + 7] - pos[o + 1], bz = pos[o + 8] - pos[o + 2];
    area += 0.5 * Math.hypot(ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx);
  }
  const dims = n ? max.map((x, k) => x - min[k]) : [0, 0, 0];
  return { tris: n, dims, area, min, max };
}
const sig = (x) => (x ? Number(x.toPrecision(4)) : 0);
function meshKey(st) { return `${st.tris}:${st.dims.map(sig).sort((a, b) => a - b).join('x')}:${sig(st.area)}`; }
function fingerprint(keys) { return keys.length ? crypto.createHash('sha1').update(keys.slice().sort().join('|')).digest('hex').slice(0, 20) : null; }

// indexed mesh (vertices + triangles) -> triangle soup, transformed
function soup(mesh, M) {
  const { vertices: v, triangles: tr } = mesh;
  const out = new Float32Array(tr.length * 3);
  for (let i = 0; i < tr.length; i++) {
    const o = tr[i] * 3, x = v[o], y = v[o + 1], z = v[o + 2];
    out[i * 3] = M ? x * M[0] + y * M[3] + z * M[6] + M[9] : x;
    out[i * 3 + 1] = M ? x * M[1] + y * M[4] + z * M[7] + M[10] : y;
    out[i * 3 + 2] = M ? x * M[2] + y * M[5] + z * M[8] + M[11] : z;
  }
  return out;
}

const hexRgb = (h) => { const m = /^#?([0-9a-f]{6})/i.exec(String(h || '')); const n = m ? parseInt(m[1], 16) : 0xB8BEC6; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

// Thumbnail mesh: plates laid side by side, one colour per triangle.
// parts: [{ pos: Float32Array (triangle soup), rgb: [r,g,b] or Uint8Array (3 per triangle), plate }]
function packMesh(parts, target = RENDER_TRIS) {
  const plates = [...new Set(parts.map(p => p.plate))].sort((a, b) => a - b);
  const total = parts.reduce((s, p) => s + p.pos.length / 9, 0);
  if (!total) return null;
  const stride = total > 3e6 ? Math.ceil(total / 3e6) : 1;   // very big meshes: every k-th triangle first
  let count = 0;
  for (const p of parts) count += Math.ceil(p.pos.length / 9 / stride);
  let pos = new Float32Array(count * 9), col = new Uint8Array(count * 3), plate = new Uint16Array(count);
  // plates in a near-square grid (a long row of 15 plates would make a thin strip)
  const boxes = plates.map(pl => {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (const p of parts) if (p.plate === pl) { const s = meshStats(p.pos); for (let k = 0; k < 3; k++) { min[k] = Math.min(min[k], s.min[k]); max[k] = Math.max(max[k], s.max[k]); } }
    return { pl, min, max };
  }).filter(b => Number.isFinite(b.min[0]));
  const cols = Math.ceil(Math.sqrt(boxes.length));
  const cellW = Math.max(...boxes.map(b => b.max[0] - b.min[0])), cellD = Math.max(...boxes.map(b => b.max[1] - b.min[1]));
  const gapW = Math.max(8, cellW * 0.12), gapD = Math.max(8, cellD * 0.12);
  let j = 0;
  boxes.forEach((b, n) => {
    const cx = (n % cols) * (cellW + gapW), cy = -Math.floor(n / cols) * (cellD + gapD);
    const dx = cx - (b.min[0] + b.max[0]) / 2, dy = cy - (b.min[1] + b.max[1]) / 2, dz = -b.min[2];
    for (const p of parts) {
      if (p.plate !== b.pl) continue;
      const tn = p.pos.length / 9;
      for (let t = 0; t < tn; t += stride, j++) {
        const o = t * 9, q = j * 9;
        for (let c = 0; c < 9; c += 3) { pos[q + c] = p.pos[o + c] + dx; pos[q + c + 1] = p.pos[o + c + 1] + dy; pos[q + c + 2] = p.pos[o + c + 2] + dz; }
        if (p.rgb.length === 3) col.set(p.rgb, j * 3); else col.set(p.rgb.subarray(t * 3, t * 3 + 3), j * 3);
        plate[j] = b.pl;
      }
    }
  });
  pos = pos.subarray(0, j * 9); col = col.subarray(0, j * 3); plate = plate.subarray(0, j);
  const red = clusterTris(pos, target);
  if (red) {
    const c2 = new Uint8Array(red.keep.length * 3), p2 = new Uint16Array(red.keep.length);
    red.keep.forEach((t, k) => { c2.set(col.subarray(t * 3, t * 3 + 3), k * 3); p2[k] = plate[t]; });
    return { pos: red.pos, col: c2, plate: p2, plates };
  }
  return { pos: pos.slice(), col: col.slice(), plate: plate.slice(), plates };
}

// ---------- G-code ----------
function gcodeThumbs(head) {
  const out = [];
  const re = /; thumbnail(?:_(PNG|JPG|QOI))? begin (\d+)x(\d+) \d+\s*\n([\s\S]*?); thumbnail(?:_\w+)? end/g;
  let m;
  while ((m = re.exec(head))) {
    const fmt = (m[1] || 'PNG').toUpperCase();
    if (fmt === 'QOI') continue;
    const b64 = m[4].replace(/^;\s?/gm, '').replace(/\s+/g, '');
    out.push({ w: +m[2], h: +m[3], ext: fmt === 'JPG' ? 'jpg' : 'png', data: Buffer.from(b64, 'base64') });
  }
  return out.sort((a, b) => b.w * b.h - a.w * a.h);
}
function gcodeFacts(text) {
  const h = headerInfo(text);
  const get = (re) => { const m = re.exec(text); return m ? m[1].trim() : null; };
  const list = (s) => (s ? s.split(/[;,]/).map(x => x.trim()) : []);
  const colors = list(get(/^; (?:filament_colour|extruder_colour) = (.+)$/m));
  const types = list(get(/^; filament_type = (.+)$/m));
  const used = list(get(/^; filament used \[g\] = (.+)$/m)).map(Number);
  const filaments = [];
  const n = Math.max(colors.length, types.length);
  for (let i = 0; i < n; i++) if (!used.length || used[i] > 0) filaments.push({ slot: i + 1, color: colors[i] || null, type: types[i] || null, grams: used[i] || null });
  return {
    time: h.estimatedSeconds, grams: h.grams, layers: h.layers, height: h.maxZ, slicer: h.slicer,
    printer: get(/^; printer_settings_id = (.+)$/m) || get(/^; printer_model = (.+)$/m),
    filaments, objects: [...new Set([...text.slice(0, 3e6).matchAll(/^; (?:start printing object|printing object), unique label id: \d+\s*\n; (?:object name|name): (.+)$/gm)].map(m => m[1].trim()))].slice(0, 60),
  };
}

// ---------- 3MF ----------
async function metaTags(zip, rootPath) {
  const f = zip.file(rootPath);
  if (!f) return {};
  // only the start of the model file: the metadata comes before the (possibly huge) meshes
  const head = await new Promise((resolve) => {
    let s = '', done = false;
    const dec = new TextDecoder('utf-8');
    const finish = () => { if (!done) { done = true; resolve(s); } };
    try {
      const st = f.internalStream('uint8array');
      st.on('data', (d) => { if (done) return; s += dec.decode(d, { stream: true }); if (s.length > 65536) { st.pause(); finish(); } });
      st.on('end', finish); st.on('error', finish);
      st.resume();
    } catch { finish(); }
  });
  const out = {};
  for (const m of head.matchAll(/<metadata\s+name="([^"]+)"\s*>([^<]*)<\/metadata>/g)) out[m[1]] = m[2].replace(/&(amp|lt|gt|quot|apos|#39);/g, (_, e) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" })[e]).trim();
  return out;
}
const PLATE_PIC = /^Metadata\/plate_(\d+)\.png$/i;
const COVER_PIC = /^(?:Auxiliaries\/\.thumbnails\/thumbnail_(?:3mf|middle)\.png|Metadata\/thumbnail\.png|Thumbnails\/thumbnail\.png)$/i;

async function parse3mf(buf, kind, { mesh = true, target } = {}) {
  let proj;
  try { proj = await load3mf(buf); } catch (e) { if (kind !== 'gcode3mf') throw e; }
  const zip = proj ? proj.zip : await JSZip.loadAsync(buf);
  const names = Object.keys(zip.files).filter(n => !zip.files[n].dir);
  const pics = [];
  let cover = null;
  for (const n of names) {
    const pm = PLATE_PIC.exec(n);
    if (pm) { const d = await zip.file(n).async('nodebuffer'); if (d.length > 400) pics.push({ plate: +pm[1], ext: 'png', data: d }); }
    else if (COVER_PIC.test(n) && !cover) cover = { ext: 'png', data: await zip.file(n).async('nodebuffer') };
  }
  const readText = async (n) => (zip.file(n) ? zip.file(n).async('string') : null);
  const slice = proj ? proj.sliceInfo : parseSliceInfo(await readText('Metadata/slice_info.config'));
  const ms = proj ? null : parseModelSettings(await readText('Metadata/model_settings.config'));
  const ps = proj ? proj.projectSettings : (() => { return null; })();
  const meta = proj ? await metaTags(zip, proj.rootPath) : {};
  const colors = (ps && ps.filament_colour) || [], types = (ps && ps.filament_type) || [];
  const info = {
    title: meta.Title || null, designer: meta.Designer || null, application: meta.Application || null, created: meta.CreationDate || null,
    printer: (ps && (ps.printer_settings_id || ps.printer_model)) || null,
    sliced: kind === 'gcode3mf' || names.some(n => /\.gcode$/i.test(n)),
  };
  let plates = [];
  const out = { info, pics, cover, keys: [], links: [], mesh: null };
  if (proj) {
    const used = plateFilaments(proj);
    plates = proj.plates.map((pl, i) => {
      const s = slice.find(x => x.index === pl.index);
      const objs = proj.items.filter(it => pl.objectIds.includes(it.objectId));
      return {
        index: pl.index, name: pl.name || '', objects: objs.length,
        slots: (used[i] && used[i].slots) || [], time: s ? s.predictionSeconds : null, grams: s ? s.weightGrams : null,
      };
    });
    info.objects = [...new Set(proj.items.map(it => it.name))].slice(0, 80);
    info.objectCount = proj.items.length;
    const slots = [...new Set(plates.flatMap(p => p.slots))].sort((a, b) => a - b);
    info.filaments = (slots.length ? slots : [1]).filter(n => n <= Math.max(colors.length, 1)).map(n => ({ slot: n, color: colors[n - 1] || null, type: types[n - 1] || null }));
    // source files the objects came from: links an STL to the project made from it
    const src = new Set();
    for (const it of proj.items) {
      if (/\.(stl|obj|step|stp|3mf)$/i.test(it.name || '')) src.add(it.name);
      for (const p of it.parts || []) { if (p.sourceFile) src.add(p.sourceFile); if (/\.(stl|obj|step|stp)$/i.test(p.name || '')) src.add(p.name); }
    }
    out.links = [...src].slice(0, 40);
    // fingerprint: each distinct mesh once (instances share one)
    const seen = new Set();
    const parts = [];
    const total = proj.items.reduce((s, it) => s + it.meshes.reduce((a, m) => a + m.mesh.triangles.length / 3, 0), 0);
    let tris = 0;
    const box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    const plateOf = new Map();
    for (const pl of proj.plates) for (const id of pl.objectIds) if (!plateOf.has(id)) plateOf.set(id, pl.index);
    const palette = new Map();
    const pal = (n) => { let c = palette.get(n); if (!c) { c = hexRgb(colors[n - 1]); palette.set(n, c); } return c; };
    for (const it of proj.items) {
      const partEx = new Map((it.parts || []).map(p => [String(p.id), p.extruder]));
      for (const m of it.meshes) {
        const k = `${m.sourcePath}#${m.sourceId}`;
        if (!seen.has(k)) { seen.add(k); out.keys.push(meshKey(meshStats(soup(m.mesh, null)))); tris += m.mesh.triangles.length / 3; }
        if (!mesh || buf.length > MAX_MESH_BYTES || total > 12e6 || m.type === 'support' || m.type === 'other') continue;
        const pos = soup(m.mesh, m.transform);
        const st = meshStats(pos);
        for (let a = 0; a < 3; a++) { box.min[a] = Math.min(box.min[a], st.min[a]); box.max[a] = Math.max(box.max[a], st.max[a]); }
        const ex = partEx.get(String(m.sourceId)) || it.extruder || 1;
        let rgb = pal(ex);
        if (m.mesh.paint) {
          const n = pos.length / 9, arr = new Uint8Array(n * 3), cache = new Map();
          for (let t = 0; t < n; t++) {
            const code = m.mesh.paint[t];
            let s = 0;
            if (code) { s = cache.get(code); if (s === undefined) { try { s = dominantState(decodePaint(code)); } catch { s = 0; } cache.set(code, s); } }
            arr.set(s > 0 ? pal(s) : rgb, t * 3);
          }
          rgb = arr;
        }
        parts.push({ pos, rgb, plate: plateOf.get(it.objectId) || 1 });
      }
    }
    info.tris = tris;
    if (parts.length) {
      if (plates.length <= 1) info.dims = box.max.map((x, k) => +(x - box.min[k]).toFixed(1));
      out.mesh = packMesh(parts, target);
    }
  } else if (ms) {
    plates = ms.plates.map(pl => { const s = slice.find(x => x.index === pl.index); return { index: pl.index, name: pl.name || '', objects: pl.objectIds.length, slots: [], time: s ? s.predictionSeconds : null, grams: s ? s.weightGrams : null }; });
  }
  if (!plates.length && slice.length) plates = slice.map(s => ({ index: s.index, name: '', objects: 0, slots: [], time: s.predictionSeconds, grams: s.weightGrams }));
  info.plates = plates;
  if (info.sliced) {
    const t = plates.reduce((s, p) => s + (p.time || 0), 0), g = plates.reduce((s, p) => s + (p.grams || 0), 0);
    if (t) info.time = t;
    if (g) info.grams = +g.toFixed(1);
    if (!info.filaments || kind === 'gcode3mf') {
      const fl = [];
      for (const s of slice) for (const f of s.filaments || []) if (!fl.some(x => x.slot === +f.id)) fl.push({ slot: +f.id, color: f.color, type: f.type, grams: f.usedGrams });
      if (fl.length) info.filaments = fl.sort((a, b) => a.slot - b.slot);
    }
  }
  if (!out.mesh && kind === 'gcode3mf') {
    const g = names.find(n => /\.gcode$/i.test(n));
    if (g) {
      const text = await zip.file(g).async('string');
      const f = gcodeFacts(text.length > 6e6 ? text.slice(0, 3e6) + text.slice(-3e6) : text);
      info.layers = f.layers; info.height = f.height; info.slicer = f.slicer;
      if (!info.printer) info.printer = f.printer;
    }
  }
  return out;
}

// ---------- zip archives ----------
// Lists a zip's entries from its central directory (no unpacking). -> [{ name, size, compressed, mtime }]
async function zipEntries(file) {
  const fh = await fs.open(file, 'r');
  try {
    const { size } = await fh.stat();
    const tailLen = Math.min(size, 65557);
    const tail = Buffer.alloc(tailLen);
    await fh.read(tail, 0, tailLen, size - tailLen);
    let e = -1;
    for (let i = tailLen - 22; i >= 0; i--) if (tail.readUInt32LE(i) === 0x06054b50) { e = i; break; }
    if (e < 0) return [];
    let count = tail.readUInt16LE(e + 10), cdSize = tail.readUInt32LE(e + 12), cdOff = tail.readUInt32LE(e + 16);
    if (cdOff === 0xffffffff || count === 0xffff) {   // zip64
      const loc = e - 20;
      if (loc < 0 || tail.readUInt32LE(loc) !== 0x07064b50) return [];
      const z64 = Number(tail.readBigUInt64LE(loc + 8));
      const rec = Buffer.alloc(56); await fh.read(rec, 0, 56, z64);
      if (rec.readUInt32LE(0) !== 0x06064b50) return [];
      count = Number(rec.readBigUInt64LE(32)); cdSize = Number(rec.readBigUInt64LE(40)); cdOff = Number(rec.readBigUInt64LE(48));
    }
    if (cdSize > 64e6) return [];
    const cd = Buffer.alloc(cdSize);
    await fh.read(cd, 0, cdSize, cdOff);
    const out = [];
    let p = 0;
    for (let i = 0; i < count && p + 46 <= cd.length; i++) {
      if (cd.readUInt32LE(p) !== 0x02014b50) break;
      const flags = cd.readUInt16LE(p + 8), time = cd.readUInt16LE(p + 12), date = cd.readUInt16LE(p + 14);
      let comp = cd.readUInt32LE(p + 20), usize = cd.readUInt32LE(p + 24);
      const nl = cd.readUInt16LE(p + 28), xl = cd.readUInt16LE(p + 30), cl = cd.readUInt16LE(p + 32);
      const name = cd.subarray(p + 46, p + 46 + nl).toString(flags & 0x800 ? 'utf8' : 'latin1');
      if (usize === 0xffffffff || comp === 0xffffffff) {
        const x = cd.subarray(p + 46 + nl, p + 46 + nl + xl);
        for (let q = 0; q + 4 <= x.length;) { const id = x.readUInt16LE(q), len = x.readUInt16LE(q + 2); if (id === 1) { let r = q + 4; if (usize === 0xffffffff) { usize = Number(x.readBigUInt64LE(r)); r += 8; } if (comp === 0xffffffff) comp = Number(x.readBigUInt64LE(r)); break; } q += 4 + len; }
      }
      const mtime = new Date(1980 + (date >> 9), ((date >> 5) & 15) - 1, date & 31, time >> 11, (time >> 5) & 63, (time & 31) * 2).getTime();
      if (!name.endsWith('/')) out.push({ name, size: usize, compressed: comp, mtime });
      p += 46 + nl + xl + cl;
    }
    return out;
  } finally { await fh.close(); }
}

let zipCache = null;   // the last opened zip (entries of one zip are read one after another)
async function readEntry(zipPath, entry) {
  if (!zipCache || zipCache.path !== zipPath) zipCache = { path: zipPath, zip: await JSZip.loadAsync(await fs.readFile(zipPath)) };
  const f = zipCache.zip.file(entry);
  if (!f) throw new Error('The file is no longer in the zip');
  return f.async('nodebuffer');
}
function dropZip() { zipCache = null; }

// ---------- one file ----------
// job: { path, zip?, entry? }. -> { hash, fp, info, pics: [{plate, ext, data}], cover, links, mesh }
async function parseFile(job, opts = {}) {
  const name = job.entry || job.path;
  const kind = kindOf(name);
  const buf = job.zip ? await readEntry(job.zip, job.entry) : await fs.readFile(job.path);
  const hash = crypto.createHash('sha1').update(buf).digest('hex');
  if (kind === 'stl') {
    const pos = parseStl(buf);
    const st = meshStats(pos);
    const info = { tris: st.tris, dims: st.dims.map(x => +x.toFixed(1)), plates: [] };
    return { hash, fp: fingerprint([meshKey(st)]), info, pics: [], cover: null, links: [], mesh: opts.mesh === false ? null : packMesh([{ pos, rgb: [184, 190, 198], plate: 1 }], opts.target) };
  }
  if (kind === 'gcode') {
    const text = buf.length > 8e6 ? buf.subarray(0, 4e6).toString('utf8') + '\n' + buf.subarray(buf.length - 4e6).toString('utf8') : buf.toString('utf8');
    const thumbs = gcodeThumbs(text.slice(0, 2e6));
    const f = gcodeFacts(text);
    return { hash, fp: null, info: { ...f, sliced: true, plates: [] }, pics: [], cover: thumbs[0] ? { ext: thumbs[0].ext, data: thumbs[0].data } : null, links: [], mesh: null };
  }
  if (kind === '3mf' || kind === 'gcode3mf') {
    const r = await parse3mf(buf, kind, opts);
    return { hash, fp: fingerprint(r.keys), info: r.info, pics: r.pics, cover: r.cover, links: r.links, mesh: r.mesh };
  }
  throw new Error('Not a print file');
}

// ---------- STL -> 3MF, so an STL can open in the advisor ----------
async function stlTo3mf(buf, name, bed = { width: 270, depth: 270 }) {
  const pos = parseStl(buf);
  const st = meshStats(pos);
  const map = new Map(), verts = [], tris = [];
  const vid = (x, y, z) => { const k = `${x},${y},${z}`; let i = map.get(k); if (i === undefined) { i = verts.length; map.set(k, i); verts.push(`<vertex x="${x}" y="${y}" z="${z}"/>`); } return i; };
  const cx = (st.min[0] + st.max[0]) / 2, cy = (st.min[1] + st.max[1]) / 2;
  for (let t = 0; t < st.tris; t++) {
    const o = t * 9;
    const r = (k) => +(pos[o + k]).toFixed(5);
    const a = vid(+(r(0) - cx).toFixed(5), +(r(1) - cy).toFixed(5), +(r(2) - st.min[2]).toFixed(5));
    const b = vid(+(r(3) - cx).toFixed(5), +(r(4) - cy).toFixed(5), +(r(5) - st.min[2]).toFixed(5));
    const c = vid(+(r(6) - cx).toFixed(5), +(r(7) - cy).toFixed(5), +(r(8) - st.min[2]).toFixed(5));
    if (a !== b && b !== c && a !== c) tris.push(`<triangle v1="${a}" v2="${b}" v3="${c}"/>`);
  }
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const model = `<?xml version="1.0" encoding="UTF-8"?>
<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">
 <metadata name="Application">AI 3D Print Advisor Studio</metadata>
 <resources>
  <object id="1" type="model" name="${esc(name)}"><mesh><vertices>${verts.join('')}</vertices><triangles>${tris.join('')}</triangles></mesh></object>
 </resources>
 <build><item objectid="1" transform="1 0 0 0 1 0 0 0 1 ${bed.width / 2} ${bed.depth / 2} 0"/></build>
</model>`;
  const zip = new JSZip();
  zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="png" ContentType="image/png"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>');
  zip.file('3D/3dmodel.model', model);
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}

module.exports = { parseFile, parseStl, meshStats, meshKey, fingerprint, gcodeThumbs, gcodeFacts, zipEntries, readEntry, dropZip, stlTo3mf, packMesh, kindOf };
