// Fuzzy skin, the way Snapmaker Orca makes it (OrcaSlicer FuzzySkin.cpp): on each layer, new points are put along the
// wall's path about "point distance" apart (each gap 3/4 to 5/4 of it, at random), and each point is pushed sideways
// by noise × thickness. The noise is Classic (a new random number for every point) or a coherent noise (Perlin,
// Billow, Ridged multifractal, Voronoi) read at the point's x, y and the layer's height, with features "feature size"
// mm across. Only side walls get it: the outer walls of the outline ("Contour"), and of holes too ("Contour and hole"),
// never top or bottom surfaces, and not the first layer unless asked.
//
// Here: the same noise in JavaScript (the close-up sample) and in GLSL (shaded onto the model in the 3D views: the
// same hash, so the two look alike), the per-layer fuzz of a path, layer beads as a mesh (the sample, and the real
// slice's outer walls from the G-code), and which faces of a model are the walls of holes.
import * as THREE from './vendor/three.module.js';
import { OrbitControls } from './vendor/OrbitControls.js';

export const NOISE_TYPES = ['classic', 'perlin', 'billow', 'ridgedmulti', 'voronoi'];
export const FUZZY_DEFAULTS = { fuzzy_skin: 'none', fuzzy_skin_thickness: 0.2, fuzzy_skin_point_distance: 0.3, fuzzy_skin_first_layer: false,
  fuzzy_skin_mode: 'displacement', fuzzy_skin_noise_type: 'classic', fuzzy_skin_scale: 1, fuzzy_skin_octaves: 4, fuzzy_skin_persistence: 0.5 };
export const FUZZY_KEYS = Object.keys(FUZZY_DEFAULTS);

// how far the surface moves for a noise value of 1 (× thickness): Extrusion mode changes the line's width, so its
// outside edge moves half as far (Orca: Arachne only)
export const modeAmp = (mode) => (mode === 'extrusion' ? 0.5 : 1);

// ---------- noise (the shader below is the same, line for line) ----------
function hash(x, y, z, s) {
  let h = (Math.imul((x + 4096) | 0, 374761393) + Math.imul((y + 4096) | 0, 668265263) + Math.imul((z + 4096) | 0, 2246822519 | 0) + Math.imul(s, 3266489917 | 0)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return h >>> 0;
}
const rnd11 = (x, y, z, s) => hash(x, y, z, s) / 4294967295 * 2 - 1;
function grad(h, x, y, z) {
  const k = h & 15, u = k < 8 ? x : y, v = k < 4 ? y : (k === 12 || k === 14 ? x : z);
  return ((k & 1) ? -u : u) + ((k & 2) ? -v : v);
}
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const lerp = (a, b, t) => a + (b - a) * t;
export function perlin(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), fx = x - X, fy = y - Y, fz = z - Z;
  const u = fade(fx), v = fade(fy), w = fade(fz);
  const g = (i, j, k) => grad(hash(X + i, Y + j, Z + k, 0), fx - i, fy - j, fz - k);
  return lerp(lerp(lerp(g(0, 0, 0), g(1, 0, 0), u), lerp(g(0, 1, 0), g(1, 1, 0), u), v),
    lerp(lerp(g(0, 0, 1), g(1, 0, 1), u), lerp(g(0, 1, 1), g(1, 1, 1), u), v), w);
}
// libnoise's modules, as Orca sets them up (frequency = 1 / feature size; lacunarity 2)
export function coherent(type, x, y, z, octaves = 4, persistence = 0.5) {
  if (type === 'voronoi') {
    // the value of the nearest of one random point per cell: flat patches
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
    let best = Infinity, val = 0;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
      const cx = X + i, cy = Y + j, cz = Z + k;
      const px = cx + (hash(cx, cy, cz, 1) / 4294967295), py = cy + (hash(cx, cy, cz, 2) / 4294967295), pz = cz + (hash(cx, cy, cz, 3) / 4294967295);
      const d = (px - x) ** 2 + (py - y) ** 2 + (pz - z) ** 2;
      if (d < best) { best = d; val = rnd11(cx, cy, cz, 4); }
    }
    return val;
  }
  let v = 0, amp = 1, f = 1, weight = 1;
  for (let o = 0; o < octaves; o++) {
    const n = perlin(x * f + o * 31.7, y * f + o * 17.3, z * f + o * 11.1);
    if (type === 'billow') v += (2 * Math.abs(n) - 1) * amp;
    else if (type === 'ridgedmulti') {
      let s = 1 - Math.abs(n); s *= s; s *= weight;
      weight = Math.min(1, Math.max(0, s * 2));
      v += s * Math.pow(f, -1);
    } else v += n * amp;
    amp *= persistence; f *= 2;
  }
  if (type === 'billow') return v + 0.5;
  if (type === 'ridgedmulti') return v * 1.25 - 1;
  return v;
}
// a seeded random generator (Classic noise, and the gaps between points)
export function rng(seed = 1) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }

