// Export for Bambu Lab printers is 1-for-1 (2.82.2): a U1 project's plates and the objects on them keep their layout on
// a printer with another plate size. (Bambu Studio's command line used to re-pack a 6-plate U1 layout onto 3 plates,
// turning the parts.)
const test = require('node:test');
const assert = require('node:assert');
const JSZip = require('jszip');
const { load3mf, plateMembership } = require('../src/threemf');
const L = require('../src/platelayout');

const U1 = { x0: 0.5, y0: 1, x1: 270.5, y1: 271 };
const cube = (s) => {
  const v = [[0, 0, 0], [s, 0, 0], [s, s, 0], [0, s, 0], [0, 0, s], [s, 0, s], [s, s, s], [0, s, s]];
  const t = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  return `<mesh><vertices>${v.map(p => `<vertex x="${p[0]}" y="${p[1]}" z="${p[2]}"/>`).join('')}</vertices><triangles>${t.map(x => `<triangle v1="${x[0]}" v2="${x[1]}" v3="${x[2]}"/>`).join('')}</triangles></mesh>`;
};
// objs: [{ plate (1-based), x, y (offset from the plate's front-left corner), turn (degrees), size }]; plates: count
async function project(objs, plates, bed = U1, area = ['0.5x1', '270.5x1', '270.5x271', '0.5x271']) {
  const zip = new JSZip();
  let res = '', build = '', cfg = '';
  objs.forEach((o, i) => {
    const r = L.plateRect(bed, o.plate - 1, plates), a = (o.turn || 0) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    res += `<object id="${i + 1}" type="model">${cube(o.size || 20)}</object>`;
    build += `<item objectid="${i + 1}" transform="${[c, s, 0, -s, c, 0, 0, 0, 1, r.x0 + o.x, r.y0 + o.y, 0].map(n => +n.toFixed(6)).join(' ')}" printable="1"/>`;
    cfg += `<object id="${i + 1}"><metadata key="name" value="obj${i + 1}"/><metadata key="extruder" value="1"/></object>`;
  });
  for (let p = 1; p <= plates; p++) cfg += `<plate><metadata key="plater_id" value="${p}"/>${objs.map((o, i) => (o.plate === p ? `<model_instance><metadata key="object_id" value="${i + 1}"/><metadata key="instance_id" value="0"/></model_instance>` : '')).join('')}</plate>`;
  zip.file('[Content_Types].xml', '<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>');
  zip.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>');
  zip.file('3D/3dmodel.model', `<?xml version="1.0"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>${res}</resources><build>${build}</build></model>`);
  zip.file('Metadata/model_settings.config', `<?xml version="1.0"?><config>${cfg}</config>`);
  zip.file('Metadata/project_settings.config', JSON.stringify({ printable_area: area }));
  return zip.generateAsync({ type: 'nodebuffer' });
}
const withBed = async (buf, area) => { const z = await JSZip.loadAsync(buf); z.file('Metadata/project_settings.config', JSON.stringify({ printable_area: area })); return z.generateAsync({ type: 'nodebuffer' }); };

const SIX = [{ plate: 1, x: 120, y: 120 }, { plate: 2, x: 10, y: 10 }, { plate: 2, x: 200, y: 30, turn: 90 }, { plate: 3, x: 50, y: 60 },
  { plate: 4, x: 100, y: 100 }, { plate: 5, x: 20, y: 20 }, { plate: 5, x: 60, y: 20 }, { plate: 5, x: 100, y: 20, turn: 45 }, { plate: 6, x: 240, y: 240 }];

test('plate layout: a 6-plate U1 layout moves plate by plate onto a bigger Bambu plate grid, unturned and unchanged', async () => {
  const buf = await project(SIX, 6);
  const src = await load3mf(buf);
  const before = await L.layoutOf(src);
  assert.deepStrictEqual(before.items.map(x => x.plate), [1, 2, 2, 3, 4, 5, 5, 5, 6]);
  const H3C = { x0: 0, y0: 0, x1: 330, y1: 320 };
  const r = await L.relayout(buf, src, H3C);
  assert.deepStrictEqual(r.tooBig, []);
  // read as the Bambu printer would (its plate size, so its plate grid)
  const after = await L.layoutOf(await withBed(r.buffer, ['0x0', '330x0', '330x320', '0x320']));
  assert.deepStrictEqual(L.compareLayouts(before, after), []);
  assert.deepStrictEqual(after.items.map(x => x.plate), [1, 2, 2, 3, 4, 5, 5, 5, 6]);
  // without moving them, the same file read for the bigger plate puts objects on the wrong plates
  const unmoved = await L.layoutOf(await withBed(buf, ['0x0', '330x0', '330x320', '0x320']));
  assert.ok(L.compareLayouts(before, unmoved).some(d => /moved from plate/.test(d)));
});

