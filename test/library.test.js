const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const JSZip = require('jszip');
const N = require('../src/library/names');
const G = require('../src/library/group');
const P = require('../src/library/parse');

// a binary STL of a box w x d x h
function boxStl(w, d, h) {
  const v = [[0, 0, 0], [w, 0, 0], [w, d, 0], [0, d, 0], [0, 0, h], [w, 0, h], [w, d, h], [0, d, h]];
  const f = [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]];
  const b = Buffer.alloc(84 + f.length * 50);
  b.writeUInt32LE(f.length, 80);
  f.forEach((t, i) => t.forEach((vi, k) => v[vi].forEach((x, a) => b.writeFloatLE(x, 84 + i * 50 + 12 + k * 12 + a * 4))));
  return b;
}

test('library names: readable names, copies and the similar-name key', () => {
  assert.strictEqual(N.kindOf('a/b/Thing.gcode.3mf'), 'gcode3mf');
  assert.strictEqual(N.kindOf('x.STL'), 'stl');
  assert.strictEqual(N.kindOf('x.zip'), null);
  assert.strictEqual(N.displayName('Basketball+Clicker.3mf'), 'Basketball Clicker');
  assert.strictEqual(N.displayName('Meshy_AI_Geometric_Bear_20261008_generate.3mf'), 'Geometric Bear');
  assert.strictEqual(N.displayName('BIQU_PopStation (advisor).3mf'), 'BIQU PopStation');
  assert.strictEqual(N.copyStrip('Dragon (2) - Copy'), 'Dragon');
  assert.strictEqual(N.groupKey('Back port tube v2 1 dots - PETG.stl'), 'back port tube');
  assert.strictEqual(N.groupKey('Back port tube v3b - 1 dot (PETG + TPU fins).3mf'), 'back port tube');
  assert.strictEqual(N.groupKey('Baby+Katze+–+dekoratives+Voronoi-Design+Sitzend.3mf'), 'baby katze');
  // names that say nothing about the model are never grouped by name
  assert.strictEqual(N.groupKey('Meshy_AI_multi_color (7).3mf'), null);
  assert.strictEqual(N.groupKey('1 (1).3mf'), null);
  assert.strictEqual(N.groupKey('1e8c80397ab49f350c750ef4e4590b01d11faffaf2adbd5b0bf8faba5158384c.3mf'), null);
  assert.strictEqual(N.jobStem('C:/x/Pink Vase_plate_1.gcode'), 'pink vase');
});

test('library names: shop prefixes like "01. NoAMS -" are skipped', () => {
  assert.strictEqual(N.groupKey('C:\\D\\01. NoAMS - X-Mas Pinguin - by ProjecTS.3mf'), 'x mas pinguin');
  assert.strictEqual(N.groupKey('C:\\D\\02. NoAMS - Gingerbread Man - by ProjecTS.3mf'), 'gingerbread man');
});

