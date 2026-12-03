// Color mixer: the colors a multi-toolhead printer can make from the filaments it has, two ways.
//
//  * Layer blend: Snapmaker Orca's "Full Spectrum" mixed filaments print thin alternating layers of 2–3 real
//    filaments (e.g. T2 40% + T4 60%), which the eye blends into a new color. Seen from a normal distance the
//    layers mix as light does, so the color is the average in linear light (not the plain average of the hex
//    numbers, which comes out too dark). Snapmaker Orca's own swatch uses the plain average; both are given.
//  * Top coat: an opaque base under N thin layers of a see-through filament. Each filament's TD (transmission
//    distance, as HueForge measures it: the thickness at which it hides what's under it) sets how fast the top
//    color takes over: the base shows through by exp(−3 · thickness / TD).
//
// Pure functions only (no page, no files): window.Mixer in the app, module.exports in the tests.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Mixer = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // ------------------------------------------------------------ color spaces
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function hexRgb(hex) {
    const m = /^#?([0-9a-f]{6})/i.exec(String(hex || ''));
    if (!m) return [136, 136, 136];
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const rgbHex = (c) => '#' + c.map(v => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('').toUpperCase();
  const toLin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
  const fromLin = (c) => 255 * (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055);
  const lin = (hex) => hexRgb(hex).map(toLin);
  const linHex = (l) => rgbHex(l.map(v => fromLin(clamp(v, 0, 1))));
  function lab(hex) {
    const [r, g, b] = lin(hex);
    const f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    const x = f((r * 0.4124 + g * 0.3576 + b * 0.1805) / 0.95047), y = f(r * 0.2126 + g * 0.7152 + b * 0.0722), z = f((r * 0.0193 + g * 0.1192 + b * 0.9505) / 1.08883);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }
  // how different two colors look (CIE76 ΔE: about 2 is just noticeable, over 10 clearly different)
  const deltaE = (a, b) => { const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]); };

  // ------------------------------------------------------------ layer blends (Full Spectrum)
  // parts: [{ hex, pct }] (pct summing to 100)
  function blend(parts) {
    const out = [0, 0, 0];
    for (const p of parts) { const l = lin(p.hex); for (let i = 0; i < 3; i++) out[i] += l[i] * p.pct / 100; }
    return linHex(out);
  }
  // Snapmaker Orca's swatch for the same recipe (plain average of the sRGB numbers)
  function orcaSwatch(parts) {
    const out = [0, 0, 0];
    for (const p of parts) { const c = hexRgb(p.hex); for (let i = 0; i < 3; i++) out[i] += c[i] * p.pct / 100; }
    return rgbHex(out);
  }
  // Every 2-color blend of the sources, in steps (10 % by default), and 3-color blends in 20 % steps.
  // sources: [{ key, hex, ... }]. Returns [{ parts: [{ key, pct }], hex }]
  function candidates(sources, { step2 = 10, step3 = 20, three = true } = {}) {
    const out = [];
    for (let i = 0; i < sources.length; i++) for (let j = i + 1; j < sources.length; j++) {
      for (let p = step2; p < 100; p += step2) {
        const parts = [{ key: sources[i].key, pct: 100 - p }, { key: sources[j].key, pct: p }];
        out.push({ parts, hex: blend([{ hex: sources[i].hex, pct: 100 - p }, { hex: sources[j].hex, pct: p }]) });
      }
    }
    if (three) for (let i = 0; i < sources.length; i++) for (let j = i + 1; j < sources.length; j++) for (let k = j + 1; k < sources.length; k++) {
      for (let a = step3; a < 100; a += step3) for (let b = step3; a + b < 100; b += step3) {
        const c = 100 - a - b;
        const parts = [{ key: sources[i].key, pct: a }, { key: sources[j].key, pct: b }, { key: sources[k].key, pct: c }];
        out.push({ parts, hex: blend([{ hex: sources[i].hex, pct: a }, { hex: sources[j].hex, pct: b }, { hex: sources[k].hex, pct: c }]) });
      }
    }
    return out;
  }
  // The blends closest to a color you want, best first (each recipe once, the closest of nearly equal ones)
  function closest(target, sources, { count = 6, step2 = 5, step3 = 10, minPct = 10 } = {}) {
    const all = candidates(sources, { step2, step3, three: sources.length >= 3 })
      .filter(c => c.parts.every(p => p.pct >= minPct))   // tiny shares aren't worth a filament swap every few layers
      .concat(sources.map(s => ({ parts: [{ key: s.key, pct: 100 }], hex: s.hex })));
    for (const c of all) { c.dE = deltaE(target, c.hex); c.lab = lab(c.hex); }
    // best first; a simpler recipe wins a near tie
    all.sort((a, b) => (a.dE - b.dE) + 1.5 * (a.parts.length - b.parts.length) * (Math.abs(a.dE - b.dE) < 1.5 ? 1 : 0));
    const seen = new Set(), out = [];
    for (const c of all) {
      const sig = c.parts.map(p => p.key).sort().join('+');
      if (seen.has(sig)) continue;   // one recipe per combination of filaments: its best ratio
      if (out.some(o => Math.hypot(o.lab[0] - c.lab[0], o.lab[1] - c.lab[1], o.lab[2] - c.lab[2]) < 6)) continue;   // looks the same as one already listed
      seen.add(sig); out.push(c);
      if (out.length >= count) break;
    }
    for (const c of out) delete c.lab;
    return out;
  }
  // Spools that would bring you closest to a color, each tried with the filaments you already mix
  function spoolsFor(target, sources, library, { count = 3 } = {}) {
    const now = closest(target, sources, { count: 1 })[0];
    const base = now ? now.dE : Infinity;
    const out = [];
    for (const f of library) {
      const best = closest(target, sources.concat([{ key: '+', hex: f.hex }]), { count: 1, step2: 10, step3: 20 })[0];
      if (best && best.dE < base - 2) out.push({ spool: f, dE: best.dE, hex: best.hex, parts: best.parts });
    }
    out.sort((a, b) => a.dE - b.dE);
    return out.slice(0, count);
  }

  // ------------------------------------------------------------ top coat (glaze)
  // A guess at a filament's TD (mm) when it hasn't been measured, from its finish and how light it is
  function defaultTD(f) {
    const fin = String((f && f.finish) || '').toLowerCase(), type = String((f && f.type) || '').toLowerCase();
    if (/semi/.test(fin)) return 6;
    if (/translucent|transparent|clear/.test(fin)) return 15;
    const L = lab((f && f.hex) || '#888888')[0];
    let td = 0.6 + 3.4 * (L / 100);   // black ≈ 0.6 mm, white ≈ 4 mm
    if (/matte/.test(fin)) td *= 0.45;
    else if (/carbon|wood/.test(fin) || /cf/.test(type)) td *= 0.4;
    else if (/silk|metal|galaxy|glitter|sparkle/.test(fin)) td *= 0.7;
    if (/petg|pctg/.test(type)) td *= 1.4;   // PETG lets more light through than PLA
    return Math.round(clamp(td, 0.2, 50) * 10) / 10;
  }
  // how much of the base still shows through `thickness` mm of a filament with this TD (0..1)
  const shows = (thickness, td) => Math.exp(-3 * thickness / Math.max(0.05, td));
  // the color after `layers` layers of `top` (TD tdTop) over `base`, each `layerHeight` mm
  function glaze(baseHex, topHex, tdTop, layers, layerHeight) {
    const t = shows(layers * layerHeight, tdTop), b = lin(baseHex), c = lin(topHex);
    return { hex: linHex(b.map((v, i) => v * t + c[i] * (1 - t))), base: t, thickness: layers * layerHeight };
  }
  // base, then 1..maxLayers top-coat layers
  function glazeSteps(baseHex, topHex, tdTop, layerHeight = 0.12, maxLayers = 8) {
    const out = [{ layers: 0, hex: rgbHex(hexRgb(baseHex)), base: 1, thickness: 0 }];
    for (let n = 1; n <= maxLayers; n++) out.push({ layers: n, ...glaze(baseHex, topHex, tdTop, n, layerHeight) });
    return out;
  }
  // which way round two filaments work as base + top coat (the more see-through one on top)
  const coatOrder = (a, b) => (b.td >= a.td ? { base: a, top: b } : { base: b, top: a });
  const opacityWord = (td) => (td >= 10 ? 'translucent' : td >= 4.5 ? 'semi-translucent' : 'opaque');

  // ------------------------------------------------------------ helpers for the page
  // a short name for a hue, for grouping and labels
  function hueName(hex) {
    const [r, g, b] = hexRgb(hex).map(v => v / 255), mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    const sat = mx ? d / mx : 0;
    if (sat < 0.15 || d < 0.08) return mx > 0.85 ? 'white' : mx < 0.2 ? 'black' : 'grey';
    let h = d === 0 ? 0 : mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = (h * 60 + 360) % 360;
    if (h >= 10 && h < 48 && mx < 0.65) return 'brown';
    if ((h >= 345 || h < 12) && mx > 0.8 && sat < 0.5) return 'pink';   // light, soft reds read as pink
    return h < 12 ? 'red' : h < 48 ? 'orange' : h < 68 ? 'yellow' : h < 165 ? 'green' : h < 200 ? 'teal' : h < 255 ? 'blue' : h < 310 ? 'purple' : h < 345 ? 'pink' : 'red';
  }
  // same material family (blending PLA with PETG layer by layer doesn't stick well)
  const family = (t) => (/^(PETG|PCTG)/i.test(t) ? 'PETG' : /^(ABS|ASA)/i.test(t) ? 'ABS' : /^TPU/i.test(t) ? 'TPU' : /^PLA/i.test(t) ? 'PLA' : String(t || 'Other').toUpperCase());

  return { hexRgb, rgbHex, lab, deltaE, blend, orcaSwatch, candidates, closest, spoolsFor, defaultTD, shows, glaze, glazeSteps, coatOrder, opacityWord, hueName, family };
}));
