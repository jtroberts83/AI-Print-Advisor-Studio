// Filament library PDF (2.84): catalog pages, themes (built-in and from a logo) and settings.
const test = require('node:test');
const assert = require('node:assert');
const CP = require('../renderer/filament/catalogpdf');

const F = (id, type, hex, qty = 1, extra = {}) => ({ id, type, hex, fams: ['Red'], brand: 'Elegoo', line: `${type} Basic`, finish: 'Standard', color: id,
  grams: 1000, qty, ordered: 0, remG: qty * 1000, price: 18.99, nozzle: '200–220', bed: '55–65', img: 'f:B0TEST.jpg', ...extra });

test('catalog PDF: ten themes (five professional, five fun), all readable once normalized', () => {
  assert.strictEqual(CP.THEMES.filter(t => t.kind === 'pro').length, 5);
  assert.strictEqual(CP.THEMES.filter(t => t.kind === 'fun').length, 5);
  for (const t of CP.THEMES) {
    const n = CP.normalizeTheme(t);
    assert.ok(CP.contrast(n.ink, n.paper) >= 7, `${t.id} body text`);
    assert.ok(CP.contrast(n.cardInk, n.card) >= 7, `${t.id} card text`);
    assert.ok(n.cover.colors.every(c => CP.contrast(n.cover.ink, c) >= 3), `${t.id} cover text`);
  }
});

test('catalog PDF: a theme from Claude is checked: bad colors, fonts and unreadable text are put right', () => {
  const t = CP.logoTheme({ name: 'Acme', paper: '#ffffff', ink: '#f0f0f0', muted: 'nope', primary: '#0a6ebd', secondary: '#e8f1fa', accent: '#ff9900',
    card: '#ffffff', cardInk: '#eeeeee', line: '#dddddd', headFont: 'Wingdings', bodyFont: 'Georgia', headCase: 'uppercase', radius: 99,
    motif: 'lasers', cardStyle: 'sticker', coverStyle: 'gradient', coverColors: ['#0a6ebd', 'red', '#003a66'], coverInk: '#0a6ebd', why: 'Blue like the logo.' });
  assert.ok(CP.contrast(t.ink, t.paper) >= 7);
  assert.ok(CP.contrast(t.cardInk, t.card) >= 7);
  assert.strictEqual(t.headFont, 'Bahnschrift');   // unknown font → the default
  assert.strictEqual(t.bodyFont, 'Georgia');
  assert.strictEqual(t.radius, 26);
  assert.strictEqual(t.motif, 'none');
  assert.deepStrictEqual(t.cover.colors, ['#0a6ebd', '#003a66']);
  assert.ok(t.cover.colors.every(c => CP.contrast(t.cover.ink, c) >= 3));
  const p = CP.paletteTheme(['#ffffff', '#e30613', '#1d1d1b']);
  assert.strictEqual(p.primary, '#e30613');
});

test('catalog PDF: settings from storage are cleaned (unknown values, a logo that isn’t a picture)', () => {
  const s = CP.cleanSettings({ layout: 'poster', paper: 'a4', logo: 'javascript:alert(1)', themeId: 'logo', fields: { price: 1, bogus: true }, looks: { photo: false } });
  assert.strictEqual(s.layout, 'grid');
  assert.strictEqual(s.paper, 'a4');
  assert.strictEqual(s.logo, null);
  assert.strictEqual(s.themeId, 'studio');   // "from my logo" without a logo theme
  assert.strictEqual(s.fields.price, true);
  assert.ok(!('bogus' in s.fields));
  assert.strictEqual(s.looks.photo, false);
  assert.strictEqual(s.looks.swatch, true);
});

