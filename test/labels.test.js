// Spool labels (renderer/filament/labels.js): formats, rainbow order, one set of sheets per type, partly used sheets.
const test = require('node:test');
const assert = require('node:assert');
const L = require('../renderer/filament/labels.js');

const it = (id, type, hex, name, fams = []) => ({ id, type, name, brand: 'B', f: { hex, fams } });

test('every sheet format fits on US Letter and its labels do not overlap', () => {
  for (const f of L.FORMATS) {
    assert.ok(f.w > 0 && f.h > 0 && Array.isArray(f.show), f.id);
    if (f.roll) continue;
    assert.ok(f.dx >= f.w - 1e-6 && f.dy >= f.h - 1e-6, `${f.id} overlaps`);
    assert.ok(f.x0 >= 0 && f.x0 + (f.cols - 1) * f.dx + f.w <= 8.5 + 1e-3, `${f.id} too wide`);
    assert.ok(f.y0 >= 0 && f.y0 + (f.rows - 1) * f.dy + f.h <= 11 + 1e-3, `${f.id} too tall`);
  }
  assert.strictEqual(L.perPage(L.format('5160')), 30);
  assert.strictEqual(L.format('sheet').id, '5160');          // settings saved before 2.64
  assert.strictEqual(L.format('roll').id, 'roll-30334');
  assert.strictEqual(L.format('nope').id, '5160');
});

test('colors sort neutrals first, then the rainbow, then browns', () => {
  const names = (list) => L.groupByType(list)[0].items.map(x => x.name);
  const list = [
    it('1', 'PLA', '#2b4fa0', 'Blue'), it('2', 'PLA', '#5d3f30', 'Earth Brown'), it('3', 'PLA', '#d8343a', 'Red'),
    it('4', 'PLA', '#222222', 'Charcoal'), it('5', 'PLA', '#f4f3ee', 'Cotton White'), it('6', 'PLA', '#2e9e44', 'Green'),
    it('7', 'PLA', '#f28a24', 'Orange'), it('8', 'PLA', '#ffe14a', 'Yellow'), it('9', 'PLA', '#d63384', 'Magenta'),
    it('10', 'PLA', '#9b6fd0', 'Purple'), it('11', 'PLA', '#20c4e8', 'Cyan'), it('12', 'PLA', '#efe8d8', 'Natural'),
    it('13', 'PLA', '#8a8a8a', 'Grey'), it('14', 'PLA', ['#8b0000', '#111111'], 'Dual'), it('15', 'PLA', '#a87545', 'Wood'),
    it('16', 'PLA', '#c8102e', 'Lava Red'), it('17', 'PLA', '#f2c6a2', 'Maple'), it('18', 'PLA', '#e8b99a', 'Skin'),
  ];
  assert.deepStrictEqual(names(list), ['Cotton White', 'Natural', 'Grey', 'Charcoal', 'Lava Red', 'Red', 'Dual', 'Orange',
    'Yellow', 'Green', 'Cyan', 'Blue', 'Purple', 'Magenta', 'Maple', 'Skin', 'Wood', 'Earth Brown']);
});

test('same color spools stay together in spool order', () => {
  const g = L.groupByType([it('027', 'PLA', '#f4f3ee', 'W'), it('003', 'PLA', '#ff0000', 'R'), it('025', 'PLA', '#f4f3ee', 'W')]);
  assert.deepStrictEqual(g[0].items.map(x => x.id), ['025', '027', '003']);
});

