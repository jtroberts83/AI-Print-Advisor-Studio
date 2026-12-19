// Keeping a multi-plate layout exactly as it is when a project moves to a printer with another plate size
// (Export for Bambu Lab printers). Slicers lay plates out in a grid spaced 1.2 plate sizes apart and decide which plate
// an object is on from where it sits, so a U1 layout (270 mm plates) read for a 330 mm Bambu plate lands between
// plates. Each plate's objects are moved together, unturned, to the same place on the matching plate of the new
// printer. layoutOf/compareLayouts check afterwards that nothing was moved to another plate, turned or rearranged.
const JSZip = require('jszip');
const { load3mf, plateMembership, compose, setBuildTransforms } = require('./threemf');

const GAP = 1.2;   // LOGICAL_PART_PLATE_GAP = 1/5
const gridCols = (n) => { const v = Math.sqrt(Math.max(1, n)), r = Math.round(v); return v > r ? r + 1 : r; };
// bed: { x0, y0, x1, y1 } (the printable area); plate k (0-based) of n
function plateRect(bed, k, n) {
  const cols = gridCols(n), row = Math.floor(k / cols), col = k % cols, w = bed.x1 - bed.x0, d = bed.y1 - bed.y0;
  return { x0: bed.x0 + col * w * GAP, x1: bed.x1 + col * w * GAP, y0: bed.y0 - row * d * GAP, y1: bed.y1 - row * d * GAP };
}
function bedOf(ps) {
  const pts = [].concat((ps && ps.printable_area) || []).map(p => String(p).split('x').map(Number)).filter(p => p.length === 2 && p.every(Number.isFinite));
  if (pts.length < 3) return null;
  return { x0: Math.min(...pts.map(p => p[0])), x1: Math.max(...pts.map(p => p[0])), y0: Math.min(...pts.map(p => p[1])), y1: Math.max(...pts.map(p => p[1])) };
}

// The plate each build item is on: where it sits (as the slicer decides), else the plate list in the file.
function platesOf(project) {
  const mem = plateMembership(project);
  const listed = new Map();
  for (const pl of project.plates) for (const id of pl.objectIds || []) if (!listed.has(String(id))) listed.set(String(id), pl.index);
  return project.items.map(it => {
    const m = mem.get(it.index) || {};
    return { index: it.index, plate: m.plate != null && m.where !== 'outside' ? m.plate : (listed.get(String(it.objectId)) ?? null), bbox: m.bbox || null };
  });
}

