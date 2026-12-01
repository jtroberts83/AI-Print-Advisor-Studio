// Text parts stay editable after the slicer's command line rewrites a project (2.63.1).
const test = require('node:test');
const assert = require('node:assert');
const { keepTextInfo } = require('../src/textinfo.js');

const part = (id, name, extra = '') => `    <part id="${id}" subtype="normal_part">
      <metadata key="name" value="${name}"/>
      <metadata key="matrix" value="1 0 0 ${id} 0 1 0 0 0 0 1 0 0 0 0 1"/>
${extra}      <mesh_stat edges_fixed="0"/>
    </part>`;
const obj = (id, ...parts) => `  <object id="${id}">\n    <metadata key="name" value="Tag"/>\n${parts.join('\n')}\n  </object>`;
const cfg = (...objs) => `<?xml version="1.0" encoding="UTF-8"?>\n<config>\n${objs.join('\n')}\n</config>\n`;
const ti = (t) => `      <text_info text="${t}" font_name="Arial" font_size="14" bold="1" />\n`;

test('the text settings go back on the same parts, once', () => {
  const src = cfg(obj(5, part(1, 'Body'), part(2, 'TEXT', ti('PLA'))), obj(7, part(1, 'Body'), part(2, 'TEXT', ti('PETG'))));
  const out = cfg(obj(7, part(1, 'Body'), part(2, 'TEXT')), obj(5, part(1, 'Body'), part(2, 'TEXT')));   // reordered, text gone
  const r = keepTextInfo(src, out);
  assert.strictEqual(r.kept, 2);
  const o7 = /<object id="7">[\s\S]*?<\/object>/.exec(r.xml)[0];
  assert.match(o7, /<part id="2"[\s\S]*text_info text="PETG"[\s\S]*<\/part>/);
  assert.doesNotMatch(o7, /PLA/);
  assert.match(/<object id="5">[\s\S]*?<\/object>/.exec(r.xml)[0], /text_info text="PLA"/);
  assert.strictEqual(keepTextInfo(src, r.xml).kept, 0);   // already there: unchanged
});

test('renumbered objects: matched by name and placement when that is unambiguous', () => {
  const src = cfg(obj(5, part(3, 'Label', ti('Hi'))));
  const r = keepTextInfo(src, cfg(obj(40, part(9, 'Label').replace(' 9 0 1', ' 3 0 1'))));
  assert.strictEqual(r.kept, 1);
  assert.match(r.xml, /text_info text="Hi"/);
});

test('Orca\'s own text format is kept too; files without text are untouched', () => {
  const src = cfg(obj(1, part(1, 'T', '      <slic3rpe:text text="Hey" font_descriptor="x" />\n      <slic3rpe:shape scale="1" />\n')));
  const r = keepTextInfo(src, cfg(obj(1, part(1, 'T'))));
  assert.strictEqual(r.kept, 1);
  assert.match(r.xml, /<slic3rpe:text text="Hey"[\s\S]*<slic3rpe:shape/);
  const plain = cfg(obj(1, part(1, 'Body')));
  assert.deepStrictEqual(keepTextInfo(plain, plain), { xml: plain, kept: 0 });
});

test('for Snapmaker Orca, Bambu text becomes Orca\'s own editable text (shape + text), before mesh_stat', () => {
  const src = cfg(obj(5, part(2, 'TEXT', '      <text_info text="Print: 190 &amp; 230°C" font_name="Arial" font_size="6" thickness="0.8" bold="1" italic="0" surface_text="1" text_gap="0" />\n')));
  const r = keepTextInfo(src, cfg(obj(5, part(2, 'TEXT'))), { orca: true });
  assert.strictEqual(r.kept, 1);
  assert.doesNotMatch(r.xml, /text_info/);
  const p = /<part id="2"[\s\S]*?<\/part>/.exec(r.xml)[0];
  assert.match(p, /\n      <slic3rpe:shape scale="1" depth="0.8" use_surface="1" \/>\n      <slic3rpe:text text="Print: 190 &amp; 230°C" style_name="Arial Bold"[^>]*font_descriptor_type="wxFontDescriptor_Windows"[^>]*line_height="6"[^>]*face_name="Arial"[^>]*weight="bold" \/>\n      <mesh_stat/);
});