test('types follow each other on the same sheets, each led by a divider label; start-at skips labels on the first sheet only', () => {
  const items = [];
  for (let i = 0; i < 32; i++) items.push(it(`p${String(i).padStart(2, '0')}`, 'PLA', '#ff0000', 'R'));
  items.push(it('t1', 'TPU', '#000000', 'K'), it('g1', 'PETG', '#00ff00', 'G'));
  const groups = L.groupByType(items);
  assert.deepStrictEqual(groups.map(g => g.type), ['PLA', 'PETG', 'TPU']);
  const fmt = L.format('5160');                                   // 30 per sheet
  const pages = L.paginate(fmt, groups, 5);
  // 4 skipped + (1 + 32) PLA + (1 + 1) PETG + (1 + 1) TPU = 41 cells → 2 sheets, not 4
  assert.deepStrictEqual(pages.map(p => [p.type, p.sheet, p.sheets]), [['PLA', 1, 2], ['PLA, PETG, TPU', 2, 2]]);
  assert.deepStrictEqual(pages[0].cells.slice(0, 6).map(c => c ? (c.divider ? 'D' : c.id) : null), [null, null, null, null, 'D', 'p00']);
  assert.deepStrictEqual(pages[0].cells[4], { divider: true, type: 'PLA', count: 32 });
  assert.deepStrictEqual(pages[1].cells.slice(-4).map(c => c.divider ? 'D:' + c.type : c.id), ['D:PETG', 'g1', 'D:TPU', 't1']);
  // a divider never sits alone in the last spot of a sheet
  const fill = []; for (let i = 0; i < 29; i++) fill.push(it(`a${i}`, 'PLA', '#ff0000', 'R'));
  const p2 = L.paginate(fmt, L.groupByType([...fill.slice(0, 28), it('x', 'PETG', '#00ff00', 'G')]), 1);
  assert.strictEqual(p2[0].cells[29], null);
  assert.strictEqual(p2[1].cells[0].divider, true);
  // one type: no divider
  assert.ok(!L.paginate(fmt, L.groupByType(fill), 1)[0].cells.some(c => c && c.divider));
  assert.match(L.labelHtml(fmt, pages[0].cells[4]), /lb-div[^]*>PLA<\/b>[^]*labels · 32/);
  const roll = L.paginate(L.format('roll-30334'), groups, 9);
  assert.strictEqual(roll.length, 34);                            // one label per page, start-at ignored, no dividers
});

test('label HTML escapes text, puts labels on the grid and the type in the margin', () => {
  const fmt = L.format('5160');
  const x = { ...it('007', 'PLA', '#ff0000', 'Red <b>'), brand: 'A & B', finish: 'Matte', weight: '1 kg', noz: '190–230', bed: '55–65', bg: 'background:#ff0000', qr: 'data:image/gif;base64,AA' };
  const html = L.pageHtml(fmt, { type: 'PLA', sheet: 1, sheets: 2, cells: [null, x] }, { nudge: { x: 2.54, y: 0 } });
  assert.match(html, /Red &lt;b&gt;/);
  assert.doesNotMatch(html, /A &amp; B/);                         // no brand line on the small 1 x 2 5/8 labels
  assert.match(L.labelHtml(L.format('5163'), x), /A &amp; B/);
  const sep = '</span><span class="sep"> · </span><span class="nb">';
  assert.ok(html.includes(`#007</b>${sep}PLA${sep}1 kg</span>`));
  assert.ok(html.includes(`190–230 °C${sep}bed 55–65 °C</span>`));
  assert.match(html, /PLA · sheet 1 of 2/);
  assert.match(html, /left:3\.0375in;top:0\.5000in/);            // second label, nudged 0.1 in right
  assert.doesNotMatch(L.labelHtml(L.format('5167'), x), /lb-qr/); // too small for a QR code
  assert.match(L.labelHtml(fmt, x), /<span class="lb-sw" style="background:#ff0000;[^"]*"><\/span>/);   // nothing printed on the swatch
  for (const f of L.FORMATS) assert.match(L.labelHtml(f, x), /Red &lt;b&gt;/);
});

test('PLS171 and Spartan R009 (2 5/8 x 2 in, 15 per sheet) match their templates', () => {
  for (const id of ['pls171', 'r009']) {
    const f = L.format(id);
    assert.deepStrictEqual([f.w, f.h, f.cols, f.rows, L.perPage(f)], [2.625, 2, 3, 5, 15]);
  }
  assert.strictEqual(L.format('pls171').x0, 0.1875);
  assert.strictEqual(L.format('r009').y0, 0.4956);
  const s3 = L.format('s003');   // Spartan S003: 2.5 in squares, 3 x 4 (template S003_SI-LABEL-LS-02F02F)
  assert.deepStrictEqual([s3.w, s3.h, s3.cols, s3.rows, s3.x0, s3.y0, s3.dx, s3.dy], [2.5, 2.5, 3, 4, 0.375, 0.25, 2.625, 2.6667]);
});

