// Filament library PDF (2.84): the filament library as a printed catalog. A cover, a contents page, one section per
// type (or brand, or color family) in rainbow order, and a color index, laid out on fixed pages here (so the contents
// can name page numbers and every page gets its header, footer and theme). Pure: no page state. Used by
// inventory.js (the Export window's live preview, as window.CatalogPDF), renderer/filament/catalog.html (the page the
// app turns into the PDF) and test/catalogpdf.test.js.
//
// Items come from inventory.js catalogItems(): { id, brand, type, line, finish, color, fams, hex, sw, grams, qty, ordered,
// remG, price, nozzle, bed, dry, speed, notes, img }. sw is the swatch's CSS (with url('SWATCH') where the filament has
// a swatch photo, filled in from swatches[id]); img is 'f:<file>' (a product photo in the filament images folder),
// 'c' (the filament's own photo, from photos[id]) or null.
(function (root) {
  const LB = root.SpoolLabels || (typeof require === 'function' ? require('./labels.js') : null);

  // ---------------------------------------------------------------- fonts (Windows fonts, with fallbacks)
  const FONTS = {
    'Segoe UI': "'Segoe UI', system-ui, sans-serif",
    'Segoe UI Semibold': "'Segoe UI Semibold', 'Segoe UI', sans-serif",
    'Segoe UI Black': "'Segoe UI Black', 'Segoe UI', sans-serif",
    'Segoe UI Light': "'Segoe UI Light', 'Segoe UI', sans-serif",
    Bahnschrift: "Bahnschrift, 'Segoe UI', sans-serif",
    'Bahnschrift Condensed': "'Bahnschrift Condensed', Bahnschrift, 'Arial Narrow', sans-serif",
    Georgia: "Georgia, 'Times New Roman', serif",
    Cambria: "Cambria, Georgia, serif",
    Constantia: "Constantia, Georgia, serif",
    'Palatino Linotype': "'Palatino Linotype', Palatino, Georgia, serif",
    Candara: "Candara, 'Segoe UI', sans-serif",
    Corbel: "Corbel, 'Segoe UI', sans-serif",
    'Trebuchet MS': "'Trebuchet MS', 'Segoe UI', sans-serif",
    'Franklin Gothic Medium': "'Franklin Gothic Medium', 'Arial Narrow', sans-serif",
    Impact: "Impact, 'Arial Black', sans-serif",
    'Segoe Print': "'Segoe Print', 'Comic Sans MS', cursive",
    'Comic Sans MS': "'Comic Sans MS', 'Segoe Print', cursive",
    'Ink Free': "'Ink Free', 'Segoe Print', cursive",
    Consolas: "Consolas, 'Courier New', monospace",
  };
  const FONT_NAMES = Object.keys(FONTS);
  const MOTIFS = ['none', 'dots', 'grid', 'stripes', 'waves', 'stars', 'halftone', 'scanlines', 'confetti', 'carbon'];
  const CARD_STYLES = ['flat', 'outline', 'shadow', 'glow', 'sticker'];
  const COVER_STYLES = ['solid', 'gradient', 'diagonal', 'split', 'radial'];

  // ---------------------------------------------------------------- themes
  // paper/ink: the page; card/cardInk: a filament's card; primary: headings and bands; accent: highlights;
  // cover: { style, colors, ink }.
  const THEMES = [
    // professional
    { id: 'studio', kind: 'pro', name: 'Studio', blurb: 'Clean white, charcoal and one bright accent',
      paper: '#ffffff', ink: '#1d232b', muted: '#6b7480', primary: '#1d232b', secondary: '#eef1f4', accent: '#e4572e',
      card: '#f6f7f9', cardInk: '#1d232b', line: '#dde2e8', headFont: 'Bahnschrift', bodyFont: 'Segoe UI', headCase: 'none',
      radius: 10, motif: 'none', cardStyle: 'flat', cover: { style: 'split', colors: ['#1d232b', '#e4572e'], ink: '#ffffff' } },
    { id: 'executive', kind: 'pro', name: 'Midnight Executive', blurb: 'Navy and gold, serif headings',
      paper: '#fbfaf7', ink: '#1b2140', muted: '#6c7088', primary: '#1e2761', secondary: '#ecebe4', accent: '#c9a227',
      card: '#ffffff', cardInk: '#1b2140', line: '#dcd8c8', headFont: 'Georgia', bodyFont: 'Segoe UI', headCase: 'none',
      radius: 4, motif: 'none', cardStyle: 'outline', cover: { style: 'radial', colors: ['#27326f', '#141a3f'], ink: '#f3e7bf' } },
    { id: 'nordic', kind: 'pro', name: 'Nordic', blurb: 'Soft grey, slate and sage on a fine grid',
      paper: '#f6f7f5', ink: '#24302f', muted: '#6f7b78', primary: '#2f4f4f', secondary: '#e3ebe5', accent: '#7fa88d',
      card: '#ffffff', cardInk: '#24302f', line: '#d7dfda', headFont: 'Segoe UI Light', bodyFont: 'Segoe UI', headCase: 'none',
      radius: 14, motif: 'grid', cardStyle: 'shadow', cover: { style: 'gradient', colors: ['#dfe9e2', '#9dbfa8'], ink: '#1f3433' } },
    { id: 'carbon', kind: 'pro', name: 'Carbon', blurb: 'Dark graphite with safety orange',
      paper: '#15171b', ink: '#eceff2', muted: '#9aa3ad', primary: '#ff7a1a', secondary: '#23272e', accent: '#ff7a1a',
      card: '#20242b', cardInk: '#eceff2', line: '#323843', headFont: 'Bahnschrift', bodyFont: 'Segoe UI', headCase: 'uppercase',
      radius: 6, motif: 'carbon', cardStyle: 'outline', cover: { style: 'diagonal', colors: ['#0e1013', '#2a2f37'], ink: '#ffffff' } },
    { id: 'editorial', kind: 'pro', name: 'Editorial', blurb: 'Cream paper, serif type, terracotta',
      paper: '#f7f1e6', ink: '#2b2622', muted: '#7d7268', primary: '#2b2622', secondary: '#ede3d2', accent: '#b85042',
      card: '#fffaf1', cardInk: '#2b2622', line: '#e0d4bf', headFont: 'Cambria', bodyFont: 'Constantia', headCase: 'none',
      radius: 2, motif: 'none', cardStyle: 'flat', cover: { style: 'solid', colors: ['#efe5d3'], ink: '#2b2622' } },
    // fun
    { id: 'neon', kind: 'fun', name: 'Neon Arcade', blurb: 'Glowing pink and cyan on night black',
      paper: '#0b0b1a', ink: '#f3f0ff', muted: '#a5a0c8', primary: '#ff2bd6', secondary: '#16163a', accent: '#19f0ff',
      card: '#141433', cardInk: '#f3f0ff', line: '#2d2d63', headFont: 'Bahnschrift', bodyFont: 'Segoe UI', headCase: 'uppercase',
      radius: 12, motif: 'scanlines', cardStyle: 'glow', cover: { style: 'radial', colors: ['#3a0b5e', '#0b0b1a'], ink: '#ffffff' } },
    { id: 'candy', kind: 'fun', name: 'Candy Pop', blurb: 'Pastel pink, mint and lemon confetti',
      paper: '#fff4f8', ink: '#40223a', muted: '#8a6a83', primary: '#ff5fa2', secondary: '#ffe3ef', accent: '#2ec4b6',
      card: '#ffffff', cardInk: '#40223a', line: '#ffd0e3', headFont: 'Segoe UI Black', bodyFont: 'Segoe UI', headCase: 'none',
      radius: 22, motif: 'confetti', cardStyle: 'shadow', cover: { style: 'gradient', colors: ['#ff9ec7', '#ffd6a5', '#a0e7e5'], ink: '#40223a' } },
    { id: 'sunset', kind: 'fun', name: 'Retro Sunset', blurb: '80s purple, orange and pink stripes',
      paper: '#fff8ef', ink: '#2b1055', muted: '#7b5d8f', primary: '#2b1055', secondary: '#ffe7d1', accent: '#ff6e7f',
      card: '#ffffff', cardInk: '#2b1055', line: '#f6d3bd', headFont: 'Bahnschrift Condensed', bodyFont: 'Segoe UI', headCase: 'uppercase',
      radius: 8, motif: 'stripes', cardStyle: 'outline', cover: { style: 'gradient', colors: ['#2b1055', '#a0306f', '#e0475f'], ink: '#ffffff' } },
    { id: 'comic', kind: 'fun', name: 'Comic Burst', blurb: 'Bold outlines, halftone dots, POW colors',
      paper: '#fff6cc', ink: '#111111', muted: '#4a4a4a', primary: '#e63946', secondary: '#ffe066', accent: '#1d70b8',
      card: '#ffffff', cardInk: '#111111', line: '#111111', headFont: 'Impact', bodyFont: 'Comic Sans MS', headCase: 'uppercase',
      radius: 4, motif: 'halftone', cardStyle: 'sticker', cover: { style: 'radial', colors: ['#ffd60a', '#e63946'], ink: '#111111' } },
    { id: 'galaxy', kind: 'fun', name: 'Galaxy', blurb: 'Deep space, stars, violet and teal',
      paper: '#0d0221', ink: '#ece8ff', muted: '#a49cc9', primary: '#9d6bff', secondary: '#1b0b3d', accent: '#00d4ff',
      card: '#170735', cardInk: '#ece8ff', line: '#33206a', headFont: 'Segoe UI Light', bodyFont: 'Segoe UI', headCase: 'none',
      radius: 16, motif: 'stars', cardStyle: 'glow', cover: { style: 'radial', colors: ['#3c1a78', '#0d0221'], ink: '#ffffff' } },
  ];
  const themeById = (id) => THEMES.find(t => t.id === id) || THEMES[0];

  // ---------------------------------------------------------------- color helpers
  const HEX = /^#[0-9a-f]{6}$/i;
  function rgbOf(h) { const n = parseInt(String(h).slice(1, 7), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; }
  function toHex(r, g, b) { return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join(''); }
  function lum(h) { return rgbOf(h).map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }).reduce((t, v, i) => t + v * [0.2126, 0.7152, 0.0722][i], 0); }
  function contrast(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function mix(a, b, t) { const p = rgbOf(a), q = rgbOf(b); return toHex(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t); }
  // the readable one of black and white on a color
  const onColor = (bg) => (contrast(bg, '#111111') >= contrast(bg, '#ffffff') ? '#111111' : '#ffffff');
  // move a text color toward black or white until it reads on bg (at least `min`)
  function readable(ink, bg, min) {
    if (contrast(ink, bg) >= min) return ink;
    const to = onColor(bg);
    for (let t = 0.1; t <= 1.001; t += 0.1) { const c = mix(ink, to, t); if (contrast(c, bg) >= min) return c; }
    return to;
  }
  const alpha = (h, a) => { const [r, g, b] = rgbOf(h); return `rgba(${r},${g},${b},${a})`; };

  // A theme from anywhere (a built-in one, or the one Claude made from a logo): every value checked, text that reads
  // on its background. Unknown or broken values fall back to the Studio theme's.
  function normalizeTheme(t) {
    const base = THEMES[0], out = { ...base, ...(t || {}) };
    for (const k of ['paper', 'ink', 'muted', 'primary', 'secondary', 'accent', 'card', 'cardInk', 'line']) if (!HEX.test(out[k] || '')) out[k] = base[k];
    if (!FONTS[out.headFont]) out.headFont = base.headFont;
    if (!FONTS[out.bodyFont]) out.bodyFont = base.bodyFont;
    if (!MOTIFS.includes(out.motif)) out.motif = 'none';
    if (!CARD_STYLES.includes(out.cardStyle)) out.cardStyle = 'flat';
    out.headCase = out.headCase === 'uppercase' ? 'uppercase' : 'none';
    out.radius = Math.max(0, Math.min(26, Math.round(+out.radius || 0)));
    const cv = out.cover && typeof out.cover === 'object' ? out.cover : {};
    const colors = (Array.isArray(cv.colors) ? cv.colors : []).filter(c => HEX.test(c)).slice(0, 3);
    out.cover = { style: COVER_STYLES.includes(cv.style) ? cv.style : 'solid', colors: colors.length ? colors : [out.primary] };
    out.ink = readable(out.ink, out.paper, 7);
    out.muted = readable(out.muted, out.paper, 3.5);
    out.cardInk = readable(out.cardInk, out.card, 7);
    // headings in the primary color only when it reads on the paper; otherwise the ink
    out.heading = contrast(out.primary, out.paper) >= 3 ? out.primary : out.ink;
    out.onPrimary = onColor(out.primary);
    out.onAccent = onColor(out.accent);
    const avg = out.cover.colors.length > 1 ? mix(out.cover.colors[0], out.cover.colors[out.cover.colors.length - 1], 0.5) : out.cover.colors[0];
    out.cover.ink = HEX.test(cv.ink || '') && out.cover.colors.every(c => contrast(cv.ink, c) >= 3) ? cv.ink : readable(HEX.test(cv.ink || '') ? cv.ink : onColor(avg), avg, 4.5);
    out.dark = lum(out.paper) < 0.2;
    return out;
  }

  // ---------------------------------------------------------------- what a card can show
  const money = (v, cur) => (v > 0 ? `${cur}${(+v).toFixed(2)}` : '');
  const kg = (g) => (g >= 1000 ? `${(g / 1000).toFixed(g % 1000 ? 2 : 0).replace(/\.?0+$/, '')} kg` : `${Math.round(g)} g`);
  const deg = (v) => (v ? `${String(v).replace(/\s*°?\s*C?\s*$/i, '')} °C` : '');
  // [key, label, value(item, settings)] in card order. The look (photo, swatch, catalog number) is separate.
  const FIELDS = [
    ['type', 'Material', (it) => it.type],
    ['finish', 'Finish', (it) => it.finish && it.finish !== 'Standard' ? it.finish : 'Standard'],
    ['qty', 'In stock', (it) => `${it.qty} spool${it.qty === 1 ? '' : 's'}${it.ordered ? ` · ${it.ordered} on order` : ''}`],
    ['remaining', 'Left', (it) => (it.remG > 0 ? kg(it.remG) : '')],
    ['weight', 'Spool', (it) => (it.grams ? kg(it.grams) : '')],
    ['price', 'Price', (it, s) => money(it.price, s.currency || '$')],
    ['nozzle', 'Nozzle', (it) => deg(it.nozzle)],
    ['bed', 'Bed', (it) => deg(it.bed)],
    ['dry', 'Drying', (it) => it.dry || ''],
    ['speed', 'Speed', (it) => it.speed || ''],
    ['hex', 'Color code', (it) => (Array.isArray(it.hex) ? it.hex.join(' ') : it.hex || '').toUpperCase()],
    ['notes', 'Notes', (it) => it.notes || ''],
  ];
  const LOOKS = [['photo', 'Product photo'], ['swatch', 'Color swatch'], ['brand', 'Brand'], ['line', 'Product line'], ['catno', 'Catalog numbers']];
  const LAYOUTS = [['grid', 'Grid', '3 across: photo on top'], ['showcase', 'Showcase', '2 across: big photo beside the details'], ['list', 'List', 'One row each: compact, like a price list']];
  const GROUPS = [['type', 'Type (PLA, PETG…)'], ['brand', 'Brand'], ['family', 'Color family']];
  const INCLUDE = [['stock', 'In stock'], ['stock+order', 'In stock and on order'], ['all', 'Every filament I’ve had']];
  const FAMILY_ORDER = ['Red', 'Orange', 'Yellow', 'Gold', 'Green', 'Teal', 'Blue', 'Purple', 'Pink', 'Brown', 'Beige', 'White', 'Grey', 'Silver', 'Black', 'Clear', 'Multicolor'];

  function defaults() {
    return { title: 'Filament Library', subtitle: '', logo: null, themeId: 'studio', logoTheme: null, layout: 'grid', paper: 'letter',
      include: 'stock', groupBy: 'type', currency: '$',
      looks: { photo: true, swatch: true, brand: true, line: true, catno: true },
      fields: { type: true, finish: true, qty: true, remaining: false, weight: false, price: false, nozzle: true, bed: true, dry: false, speed: false, hex: false, notes: false },
      pages: { cover: true, contents: true, index: true } };
  }
  // settings from storage, with anything missing or unknown put right
  function cleanSettings(s) {
    const d = defaults(), o = { ...d, ...(s && typeof s === 'object' ? s : {}) };
    o.title = String(o.title || d.title).slice(0, 80);
    o.subtitle = String(o.subtitle || '').slice(0, 120);
    o.logo = typeof o.logo === 'string' && /^data:image\/(png|jpeg|webp|gif);base64,/.test(o.logo) && o.logo.length < 3e6 ? o.logo : null;
    if (!LAYOUTS.some(l => l[0] === o.layout)) o.layout = d.layout;
    if (!['letter', 'a4'].includes(o.paper)) o.paper = d.paper;
    if (!INCLUDE.some(l => l[0] === o.include)) o.include = d.include;
    if (!GROUPS.some(l => l[0] === o.groupBy)) o.groupBy = d.groupBy;
    o.currency = String(o.currency || '$').slice(0, 4);
    o.looks = Object.fromEntries(LOOKS.map(([k]) => [k, (o.looks || {})[k] ?? d.looks[k]]).map(([k, v]) => [k, !!v]));
    o.fields = Object.fromEntries(FIELDS.map(([k]) => [k, !!((o.fields || {})[k] ?? d.fields[k])]));
    o.pages = Object.fromEntries(Object.keys(d.pages).map(k => [k, !!((o.pages || {})[k] ?? d.pages[k])]));
    if (o.themeId !== 'logo' && !THEMES.some(t => t.id === o.themeId)) o.themeId = d.themeId;
    if (o.themeId === 'logo' && !o.logoTheme) o.themeId = d.themeId;
    return o;
  }
  const themeOf = (s) => normalizeTheme(s.themeId === 'logo' && s.logoTheme ? s.logoTheme : themeById(s.themeId));

  // ---------------------------------------------------------------- which filaments, in what order
  function select(items, s) {
    const keep = s.include === 'all' ? () => true : s.include === 'stock+order' ? (it) => it.qty > 0 || it.ordered > 0 : (it) => it.qty > 0;
    return (items || []).filter(keep);
  }
  function groups(items, s) {
    if (!LB) return [{ name: 'Filament', items }];
    const byType = LB.groupByType(items);   // type order, rainbow inside each
    if (s.groupBy === 'type') return byType.map(g => ({ name: g.type, items: g.items }));
    const flat = byType.flatMap(g => g.items);
    const key = s.groupBy === 'brand' ? (it) => it.brand || 'Other' : (it) => (it.fams && it.fams[0]) || 'Other';
    const by = new Map();
    // the rainbow order inside each group, regardless of type
    const sorted = LB.groupByType(flat.map(it => ({ ...it, type: 'x' })))[0]?.items || [];
    for (const it of sorted) { const k = key(it); if (!by.has(k)) by.set(k, []); by.get(k).push(flat.find(f => f.id === it.id) || it); }
    const order = s.groupBy === 'family' ? (k) => { const i = FAMILY_ORDER.indexOf(k); return i < 0 ? 99 : i; } : () => 0;
    return [...by.entries()].sort((a, b) => order(a[0]) - order(b[0]) || a[0].localeCompare(b[0])).map(([name, list]) => ({ name, items: list }));
  }

  // ---------------------------------------------------------------- page geometry (CSS px, 96 per inch)
  const PAPER = { letter: { w: 816, h: 1056, name: 'Letter' }, a4: { w: 794, h: 1123, name: 'A4' } };
  const MARGIN = 44, HEAD = 46, FOOT = 34, BAND = 120, GAP = 14;
  function geometry(s) {
    const p = PAPER[s.paper] || PAPER.letter;
    const W = p.w - 2 * MARGIN, H = p.h - 2 * MARGIN - HEAD - FOOT;
    const nf = FIELDS.filter(([k]) => s.fields[k]).length, photo = s.looks.photo, sub = s.looks.brand || s.looks.line;
    let cols, cardH;
    if (s.layout === 'list') { cols = 1; cardH = photo || s.looks.swatch ? 46 : 34; }
    else if (s.layout === 'showcase') { cols = 2; cardH = Math.max(photo ? 196 : 0, 24 + (s.looks.catno ? 20 : 0) + 22 + (sub ? 17 : 0) + (nf ? 6 + nf * 19 : 0) + 4); }
    else {
      // padding 10 + picture + name (8 + 20) + brand line (17) + fields (6 + 24 a row, two across; notes take a whole row) + 2
      const rowsF = Math.ceil((nf - (s.fields.notes ? 1 : 0)) / 2) + (s.fields.notes ? 1 : 0);
      cols = 3; cardH = 20 + (photo ? 100 : s.looks.swatch ? 34 : 0) + 28 + (sub ? 17 : 0) + (nf ? 6 + rowsF * 24 : 0) + 2;
    }
    const gap = s.layout === 'list' ? 0 : GAP;
    const rows = (h) => Math.max(1, Math.floor((h + gap) / (cardH + gap)));
    return { paper: p, W, H, cols, cardH, gap, perPage: rows(H) * cols, perFirst: rows(H - BAND) * cols, listHead: s.layout === 'list' ? 26 : 0 };
  }

  // The catalog: [{ kind:'cover'|'contents'|'section'|'index', … }] with page numbers, plus the groups
  function paginate(items, s) {
    const g = geometry(s), list = select(items, s), gs = groups(list, s);
    const pages = [];
    if (s.pages.cover) pages.push({ kind: 'cover' });
    const contentsAt = s.pages.contents ? pages.push({ kind: 'contents' }) - 1 : -1;
    let n = 0;
    const toc = [];
    gs.forEach((grp, gi) => {
      grp.items.forEach((it) => { n++; it.no = `${String(grp.name).replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'F'}-${String(grp.items.indexOf(it) + 1).padStart(3, '0')}`; it.seq = n; });
      let i = 0, first = true;
      const listRows = (h) => Math.max(1, Math.floor((h - g.listHead) / g.cardH));
      while (i < grp.items.length || first) {
        const cap = s.layout === 'list' ? listRows(first ? g.H - BAND : g.H) : first ? g.perFirst : g.perPage;
        const part = grp.items.slice(i, i + cap);
        pages.push({ kind: 'section', group: gi, first, items: part });
        if (first) toc.push({ name: grp.name, count: grp.items.length, page: pages.length });
        i += cap; first = false;
        if (!grp.items.length) break;
      }
    });
    if (s.pages.index && list.length) {
      const per = 65;   // 5 across × 13 down
      const flat = gs.flatMap(gr => gr.items);
      for (let i = 0; i < flat.length; i += per) pages.push({ kind: 'index', items: flat.slice(i, i + per), first: i === 0 });
    }
    // where each filament is (for the color index)
    pages.forEach((p, pi) => { if (p.kind === 'section') p.items.forEach(it => { it.page = pi + 1; }); });
    return { pages, groups: gs, toc, contentsAt, geometry: g, count: list.length,
      spools: list.reduce((t, it) => t + (it.qty || 0), 0), grams: list.reduce((t, it) => t + (it.remG || 0), 0),
      brands: new Set(list.map(it => it.brand).filter(Boolean)).size };
  }

  // ---------------------------------------------------------------- HTML
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // (encodeURIComponent leaves ' ( ) alone, so each is written as its %-code by hand)
  const cssUrl = (u) => String(u || '').replace(/["'\\()\s]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
  // a little pseudo-random, the same every time (so the stars and confetti don't move between exports)
  function rand(seed) { let x = seed >>> 0 || 1; return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296); }
  const svgTile = (n, body) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' width='${n}' height='${n}'>${body.replace(/"/g, "'")}</svg>`)}") 0 0/${n}px ${n}px`;
  function motifCss(t) {
    const c = t.dark ? '#ffffff' : t.ink, a = (v) => alpha(c, v);
    switch (t.motif) {
      case 'dots': return `radial-gradient(${a(0.12)} 1.2px, transparent 1.7px) 0 0/18px 18px`;
      case 'grid': return `linear-gradient(${a(0.05)} 1px, transparent 1px) 0 0/24px 24px, linear-gradient(90deg, ${a(0.05)} 1px, transparent 1px) 0 0/24px 24px`;
      case 'stripes': return `repeating-linear-gradient(135deg, ${alpha(t.accent, 0.07)} 0 10px, transparent 10px 34px)`;
      case 'waves': return `repeating-radial-gradient(circle at 100% 100%, transparent 0 22px, ${alpha(t.accent, 0.08)} 22px 24px)`;
      case 'scanlines': return `repeating-linear-gradient(0deg, ${alpha(t.accent, 0.05)} 0 1px, transparent 1px 4px)`;
      case 'halftone': return `radial-gradient(${alpha(t.primary, 0.16)} 2.4px, transparent 2.9px) 0 0/14px 14px`;
      case 'carbon': return `linear-gradient(45deg, ${a(0.035)} 25%, transparent 25% 75%, ${a(0.035)} 75%) 0 0/12px 12px, linear-gradient(45deg, ${a(0.035)} 25%, transparent 25% 75%, ${a(0.035)} 75%) 6px 6px/12px 12px`;
      // stars and confetti: one small SVG tile (dozens of CSS gradients per page made the PDF twice the size)
      case 'stars': {
        const r = rand(7), dots = [];
        for (let i = 0; i < 26; i++) dots.push(`<circle cx="${(r() * 240).toFixed(1)}" cy="${(r() * 240).toFixed(1)}" r="${(r() * 0.9 + 0.4).toFixed(2)}" fill="#fff" fill-opacity="${(0.25 + r() * 0.6).toFixed(2)}"/>`);
        return svgTile(240, dots.join(''));
      }
      case 'confetti': {
        const r = rand(11), cols = [t.primary, t.accent, '#ffd166', '#8ac926', t.secondary], dots = [];
        for (let i = 0; i < 12; i++) dots.push(`<circle cx="${(r() * 260).toFixed(1)}" cy="${(r() * 260).toFixed(1)}" r="${(2 + r() * 3).toFixed(1)}" fill="${cols[i % cols.length]}" fill-opacity=".35"/>`);
        return svgTile(260, dots.join(''));
      }
      default: return 'none';
    }
  }
  function coverBg(t) {
    const [a, b = a, c] = t.cover.colors;
    switch (t.cover.style) {
      case 'gradient': return `linear-gradient(160deg, ${t.cover.colors.join(', ')})`;
      case 'diagonal': return `linear-gradient(135deg, ${a} 0 58%, ${b} 58% 100%)`;
      case 'split': return `linear-gradient(180deg, ${a} 0 64%, ${b} 64% 100%)`;
      case 'radial': return `radial-gradient(circle at 30% 20%, ${b === a ? mix(a, '#ffffff', 0.2) : a}, ${c || b} 75%)`;
      default: return a;
    }
  }
  function css(t, s, g) {
    const p = g.paper;
    const shadow = { flat: 'none', outline: 'none', shadow: `0 6px 18px ${alpha('#000000', t.dark ? 0.45 : 0.1)}`, glow: `0 0 0 1px ${alpha(t.accent, 0.5)}, 0 0 16px ${alpha(t.accent, 0.35)}`, sticker: `4px 4px 0 ${t.ink}` }[t.cardStyle];
    const border = { flat: '1px solid transparent', outline: `1.5px solid ${t.line}`, shadow: `1px solid ${alpha(t.line, 0.6)}`, glow: `1px solid ${alpha(t.accent, 0.4)}`, sticker: `2.5px solid ${t.ink}` }[t.cardStyle];
    const R = t.radius;
    return `
@page { size: ${p.w}px ${p.h}px; margin: 0; }
.cpdf { --paper:${t.paper}; --ink:${t.ink}; --muted:${t.muted}; --primary:${t.primary}; --accent:${t.accent}; --card:${t.card}; --cardInk:${t.cardInk};
  --line:${t.line}; --heading:${t.heading}; --sec:${t.secondary}; font-family:${FONTS[t.bodyFont]}; color:var(--ink); -webkit-print-color-adjust:exact; print-color-adjust:exact; }
.cpdf * { box-sizing:border-box; }
.cpdf .pg { width:${p.w}px; height:${p.h}px; position:relative; overflow:hidden; background:var(--paper); page-break-after:always; break-after:page; }
.cpdf .pg:last-child { page-break-after:auto; break-after:auto; }
.cpdf .pg::before { content:''; position:absolute; inset:0; background:${motifCss(t)}; pointer-events:none; }
.cpdf .in { position:absolute; left:${MARGIN}px; right:${MARGIN}px; top:${MARGIN}px; bottom:${MARGIN}px; }
.cpdf .hd { height:${HEAD}px; display:flex; align-items:center; gap:10px; border-bottom:2px solid var(--accent); padding-bottom:6px; margin-bottom:0; }
.cpdf .hd img { height:28px; max-width:110px; object-fit:contain; }
.cpdf .hd .t { font-family:${FONTS[t.headFont]}; font-size:15px; font-weight:700; color:var(--heading); text-transform:${t.headCase}; letter-spacing:${t.headCase === 'uppercase' ? '.08em' : '0'}; }
.cpdf .hd .g { margin-left:auto; font-size:11px; color:var(--muted); text-transform:uppercase; letter-spacing:.12em; }
.cpdf .body { position:absolute; left:0; right:0; top:${HEAD + 8}px; height:${g.H}px; }
.cpdf .ft { position:absolute; left:0; right:0; bottom:0; height:${FOOT - 10}px; display:flex; align-items:flex-end; font-size:10px; color:var(--muted); gap:8px; }
.cpdf .ft .n { margin-left:auto; font-weight:700; color:var(--ink); background:var(--sec); border-radius:20px; padding:2px 10px; }
.cpdf .band { height:${BAND - 14}px; margin-bottom:14px; border-radius:${R}px; background:var(--primary); color:${t.onPrimary}; position:relative; overflow:hidden; padding:18px 24px; display:flex; flex-direction:column; justify-content:center; }
.cpdf .band::after { content:''; position:absolute; right:-40px; top:-40px; width:200px; height:200px; border-radius:50%; background:${alpha(t.accent, 0.55)}; }
.cpdf .band::before { content:''; position:absolute; right:90px; bottom:-70px; width:140px; height:140px; border-radius:50%; background:${alpha(t.onPrimary, 0.12)}; }
.cpdf .band h2 { margin:0; font-family:${FONTS[t.headFont]}; font-size:38px; line-height:1; text-transform:${t.headCase}; position:relative; z-index:1; }
.cpdf .band .c { font-size:13px; opacity:.85; margin-top:6px; position:relative; z-index:1; }
.cpdf .band .strip { display:flex; gap:3px; margin-top:10px; position:relative; z-index:1; }
.cpdf .band .strip i { width:14px; height:14px; border-radius:50%; border:1px solid ${alpha(t.onPrimary, 0.35)}; }
.cpdf .cards { display:grid; grid-template-columns:repeat(${g.cols}, 1fr); gap:${g.gap}px; }
.cpdf .card { height:${g.cardH}px; background:var(--card); color:var(--cardInk); border-radius:${R}px; border:${border}; box-shadow:${shadow}; overflow:hidden; position:relative; display:flex; }
.cpdf .grid .card { flex-direction:column; padding:10px; }
.cpdf .ph { border-radius:${Math.max(0, R - 4)}px; background:#ffffff; display:flex; align-items:center; justify-content:center; overflow:hidden; position:relative; flex:none; }
.cpdf .ph img { width:100%; height:100%; object-fit:contain; }
.cpdf .grid .ph { height:100px; }
.cpdf .ph .sw { position:absolute; right:6px; bottom:6px; width:34px; height:34px; border-radius:50%; border:2.5px solid #ffffff; box-shadow:0 2px 6px rgba(0,0,0,.25); }
.cpdf .swbar { height:34px; border-radius:${Math.max(0, R - 4)}px; flex:none; border:1px solid ${alpha(t.cardInk, 0.12)}; }
.cpdf .nm { font-family:${FONTS[t.headFont]}; font-weight:700; font-size:15px; line-height:20px; height:20px; margin-top:8px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; flex:none; }
.cpdf .sub { font-size:11px; line-height:15px; height:15px; color:${readable(t.muted, t.card, 3.5)}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; margin-top:2px; flex:none; }
.cpdf .no { position:absolute; left:10px; top:10px; z-index:2; font:700 9.5px ${FONTS.Consolas}; letter-spacing:.04em; background:var(--accent); color:${t.onAccent}; padding:2px 6px; border-radius:${Math.min(R, 8)}px; }
.cpdf .fl { display:grid; grid-template-columns:1fr 1fr; grid-auto-rows:24px; gap:0 10px; margin-top:6px; }
.cpdf .fl div { min-width:0; }
.cpdf .fl b { display:block; line-height:10px; font-size:8px; text-transform:uppercase; letter-spacing:.09em; color:${readable(t.accent, t.card, 3)}; font-weight:700; }
.cpdf .fl span { display:block; line-height:14px; font-size:11.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.cpdf .fl .w { grid-column:1 / -1; }
.cpdf .showcase .card { padding:12px; gap:14px; }
.cpdf .showcase .ph { width:150px; height:${Math.max(120, g.cardH - 24)}px; }
.cpdf .showcase .tx { flex:1; min-width:0; display:flex; flex-direction:column; }
.cpdf .showcase .nm { font-size:18px; line-height:22px; height:22px; margin-top:${s.looks.catno ? 20 : 0}px; }
.cpdf .showcase .no { left:auto; right:12px; }
.cpdf .showcase .fl { grid-template-columns:1fr; grid-auto-rows:19px; gap:0; }
.cpdf .showcase .fl div { display:flex; gap:8px; align-items:center; border-bottom:1px dashed ${alpha(t.cardInk, 0.12)}; }
.cpdf .showcase .fl b { width:76px; flex:none; }
.cpdf .showcase .swbig { width:150px; height:100%; border-radius:${Math.max(0, R - 4)}px; flex:none; }
.cpdf .lst { width:100%; border-collapse:collapse; font-size:11px; }
.cpdf .lst th { text-align:left; font-size:8.5px; text-transform:uppercase; letter-spacing:.1em; color:${t.onPrimary}; background:var(--primary); padding:0 8px; height:${g.listHead}px; }
.cpdf .lst th:first-child { border-radius:${Math.min(R, 8)}px 0 0 ${Math.min(R, 8)}px; } .cpdf .lst th:last-child { border-radius:0 ${Math.min(R, 8)}px ${Math.min(R, 8)}px 0; }
.cpdf .lst td { height:${g.cardH}px; padding:0 8px; border-bottom:1px solid var(--line); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:160px; }
.cpdf .lst tr:nth-child(even) td { background:${alpha(t.dark ? '#ffffff' : t.primary, 0.035)}; }
.cpdf .lst .thumb { width:36px; height:36px; border-radius:6px; background:#fff; object-fit:contain; display:block; }
.cpdf .lst .dot { width:22px; height:22px; border-radius:50%; display:inline-block; vertical-align:middle; border:1px solid ${alpha(t.ink, 0.2)}; }
.cpdf .lst .nm2 { font-weight:700; font-size:12px; } .cpdf .lst .s2 { color:var(--muted); font-size:10px; }
.cpdf .lst .cn { font:700 9.5px ${FONTS.Consolas}; color:${readable(t.accent, t.paper, 3)}; }
/* cover */
.cpdf .cover { background:${coverBg(t)}; color:${t.cover.ink}; }
.cpdf .cover::before { opacity:.7; }
.cpdf .cover .in { display:flex; flex-direction:column; }
.cpdf .cover .logo { max-width:300px; max-height:130px; object-fit:contain; align-self:flex-start; ${t.cover.style === 'split' ? '' : ''} }
.cpdf .cover .logo.pad { background:#ffffff; padding:12px 16px; border-radius:${Math.min(R + 4, 18)}px; box-shadow:0 6px 20px rgba(0,0,0,.18); }
.cpdf .cover h1 { font-family:${FONTS[t.headFont]}; font-size:66px; line-height:.98; margin:46px 0 10px; text-transform:${t.headCase}; letter-spacing:${t.headCase === 'uppercase' ? '.02em' : '-.01em'}; max-width:640px; }
.cpdf .cover .st { font-size:20px; opacity:.9; max-width:600px; }
.cpdf .cover .dt { font-size:12px; letter-spacing:.18em; text-transform:uppercase; opacity:.8; margin-top:16px; }
.cpdf .cover .kp { display:flex; gap:12px; margin-top:auto; margin-bottom:22px; position:relative; z-index:1; }
.cpdf .cover .kp div { flex:1; background:${alpha(t.cover.ink === '#111111' || lum(t.cover.ink) < 0.3 ? '#ffffff' : '#000000', 0.18)}; border:1px solid ${alpha(t.cover.ink, 0.25)}; border-radius:${Math.min(R + 2, 16)}px; padding:12px 14px; backdrop-filter:blur(2px); }
.cpdf .cover .kp b { display:block; font-family:${FONTS[t.headFont]}; font-size:30px; line-height:1; }
.cpdf .cover .kp span { font-size:10.5px; text-transform:uppercase; letter-spacing:.12em; opacity:.85; }
.cpdf .mosaic { display:flex; flex-wrap:wrap; gap:5px; margin:26px 0 22px; max-height:300px; overflow:hidden; position:relative; z-index:1; }
.cpdf a { color:inherit; text-decoration:none; }
.cpdf .mosaic a { display:block; line-height:0; }
.cpdf .cover .hint { font-size:11.5px; letter-spacing:.06em; opacity:.8; margin:-12px 0 0; position:relative; z-index:1; }
.cpdf .mosaic i { display:block; width:30px; height:30px; border-radius:50%; box-shadow:0 2px 5px rgba(0,0,0,.25), inset 0 0 0 1.5px ${alpha('#ffffff', 0.55)}; }
/* contents */
.cpdf .toc h2, .cpdf .ix h2 { font-family:${FONTS[t.headFont]}; font-size:40px; margin:6px 0 18px; color:var(--heading); text-transform:${t.headCase}; }
.cpdf .toc .row { display:flex; align-items:center; gap:14px; padding:11px 0; border-bottom:1px solid var(--line); }
.cpdf .toc .row .k { width:46px; height:46px; border-radius:${Math.min(R + 4, 23)}px; background:var(--primary); color:${t.onPrimary}; display:flex; align-items:center; justify-content:center; font:700 13px ${FONTS[t.headFont]}; flex:none; }
.cpdf .toc .row .nmx { font-family:${FONTS[t.headFont]}; font-size:20px; font-weight:700; }
.cpdf .toc .row .cnt { font-size:11px; color:var(--muted); }
.cpdf .toc .row .strip { display:flex; gap:2px; margin-top:4px; flex-wrap:wrap; max-height:12px; overflow:hidden; }
.cpdf .toc .row .strip i { width:12px; height:12px; border-radius:3px; }
.cpdf .toc .row .pg2 { margin-left:auto; font:700 22px ${FONTS[t.headFont]}; color:var(--accent); }
.cpdf .ix h2 small { font-family:${FONTS[t.bodyFont]}; font-size:12px; font-weight:400; letter-spacing:0; text-transform:none; color:var(--muted); margin-left:10px; }
.cpdf .toc .note { margin-top:16px; font-size:11px; color:var(--muted); }
/* color index */
.cpdf .ix .cells { display:grid; grid-template-columns:repeat(5, 1fr); gap:6px 12px; }
.cpdf .ix .cell { display:flex; gap:7px; align-items:center; min-width:0; height:${Math.floor((g.H - 80) / 13) - 6}px; }
.cpdf .ix .cell i { width:30px; height:30px; border-radius:50%; flex:none; border:1px solid ${alpha(t.ink, 0.18)}; }
.cpdf .ix .cell div { min-width:0; font-size:9.5px; line-height:1.2; }
.cpdf .ix .cell b { display:block; font-size:10.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.cpdf .ix .cell span { color:var(--muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; display:block; }
`;
  }

  function swatchCss(it, swatches) {
    let v = String(it.sw || `background:${Array.isArray(it.hex) ? `linear-gradient(135deg,${it.hex.join(',')})` : it.hex || '#cccccc'}`);
    const sw = swatches && swatches[it.id];
    v = v.replace(/url\('SWATCH'\)/g, sw ? `url('${cssUrl(sw)}')` : 'none');
    return v.replace(/"/g, "'");
  }
  function photoUrl(it, photos, imagesBase) {
    if (!it.img) return '';
    if (it.img === 'c') return (photos && photos[it.id]) || '';
    if (it.img.startsWith('f:')) return imagesBase + encodeURIComponent(it.img.slice(2));
    return '';
  }
  const subLine = (it, s) => [s.looks.brand && it.brand, s.looks.line && it.line && it.line !== it.type ? it.line : ''].filter(Boolean).join(' · ');
  const fieldList = (it, s) => FIELDS.filter(([k]) => s.fields[k]).map(([k, l, fn]) => [k, l, fn(it, s)]);

  function cardHtml(it, s, ctx) {
    const sw = swatchCss(it, ctx.swatches), img = s.looks.photo ? photoUrl(it, ctx.photos, ctx.imagesBase) : '';
    const fl = fieldList(it, s).map(([k, l, v]) => `<div class="${k === 'notes' || k === 'hex' && s.layout === 'grid' && v.length > 16 ? 'w' : ''}"><b>${esc(l)}</b><span>${esc(v || '–')}</span></div>`).join('');
    const no = s.looks.catno ? `<span class="no">${esc(it.no)}</span>` : '';
    const sub = subLine(it, s);
    if (s.layout === 'showcase') {
      const vis = s.looks.photo ? `<div class="ph">${img ? `<img src="${esc(img)}" alt="">` : `<div class="swbig" style="${sw}"></div>`}${s.looks.swatch && img ? `<i class="sw" style="${sw}"></i>` : ''}</div>`
        : s.looks.swatch ? `<div class="swbig" style="${sw}"></div>` : '';
      return `<div class="card" id="${fid(it)}">${no}${vis}<div class="tx"><div class="nm">${esc(it.color || it.line || 'Filament')}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}<div class="fl">${fl}</div></div></div>`;
    }
    const vis = s.looks.photo ? `<div class="ph">${img ? `<img src="${esc(img)}" alt="">` : `<div class="swbar" style="${sw};width:100%;height:100%"></div>`}${s.looks.swatch && img ? `<i class="sw" style="${sw}"></i>` : ''}</div>`
      : s.looks.swatch ? `<div class="swbar" style="${sw}"></div>` : '';
    return `<div class="card" id="${fid(it)}">${no}${vis}<div class="nm">${esc(it.color || it.line || 'Filament')}</div>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}${fl ? `<div class="fl">${fl}</div>` : ''}</div>`;
  }
  function listHtml(items, s, ctx) {
    const fs = FIELDS.filter(([k]) => s.fields[k] && k !== 'notes');
    const head = `<tr>${s.looks.catno ? '<th>No.</th>' : ''}${s.looks.photo || s.looks.swatch ? '<th></th>' : ''}<th>Color</th>${fs.map(([, l]) => `<th>${esc(l)}</th>`).join('')}</tr>`;
    const rows = items.map(it => {
      const img = s.looks.photo ? photoUrl(it, ctx.photos, ctx.imagesBase) : '', sw = swatchCss(it, ctx.swatches);
      const vis = s.looks.photo && img ? `<td style="width:52px"><img class="thumb" src="${esc(img)}" alt=""></td>` : s.looks.photo || s.looks.swatch ? `<td style="width:40px"><i class="dot" style="${sw}"></i></td>` : '';
      return `<tr id="${fid(it)}">${s.looks.catno ? `<td class="cn">${esc(it.no)}</td>` : ''}${vis}<td><div class="nm2">${s.looks.swatch && img ? `<i class="dot" style="${sw};width:12px;height:12px;margin-right:5px"></i>` : ''}${esc(it.color || it.line)}</div><div class="s2">${esc(subLine(it, s))}</div></td>${fs.map(([, , fn]) => `<td>${esc(fn(it, s) || '–')}</td>`).join('')}</tr>`;
    }).join('');
    return `<table class="lst"><thead>${head}</thead><tbody>${rows}</tbody></table>`;
  }
  const dotCss = (it, ctx) => swatchCss(it, ctx.swatches);
  // in-PDF links: each filament's card (or list row) and each section's first page are link targets
  const fid = (it) => `f${it.seq}`;
  const tip = (it) => esc([it.color || it.line, it.brand, it.type].filter(Boolean).join(' · '));
  function header(s, ctx, right) {
    return `<div class="hd">${s.logo ? `<img src="${esc(s.logo)}" alt="">` : ''}<span class="t">${esc(s.title)}</span><span class="g">${esc(right || '')}</span></div>`;
  }
  function footer(s, ctx, n, total) {
    return `<div class="ft"><span>${esc(s.subtitle || s.title)}</span><span>·</span><span>${esc(ctx.dateText)}</span><span class="n">${n} / ${total}</span></div>`;
  }

  // The whole catalog as { css, html } (html: the pages, inside <div class="cpdf">)
  // ctx: { photos, swatches, imagesBase, now (ms) }
  function build(items, settings, ctx = {}) {
    const s = cleanSettings(settings), t = themeOf(s), P = paginate(items, s), g = P.geometry;
    const c = { photos: ctx.photos || {}, swatches: ctx.swatches || {}, imagesBase: ctx.imagesBase || 'app://filament/images/',
      dateText: new Date(ctx.now || Date.now()).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) };
    const total = P.pages.length;
    const all = P.groups.flatMap(gr => gr.items);
    const out = P.pages.map((p, i) => {
      const n = i + 1;
      if (p.kind === 'cover') {
        // at most 160 dots, taken evenly from the whole rainbow
        const rainbow = LB && all.length ? LB.groupByType(all.map(it => ({ ...it, type: 'x' })))[0].items : all;   // one rainbow, whatever the type
        const step = Math.max(1, rainbow.length / 160), dots = rainbow.length > 160 ? Array.from({ length: 160 }, (_, k) => rainbow[Math.floor(k * step)]) : rainbow;
        const mosaic = dots.map(it => `<a href="#${fid(it)}" title="${tip(it)}"><i style="${dotCss(it, c)}"></i></a>`).join('');
        const logoPad = s.logo && t.cover.style !== 'solid' ? ' pad' : '';
        return `<section class="pg cover"><div class="in">${s.logo ? `<img class="logo${logoPad}" src="${esc(s.logo)}" alt="">` : ''}
          <h1>${esc(s.title)}</h1>${s.subtitle ? `<div class="st">${esc(s.subtitle)}</div>` : ''}<div class="dt">Updated ${esc(c.dateText)}</div>
          ${all.length ? `<div class="mosaic">${mosaic}</div><div class="hint">👆 Click a color to jump to it</div>` : ''}
          <div class="kp"><div><b>${P.count}</b><span>Filaments</span></div><div><b>${P.spools}</b><span>Spools on hand</span></div><div><b>${P.grams >= 1000 ? (P.grams / 1000).toFixed(1) : Math.round(P.grams)}</b><span>${P.grams >= 1000 ? 'kg of filament' : 'g of filament'}</span></div><div><b>${P.brands}</b><span>Brands</span></div></div>
        </div></section>`;
      }
      if (p.kind === 'contents') {
        const rows = P.toc.map((e, k) => {
          const grp = P.groups[k];
          return `<a class="row" href="#g${k}"><span class="k">${esc(String(e.name).slice(0, 4))}</span><div><div class="nmx">${esc(e.name)}</div><div class="cnt">${e.count} filament${e.count === 1 ? '' : 's'}</div><div class="strip">${grp.items.slice(0, 40).map(it => `<i style="${dotCss(it, c)}"></i>`).join('')}</div></div><span class="pg2">${e.page}</span></a>`;
        }).join('');
        return `<section class="pg toc"><div class="in">${header(s, c, 'Contents')}<div class="body"><h2>Contents</h2>${rows || '<p>No filament to show.</p>'}
          ${rows ? `<div class="note">Click a section to jump to it.${s.pages.index && all.length ? ' Every color, with its page, is in the color index at the back; click a color there to go to it.' : ''}</div>` : ''}</div>${footer(s, c, n, total)}</div></section>`;
      }
      if (p.kind === 'index') {
        const cells = p.items.map(it => `<a class="cell" href="#${fid(it)}"><i style="${dotCss(it, c)}"></i><div><b>${esc(it.color || it.line)}</b><span>${esc([it.brand, it.type].filter(Boolean).join(' '))}</span><span>${s.looks.catno ? `${esc(it.no)} · ` : ''}p. ${it.page}</span></div></a>`).join('');
        return `<section class="pg ix"><div class="in">${header(s, c, 'Color index')}<div class="body">${p.first ? '<h2>Color index <small>Click a color to jump to its page</small></h2>' : ''}<div class="cells">${cells}</div></div>${footer(s, c, n, total)}</div></section>`;
      }
      const grp = P.groups[p.group];
      const band = p.first ? `<div class="band"><h2>${esc(grp.name)}</h2><div class="c">${grp.items.length} filament${grp.items.length === 1 ? '' : 's'} · ${grp.items.reduce((a, it) => a + (it.qty || 0), 0)} spools on hand</div><div class="strip">${grp.items.slice(0, 30).map(it => `<i style="${dotCss(it, c)}"></i>`).join('')}</div></div>` : '';
      const body = s.layout === 'list' ? listHtml(p.items, s, c) : `<div class="cards">${p.items.map(it => cardHtml(it, s, c)).join('')}</div>`;
      return `<section class="pg"${p.first ? ` id="g${p.group}"` : ''}><div class="in">${header(s, c, p.first ? grp.name : `${grp.name} · continued`)}<div class="body ${s.layout}">${band}${body}</div>${footer(s, c, n, total)}</div></section>`;
    });
    return { css: css(t, s, g), html: `<div class="cpdf">${out.join('')}</div>`, pages: total, count: P.count, theme: t, paper: g.paper };
  }

  // ---------------------------------------------------------------- a theme from a logo
  // The answer Claude gives when asked to design a theme from a logo (structured output)
  const LOGO_SCHEMA = { type: 'object', additionalProperties: false,
    required: ['name', 'paper', 'ink', 'muted', 'primary', 'secondary', 'accent', 'card', 'cardInk', 'line', 'headFont', 'bodyFont', 'headCase', 'radius', 'motif', 'cardStyle', 'coverStyle', 'coverColors', 'coverInk', 'why'],
    properties: {
      name: { type: 'string', description: 'A short name for the theme, 1-3 words' },
      paper: { type: 'string', description: 'page background #rrggbb' }, ink: { type: 'string', description: 'body text #rrggbb' },
      muted: { type: 'string', description: 'secondary text #rrggbb' }, primary: { type: 'string', description: 'main brand color, used for bands and headings #rrggbb' },
      secondary: { type: 'string', description: 'a soft tint for chips and backgrounds #rrggbb' }, accent: { type: 'string', description: 'highlight color #rrggbb' },
      card: { type: 'string', description: 'filament card background #rrggbb' }, cardInk: { type: 'string', description: 'card text #rrggbb' },
      line: { type: 'string', description: 'hairlines and borders #rrggbb' },
      headFont: { type: 'string', enum: FONT_NAMES }, bodyFont: { type: 'string', enum: FONT_NAMES },
      headCase: { type: 'string', enum: ['none', 'uppercase'] }, radius: { type: 'integer', description: 'corner radius in px, 0-24' },
      motif: { type: 'string', enum: MOTIFS }, cardStyle: { type: 'string', enum: CARD_STYLES },
      coverStyle: { type: 'string', enum: COVER_STYLES }, coverColors: { type: 'array', items: { type: 'string' }, description: '1-3 #rrggbb colors for the cover background' },
      coverInk: { type: 'string', description: 'cover text #rrggbb' },
      why: { type: 'string', description: 'one sentence on how the theme follows the logo' },
    } };
  const LOGO_SYSTEM = `You are a brand designer. From a company or maker logo, design the visual theme of a printed product catalog (a 3D-printing filament library: a cover, contents, and pages of product cards with photos and color swatches).
Match the logo: take the main color(s) from it, keep its mood (playful, technical, elegant, rugged…), and pick fonts and shapes that suit it (rounded logo → larger radius; sharp, technical logo → small radius, uppercase headings).
Keep it professional and readable: body text must contrast strongly with the page (dark text on light pages, or light text on a dark page if the logo is clearly dark and bold), product cards are calm so the filament colors stand out, and the logo color leads on the cover, bands and accents. All colors as #rrggbb.`;
  function logoTheme(ans) {
    const a = ans || {};
    return normalizeTheme({ id: 'logo', kind: 'logo', name: String(a.name || 'My brand').slice(0, 30), blurb: String(a.why || '').slice(0, 200),
      paper: a.paper, ink: a.ink, muted: a.muted, primary: a.primary, secondary: a.secondary, accent: a.accent, card: a.card, cardInk: a.cardInk, line: a.line,
      headFont: a.headFont, bodyFont: a.bodyFont, headCase: a.headCase, radius: a.radius, motif: a.motif, cardStyle: a.cardStyle,
      cover: { style: a.coverStyle, colors: a.coverColors, ink: a.coverInk } });
  }
  // No Anthropic key: a theme from the logo's own colors (palette: the logo's main colors, most used first)
  function paletteTheme(palette) {
    const cols = (palette || []).filter(c => HEX.test(c));
    const vivid = cols.filter(c => { const [r, g, b] = rgbOf(c); return Math.max(r, g, b) - Math.min(r, g, b) > 40; });
    const primary = vivid[0] || cols.find(c => lum(c) < 0.5) || '#1d232b';
    const accent = vivid.find(c => contrast(c, primary) > 1.6) || mix(primary, '#ffffff', 0.35);
    const dark = lum(primary) < 0.25;
    return normalizeTheme({ id: 'logo', kind: 'logo', name: 'My brand', blurb: 'Colors taken from your logo',
      paper: '#ffffff', ink: '#1d232b', muted: '#6b7480', primary, secondary: mix(primary, '#ffffff', 0.88), accent,
      card: mix(primary, '#ffffff', 0.95), cardInk: '#1d232b', line: mix(primary, '#ffffff', 0.78),
      headFont: 'Bahnschrift', bodyFont: 'Segoe UI', headCase: 'none', radius: 12, motif: 'dots', cardStyle: 'shadow',
      cover: { style: 'gradient', colors: [primary, dark ? mix(primary, '#000000', 0.35) : mix(primary, '#000000', 0.2)] } });
  }

  const api = { THEMES, themeById, normalizeTheme, FIELDS, LOOKS, LAYOUTS, GROUPS, INCLUDE, FONTS, FONT_NAMES, MOTIFS, CARD_STYLES, COVER_STYLES,
    defaults, cleanSettings, themeOf, select, groups, geometry, paginate, build, contrast, readable, LOGO_SCHEMA, LOGO_SYSTEM, logoTheme, paletteTheme, PAPER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CatalogPDF = api;
})(typeof window !== 'undefined' ? window : globalThis);