test('catalog PDF: pages: cover, contents with page numbers, a section per type in rainbow order, color index', () => {
  const items = [];
  for (let i = 0; i < 25; i++) items.push(F(`pla${i}`, 'PLA', `#${(0x100000 + i * 0x0a0a0a).toString(16).slice(0, 6)}`));
  items.push(F('petg-red', 'PETG', '#d32f2f'), F('petg-blue', 'PETG', '#1e5bd0'), F('gone', 'TPU', '#000000', 0));
  const s = CP.cleanSettings({});
  const P = CP.paginate(items, s);
  assert.strictEqual(P.count, 27);   // the empty TPU is left out (in stock only)
  assert.deepStrictEqual(P.pages.slice(0, 2).map(p => p.kind), ['cover', 'contents']);
  assert.deepStrictEqual(P.toc.map(e => e.name), ['PLA', 'PETG']);
  assert.strictEqual(P.toc[0].page, 3);
  const sec = P.pages.filter(p => p.kind === 'section');
  assert.ok(sec[0].items.length <= P.geometry.perFirst && sec[1].items.length <= P.geometry.perPage);
  assert.strictEqual(sec.filter(p => p.group === 0).reduce((t, p) => t + p.items.length, 0), 25);
  assert.strictEqual(P.toc[1].page, P.pages.findIndex(p => p.kind === 'section' && p.group === 1) + 1);
  assert.strictEqual(P.pages[P.pages.length - 1].kind, 'index');
  assert.match(items[0].no, /^PLA-\d{3}$/);
  // in stock and on order; every filament
  assert.strictEqual(CP.paginate([...items, F('soon', 'PLA', '#fff000', 0, { ordered: 2 })], CP.cleanSettings({ include: 'stock+order' })).count, 28);
  assert.strictEqual(CP.paginate(items, CP.cleanSettings({ include: 'all' })).count, 28);
  // no cover / contents / index
  const bare = CP.paginate(items, CP.cleanSettings({ pages: { cover: false, contents: false, index: false } }));
  assert.ok(bare.pages.every(p => p.kind === 'section'));
});

test('catalog PDF: every layout fits its pages; sections by brand and color family', () => {
  const items = Array.from({ length: 40 }, (_, i) => F(`f${i}`, i % 2 ? 'PETG' : 'PLA', i % 3 ? '#2e9e44' : '#1e5bd0', 1, { brand: i % 4 ? 'SUNLU' : 'Polymaker', fams: [i % 3 ? 'Green' : 'Blue'] }));
  for (const layout of ['grid', 'showcase', 'list']) for (const paper of ['letter', 'a4']) {
    const s = CP.cleanSettings({ layout, paper, fields: Object.fromEntries(CP.FIELDS.map(([k]) => [k, true])) });
    const g = CP.geometry(s);
    const rows = Math.ceil(g.perPage / g.cols);
    assert.ok(rows * g.cardH + (rows - 1) * g.gap <= g.H, `${layout} ${paper}: cards fit the page`);
    const r = CP.build(items, s, { now: Date.UTC(2026, 11, 20) });
    assert.strictEqual(r.count, 40);
    assert.strictEqual((r.html.match(/<section class="pg/g) || []).length, r.pages);
  }
  assert.deepStrictEqual(CP.paginate(items, CP.cleanSettings({ groupBy: 'brand' })).toc.map(e => e.name), ['Polymaker', 'SUNLU']);
  assert.deepStrictEqual(CP.paginate(items, CP.cleanSettings({ groupBy: 'family' })).toc.map(e => e.name), ['Green', 'Blue']);
});

test('catalog PDF: names, photos and swatch pictures are escaped and kept to pictures', () => {
  const it = F('<script>x</script>', 'PLA', '#ff0000', 1, { img: 'c', sw: "background:url('SWATCH') center/cover,#ff0000" });
  const r = CP.build([it], CP.cleanSettings({}), { photos: { [it.id]: 'data:image/png;base64,AAAA' }, swatches: { [it.id]: "data:image/jpeg;base64,BB')" } });
  assert.ok(!r.html.includes('<script>'));
  assert.ok(r.html.includes('data:image/png;base64,AAAA'));
  assert.ok(!r.html.includes("BB')"));   // a quote can't end the CSS url early
  const none = CP.build([{ ...it, img: 'f:B0X.jpg' }], CP.cleanSettings({}), { imagesBase: 'app://filament/images/' });
  assert.ok(none.html.includes('app://filament/images/B0X.jpg'));
});

test('catalog PDF: cover dots, contents rows and the color index link to their filament or section', () => {
  const items = [F('Red', 'PLA', '#d02020'), F('Blue', 'PLA', '#2040d0'), F('Lime', 'PETG', '#80e020')];
  for (const layout of ['grid', 'showcase', 'list']) {
    const r = CP.build(items, CP.cleanSettings({ layout }), { now: Date.UTC(2026, 11, 20) });
    const ids = new Set([...r.html.matchAll(/ id="([fg]\d+)"/g)].map(m => m[1]));
    const hrefs = [...r.html.matchAll(/href="#([^"]+)"/g)].map(m => m[1]);
    assert.strictEqual(hrefs.filter(h => h[0] === 'f').length, 6, layout);   // 3 cover dots + 3 index entries
    assert.strictEqual(hrefs.filter(h => h[0] === 'g').length, 2, layout);   // PLA, PETG
    for (const h of hrefs) assert.ok(ids.has(h), `${layout}: #${h} has a target`);
  }
});