test('a custom sheet takes the measurements, keeps them sane and picks a layout for the size', () => {
  const sq = L.format('custom', { shape: 'rect', w: 2.5, h: 2.5, cols: 3, rows: 4, x0: 0.5, y0: 0.5, dx: 2.75, dy: 2.5 });
  assert.deepStrictEqual([sq.w, sq.h, L.perPage(sq), sq.dx, sq.qr], [2.5, 2.5, 12, 2.75, true]);
  const rd = L.format('custom', { shape: 'round', w: 2, h: 9, cols: 3, rows: 4, x0: 0.625, y0: 0.625, dx: 1 });
  assert.deepStrictEqual([rd.kind, rd.h, rd.dx], ['round', 2, 2]);   // round: height = diameter; pitch never below the size
  assert.strictEqual(L.format('custom', { w: 1.75, h: 0.5 }).qr, false);   // too small for a QR code
  const bad = L.format('custom', { w: 'x', h: -3, cols: 0, rows: 1e9 });
  assert.ok(bad.w > 0 && bad.h > 0 && bad.cols >= 1 && bad.rows <= 40);
  for (const f of [sq, rd]) assert.match(L.labelHtml(f, { id: '1', name: 'Red', type: 'PLA', brand: 'B', qr: 'data:,' }), /Red/);
});

test('which spools a print covers: not labeled yet, all on the shelf, or the ticked ones', () => {
  const shelf = new Set(['new', 'opened']);
  const sp = [
    { id: '001', status: 'new', labeled: '2026-12-01T10:00:00Z' },
    { id: '002', status: 'new' },
    { id: '003', status: 'opened' },
    { id: '004', status: 'empty' },
  ];
  const ids = (l) => l.map(s => s.id);
  assert.deepStrictEqual(ids(L.spoolsFor('new', sp, { inStock: shelf })), ['002', '003']);
  assert.deepStrictEqual(ids(L.spoolsFor('all', sp, { inStock: shelf })), ['001', '002', '003']);
  assert.deepStrictEqual(ids(L.spoolsFor('pick', sp, { inStock: shelf, picked: ['004', '001'] })), ['001', '004']);
  assert.deepStrictEqual(ids(L.spoolsFor('pick', sp, { inStock: shelf })), []);
});

test('the spool search matches every word, in any order and case', () => {
  const t = '#012 012 Galaxy Black Bambu PLA Basic PLA Shelf A';
  assert.ok(L.matches(t, 'black pla'));
  assert.ok(L.matches(t, 'PLA   galaxy'));
  assert.ok(L.matches(t, '#012'));
  assert.ok(L.matches(t, ''));
  assert.ok(!L.matches(t, 'black petg'));
});

test('the finish follows the color name in capitals; a finish word in the name moves there (2.70)', () => {
  const p = (n, f) => { const r = L.nameParts(n, f); return r.finish ? `${r.name} - ${r.finish}` : r.name; };
  assert.strictEqual(p('Rosewood', 'Wood'), 'Rosewood - WOOD');
  assert.strictEqual(p('Quartz Pink', 'Silk'), 'Quartz Pink - SILK');
  assert.strictEqual(p('Cotton White', 'Matte'), 'Cotton White - MATTE');
  assert.strictEqual(p('Emerald Gold', 'Galaxy'), 'Emerald Gold - GALAXY');
  assert.strictEqual(p('Silk Red Blue Green', 'Silk'), 'Red Blue Green - SILK');
  assert.strictEqual(p('Galaxy Dark Red', 'Galaxy'), 'Dark Red - GALAXY');
  assert.strictEqual(p('Metalic Dark Red', 'Metallic'), 'Dark Red - METALLIC');
  assert.strictEqual(p('Red', 'Standard'), 'Red');
  assert.strictEqual(p('Silk', 'Silk'), 'Silk - SILK');                  // nothing left: the name stays
  const x = { ...it('9', 'PLA', '#ff0000', 'Silk Gold'), finish: 'Silk', weight: '1 kg', bg: 'background:#f00' };
  const h = L.labelHtml(L.format('5160'), x);
  assert.match(h, /Gold <small class="lb-fin">- SILK<\/small>/);
  assert.doesNotMatch(h, /PLA<\/span><span class="sep"> · <\/span><span class="nb">Silk/);
});

