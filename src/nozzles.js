// The nozzles on a printer's toolheads (2.75): read from the printer (a Snapmaker U1 reports each toolhead's
// nozzle_diameter and nozzle_volume_type, "standard" or "high_flow"), plus whether they're hardened steel, which
// the printer doesn't report. Snapmaker's own profiles give the U1's 0.2, 0.6 and 0.8 mm nozzles as hardened steel
// and the 0.4 mm ones as stainless, so that's the default; the user can say otherwise per printer.

const SIZES = [0.2, 0.4, 0.6, 0.8];
const round2 = (v) => Math.round(v * 100) / 100;
// a reported diameter, to the nearest standard size (0.4000001 → 0.4)
function sizeOf(v) {
  const n = Number(v);
  if (!(n > 0.05 && n < 2)) return null;
  const s = SIZES.find(x => Math.abs(x - n) < 0.03);
  return s || round2(n);
}
const flowOf = (v) => (/high/i.test(String(v || '')) ? 'high_flow' : 'standard');

// hardened: 'auto' (by size, as Snapmaker ships them), 'yes' or 'no'
function isHardened(size, setting = 'auto') {
  if (setting === 'yes' || setting === true) return true;
  if (setting === 'no' || setting === false) return false;
  return size != null && Math.abs(size - 0.4) > 0.01;
}

// The toolheads of a printer: [{ index, size, flow, hardened }] from the printer's extruder objects (extruder,
// extruder1, …), or null when it reported none.
function headsFromStatus(status, setting = 'auto') {
  const ex = [];
  for (const [k, v] of Object.entries(status || {})) {
    const m = /^extruder(\d*)$/.exec(k);
    if (!m || !v || v.nozzle_diameter == null) continue;
    const i = m[1] === '' ? 0 : +m[1];
    const size = sizeOf(v.nozzle_diameter);
    if (size == null) continue;
    ex[i] = { index: i, size, flow: flowOf(v.nozzle_volume_type), hardened: isHardened(size, Array.isArray(setting) ? setting[i] : setting) };
  }
  const heads = ex.filter(Boolean);
  return heads.length ? heads : null;
}

// One nozzle size for slicing: Snapmaker Orca's U1 profiles use the same size on every toolhead, so a printer with
// mixed sizes is sliced for the size most of its (used) toolheads have; `mixed` says so.
function sliceSize(heads, used = null) {
  const list = (heads || []).filter(h => !used || used.includes(h.index + 1));
  const pool = list.length ? list : heads || [];
  if (!pool.length) return { size: 0.4, mixed: false };
  const count = new Map();
  for (const h of pool) count.set(h.size, (count.get(h.size) || 0) + 1);
  const size = [...count.entries()].sort((a, b) => b[1] - a[1] || Math.abs(a[0] - 0.4) - Math.abs(b[0] - 0.4))[0][0];
  return { size, mixed: new Set((heads || []).map(h => h.size)).size > 1 };
}

// The slicer's printer profile for a nozzle size: "Snapmaker U1 (0.4 nozzle)" → "Snapmaker U1 (0.6 nozzle)".
function machineForSize(base, size, has = () => true) {
  const name = String(base || '').replace(/\(\s*[\d.]+\s*nozzle\s*\)/i, `(${size} nozzle)`).replace(/\b[\d.]+ nozzle$/i, `${size} nozzle`);
  return name !== base && has(name) ? name : (has(base) ? base : null);
}

// A short description: "0.6 mm hardened", "0.4 mm High Flow", "T1–T3 0.6 mm hardened · T4 0.4 mm"
function describeHeads(heads) {
  if (!heads || !heads.length) return '';
  const one = (h) => `${h.size} mm${h.flow === 'high_flow' ? ' High Flow' : ''}${h.hardened ? ' hardened' : ''}`;
  const groups = [];
  for (const h of heads) {
    const d = one(h), g = groups.find(x => x.d === d);
    if (g) g.t.push(h.index + 1); else groups.push({ d, t: [h.index + 1] });
  }
  if (groups.length === 1) return groups[0].d;
  const tl = (t) => t.length > 2 && t[t.length - 1] - t[0] === t.length - 1 ? `T${t[0]}–T${t[t.length - 1]}` : t.map(n => `T${n}`).join(', ');
  return groups.map(g => `${tl(g.t)} ${g.d}`).join(' · ');
}

// Layer heights a nozzle can print: Snapmaker's profiles allow 0.04–0.30 mm on 0.4, 0.12–0.42 on 0.6, 0.16–0.56
// on 0.8 and 0.04–0.14 on 0.2 (the printer profile's own min/max wins when known).
function layerRange(size, prof = {}) {
  const lo = Number(prof.minLayer) || (size >= 0.6 ? round2(size * 0.2) : 0.04);
  const hi = Number(prof.maxLayer) || round2(size * (size <= 0.2 ? 0.7 : 0.75));
  return { min: lo, max: hi };
}

module.exports = { SIZES, sizeOf, flowOf, isHardened, headsFromStatus, sliceSize, machineForSize, describeHeads, layerRange };