// ---------- one layer's path, fuzzed as Orca does it ----------
// pts: [x, y, x, y, …] (a closed loop); z: the layer's slice height. Returns the new loop.
export function fuzzLoop(pts, z, cfg, rand) {
  const dist = Math.max(0.05, +cfg.fuzzy_skin_point_distance || 0.3), thick = (+cfg.fuzzy_skin_thickness || 0) * modeAmp(cfg.fuzzy_skin_mode);
  const type = cfg.fuzzy_skin_noise_type || 'classic', sc = Math.max(0.1, +cfg.fuzzy_skin_scale || 1);
  const oct = Math.max(1, Math.min(10, cfg.fuzzy_skin_octaves | 0 || 4)), pers = +cfg.fuzzy_skin_persistence || 0.5;
  const noise = type === 'classic' ? () => rand() * 2 - 1 : (x, y) => coherent(type, x / sc, y / sc, z / sc, oct, pers);
  const minD = dist * 0.75, range = dist * 0.5;
  const n = pts.length / 2, out = [];
  let left = rand() * (minD / 2);
  let x0 = pts[(n - 1) * 2], y0 = pts[(n - 1) * 2 + 1];
  for (let i = 0; i < n; i++) {
    const x1 = pts[i * 2], y1 = pts[i * 2 + 1], dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy);
    let d = left;
    if (L > 0) {
      const nx = -dy / L, ny = dx / L;
      for (; d < L; d += minD + rand() * range) {
        const ax = x0 + dx * d / L, ay = y0 + dy * d / L, r = noise(ax, ay) * thick;
        out.push(ax + nx * r, ay + ny * r);
      }
    }
    left = d - L; x0 = x1; y0 = y1;
  }
  return out.length >= 6 ? out : pts.slice();
}