test('shelf labels (one per filament) leave out the spool number (2.70.1)', () => {
  const x = { ...it('polymaker-pla-red', 'PLA', '#ff0000', 'Red'), shelf: true, finish: 'Matte', weight: '1 kg', bg: 'background:#f00' };
  const h = L.labelHtml(L.format('5160'), x);
  assert.doesNotMatch(h, /lb-id/);
  assert.match(h, /<span class="nb">PLA<\/span>/);
});

test('2½ in squares can put the QR code in the bottom-right corner (2.71)', () => {
  assert.ok(L.cornerQrFits(L.format('s003')));
  assert.ok(!L.cornerQrFits(L.format('5294')));   // round
  assert.ok(L.cornerQrFits(L.format('22806')));   // 2 in square (2.72)
  assert.ok(!L.cornerQrFits(L.format('22805')));  // 1½ in: too small
  const x = { ...it('polymaker-pla-red', 'PLA', '#ff0000', 'Red'), shelf: true, weight: '1 kg', bg: 'background:#f00', qr: 'data:image/png;base64,AA' };
  const h = L.labelHtml({ ...L.format('s003'), corner: true, qr: true }, x);
  assert.match(h, /lb-corner/);
  assert.ok(h.indexOf('lb-sw') < h.indexOf('lb-row') && h.indexOf('lb-t') < h.indexOf('lb-qr'), 'swatch on top, then text, then the QR code');
  assert.doesNotMatch(L.labelHtml({ ...L.format('s003'), corner: true, qr: false }, x), /lb-qr/);
});

test('the product line leaves out the finish shown after the name (2.72)', () => {
  assert.strictEqual(L.productLine({ brand: 'PM Panchroma Matte', finish: 'Matte' }), 'PM Panchroma');
  assert.strictEqual(L.productLine({ brand: 'SUNLU Silk PLA 2.0', finish: 'Silk' }), 'SUNLU PLA 2.0');
  assert.strictEqual(L.productLine({ brand: 'PM Panchroma Matte', finish: 'Standard' }), 'PM Panchroma Matte');
  assert.strictEqual(L.productLine({ brand: 'PM PolyLite PLA Pro', finish: 'Metallic' }), 'PM PolyLite PLA Pro');
  assert.strictEqual(L.productLine({ brand: 'Matte', finish: 'Matte' }), 'Matte');   // never empty
  const x = { ...it('pm-matte-black', 'PLA', '#222', 'Charcoal Black'), brand: 'PM Panchroma Matte', finish: 'Matte', weight: '1 kg', bg: 'background:#222' };
  assert.match(L.labelHtml(L.format('22806'), x), />PM Panchroma</);
});

test('rectangular labels can be stood on end; PLS289 2 in squares (2.73)', () => {
  assert.ok(L.canRotate(L.format('pls171')));
  assert.ok(!L.canRotate(L.format('22806')));      // square
  assert.ok(!L.canRotate(L.format('5294')));       // round
  const f = { ...L.format('pls171'), rotate: true };
  const x = { ...it('pm-red', 'PLA', '#f00', 'Red'), weight: '1 kg', bg: 'background:#f00' };
  const page = L.paginate(f, L.groupByType([x]), 1)[0];
  const h = L.pageHtml(f, page);
  // the unturned box must not reach below the label (on the bottom row it would be split onto the next printed page)
  assert.match(h, /class="lb-rot" style="top:-0.625in;width:2in;height:2.625in;transform:translate\(2.625in,0.625in\) rotate\(90deg\)"/);
  assert.match(h, /class="lb lb-port lb-corner lb-tall" style="width:2in;height:2.625in/);
  const p = L.format('pls289');
  assert.strictEqual(L.perPage(p), 20);
  assert.ok(p.x0 + 3 * p.dx + p.w <= 8.5 && p.y0 + 4 * p.dy + p.h <= 11);
});
