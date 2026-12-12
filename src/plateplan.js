// Fitting a model and its purge tower on a smaller printer's plate (2.77.2). The objects on the plate move as one
// group (their layout is kept): first only slid, then also turned, a few degrees at a time, until the group's outline
// and the tower (a square, kept a gap away from the model) both fit on the plate. The outline is the convex hull of
// the model seen from above, so a tapered model (a tree, a cone) leaves room for the tower beside its narrow end,
// which a bounding box would not. Pure geometry: no files, no slicer.

// Convex hull (Andrew's monotone chain) of [x, y] points, counter-clockwise, no repeated first point.
function hull(points) {
  const p = points.filter(q => Number.isFinite(q[0]) && Number.isFinite(q[1])).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}

const rotate = (poly, deg, cx, cy) => {
  const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return poly.map(([x, y]) => [cx + c * (x - cx) - s * (y - cy), cy + s * (x - cx) + c * (y - cy)]);
};
const bounds = (poly) => poly.reduce((b, [x, y]) => ({ x0: Math.min(b.x0, x), x1: Math.max(b.x1, x), y0: Math.min(b.y0, y), y1: Math.max(b.y1, y) }), { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity });

// Does a convex polygon (shifted by dx, dy) come within `gap` of an axis-aligned square? Separating-axis test of
// the polygon against the square grown by the gap (corners grown square: a little more room than needed).
function polyHitsRect(poly, dx, dy, r, gap) {
  const x0 = r.x0 - gap, x1 = r.x1 + gap, y0 = r.y0 - gap, y1 = r.y1 + gap;
  let px0 = Infinity, px1 = -Infinity, py0 = Infinity, py1 = -Infinity;
  for (const [x, y] of poly) { const X = x + dx, Y = y + dy; if (X < px0) px0 = X; if (X > px1) px1 = X; if (Y < py0) py0 = Y; if (Y > py1) py1 = Y; }
  if (px1 <= x0 || px0 >= x1 || py1 <= y0 || py0 >= y1) return false;
  const corners = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const nx = b[1] - a[1], ny = a[0] - b[0];   // outward normal of a counter-clockwise polygon's edge
    const d = nx * (a[0] + dx) + ny * (a[1] + dy);
    if (corners.every(([x, y]) => nx * x + ny * y >= d)) return false;
  }
  return true;
}

// plan({ outline, W, D, edge, gap, tower, fixed, step, angles })
//   outline: the plate's objects seen from above, [[x, y], …] in plate coordinates (0..W, 0..D)
//   tower:   the tower's side in mm (0 or null: no tower needed)
//   fixed:   areas nothing may cover ([{ x0, x1, y0, y1 }], e.g. a cutter corner)
// → { angle, dx, dy, cx, cy, tower: { x, y } | null } (turn by `angle` degrees about (cx, cy), then shift by dx, dy),
//   or { tooBig: true } when the model alone doesn't fit at any angle, or { noRoom: true } when it does but never
//   with the tower.
function plan({ outline, W, D, edge = 3, gap = 10, tower = 0, fixed = [], step = 2, angles = null }) {
  const h = hull(outline);
  if (h.length < 3) return null;
  const b0 = bounds(h), cx = (b0.x0 + b0.x1) / 2, cy = (b0.y0 + b0.y1) / 2;
  const list = angles || [0, ...Array.from({ length: 35 }, (_, i) => (i + 1) * 5).flatMap(a => [a, -a]).filter(a => a > -180), 90];
  const order = [...new Set(list)].sort((a, b) => Math.abs(a) - Math.abs(b) || b - a);
  let fitsAlone = false;
  for (const angle of order) {
    const poly = rotate(h, angle, cx, cy), b = bounds(poly);
    const w = b.x1 - b.x0, d = b.y1 - b.y0;
    if (w > W - 2 * edge + 1e-6 || d > D - 2 * edge + 1e-6) continue;
    // where the group may go: its bounds inside the plate's margins
    const dx0 = edge - b.x0, dx1 = W - edge - b.x1, dy0 = edge - b.y0, dy1 = D - edge - b.y1;
    const okFixed = (dx, dy) => !fixed.some(f => polyHitsRect(poly, dx, dy, f, 0));
    // steps counted from "not moved" (so no move at all is tried first), plus the extremes
    const along = (lo, hi) => {
      const c = Math.min(Math.max(0, lo), hi), v = new Set([c, lo, hi]), st = Math.max(step, (hi - lo) / 40);   // at most ~40 × 40 shifts
      for (let t = c + st; t <= hi + 1e-6; t += st) v.add(t);
      for (let t = c - st; t >= lo - 1e-6; t -= st) v.add(t);
      return [...v];
    };
    const shifts = [];
    for (const dx of along(dx0, dx1)) for (const dy of along(dy0, dy1)) shifts.push([dx, dy]);
    // keep the model as near where it was as possible
    shifts.sort((p, q) => Math.hypot(p[0], p[1]) - Math.hypot(q[0], q[1]));
    const alone = shifts.filter(([dx, dy]) => okFixed(dx, dy));
    if (!alone.length) continue;
    fitsAlone = true;
    if (!tower) { const [dx, dy] = alone[0]; return { angle, dx, dy, cx, cy, tower: null }; }
    // tower spots: along the plate's edges (where it leaves the most room), then anywhere
    const spots = [], sw = Math.max(step, (W - tower) / 60), sd = Math.max(step, (D - tower) / 60);
    for (let t = edge; t <= W - edge - tower + 1e-6; t += sw) spots.push([t, edge], [t, D - edge - tower]);
    for (let t = edge; t <= D - edge - tower + 1e-6; t += sd) spots.push([edge, t], [W - edge - tower, t]);
    spots.push([W - edge - tower, edge], [W - edge - tower, D - edge - tower]);
    const free = spots.map(([x, y]) => ({ x0: x, x1: x + tower, y0: y, y1: y + tower })).filter(r => !fixed.some(f => r.x0 < f.x1 && f.x0 < r.x1 && r.y0 < f.y1 && f.y0 < r.y1));
    for (const [dx, dy] of alone) {
      const r = free.find(t => !polyHitsRect(poly, dx, dy, t, gap));
      if (r) return { angle, dx, dy, cx, cy, tower: { x: r.x0, y: r.y0 } };
    }
  }
  return fitsAlone ? { noRoom: true } : { tooBig: true };
}

// The 3MF build-transform change that turns by `angle` about (cx, cy) and shifts by (dx, dy), in the app's
// 12-number layout (x' = x·M0 + y·M3 + z·M6 + M9 …), applied after an item's own transform (compose(T, this)).
function moveMatrix({ angle, dx, dy, cx, cy }) {
  const a = angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [c, s, 0, -s, c, 0, 0, 0, 1, cx - c * cx + s * cy + dx, cy - s * cx - c * cy + dy, 0];
}

module.exports = { plan, hull, moveMatrix, polyHitsRect };
