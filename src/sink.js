// Snapmaker Orca's command line crashes reading a project with an object that sits partly below the bed. Bambu
// Studio and Orca allow that on purpose ("sinking": whatever is below the bed isn't printed, which designers use to
// flatten a bottom), so the object has to keep its depth. For the conversion, each sunk object is lifted to rest on
// the bed; afterwards it's put back at its original depth in the converted file.
//
// 3MF transforms are row vectors: p' = [x y z 1] · M, M = "m00 m01 m02 m10 m11 m12 m20 m21 m22 m30 m31 m32".

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
const parse = (t) => { const a = String(t || '').trim().split(/\s+/).map(Number); return a.length === 12 && a.every(Number.isFinite) ? a : IDENTITY.slice(); };
const fmt = (v) => { const r = +v.toPrecision(12); return Object.is(r, -0) ? '0' : String(r); };
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ITEM = /<item\b[^>]*\/>/g;
const attr = (tag, name) => (new RegExp(`\\b${name}="([^"]*)"`).exec(tag) || [])[1];
// a then b: [x y z 1] · a · b
function mul(a, b) {
  const o = new Array(12);
  for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) o[r * 3 + c] = a[r * 3] * b[c] + a[r * 3 + 1] * b[3 + c] + a[r * 3 + 2] * b[6 + c] + (r === 3 ? b[9 + c] : 0);
  return o;
}
function objectXml(xml, id) {
  const m = new RegExp(`<object\\b[^>]*\\bid="${escRe(String(id))}"[^>]*>`).exec(xml);
  if (!m) return null;
  const end = xml.indexOf('</object>', m.index);
  return end < 0 ? null : xml.slice(m.index, end);
}
const rootName = (zip) => Object.keys(zip.files).find(n => /^3D\/3dmodel\.model$/i.test(n));

// the lowest point of an object placed with transform T (null if its shapes can't be read)
async function lowestZ(zip, root, id, T, depth = 0) {
  const obj = objectXml(root.xml, id);
  if (!obj || depth > 4) return null;
  let low = Infinity;
  if (/<mesh\b/.test(obj)) {
    for (const m of obj.matchAll(/<vertex\b([^>]*)\/>/g)) {
      const x = +attr(m[1], 'x') || 0, y = +attr(m[1], 'y') || 0, z = +attr(m[1], 'z') || 0;
      const wz = x * T[2] + y * T[5] + z * T[8] + T[11];
      if (wz < low) low = wz;
    }
  }
  for (const c of obj.matchAll(/<component\b[^>]*\/>/g)) {
    const p = (attr(c[0], 'p:path') || '').replace(/^\//, '');
    const file = p ? { xml: root.files.get(p) ?? (zip.file(p) ? await zip.file(p).async('string') : null) } : root;
    if (p && !root.files.has(p)) root.files.set(p, file.xml);
    if (!file.xml) return null;
    const z = await lowestZ(zip, file, attr(c[0], 'objectid'), mul(parse(attr(c[0], 'transform')), T), depth + 1);
    if (z == null) return null;
    if (z < low) low = z;
  }
  return Number.isFinite(low) ? low : null;
}

// Lifts every sunk object of a JSZip 3MF onto the bed, in place. Returns [{ index, objectid, dz }] for putBack().
async function liftSunk(zip) {
  const name = rootName(zip);
  if (!name) return [];
  const root = { xml: await zip.file(name).async('string'), files: new Map() };
  const items = [...root.xml.matchAll(ITEM)].map(m => m[0]);
  const lifts = [];
  let xml = root.xml;
  for (const [index, tag] of items.entries()) {
    const T = parse(attr(tag, 'transform'));
    const low = await lowestZ(zip, root, attr(tag, 'objectid'), T);
    // (even a rounding error below the bed counts; the lift is taken off again afterwards)
    if (low == null || low >= 0) continue;
    const dz = -low + 0.001;
    const t2 = T.slice(); t2[11] += dz;
    const lifted = /\btransform="/.test(tag) ? tag.replace(/\btransform="[^"]*"/, `transform="${t2.map(fmt).join(' ')}"`) : tag.replace(/\/>$/, ` transform="${t2.map(fmt).join(' ')}"/>`);
    xml = xml.replace(tag, lifted);
    lifts.push({ index, objectid: attr(tag, 'objectid'), dz });
  }
  if (lifts.length) zip.file(name, xml);
  return lifts;
}

// Puts the lifted objects back at their original depth in the converted project (same build items, same order).
// Returns how many were put back; 0 if the converted file's objects don't line up with the original ones.
async function putBack(zip, lifts) {
  if (!lifts || !lifts.length) return 0;
  const name = rootName(zip);
  if (!name) return 0;
  let xml = await zip.file(name).async('string');
  const items = [...xml.matchAll(ITEM)].map(m => m[0]);
  let n = 0;
  for (const l of lifts) {
    const tag = items[l.index];
    if (!tag) continue;
    const T = parse(attr(tag, 'transform'));
    T[11] -= l.dz;
    xml = xml.replace(tag, /\btransform="/.test(tag) ? tag.replace(/\btransform="[^"]*"/, `transform="${T.map(fmt).join(' ')}"`) : tag.replace(/\/>$/, ` transform="${T.map(fmt).join(' ')}"/>`));
    n++;
  }
  if (n) zip.file(name, xml);
  return n;
}

module.exports = { liftSunk, putBack, mul };