// ---------- layer beads as a mesh ----------
// layers: [{ z (the layer's top), h, paths: [{ pts: [x,y,…], w, closed }] }]. Each path becomes a tube with a rounded
// (elliptic) cross-section w wide and h tall, so the layer lines and the fuzz look the way the plastic lies.
export function beadGeometry(layers, sides = 8) {
  let nPts = 0;
  for (const L of layers) for (const p of L.paths) nPts += p.pts.length / 2;
  const pos = new Float32Array(nPts * sides * 3), nor = new Float32Array(nPts * sides * 3);
  const idx = [];
  const cs = [], sn = [];
  for (let k = 0; k < sides; k++) { cs.push(Math.cos((k / sides) * Math.PI * 2)); sn.push(Math.sin((k / sides) * Math.PI * 2)); }
  let v = 0;
  for (const L of layers) {
    const zc = L.z - L.h / 2, hz = L.h / 2;
    for (const p of L.paths) {
      const P = p.pts, n = P.length / 2, hw = (p.w || 0.42) / 2;
      if (n < 2) continue;
      const base = v;
      for (let i = 0; i < n; i++) {
        // the path's sideways direction here: the average of the two segments' normals
        const ip = p.closed ? (i - 1 + n) % n : Math.max(0, i - 1), inx = p.closed ? (i + 1) % n : Math.min(n - 1, i + 1);
        let tx = P[inx * 2] - P[ip * 2], ty = P[inx * 2 + 1] - P[ip * 2 + 1];
        const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;
        const nx = -ty, ny = tx;
        for (let k = 0; k < sides; k++) {
          const o = (v + k) * 3;
          pos[o] = P[i * 2] + nx * hw * cs[k]; pos[o + 1] = P[i * 2 + 1] + ny * hw * cs[k]; pos[o + 2] = zc + hz * sn[k];
          let gx = nx * cs[k] / hw, gy = ny * cs[k] / hw, gz = sn[k] / hz;
          const gl = Math.hypot(gx, gy, gz) || 1;
          nor[o] = gx / gl; nor[o + 1] = gy / gl; nor[o + 2] = gz / gl;
        }
        v += sides;
      }
      const segs = p.closed ? n : n - 1;
      for (let i = 0; i < segs; i++) {
        const a = base + i * sides, b = base + ((i + 1) % n) * sides;
        for (let k = 0; k < sides; k++) {
          const k2 = (k + 1) % sides;
          idx.push(a + k, b + k, b + k2, a + k, b + k2, a + k2);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos.subarray(0, v * 3), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor.subarray(0, v * 3), 3));
  g.setIndex(v > 65535 ? new THREE.Uint32BufferAttribute(idx, 1) : new THREE.Uint16BufferAttribute(idx, 1));
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

// ---------- the close-up sample: a small rounded block with a round hole, printed layer by layer ----------
// 20 × 20 mm, 8 mm tall, the corners rounded (4 mm) and a 9 mm hole, so flat sides, curves and a hole all show.
function roundedSquare(half, r, step) {
  const pts = [];
  const corners = [[half - r, half - r, 0], [-(half - r), half - r, 90], [-(half - r), -(half - r), 180], [half - r, -(half - r), 270]];
  for (const [cx, cy, a0] of corners) {
    const n = Math.max(4, Math.ceil((Math.PI / 2 * r) / step));
    for (let i = 0; i <= n; i++) { const a = (a0 + 90 * i / n) * Math.PI / 180; pts.push(cx + r * Math.cos(a), cy + r * Math.sin(a)); }
    // the straight side after the corner
    const a1 = (a0 + 90) * Math.PI / 180, ex = cx + r * Math.cos(a1), ey = cy + r * Math.sin(a1);
    const nxt = corners[(corners.findIndex(c => c[2] === a0) + 1) % 4], nx = nxt[0] + r * Math.cos(a1), ny = nxt[1] + r * Math.sin(a1);
    const len = Math.hypot(nx - ex, ny - ey), m = Math.max(1, Math.ceil(len / step));
    for (let i = 1; i < m; i++) pts.push(ex + (nx - ex) * i / m, ey + (ny - ey) * i / m);
  }
  return pts;
}
function circle(r, step, cw = false) {
  const n = Math.max(24, Math.ceil(2 * Math.PI * r / step)), pts = [];
  for (let i = 0; i < n; i++) { const a = (cw ? -1 : 1) * 2 * Math.PI * i / n; pts.push(r * Math.cos(a), r * Math.sin(a)); }
  return pts;
}
// cfg: the fuzzy settings; print: { layer_height, first_layer, width }
export function sampleLayers(cfg, print, { size = 20, height = 8, hole = 4.5 } = {}) {
  const lh = Math.max(0.04, +print.layer_height || 0.2), h0 = Math.max(0.04, +print.first_layer || lh), w = Math.max(0.2, +print.width || 0.42);
  const on = cfg.fuzzy_skin && cfg.fuzzy_skin !== 'none', holesToo = on && cfg.fuzzy_skin !== 'external';
  const outer = roundedSquare(size / 2 - w / 2, 4 - w / 2, 0.1), inner = circle(hole + w / 2, 0.1, true);
  const rand = rng(12345);
  const layers = [];
  for (let z = h0, k = 0; z <= height + 1e-6; k++, z = h0 + k * lh) {
    const hh = k === 0 ? h0 : lh, sliceZ = z - hh / 2, fz = on && (k > 0 || cfg.fuzzy_skin_first_layer);
    layers.push({ z, h: hh, paths: [
      { pts: fz ? fuzzLoop(outer, sliceZ, cfg, rand) : outer, w, closed: true },
      { pts: fz && holesToo ? fuzzLoop(inner, sliceZ, cfg, rand) : inner, w, closed: true },
    ] });
  }
  return { layers, top: layers.length ? layers[layers.length - 1].z : height, size, hole, w };
}
// the flat top of the sample (top surfaces don't get fuzz)
export function sampleTop(s) {
  const shape = new THREE.Shape(), o = roundedSquare(s.size / 2, 4, 0.2);
  shape.moveTo(o[0], o[1]); for (let i = 2; i < o.length; i += 2) shape.lineTo(o[i], o[i + 1]); shape.closePath();
  const hp = new THREE.Path(), c = circle(s.hole, 0.2);
  hp.moveTo(c[0], c[1]); for (let i = 2; i < c.length; i += 2) hp.lineTo(c[i], c[i + 1]); hp.closePath();
  shape.holes.push(hp);
  const g = new THREE.ShapeGeometry(shape, 1);
  g.translate(0, 0, s.top - 0.02);
  return g;
}

// ---------- which faces of a model are the walls of holes ----------
// "Contour" fuzzes only the outline's outer walls, not those of holes. The model is cut into horizontal slices; in each
// slice the cut edges are joined into loops. A loop is the wall of a hole when, from just outside its edges (on the
// side the faces point to), no straight line to the left, right, front or back gets out without hitting the model:
// the air there is shut in. (Counting how many loops surround a loop goes wrong on models made of overlapping parts.)
// lists: one Float32Array of triangle corners (x,y,z × 3) per mesh part. Returns one flag per face (1 = a hole's wall).
export function holeFaces(lists, step = 0.3) {
  const flags = lists.map(p => new Uint8Array(p.length / 9));
  let N = 0; for (const p of lists) N += p.length / 9;
  if (!N) return flags;
  const part = new Uint16Array(N), loc = new Uint32Array(N), zmin = new Float32Array(N), zmax = new Float32Array(N);
  let t = 0, Z0 = Infinity, Z1 = -Infinity;
  lists.forEach((p, c) => {
    for (let i = 0; i < p.length / 9; i++, t++) {
      const a = p[i * 9 + 2], b = p[i * 9 + 5], d = p[i * 9 + 8];
      part[t] = c; loc[t] = i; zmin[t] = Math.min(a, b, d); zmax[t] = Math.max(a, b, d);
      if (zmin[t] < Z0) Z0 = zmin[t]; if (zmax[t] > Z1) Z1 = zmax[t];
    }
  });
  const order = new Uint32Array(N); for (let i = 0; i < N; i++) order[i] = i;
  order.sort((a, b) => zmin[a] - zmin[b]);
  let active = [], next = 0;
  const sx = [], sy = [], ex = [], ey = [], snx = [], sny = [], stri = [];
  for (let z = Z0 + step * 0.5 + 0.000137; z < Z1; z += step) {
    while (next < N && zmin[order[next]] < z) active.push(order[next++]);
    active = active.filter(i => zmax[i] > z);
    sx.length = sy.length = ex.length = ey.length = snx.length = sny.length = stri.length = 0;
    for (const i of active) {
      const P = lists[part[i]], o = loc[i] * 9;
      const cut = [];
      for (let e = 0; e < 3; e++) {
        let A = o + e * 3, B = o + ((e + 1) % 3) * 3;
        const za = P[A + 2], zb = P[B + 2];
        if ((za < z) === (zb < z)) continue;
        // the same edge in the next face is cut in the same order, so the two meet exactly
        if (za > zb || (za === zb && P[A] > P[B])) { const s = A; A = B; B = s; }
        const f = (z - P[A + 2]) / (P[B + 2] - P[A + 2]);
        cut.push(P[A] + (P[B] - P[A]) * f, P[A + 1] + (P[B + 1] - P[A + 1]) * f);
      }
      if (cut.length !== 4) continue;
      // the way the face points, flat (the side the air is on)
      const ux = P[o + 3] - P[o], uy = P[o + 4] - P[o + 1], uz = P[o + 5] - P[o + 2], vx = P[o + 6] - P[o], vy = P[o + 7] - P[o + 1], vz = P[o + 8] - P[o + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nl = Math.hypot(nx, ny) || 1;
      sx.push(cut[0]); sy.push(cut[1]); ex.push(cut[2]); ey.push(cut[3]); snx.push(nx / nl); sny.push(ny / nl); stri.push(i);
    }
    const S = stri.length;
    if (!S) continue;
    // join the cut edges into loops at shared points
    const at = new Map();
    const key = (x, y) => x + ',' + y;
    for (let s = 0; s < S; s++) {
      for (const k of [key(sx[s], sy[s]), key(ex[s], ey[s])]) { const l = at.get(k); if (l) l.push(s); else at.set(k, [s]); }
    }
    const loopOf = new Int32Array(S).fill(-1), members = [];
    for (let s = 0; s < S; s++) {
      if (loopOf[s] >= 0) continue;
      const L = members.length, list = [s], stack = [s]; loopOf[s] = L;
      while (stack.length) {
        const c = stack.pop();
        for (const k of [key(sx[c], sy[c]), key(ex[c], ey[c])]) for (const o2 of at.get(k)) if (loopOf[o2] < 0) { loopOf[o2] = L; stack.push(o2); list.push(o2); }
      }
      members.push(list);
    }
    // the edges in bands of y (for rays along x) and of x (for rays along y)
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let s = 0; s < S; s++) { x0 = Math.min(x0, sx[s], ex[s]); x1 = Math.max(x1, sx[s], ex[s]); y0 = Math.min(y0, sy[s], ey[s]); y1 = Math.max(y1, sy[s], ey[s]); }
    const B = Math.max(1, Math.min(512, Math.ceil(S / 8)));
    const band = (lo, hi, a0, a1) => { const w = (hi - lo) / B || 1; const bins = Array.from({ length: B }, () => []);
      for (let s = 0; s < S; s++) { const u = a0[s] < a1[s] ? a0[s] : a1[s], v = a0[s] < a1[s] ? a1[s] : a0[s];
        for (let b = Math.max(0, Math.floor((u - lo) / w)); b <= Math.min(B - 1, Math.floor((v - lo) / w)); b++) bins[b].push(s); }
      return { bins, at: (q) => bins[Math.max(0, Math.min(B - 1, Math.floor((q - lo) / w)))] }; };
    const byY = band(y0, y1, sy, ey), byX = band(x0, x1, sx, ex);
    // does a line from (px, py) going +x / -x / +y / -y get out without crossing an edge?
    const escapes = (px, py) => {
      let hitR = false, hitL = false;
      for (const s of byY.at(py)) {
        const ay = sy[s], by = ey[s];
        if ((ay > py) === (by > py)) continue;
        const xi = sx[s] + (py - ay) / (by - ay) * (ex[s] - sx[s]);
        if (xi > px) hitR = true; else hitL = true;
        if (hitR && hitL) break;
      }
      if (!hitR || !hitL) return true;
      let hitU = false, hitD = false;
      for (const s of byX.at(px)) {
        const ax = sx[s], bx = ex[s];
        if ((ax > px) === (bx > px)) continue;
        const yi = sy[s] + (px - ax) / (bx - ax) * (ey[s] - sy[s]);
        if (yi > py) hitU = true; else hitD = true;
        if (hitU && hitD) break;
      }
      return !hitU || !hitD;
    };
    for (const list of members) {
      // a few points spread along the loop, each just outside its edge; one that gets out makes it an outside wall
      const tries = Math.min(list.length, 48), stepI = list.length / tries;
      let out = false;
      for (let k = 0; k < tries && !out; k++) {
        const s = list[Math.floor(k * stepI)], d = 0.02;
        out = escapes((sx[s] + ex[s]) / 2 + snx[s] * d, (sy[s] + ey[s]) / 2 + sny[s] * d + 1e-7);
      }
      if (!out) for (const s of list) { const i = stri[s]; flags[part[i]][loc[i]] = 1; }
      else for (const s of list) { const i = stri[s]; flags[part[i]][loc[i]] = 0; }
    }
  }
  return flags;
}

// ---------- the shader: fuzz shaded onto the model (renderer/viewer.js adds it to every model material) ----------
// uFz:  on (0/1), noise type (index in NOISE_TYPES), thickness × mode, point distance
// uFz2: feature size, octaves, persistence, layer height
// uFz3: the first layer's top (fuzz starts above it; far below the model = first layer too), model bottom, -, -
export const FUZZ_UNIFORMS = { uFz: { value: new THREE.Vector4() }, uFz2: { value: new THREE.Vector4(1, 4, 0.5, 0.2) }, uFz3: { value: new THREE.Vector4(-1e9, 0, 0, 0) } };
export function applyFuzzUniforms(fz) {
  const U = FUZZ_UNIFORMS;
  if (!fz) { U.uFz.value.x = 0; return; }
  U.uFz.value.set(1, fz.type, fz.thick, fz.dist);
  U.uFz2.value.set(fz.scale, fz.octaves, fz.persistence, fz.lh);
  U.uFz3.value.set(fz.firstTop, fz.bottom, 0, 0);
}
// the settings → what the shader needs
export function fuzzShaderCfg(cfg, print, bottom = 0) {
  if (!cfg || !cfg.fuzzy_skin || cfg.fuzzy_skin === 'none') return null;
  const lh = Math.max(0.04, +print.layer_height || 0.2), h0 = Math.max(0.04, +print.first_layer || lh);
  return { type: Math.max(0, NOISE_TYPES.indexOf(cfg.fuzzy_skin_noise_type || 'classic')), thick: (+cfg.fuzzy_skin_thickness || 0) * modeAmp(cfg.fuzzy_skin_mode),
    dist: Math.max(0.05, +cfg.fuzzy_skin_point_distance || 0.3), scale: Math.max(0.1, +cfg.fuzzy_skin_scale || 1), octaves: Math.max(1, Math.min(10, cfg.fuzzy_skin_octaves | 0 || 4)),
    persistence: +cfg.fuzzy_skin_persistence || 0.5, lh, firstTop: cfg.fuzzy_skin_first_layer ? -1e9 : bottom + h0, bottom: bottom + h0, holes: cfg.fuzzy_skin !== 'external' };
}
export const FUZZ_GLSL_PARS = `
uniform vec4 uFz;
uniform vec4 uFz2;
uniform vec4 uFz3;
varying float vFuzzy;
uint fzHash(int x, int y, int z, uint s) {
  uint h = uint(x + 4096) * 374761393u + uint(y + 4096) * 668265263u + uint(z + 4096) * 2246822519u + s * 3266489917u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  return h ^ (h >> 16u);
}
float fzR11(int x, int y, int z, uint s) { return float(fzHash(x, y, z, s)) / 4294967295.0 * 2.0 - 1.0; }
float fzGrad(uint h, vec3 f) {
  uint k = h & 15u; float u = k < 8u ? f.x : f.y; float v = k < 4u ? f.y : (k == 12u || k == 14u ? f.x : f.z);
  return ((k & 1u) == 0u ? u : -u) + ((k & 2u) == 0u ? v : -v);
}
float fzPerlin(vec3 p) {
  vec3 i = floor(p), f = p - i; ivec3 c = ivec3(i);
  vec3 w = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = fzGrad(fzHash(c.x, c.y, c.z, 0u), f), b = fzGrad(fzHash(c.x + 1, c.y, c.z, 0u), f - vec3(1, 0, 0));
  float cc = fzGrad(fzHash(c.x, c.y + 1, c.z, 0u), f - vec3(0, 1, 0)), d = fzGrad(fzHash(c.x + 1, c.y + 1, c.z, 0u), f - vec3(1, 1, 0));
  float e = fzGrad(fzHash(c.x, c.y, c.z + 1, 0u), f - vec3(0, 0, 1)), g = fzGrad(fzHash(c.x + 1, c.y, c.z + 1, 0u), f - vec3(1, 0, 1));
  float h = fzGrad(fzHash(c.x, c.y + 1, c.z + 1, 0u), f - vec3(0, 1, 1)), k = fzGrad(fzHash(c.x + 1, c.y + 1, c.z + 1, 0u), f - vec3(1, 1, 1));
  return mix(mix(mix(a, b, w.x), mix(cc, d, w.x), w.y), mix(mix(e, g, w.x), mix(h, k, w.x), w.y), w.z);
}
float fzCoherent(int type, vec3 p) {
  if (type == 4) {
    vec3 i = floor(p); ivec3 c = ivec3(i); float best = 1e9, val = 0.0;
    for (int a = -1; a <= 1; a++) for (int b = -1; b <= 1; b++) for (int d = -1; d <= 1; d++) {
      ivec3 q = c + ivec3(a, b, d);
      vec3 pt = vec3(q) + vec3(float(fzHash(q.x, q.y, q.z, 1u)), float(fzHash(q.x, q.y, q.z, 2u)), float(fzHash(q.x, q.y, q.z, 3u))) / 4294967295.0;
      vec3 dd = pt - p; float dist = dot(dd, dd);
      if (dist < best) { best = dist; val = fzR11(q.x, q.y, q.z, 4u); }
    }
    return val;
  }
  float v = 0.0, amp = 1.0, fr = 1.0, wgt = 1.0;
  for (int o = 0; o < 10; o++) {
    if (float(o) >= uFz2.y) break;
    float n = fzPerlin(p * fr + vec3(float(o) * 31.7, float(o) * 17.3, float(o) * 11.1));
    if (type == 2) v += (2.0 * abs(n) - 1.0) * amp;
    else if (type == 3) { float s = 1.0 - abs(n); s *= s; s *= wgt; wgt = clamp(s * 2.0, 0.0, 1.0); v += s / fr; }
    else v += n * amp;
    amp *= uFz2.z; fr *= 2.0;
  }
  if (type == 2) return v + 0.5;
  if (type == 3) return v * 1.25 - 1.0;
  return v;
}
// how far the surface is pushed out here (mm): the noise at this layer's slice height, plus the round of the layer bead
float fzHeight(vec3 p) {
  float lh = uFz2.w;
  float L = floor((p.z - uFz3.y) / lh);
  float zs = uFz3.y + (L + 0.5) * lh;
  int type = int(uFz.y + 0.5);
  float n;
  if (type == 0) {
    // Classic: a random push at points about "point distance" apart, straight lines between them, new on every layer
    // (each layer's points fall in different places: the grid is shifted by a random amount per layer)
    int li = int(L);
    vec2 q = p.xy / uFz.w + vec2(fzR11(li, 0, 0, 8u), fzR11(li, 0, 0, 9u)) * 4.0;
    vec2 i = floor(q), f = q - i; ivec2 c = ivec2(i);
    n = mix(mix(fzR11(c.x, c.y, li, 7u), fzR11(c.x + 1, c.y, li, 7u), f.x), mix(fzR11(c.x, c.y + 1, li, 7u), fzR11(c.x + 1, c.y + 1, li, 7u), f.x), f.y);
  } else n = fzCoherent(type, vec3(p.xy, zs) / uFz2.x);
  // each layer a rounded bead: the light catches its top and its bottom curls into the groove under it
  float t = fract((p.z - uFz3.y) / lh);
  return n * uFz.z + sin(t * 3.14159265) * lh * 0.4;
}
`;
// goes right after three.js works out the surface normal (normal_fragment_maps)
export const FUZZ_GLSL_NORMAL = `
float fzRough = 0.0;
if (uFz.x > 0.5 && vFuzzy > 0.0 && vObjPos.z > uFz3.x) {
  // fade out when a pixel covers several fuzz points (it would only flicker): the surface then just looks rough
  float px = max(length(dFdx(vObjPos)), length(dFdy(vObjPos)));
  float cell = int(uFz.y + 0.5) == 0 ? min(uFz.w, uFz2.w * 1.5) : min(uFz2.x * 0.5, max(uFz.w, uFz2.w));
  float detail = 1.0 - smoothstep(cell * 0.15, cell * 0.6, px);
  float H = fzHeight(vObjPos) * vFuzzy * detail;
  vec3 sp = -vViewPosition, sx = dFdx(sp), sy = dFdy(sp);
  vec3 R1 = cross(sy, normal), R2 = cross(normal, sx);
  float det = dot(sx, R1) * faceDirection;
  vec3 g = sign(det) * (dFdx(H) * R1 + dFdy(H) * R2);
  normal = normalize(abs(det) * normal - g);
  fzRough = vFuzzy;
  roughnessFactor = mix(roughnessFactor, max(roughnessFactor, 0.75), vFuzzy * 0.7);
}
`;

// ---------- a small 3D view for the close-ups (the sample, the real slice's walls) ----------
// The light comes low from the side, as it does across a real wall, so the texture and the layer lines show.
export class BeadView {
  constructor(container) {
    this.container = container;
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(window.devicePixelRatio);
    container.prepend(this.renderer.domElement);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue('--viewer-bg').trim() || '#1F262D');
    this.camera = new THREE.PerspectiveCamera(30, 1, 0.05, 2000);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x667788, 1.1));
    // the lights go with the camera (to its left and a little above, aimed just ahead of it), so however the view is
    // turned, light grazes across the wall facing you
    this.scene.add(this.camera);
    const aim = new THREE.Object3D(); aim.position.set(0, 0, -100); this.camera.add(aim);
    const key = new THREE.DirectionalLight(0xffffff, 2.3); key.position.set(-160, 60, -40); key.target = aim; this.camera.add(key);
    const fill = new THREE.DirectionalLight(0xffffff, 0.45); fill.position.set(120, 40, 60); fill.target = aim; this.camera.add(fill);
    this.group = new THREE.Group(); this.scene.add(this.group);
    new ResizeObserver(() => this.resize()).observe(container);
    this.resize();
    const loop = () => {
      if (this.container.isConnected && this.container.offsetParent) {
        this.controls.update();
        this.renderer.render(this.scene, this.camera);
      }
      this.raf = requestAnimationFrame(loop);
    };
    loop();
  }
  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
  }
  // meshes: [{ geometry, color }]; fit: frame them (otherwise the view stays where it is)
  show(meshes, fit = true) {
    for (const o of [...this.group.children]) { this.group.remove(o); o.geometry.dispose(); o.material.dispose(); }
    const box = new THREE.Box3();
    for (const m of meshes) {
      const mesh = new THREE.Mesh(m.geometry, new THREE.MeshStandardMaterial({ color: new THREE.Color(m.color || '#d9d9d9'), roughness: 0.55, metalness: 0.02, side: THREE.DoubleSide }));
      this.group.add(mesh);
      m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox);
    }
    if (fit && !box.isEmpty()) this.frame(box);
  }
  // look at the front of the box from a little above, close enough that it fills the view
  frame(box, dist = null) {
    const c = box.getCenter(new THREE.Vector3()), sz = box.getSize(new THREE.Vector3());
    const d = dist || Math.max(sz.x, sz.y, sz.z * 1.6, 4) * 2.4;
    this.controls.target.copy(c);
    this.camera.position.set(c.x - d * 0.25, c.y - d, c.z + d * 0.32);
    this.camera.near = Math.max(0.01, d / 500); this.camera.far = d * 50; this.camera.updateProjectionMatrix();
    this.camera.lookAt(c);
  }
}