test('library groups: folders, zips, similar names, other formats and the user\'s changes', () => {
  const R = 'C:\\D';
  const it = (id, p, extra = {}) => { const dir = p.slice(0, p.lastIndexOf('\\')); return { id, path: p, dir, root: R, kind: N.kindOf(p), key: N.groupKey(p), size: 1, ...extra }; };
  const items = [
    it('a', 'C:\\D\\Dragon v2.3mf'), it('b', 'C:\\D\\Dragon - head.stl'), it('c', 'C:\\D\\Owl.3mf'),
    it('d', 'C:\\D\\Owl_plate_1.gcode'), it('e', 'C:\\D\\Bracket\\files\\left.stl'), it('f', 'C:\\D\\Bracket\\files\\right.stl'),
    it('g', 'C:\\D\\Turtle.3mf', { links: ['Turtle Tan.stl'] }), it('h', 'C:\\D\\Turtle Tan.stl'),
    it('m1', 'C:\\D\\Meshy_AI_multi_color (1).3mf'), it('m2', 'C:\\D\\Meshy_AI_multi_color (2).3mf'),
    { ...it('z1', 'C:\\D\\pack.zip::a.stl'), zip: 'C:\\D\\pack.zip', dir: 'C:\\D' }, { ...it('z2', 'C:\\D\\pack.zip::b.stl'), zip: 'C:\\D\\pack.zip', dir: 'C:\\D' },
  ];
  const groups = G.buildGroups(items);
  const of = (id) => (groups.find(g => g.members.includes(id)) || { members: [id] }).members.sort().join(',');
  assert.strictEqual(of('a'), 'a,b');            // similar names
  assert.strictEqual(of('c'), 'c,d');            // the G-code sliced from the project
  assert.strictEqual(of('e'), 'e,f');            // one folder
  assert.strictEqual(groups.find(g => g.members.includes('e')).name, 'Bracket');   // "files" takes the parent folder's name
  assert.strictEqual(of('g'), 'g,h');            // an STL used in the project
  assert.strictEqual(of('m1'), 'm1');            // Meshy's numbered downloads stay apart
  assert.strictEqual(of('z1'), 'z1,z2');         // one zip
  assert.strictEqual(groups.find(g => g.members.includes('z1')).name, 'pack');
  const g2 = G.buildGroups(items, { overrides: { detach: ['C:\\D\\Dragon - head.stl'], join: [['C:\\D\\Meshy_AI_multi_color (1).3mf', 'C:\\D\\Owl.3mf']], names: {} } });
  const of2 = (id) => (g2.find(g => g.members.includes(id)) || { members: [id] }).members.sort().join(',');
  assert.strictEqual(of2('b'), 'b');
  assert.strictEqual(of2('m1'), 'c,d,m1');
  assert.deepStrictEqual(G.buildGroups(items, { mode: 'none' }), []);

  // project sub-folders ("v3 fixed", "STL pieces", "V1.2 lid\\Case STL") belong to the project folder
  const items3 = [
    it('p1', 'C:\\D\\Bear split\\v3 fixed\\Bear split v3.3mf'), it('p2', 'C:\\D\\Bear split\\STL pieces\\Bear - Hat.stl'),
    it('p3', 'C:\\D\\Bear split\\V1.2 lid\\Case STL\\Case body.stl'), it('p4', 'C:\\D\\Bear split\\Bear.3mf'),
    // objects copied from two other projects: a remix, not the same model
    it('r1', 'C:\\D\\Reindeer.3mf'), it('r2', 'C:\\D\\Reindeer Fixed.3mf', { links: ['Gingerbread.3mf', 'Reindeer ears.3mf'] }),
    it('r3', 'C:\\D\\Gingerbread.3mf'), it('r4', 'C:\\D\\Reindeer ears.3mf'),
    // an assembly using STLs from two unrelated groups joins neither
    it('c1', 'C:\\D\\Camera mounts x4.3mf', { links: ['Owl.stl', 'Dragon v2.stl'] }),
    it('o1', 'C:\\D\\Owl.3mf'), it('o2', 'C:\\D\\Owl (1).3mf'), it('d1', 'C:\\D\\Dragon v2.3mf'), it('d2', 'C:\\D\\Dragon v3.3mf'),
  ];
  const g3 = G.buildGroups(items3);
  const of3 = (id) => (g3.find(g => g.members.includes(id)) || { members: [id] }).members.sort().join(',');
  assert.strictEqual(of3('p1'), 'p1,p2,p3,p4');
  assert.strictEqual(g3.find(g => g.members.includes('p1')).name, 'Bear split');
  assert.strictEqual(of3('r1'), 'r1,r2');        // by name only; the gingerbread stays out
  assert.strictEqual(of3('r3'), 'r3');
  assert.strictEqual(of3('c1'), 'c1');
  assert.strictEqual(of3('o1'), 'o1,o2');
});

test('library duplicates: same bytes, or the same mesh in different files, never by name', () => {
  const items = [
    { id: '1', hash: 'h1', fp: 'f1', size: 100, kind: '3mf' }, { id: '2', hash: 'h1', fp: 'f1', size: 100, kind: '3mf' },
    { id: '3', hash: 'h3', fp: 'f1', size: 50, kind: 'stl' }, { id: '4', hash: 'h4', fp: 'f4', size: 10, kind: '3mf' },
    { id: '5', hash: 'h5', fp: 'f5', size: 10, kind: '3mf' },   // same name as 4 would make no difference
  ];
  const d = G.findDuplicates(items);
  assert.deepStrictEqual(d.exact.map(s => s.items), [['1', '2']]);
  assert.strictEqual(d.reclaim, 100);
  assert.deepStrictEqual(d.model.map(s => s.items), [['1', '2', '3']]);
});

