// Snapmaker Orca's mixed filaments ("Full Spectrum"): a new color made by printing thin alternating layers of 2–4
// real filaments. The recipe lives in project_settings.config → mixed_filament_definitions: rows joined by ';'.
//   pair  : A,B,enabled,custom,B%,pointillism,g,w,m2,…,d0,o0,u<id>[,pattern…]   → A (100−B)% + B B%
//   list  : 1,2,1,1,50,0,g<ids>,w<p1/p2/…>,m0,…,d0,o0,u<id>                       → each id at its weight
// A row with d1 is deleted. The live rows become filament numbers after the real ones, in row order: with 4 real
// filaments the first live mix is filament 5, the next 6 (Snapmaker Orca's mixed_index_from_filament_id).
// Painted areas and objects use those numbers like any filament, but only the real ones are loaded in the printer.

function parseRow(row, nPhys) {
  const f = String(row).split(',').map(s => s.trim());
  if (f.length < 5 || f.includes('d1')) return null;
  const tok = (re) => f.find(x => re.test(x));
  const uIdx = f.findIndex(x => /^u\d+$/.test(x));
  const pattern = uIdx >= 0 ? f.slice(uIdx + 1).filter(x => /^\d+$/.test(x)).map(Number) : [];
  const clamp = (n) => (n >= 1 && (!nPhys || n <= nPhys) ? n : null);
  let parts = [];
  if (pattern.length) {
    // a repeating layer sequence (3–4 filaments): each filament's share of the sequence
    const count = new Map();
    for (const n of pattern) if (clamp(n)) count.set(n, (count.get(n) || 0) + 1);
    parts = [...count].map(([slot, c]) => ({ slot, pct: (100 * c) / pattern.length }));
  } else {
    const g = tok(/^g\d+$/), w = tok(/^w[\d/]+$/), m = tok(/^m\d+$/);
    if (g && m !== 'm2') {
      const ids = g.slice(1).split('').map(Number);
      const ws = w && w.includes('/') ? w.slice(1).split('/').map(Number) : ids.map(() => 100 / ids.length);
      parts = ids.map((slot, i) => ({ slot: clamp(slot), pct: ws[i] || 0 })).filter(p => p.slot && p.pct > 0);
    } else {
      const a = clamp(+f[0]), b = clamp(+f[1]), pb = Math.max(0, Math.min(100, +f[4] || 0));
      if (a && b) parts = a === b ? [{ slot: a, pct: 100 }] : [{ slot: a, pct: 100 - pb }, { slot: b, pct: pb }].filter(p => p.pct > 0);
    }
  }
  const total = parts.reduce((s, p) => s + p.pct, 0);
  if (!parts.length || !total) return null;
  return parts.map(p => ({ slot: p.slot, pct: Math.round((1000 * p.pct) / total) / 10 }));
}

// [{ id, parts: [{ slot, pct }], label }] for the file's live mixes; [] when there are none
function parseMixes(ps) {
  if (!ps) return [];
  const raw = ps.mixed_filament_definitions;
  const nPhys = Array.isArray(ps.filament_colour) ? ps.filament_colour.length : Array.isArray(ps.filament_settings_id) ? ps.filament_settings_id.length : 0;
  if (!raw || typeof raw !== 'string' || !nPhys) return [];
  const out = [];
  for (const row of raw.split(';')) {
    if (!row.trim()) continue;
    const parts = parseRow(row, nPhys);
    if (!parts) { if (!String(row).split(',').includes('d1')) out.push(null); continue; } // unreadable live row: keep the numbering
    out.push(parts);
  }
  return out.map((parts, i) => parts && ({ id: nPhys + 1 + i, parts, label: parts.map(p => `T${p.slot} ${Math.round(p.pct)}%`).join(' + ') })).filter(Boolean);
}

// the real filaments behind a filament number (itself when it's a real one)
function expand(n, mixes) {
  const m = mixes && mixes.length ? mixes.find(x => x.id === n) : null;
  return m ? m.parts.map(p => p.slot) : [n];
}

// the blended color the slicer shows for a mix (sRGB-weighted average, which matches Snapmaker Orca's swatches)
function blendHex(parts, colorOf) {
  const rgb = [0, 0, 0];
  for (const p of parts) {
    const m = /^#?([0-9a-f]{6})/i.exec(String(colorOf(p.slot) || '#888888')) || [0, '888888'];
    const v = parseInt(m[1], 16);
    rgb[0] += ((v >> 16) & 255) * p.pct / 100; rgb[1] += ((v >> 8) & 255) * p.pct / 100; rgb[2] += (v & 255) * p.pct / 100;
  }
  return '#' + rgb.map(c => Math.max(0, Math.min(255, Math.round(c))).toString(16).padStart(2, '0')).join('').toUpperCase();
}