// Move every plate's objects onto the same plate of a printer whose printable area is dstBed. → { buffer, moved,
// tooBig: [{ plate, w, d }] }. A plate keeps its objects' positions relative to the plate's centre; if the layout
// hangs over the smaller plate, the whole plate's group slides just enough to fit (never turned or spread out).
// fitAll: a plate too big for the new plate is still moved (centred on its plate) and the others are moved too, rather
// than nothing (opening a file for the U1: the file must open, and the too-big plate is pointed out)
async function relayout(buffer, project, dstBed, { fitAll = false } = {}) {
  const srcBed = bedOf(project.projectSettings);
  const n = Math.max(1, project.plates.length);
  const order = project.plates.length ? project.plates.map(p => p.index) : [1];
  const where = platesOf(project);
  const updates = {}, tooBig = [];
  let moved = 0;
  for (const [k, pi] of order.entries()) {
    const its = where.filter(w => w.plate === pi && w.bbox);
    if (!its.length || !srcBed) continue;
    const s = plateRect(srcBed, k, n), d = plateRect(dstBed, k, n);
    let dx = (d.x0 + d.x1) / 2 - (s.x0 + s.x1) / 2, dy = (d.y0 + d.y1) / 2 - (s.y0 + s.y1) / 2;
    const U = { x0: Math.min(...its.map(w => w.bbox.x0)) + dx, x1: Math.max(...its.map(w => w.bbox.x1)) + dx, y0: Math.min(...its.map(w => w.bbox.y0)) + dy, y1: Math.max(...its.map(w => w.bbox.y1)) + dy };
    const wide = U.x1 - U.x0 > d.x1 - d.x0 + 0.01, deep = U.y1 - U.y0 > d.y1 - d.y0 + 0.01;
    if (wide || deep) { tooBig.push({ plate: pi, w: Math.round(U.x1 - U.x0), d: Math.round(U.y1 - U.y0) }); if (!fitAll) continue; }
    // (a too-big layout is centred on its plate in that direction)
    if (wide) dx += (d.x0 + d.x1) / 2 - (U.x0 + U.x1) / 2; else if (U.x0 < d.x0) dx += d.x0 - U.x0; else if (U.x1 > d.x1) dx -= U.x1 - d.x1;
    if (deep) dy += (d.y0 + d.y1) / 2 - (U.y0 + U.y1) / 2; else if (U.y0 < d.y0) dy += d.y0 - U.y0; else if (U.y1 > d.y1) dy -= U.y1 - d.y1;
    if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) continue;
    for (const w of its) { const it = project.items.find(x => x.index === w.index); updates[w.index] = compose(it.buildTransform, [1, 0, 0, 0, 1, 0, 0, 0, 1, dx, dy, 0]); moved++; }
  }
  if (!moved || (tooBig.length && !fitAll)) return { buffer, moved: 0, tooBig };
  const zip = await JSZip.loadAsync(buffer);
  zip.file(project.rootPath, setBuildTransforms(await zip.file(project.rootPath).async('string'), updates));
  return { buffer: await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }), moved, tooBig };
}

// What the layout is: the number of plates, and for each build item (in file order) its plate, its turn/scale and its
// position. Plates are numbered by their order in the file.
async function layoutOf(bufferOrProject) {
  const project = Buffer.isBuffer(bufferOrProject) ? await load3mf(bufferOrProject) : bufferOrProject;
  const rank = new Map((project.plates.length ? project.plates.map(p => p.index) : [1]).map((p, k) => [p, k + 1]));
  const where = platesOf(project);
  return {
    plates: Math.max(1, project.plates.length),
    items: project.items.map((it, k) => ({ name: it.name || '', plate: rank.get(where[k].plate) ?? null, turn: it.buildTransform.slice(0, 9), x: it.buildTransform[9], y: it.buildTransform[10] })),
  };
}

// → [] when b keeps a's layout: same plates, every object on its plate, not turned or scaled, and still in the same
// place relative to the other objects on its plate (a whole plate may have slid, e.g. to make room for a purge
// tower). Otherwise plain-language differences.
// baked: b's objects were rebuilt with their turn built into the shape (the app's own converter): only plates are checked
function compareLayouts(a, b, { baked = false } = {}) {
  const out = [];
  if (a.plates !== b.plates) out.push(`${a.plates} plates became ${b.plates}`);
  if (a.items.length !== b.items.length) { out.push(`${a.items.length} objects became ${b.items.length}`); return out; }
  const firstOn = new Map();
  a.items.forEach((x, k) => {
    const y = b.items[k], name = x.name || `object ${k + 1}`;
    if (x.plate !== y.plate) out.push(`${name} moved from plate ${x.plate} to plate ${y.plate}`);
    else if (baked) return;
    else if (x.turn.some((v, i) => Math.abs(v - y.turn[i]) > 1e-3)) out.push(`${name} was turned`);
    else {
      const f = firstOn.get(x.plate);
      if (f === undefined) firstOn.set(x.plate, k);
      else {
        const ax = x.x - a.items[f].x, ay = x.y - a.items[f].y, bx = y.x - b.items[f].x, by = y.y - b.items[f].y;
        if (Math.hypot(ax - bx, ay - by) > 0.05) out.push(`${name} moved ${Math.round(Math.hypot(ax - bx, ay - by))} mm on plate ${x.plate}`);
      }
    }
  });
  return out;
}

module.exports = { relayout, layoutOf, compareLayouts, plateRect, bedOf, gridCols };