test('plate layout: a smaller plate keeps the layout (slid as a whole) or says which plate is too big', async () => {
  const buf = await project([{ plate: 1, x: 200, y: 200 }, { plate: 1, x: 230, y: 200 }, { plate: 2, x: 10, y: 10, size: 200 }], 2);
  const src = await load3mf(buf);
  const mini = { x0: 0, y0: 0, x1: 180, y1: 180 };
  const r = await L.relayout(buf, src, mini);
  assert.deepStrictEqual(r.tooBig, [{ plate: 2, w: 200, d: 200 }]);
  const ok = await L.relayout(await project([{ plate: 1, x: 200, y: 200 }, { plate: 1, x: 230, y: 200 }], 1), await load3mf(await project([{ plate: 1, x: 200, y: 200 }, { plate: 1, x: 230, y: 200 }], 1)), mini);
  assert.deepStrictEqual(ok.tooBig, []);
  const after = await L.layoutOf(await withBed(ok.buffer, ['0x0', '180x0', '180x180', '0x180']));
  assert.deepStrictEqual(after.items.map(x => x.plate), [1, 1]);
  assert.ok(Math.abs((after.items[1].x - after.items[0].x) - 30) < 1e-6);   // still 30 mm apart
});

test('plate layout: the check catches merged plates, moved, turned and rearranged objects', async () => {
  const a = { plates: 2, items: [{ name: 'a', plate: 1, turn: [1, 0, 0, 0, 1, 0, 0, 0, 1], x: 10, y: 10 }, { name: 'b', plate: 1, turn: [1, 0, 0, 0, 1, 0, 0, 0, 1], x: 50, y: 10 }, { name: 'c', plate: 2, turn: [1, 0, 0, 0, 1, 0, 0, 0, 1], x: 400, y: 10 }] };
  const same = JSON.parse(JSON.stringify(a)); same.items.forEach(x => { if (x.plate === 1) { x.x += 25; x.y -= 5; } });   // a whole plate slid
  assert.deepStrictEqual(L.compareLayouts(a, same), []);
  const b = JSON.parse(JSON.stringify(a)); b.plates = 1; b.items[2].plate = 1; b.items[1].turn = [0.707, 0.707, 0, -0.707, 0.707, 0, 0, 0, 1]; b.items[0].x += 30;
  const d = L.compareLayouts(a, b);
  assert.ok(d.includes('2 plates became 1') && d.includes('c moved from plate 2 to plate 1') && d.includes('b was turned'));
  const c = JSON.parse(JSON.stringify(a)); c.items[1].x += 40;
  assert.deepStrictEqual(L.compareLayouts(a, c), ['b moved 40 mm on plate 1']);
});

test('plate layout: a multi-plate H3C file opened for the U1 lands plate by plate; a too-big plate is centred and named', async () => {
  // (2.82.3: newer Bambu files are converted without their settings, so the slicer no longer knew their plate size and
  // parts were left across two U1 plates or off every plate)
  const H3C = { x0: 0, y0: 0, x1: 330, y1: 320 }, area = ['0x0', '330x0', '330x320', '0x320'];
  const objs = [{ plate: 1, x: 40, y: 40, size: 240 }, { plate: 2, x: 290, y: 280 }, { plate: 2, x: 260, y: 280, turn: 30 }, { plate: 3, x: 10, y: 10, size: 300 }, { plate: 4, x: 150, y: 150 }];
  const buf = await project(objs, 4, H3C, area);
  const src = await load3mf(buf);
  const before = await L.layoutOf(src);
  assert.deepStrictEqual(before.items.map(x => x.plate), [1, 2, 2, 3, 4]);
  // read on the U1's plate grid without moving: parts across two plates or off every plate
  const onU1 = async (b) => { const p = await load3mf(await withBed(b, ['0.5x1', '270.5x1', '270.5x271', '0.5x271'])); const m = plateMembership(p); return p.items.map(it => m.get(it.index).where); };
  assert.ok((await onU1(buf)).some(w => w !== 'inside'));
  const r = await L.relayout(buf, src, U1, { fitAll: true });
  assert.deepStrictEqual(r.tooBig, [{ plate: 3, w: 300, d: 300 }]);
  const after = await L.layoutOf(await withBed(r.buffer, ['0.5x1', '270.5x1', '270.5x271', '0.5x271']));
  assert.deepStrictEqual(L.compareLayouts(before, after), []);
  assert.deepStrictEqual(await onU1(r.buffer), ['inside', 'inside', 'inside', 'partly', 'inside']);
  // the too-big plate is centred on its own plate
  const p3 = L.plateRect(U1, 2, 4), x3 = after.items[3].x + 150;
  assert.ok(Math.abs(x3 - (p3.x0 + p3.x1) / 2) < 1e-6);
  // without fitAll nothing moves
  assert.strictEqual((await L.relayout(buf, src, U1)).moved, 0);
});