// Add a mixed filament to the project settings (a new live row), in the form Snapmaker Orca writes:
//   2 filaments: A,B,1,1,B%,0,g,w,m2,z0,xa0,xb0,d0,o0,u<id>,cm0
//   3 or more:   A,B,1,1,B%,0,g<ids>,w<p1/p2/…>,m0,z0,xa0,xb0,d0,o0,u<id>,cm0
// parts: [{ slot, pct }] with real filament numbers (1..the file's filaments). Returns the new mix's filament number.
function addMix(ps, parts) {
  const nPhys = Array.isArray(ps.filament_colour) ? ps.filament_colour.length : Array.isArray(ps.filament_settings_id) ? ps.filament_settings_id.length : 0;
  if (!nPhys) throw new Error('This file has no filament list to add a mix to.');
  const ps2 = (parts || []).filter(p => p && p.pct > 0);
  if (ps2.length < 2 || ps2.length > 4) throw new Error('A mix needs 2 to 4 filaments.');
  if (new Set(ps2.map(p => p.slot)).size !== ps2.length) throw new Error('Each filament can be in a mix once.');
  for (const p of ps2) if (!Number.isInteger(p.slot) || p.slot < 1 || p.slot > nPhys) throw new Error(`Filament ${p.slot} isn't one of this file's ${nPhys} filaments.`);
  if (ps2.some(p => p.slot > 9)) throw new Error('Snapmaker Orca mixes use filaments 1 to 9.');
  const total = ps2.reduce((a, p) => a + p.pct, 0);
  const w = ps2.map(p => Math.max(1, Math.round((100 * p.pct) / total)));
  w[w.length - 1] += 100 - w.reduce((a, b) => a + b, 0);   // whole percentages that add up to 100
  const rows = String(ps.mixed_filament_definitions || '').split(';').filter(r => r.trim());
  const ids = rows.map(r => +((/(?:^|,)u(\d+)(?:,|$)/.exec(r) || [])[1] || 0));
  const uid = Math.max(0, ...ids) + 1;
  const [a, b] = ps2;
  const bPct = Math.round((100 * b.pct) / (a.pct + b.pct));
  const row = ps2.length === 2
    ? `${a.slot},${b.slot},1,1,${w[1]},0,g,w,m2,z0,xa0,xb0,d0,o0,u${uid},cm0`
    : `${a.slot},${b.slot},1,1,${bPct},0,g${ps2.map(p => p.slot).join('')},w${w.join('/')},m0,z0,xa0,xb0,d0,o0,u${uid},cm0`;
  rows.push(row);
  ps.mixed_filament_definitions = rows.join(';');
  const live = parseMixes(ps);
  return live[live.length - 1].id;
}
// Print an object (all of it) or one of its parts with filament number n, in Metadata/model_settings.config.
// Painted areas on the mesh keep their own colors.
function assignFilament(xml, objectId, partId, n) {
  let found = false;
  const tag = `<metadata key="extruder" value="${n}"/>`;
  const out = String(xml).replace(/<object id="([^"]*)"([^>]*)>([\s\S]*?)<\/object>/g, (m, id, rest, body) => {
    if (String(id) !== String(objectId)) return m;
    found = true;
    const setIn = (block) => (/<metadata key="extruder" value="[^"]*"\s*\/>/.test(block)
      ? block.replace(/<metadata key="extruder" value="[^"]*"\s*\/>/, tag)
      : block.replace(/(<metadata key="name" value="[^"]*"\s*\/>)/, `$1\n    ${tag}`));
    if (partId == null) {
      // the object, and every part that has its own filament, so the whole object changes
      const parts = [];
      const own = body.replace(/<part\b[\s\S]*?<\/part>/g, (p) => { parts.push(p); return `\u0000${parts.length - 1}\u0000`; });
      let ownSet = /<metadata key="extruder"/.test(own) ? own.replace(/<metadata key="extruder" value="[^"]*"\s*\/>/, tag) : /<metadata key="name"/.test(own) ? own.replace(/(<metadata key="name" value="[^"]*"\s*\/>)/, `$1\n    ${tag}`) : `\n    ${tag}${own}`;
      const normal = (p) => { const open = p.slice(0, p.indexOf('>')); return !/subtype="/.test(open) || /subtype="normal_part"/.test(open); };   // not modifiers or blockers
      ownSet = ownSet.replace(/\u0000(\d+)\u0000/g, (_x, i) => (normal(parts[+i]) ? setIn(parts[+i]) : parts[+i]));
      return `<object id="${id}"${rest}>${ownSet}</object>`;
    }
    let partFound = false;
    const b2 = body.replace(/<part id="([^"]*)"([^>]*)>([\s\S]*?)<\/part>/g, (pm, pid, prest, pbody) => {
      if (String(pid) !== String(partId)) return pm;
      partFound = true;
      return `<part id="${pid}"${prest}>${/<metadata key="extruder"/.test(pbody) ? pbody.replace(/<metadata key="extruder" value="[^"]*"\s*\/>/, tag) : pbody.replace(/(<metadata key="name" value="[^"]*"\s*\/>)/, `$1\n      ${tag}`)}</part>`;
    });
    if (!partFound) throw new Error('That part is no longer in the model.');
    return `<object id="${id}"${rest}>${b2}</object>`;
  });
  if (!found) throw new Error('That object is no longer in the model.');
  return out;
}

module.exports = { parseMixes, expand, blendHex, addMix, assignFilament };
