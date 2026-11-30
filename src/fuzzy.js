// Fuzzy skin's real result: the outer walls of a sliced print, read from its G-code, for the close-up in the Fuzzy skin
// window (renderer/fuzzy.js draws them as layer beads). Only "Outer wall" and "Overhang wall" moves that extrude are
// kept, with each move's line width and layer height (Orca writes ;WIDTH: and ;HEIGHT: before them).
//   outerWalls(text)            -> { layers: [{ z, h, paths: [{ w, pts: [x, y, …] }] }], points }
//   wallBand(walls, z, maxPts)  -> the layers around height z, up to about maxPts points in all
'use strict';

const WALLS = new Set(['Outer wall', 'Overhang wall']);

function outerWalls(text) {
  const stop = (() => { const c = text.lastIndexOf('; CONFIG_BLOCK_START'); return c > 0 ? c : text.length; })();
  const layers = [];
  let x = 0, y = 0, z = 0, type = '', relE = true, eAbs = 0, w = 0.42, h = 0.2, L = null, cur = null, pos = 0, points = 0;
  while (pos < stop) {
    let nl = text.indexOf('\n', pos); if (nl < 0) nl = text.length;
    const line = text.slice(pos, nl); pos = nl + 1;
    const c = line.charCodeAt(0);
    if (c === 59) {
      if (line.startsWith(';TYPE:')) { type = line.slice(6).trim(); cur = null; }
      else if (line.startsWith(';LAYER_CHANGE')) { L = { z: 0, h, paths: [] }; layers.push(L); cur = null; }
      else if (line.startsWith(';Z:')) { if (L) L.z = +line.slice(3); }
      else if (line.startsWith(';HEIGHT:')) { const v = parseFloat(line.slice(8)); if (v > 0) { h = v; if (L && !L.paths.length) L.h = v; } }
      else if (line.startsWith(';WIDTH:')) { const v = parseFloat(line.slice(7)); if (v > 0) { if (cur && Math.abs(cur.w - v) > 1e-6) cur = null; w = v; } }
      continue;
    }
    if (c === 77) { if (line.startsWith('M83')) relE = true; else if (line.startsWith('M82')) relE = false; continue; }
    if (c !== 71) continue;
    if (line.startsWith('G92')) { const m = /E(-?[\d.]+)/.exec(line); if (m) eAbs = +m[1]; continue; }
    if (!(line.startsWith('G1 ') || line.startsWith('G0 '))) { if (line.startsWith('G2 ') || line.startsWith('G3 ')) cur = null; continue; }
    const semi = line.indexOf(';'); const cmd = semi >= 0 ? line.slice(0, semi) : line;
    let nx = x, ny = y, nz = z, de = 0, hasE = false;
    for (const part of cmd.split(' ')) {
      const k = part.charCodeAt(0), v = +part.slice(1);
      if (k === 88) nx = v; else if (k === 89) ny = v; else if (k === 90) nz = v;
      else if (k === 69) { hasE = true; if (relE) de = v; else { de = v - eAbs; eAbs = v; } }
    }
    if (L && WALLS.has(type) && hasE && de > 0 && (nx !== x || ny !== y)) {
      if (!cur) { cur = { w, pts: [x, y] }; L.paths.push(cur); points++; }
      cur.pts.push(nx, ny); points++;
    } else if (cur && (nx !== x || ny !== y || nz !== z)) cur = null;
    x = nx; y = ny; z = nz;
  }
  const out = layers.filter(l => l.paths.length);
  // a loop that ends where it began is closed
  for (const l of out) for (const p of l.paths) {
    const n = p.pts.length / 2;
    p.closed = n > 3 && Math.hypot(p.pts[0] - p.pts[(n - 1) * 2], p.pts[1] - p.pts[(n - 1) * 2 + 1]) < Math.max(0.05, p.w * 0.6);
    if (p.closed) p.pts.length -= 2;
  }
  return { layers: out, points };
}

// the layers nearest height z (alternately above and below), as many as fit in maxPts points
function wallBand(walls, z, maxPts = 160000) {
  const ls = walls.layers;
  if (!ls.length) return { layers: [], from: 0, to: 0 };
  let mid = 0;
  for (let i = 0; i < ls.length; i++) if (Math.abs(ls[i].z - z) < Math.abs(ls[mid].z - z)) mid = i;
  const count = (l) => l.paths.reduce((n, p) => n + p.pts.length / 2, 0);
  let lo = mid, hi = mid, total = count(ls[mid]);
  for (;;) {
    let grew = false;
    for (const up of [true, false]) {
      const i = up ? hi + 1 : lo - 1;
      if (i < 0 || i >= ls.length) continue;
      const n = count(ls[i]);
      if (total + n > maxPts) continue;
      total += n; if (up) hi = i; else lo = i; grew = true;
    }
    if (!grew) break;
  }
  return { layers: ls.slice(lo, hi + 1).map(l => ({ z: l.z, h: l.h, paths: l.paths.map(p => ({ w: p.w, closed: p.closed, pts: Float32Array.from(p.pts) })) })), from: ls[lo].z, to: ls[hi].z, points: total };
}

module.exports = { outerWalls, wallBand };
