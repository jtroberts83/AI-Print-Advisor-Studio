// Editable text survives conversion. Text parts (Bambu Studio's <text_info>, or Orca's own <slic3rpe:text>
// and <slic3rpe:shape>) carry the words, font and size in Metadata/model_settings.config. Snapmaker Orca's
// command line drops them when it rewrites a project, so the text arrives as a plain part that can't be edited.
// keepTextInfo puts them back on the same parts. Snapmaker Orca can't read Bambu's <text_info> at all (its loader
// skips it), so for Orca (orca: true) each one is written in Orca's own form instead: a <slic3rpe:shape> (depth,
// on-surface) and a <slic3rpe:text> (words, font, size). The part's mesh is kept as it is until the text is edited.
//   keepTextInfo(sourceXml, outputXml, { orca }) -> { xml, kept }
'use strict';

const TEXT_TAGS = /<(text_info|slic3rpe:text|slic3rpe:shape)\b[^>]*?\/>/g;

const attr = (s, key) => { const m = new RegExp(`key="${key}" value="([^"]*)"`).exec(s); return m ? m[1] : null; };

// every part: its object id, part id, name, matrix and the text elements it holds
function parts(xml) {
  const out = [];
  for (const om of xml.matchAll(/<object id="([^"]+)">([\s\S]*?)<\/object>/g)) {
    const base = om.index + om[0].indexOf(om[2]);
    for (const pm of om[2].matchAll(/<part id="([^"]+)"[^>]*>([\s\S]*?)<\/part>/g)) {
      const body = pm[2];
      out.push({
        obj: om[1], id: pm[1], name: attr(body, 'name'), matrix: attr(body, 'matrix'),
        text: [...body.matchAll(TEXT_TAGS)].map(m => m[0]),
        // where new elements go, in the output: before <mesh_stat> (the order Orca writes), else before </part>
        end: base + pm.index + (pm[0].indexOf('<mesh_stat') > 0 ? pm[0].indexOf('<mesh_stat') : pm[0].lastIndexOf('</part>')),
      });
    }
  }
  return out;
}

const unq = (v) => String(v).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const q = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const num = (v, d) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };

// Bambu Studio's <text_info .../> as Orca's two elements (see OrcaSlicer bbs_3mf.cpp, TextConfigurationSerialization)
function orcaText(el) {
  const a = {};
  for (const m of el.matchAll(/(\w+)="([^"]*)"/g)) a[m[1]] = unq(m[2]);
  const font = a.font_name || 'Arial', bold = a.bold === '1', italic = a.italic === '1';
  const size = num(a.font_size, 10), depth = num(a.thickness, 1) + Math.max(0, num(a.embeded_depth, 0));
  const shape = `<slic3rpe:shape scale="1" depth="${+depth.toFixed(4)}" ${a.surface_text === '1' ? 'use_surface="1" ' : ''}/>`;
  const desc = `0;${-Math.round(size)};0;0;0;${bold ? 700 : 400};${italic ? 1 : 0};0;0;1;0;0;0;0;${font}`;   // a Windows font description
  const gap = Math.round(num(a.text_gap, 0));
  const text = `<slic3rpe:text text="${q(a.text || '')}" style_name="${q(font + (bold ? ' Bold' : '') + (italic ? ' Italic' : ''))}" font_descriptor="${q(desc)}" font_descriptor_type="wxFontDescriptor_Windows" `
    + `${gap ? `char_gap="${gap}" ` : ''}line_height="${size}" horizontal="center" vertical="middle" family="swiss" face_name="${q(font)}" `
    + `style="${italic ? 'italic' : 'normal'}" weight="${bold ? 'bold' : 'normal'}" />`;
  return [shape, text];
}

function keepTextInfo(sourceXml, outputXml, { orca = false } = {}) {
  if (!sourceXml || !outputXml || !TEXT_TAGS.test(sourceXml)) return { xml: outputXml, kept: 0 };
  TEXT_TAGS.lastIndex = 0;
  const src = parts(sourceXml).filter(p => p.text.length);
  const dst = parts(outputXml);
  const taken = new Set(dst.filter(p => p.text.length));
  const inserts = [];
  for (const s of src) {
    // the same object and part numbers (Snapmaker Orca keeps them), with the same name
    let d = dst.find(p => p.obj === s.obj && p.id === s.id && p.name === s.name);
    // otherwise the one part left with the same name and placement
    if (!d) { const c = dst.filter(p => !taken.has(p) && p.name === s.name && p.matrix === s.matrix); if (c.length === 1) d = c[0]; }
    if (!d || taken.has(d)) continue;
    taken.add(d);
    inserts.push({ at: d.end, text: orca ? s.text.flatMap(t => (t.startsWith('<text_info') ? orcaText(t) : [t])) : s.text });
  }
  if (!inserts.length) return { xml: outputXml, kept: 0 };
  let xml = outputXml;
  for (const ins of inserts.sort((a, b) => b.at - a.at)) {
    // each on its own line just before the closing </part>, as the slicer writes it
    const lineStart = xml.lastIndexOf('\n', ins.at - 1) + 1;
    const ws = xml.slice(lineStart, ins.at);
    const own = /^[ \t]*$/.test(ws);
    const pad = own ? ws + (xml.startsWith('<mesh_stat', ins.at) ? '' : '  ') : '      ';
    const block = ins.text.map(t => pad + t).join('\n') + '\n';
    xml = own ? xml.slice(0, lineStart) + block + xml.slice(lineStart) : xml.slice(0, ins.at) + '\n' + block + xml.slice(ins.at);
  }
  return { xml, kept: inserts.length };
}

// the same, on two 3MF zips (JSZip): text from `from` restored into `to`'s model_settings.config
async function keepTextInfoZip(from, to, opts) {
  const a = from.file('Metadata/model_settings.config'), b = to.file('Metadata/model_settings.config');
  if (!a || !b) return 0;
  const r = keepTextInfo(await a.async('string'), await b.async('string'), opts);
  if (r.kept) to.file('Metadata/model_settings.config', r.xml);
  return r.kept;
}

module.exports = { keepTextInfo, keepTextInfoZip, orcaText };