test('library printed marks: from the app\'s own send records and from printer file names', () => {
  const items = [{ id: 'a', path: 'C:\\D\\Owl.3mf', kind: '3mf' }, { id: 'b', path: 'C:\\D\\Fox_plate_1.gcode', kind: 'gcode' }, { id: 'c', path: 'C:\\D\\Fox.stl', kind: 'stl' }];
  const jobs = [
    { filename: 'Owl print.gcode', end_time: 200, status: 'completed', run: { modelPath: 'C:\\temp\\x.gcode', source: 'Owl.3mf' } },
    { filename: 'Fox_plate_1.gcode', end_time: 100, status: 'cancelled' }, { filename: 'Fox_plate_1.gcode', end_time: 300, status: 'completed' },
  ];
  const m = G.printedMap(items, jobs);
  assert.deepStrictEqual(m.a, { count: 1, last: 200000, lastStatus: 'completed' });
  assert.deepStrictEqual(m.b, { count: 2, last: 300000, lastStatus: 'completed' });
  assert.strictEqual(m.c, undefined);
});

test('library files: STL facts, the same fingerprint in its 3MF, zip contents and G-code pictures', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lib-'));
  try {
    const stl = boxStl(20, 10, 5);
    fs.writeFileSync(path.join(dir, 'box.stl'), stl);
    const a = await P.parseFile({ path: path.join(dir, 'box.stl') });
    assert.deepStrictEqual(a.info.dims, [20, 10, 5]);
    assert.strictEqual(a.info.tris, 12);
    assert.ok(a.mesh && a.mesh.pos.length === 12 * 9);
    // the STL turned into a 3MF (as "Load into the Advisor" does) has the same fingerprint, different bytes
    fs.writeFileSync(path.join(dir, 'box.3mf'), await P.stlTo3mf(stl, 'box.stl'));
    const b = await P.parseFile({ path: path.join(dir, 'box.3mf') });
    assert.strictEqual(b.fp, a.fp);
    assert.notStrictEqual(b.hash, a.hash);
    assert.deepStrictEqual(b.info.plates.length, 1);
    assert.deepStrictEqual(b.links, ['box.stl']);
    const c = await P.parseFile({ path: path.join(dir, 'box.stl') });
    assert.strictEqual(c.hash, a.hash);
    const other = await P.parseFile({ path: (fs.writeFileSync(path.join(dir, 'b2.stl'), boxStl(20, 10, 6)), path.join(dir, 'b2.stl')) });
    assert.notStrictEqual(other.fp, a.fp);
    // zip: listed from its table of contents, read by entry
    const z = new JSZip();
    z.file('files/box.stl', stl); z.file('readme.txt', 'hi'); z.file('sub/', null, { dir: true });
    fs.writeFileSync(path.join(dir, 'pack.zip'), await z.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' }));
    const ents = await P.zipEntries(path.join(dir, 'pack.zip'));
    assert.deepStrictEqual(ents.map(e => [e.name, e.size]), [['files/box.stl', stl.length], ['readme.txt', 2]]);
    const d = await P.parseFile({ path: path.join(dir, 'pack.zip'), zip: path.join(dir, 'pack.zip'), entry: 'files/box.stl' });
    assert.strictEqual(d.fp, a.fp);
    P.dropZip();
    // G-code: the biggest embedded picture, time, weight and the filaments used
    const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
    const b64 = png.toString('base64');
    const g = `; generated by Snapmaker Orca 2.4.1 on 2026-12-01\n; thumbnail begin 48x48 ${b64.length}\n; ${b64}\n; thumbnail end\n; thumbnail begin 300x300 ${b64.length}\n; ${b64}\n; thumbnail end\n; estimated printing time (normal mode) = 1h 2m 3s\n; total filament used [g] = 12.5\n; filament used [g] = 12.5, 0\n; filament_type = PLA;PETG\n; filament_colour = #FF0000;#00FF00\n; printer_settings_id = Snapmaker U1 (0.4 nozzle)\nG1 X1\n`;
    fs.writeFileSync(path.join(dir, 'x.gcode'), g);
    const e = await P.parseFile({ path: path.join(dir, 'x.gcode') });
    assert.strictEqual(e.cover.data.toString('hex'), png.toString('hex'));
    assert.strictEqual(e.info.time, 3723);
    assert.strictEqual(e.info.grams, 12.5);
    assert.deepStrictEqual(e.info.filaments.map(f => [f.type, f.color]), [['PLA', '#FF0000']]);
    assert.strictEqual(e.info.printer, 'Snapmaker U1 (0.4 nozzle)');
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('library AI sort: looks at new files only, reads the groups and kinds back, and AI groups mode', async () => {
  const A = require('../src/library/ai');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'libai-'));
  fs.writeFileSync(path.join(dir, 'aaaaaaaaaaaaaaaa_o.webp'), Buffer.from('RIFF0000WEBP'));
  const rec = (id, p, extra = {}) => ({ id, path: 'C:\\D\\' + p, root: 'C:\\D', dir: 'C:\\D', kind: N.kindOf(p), size: 10, mtime: 1, hash: 'h' + id, st: 'ok', info: { title: '', objects: [] }, ...extra });
  const items = [rec('aaaaaaaaaaaaaaaa', 'halter-druckkopf v2.stl', { ov: 'aaaaaaaaaaaaaaaa_o.webp' }), rec('bbbbbbbbbbbbbbbb', 'Toolhead Service Station (PopCap).3mf'),
    rec('cccccccccccccccc', 'White Gridfinity Base Set.3mf'), rec('dddddddddddddddd', 'petg v2 base plate cleaner.3mf')];
  const store = A.blank();
  store.files.cccccccccccccccc = { sig: 'hcccccccccccccccc', en: 'Gridfinity Base Set', lang: 'en', what: 'base plate cleaner', looks: 'tray and bases', category: '3D Printer Accessories' };
  const calls = [];
  const call = async (a) => {
    calls.push(a);
    if (a.schema.required.includes('files')) {
      const n = a.content.filter(c => c.type === 'text' && /^File \d+:/.test(c.text)).length;
      return { files: Array.from({ length: n }, (_, k) => ({ n: k + 1, englishName: k === 0 ? 'Print Head Holder V2' : 'Toolhead Service Station (PopCap)', nameLanguage: k === 0 ? 'de' : 'en', whatItIs: 'toolhead service station', looks: 'a tray with pads', category: '3D Printer Accessories' })) };
    }
    const t = a.content[0].text, num = (name) => +t.split('\n').find(l => l.includes(name)).split(' | ')[0];
    const [h, p, w, g] = ['halter', '(PopCap).3mf', 'White Gridfinity', 'petg v2'].map(num);
    return { groups: [{ name: 'Base Plate Cleaner', members: [w, g, 99] }, { name: 'Lonely', members: [h] }],
      kinds: [{ name: 'Toolhead Service Stations', category: '3D Printer Accessories', members: [h, p] }, { name: 'Bed Cleaners', category: '3D Printer Accessories', members: [w, g, h] }] };
  };
  const est = A.estimate(items, store, 'quick');
  assert.strictEqual(est.look, 3);
  assert.ok(A.estimate(items, store, 'thorough').usd > est.usd);
  const r = await A.run({ items, store, level: 'quick', apiKey: 'test', call, thumbs: dir, similar: [['cccccccccccccccc', 'dddddddddddddddd']] });
  assert.strictEqual(r.looked, 3);
  const look = calls[0];
  assert.strictEqual(look.model, 'claude-haiku-5-5');
  assert.ok(look.content.some(c => c.type === 'image' && c.source.media_type === 'image/webp'));   // the drawn picture goes along
  assert.ok(look.content.some(c => c.type === 'text' && c.text.includes('halter-druckkopf v2.stl')));
  assert.ok(!look.content.some(c => c.type === 'text' && c.text.includes('White Gridfinity')));    // already looked at
  assert.strictEqual(store.files.aaaaaaaaaaaaaaaa.lang, 'de');
  const grp = calls[calls.length - 1];
  assert.strictEqual(grp.model, 'claude-sonnet-5-5');
  const gt = grp.content[0].text, nOf = (name) => gt.split('\n').find(l => l.includes(name)).split(' | ')[0];
  assert.ok(gt.includes(`look almost the same (shape compared after cropping and scaling, so they may still differ in detail): ${nOf('White Gridfinity')}-${nOf('petg v2')}`));
  assert.deepStrictEqual(store.sort.groups.map(x => [x.name, x.ids.sort()]), [['Base Plate Cleaner', ['cccccccccccccccc', 'dddddddddddddddd']]]);
  const bed = store.sort.kinds.find(k => k.name === 'Bed Cleaners');
  assert.deepStrictEqual(bed.ids.sort(), ['cccccccccccccccc', 'dddddddddddddddd']);   // a file is in one kind only
  // AI groups mode, with the user's own changes on top
  const g = G.buildGroups(items, { mode: 'ai', aiGroups: store.sort.groups, overrides: { detach: [], join: [['C:\\D\\halter-druckkopf v2.stl', 'C:\\D\\Toolhead Service Station (PopCap).3mf']], names: {} } });
  assert.deepStrictEqual(g.map(x => [x.name, x.members.length]).sort(), [['Base Plate Cleaner', 2], ['halter-druckkopf v2', 2]]);
  // a second run asks nothing: every file was looked at and the grouping answer is kept
  calls.length = 0;
  assert.deepStrictEqual([A.estimate(items, store, 'quick').look, A.estimate(items, store, 'quick').group, A.estimate(items, store, 'quick', { force: true }).group], [0, 0, 4]);
  await A.run({ items, store, level: 'quick', apiKey: 'test', call, thumbs: dir });
  assert.strictEqual(calls.length, 0);
  assert.strictEqual(store.sort.groups.length, 1);
  // "Sort again" regroups
  await A.run({ items, store, level: 'quick', apiKey: 'test', call, thumbs: dir, force: true });
  assert.strictEqual(calls.length, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

test('library AI sort: a big library is grouped in parts; a cut-off answer splits the part, a failed part is kept for later', async () => {
  const A = require('../src/library/ai');
  const store = A.blank(), items = [];
  for (let k = 0; k < 700; k++) {
    const id = k.toString(16).padStart(16, '0');
    items.push({ id, path: `C:\\D\\f${k}.stl`, root: 'C:\\D', size: 1, mtime: 1, hash: 'h' + id, st: 'ok', info: {} });
    store.files[id] = { sig: 'h' + id, en: `Thing ${k}`, lang: 'en', what: 'thing', looks: 'a thing', category: k < 450 ? 'Toys & Games' : (k < 696 ? 'Garden' : `Tiny ${k}`), model: 'claude-haiku-5-5' };
  }
  const sizes = [];
  let failGarden = true;
  const call = async (a) => {
    assert.strictEqual(a.cutoffFails, true);
    const lines = a.content[0].text.split('\n').filter(l => / \| /.test(l));
    sizes.push(lines.length);
    if (lines.length > 120) throw Object.assign(new Error('cut off'), { cutoff: true });
    if (failGarden && lines[0].includes('Garden')) throw new Error('Claude request failed: overloaded');
    return { groups: [{ name: 'Pair', members: [1, 2] }], kinds: [{ name: 'Things', category: 'Stuff', members: lines.map((_, i) => i + 1) }] };
  };
  const parts = A.parts(items, store);
  assert.ok(parts.every(p => p.rows.length <= A.PART));
  assert.strictEqual(parts.reduce((t, p) => t + p.rows.length, 0), 700);
  assert.ok(parts.some(p => p.rows.some(r => store.files[r.id].category === 'Tiny 696') && p.rows.some(r => store.files[r.id].category === 'Tiny 699')));   // small categories share a part
  const r = await A.run({ items, store, apiKey: 'test', call, thumbs: os.tmpdir() });
  assert.ok(sizes.some(n => n > 120) && sizes.every(n => n <= 200));
  assert.strictEqual(r.unsorted, 246);                      // the Garden part failed ...
  assert.ok(store.sort && store.problem && store.problem.unsorted === 246);
  assert.strictEqual(store.sort.kinds[0].ids.length, 454);  // ... the rest is sorted
  // the next run asks only the failed part
  failGarden = false; sizes.length = 0;
  assert.strictEqual(A.estimate(items, store, 'quick').group, 246);
  const r2 = await A.run({ items, store, apiKey: 'test', call, thumbs: os.tmpdir() });
  assert.ok(sizes.every(n => n <= 123) && sizes.length >= 2);
  assert.strictEqual(r2.unsorted, 0);
  assert.strictEqual(store.problem, null);
  assert.strictEqual(store.sort.kinds[0].ids.length, 700);
  // Stop aborts at once
  const ac = new AbortController(); ac.abort();
  const r3 = await A.run({ items, store, apiKey: 'test', call, thumbs: os.tmpdir(), signal: ac.signal, force: true });
  assert.ok(r3.cancelled);
});
