// Spool labels: the label formats (Avery sheets, round labels and label-printer rolls), the rainbow order of colors,
// one set of sheets per filament type, and the HTML for each label. Sizes are in inches, measured from the Avery
// templates (gLabels' Avery US file for the 51xx/5294 sheets, Avery's 0.625 in margins for the 2 in print-to-the-edge
// sheets). Used by inventory.js (the Print labels window) and test/labels.test.js.
(function (root) {
  // kind: how the label is laid out. rows/cols, label w/h, x0/y0 = top-left of the first label, dx/dy = pitch.
  // qr: QR code size (0 = none); f: font sizes in pt (name, rest); show: the lines after the color name.
  const FORMATS = [
    { id:'5160', name:'Avery 5160 / 8160', size:'1 × 2⅝ in', kind:'strip', w:2.625, h:1, cols:3, rows:10, x0:0.15625, y0:0.5, dx:2.78125, dy:1, qr:0.78, f:[9.5, 7], show:['brand','typefin','temps','id'] },
    { id:'5161', name:'Avery 5161 / 8161', size:'1 × 4 in', kind:'strip', w:4, h:1, cols:2, rows:10, x0:0.15625, y0:0.5, dx:4.1875, dy:1, qr:0.8, f:[11, 7.5], show:['brand','typefin','temps','id'] },
    { id:'5162', name:'Avery 5162 / 8162', size:'1⅓ × 4 in', kind:'wide', w:4, h:4 / 3, cols:2, rows:7, x0:0.15625, y0:0.8333, dx:4.1875, dy:4 / 3, qr:1.05, sw:0.85, f:[12, 8], show:['brand','typefin','noz','bed','id'] },
    { id:'5163', name:'Avery 5163 / 8163', size:'2 × 4 in', kind:'wide', w:4, h:2, cols:2, rows:5, x0:0.1625, y0:0.5, dx:4.1875, dy:2, qr:1.3, sw:0.45, swh:1.7, f:[15, 9.5], show:['brand','typefin','noz','bed','dry','id'] },
    { id:'5164', name:'Avery 5164 / 8164', size:'3⅓ × 4 in', kind:'card', w:4, h:10 / 3, cols:2, rows:3, x0:0.15625, y0:0.5, dx:4.1875, dy:10 / 3, qr:1.45, band:0.75, f:[20, 11], show:['brand','typefin','noz','bed','dry','id'] },
    { id:'5167', name:'Avery 5167 / 8167', size:'½ × 1¾ in', kind:'tiny', w:1.75, h:0.5, cols:4, rows:20, x0:0.28125, y0:0.5, dx:2.0625, dy:0.5, qr:0, f:[8, 6.3], show:['typeid'] },
    { id:'22805', name:'Avery 22805 square', size:'1½ × 1½ in', kind:'square', w:1.5, h:1.5, cols:4, rows:6, x0:0.625, y0:0.625, dx:1.9167, dy:1.65, qr:0.5, band:0.17, f:[10, 7], show:['brand','typefin','temps'] },
    { id:'22806', name:'Avery 22806 square', size:'2 × 2 in', kind:'square', w:2, h:2, cols:3, rows:4, x0:0.625, y0:0.625, dx:2.625, dy:2.5833, qr:0.7, band:0.2, f:[13, 8.5], show:['brand','typefin','noz','bed'] },
    { id:'22807', name:'Avery 22807 round', size:'2 in round', kind:'round', w:2, h:2, cols:3, rows:4, x0:0.625, y0:0.625, dx:2.625, dy:2.5833, qr:0.55, ring:0.1, f:[11, 7.5], show:['brand','typefin','temps'] },
    { id:'5294', name:'Avery 5294 round', size:'2½ in round', kind:'round', w:2.5, h:2.5, cols:3, rows:4, x0:0.21, y0:0.425, dx:2.75, dy:2.515, qr:0.62, ring:0.12, f:[12.5, 8], show:['brand','typefin','noz','bed'] },
    { id:'roll-30334', name:'Label printer roll', size:'2¼ × 1¼ in (e.g. DYMO 30334)', roll:true, kind:'strip', w:2.25, h:1.25, qr:0.8, f:[11, 7.5], show:['brand','typefin','temps','id'] },
    { id:'roll-30336', name:'Label printer roll', size:'1 × 2⅛ in (e.g. DYMO 30336)', roll:true, kind:'strip', w:2.125, h:1, qr:0.72, f:[9.5, 6.8], show:['brand','typefin','temps','id'] },
    { id:'roll-30252', name:'Label printer roll', size:'1⅛ × 3½ in (e.g. DYMO 30252)', roll:true, kind:'strip', w:3.5, h:1.125, qr:0.85, f:[11, 7.5], show:['brand','typefin','temps','id'] },
  ];
  const OLD = { sheet:'5160', roll:'roll-30334' };   // the two formats before 2.64
  const format = (id) => FORMATS.find(f => f.id === (OLD[id] || id)) || FORMATS[0];
  const perPage = (fmt) => fmt.roll ? 1 : fmt.cols * fmt.rows;

  // ---- rainbow order -------------------------------------------------------------------------------------------
  function hsl(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return null;
    const n = parseInt(m[1], 16), r = (n >> 16 & 255) / 255, g = (n >> 8 & 255) / 255, b = (n & 255) / 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    let h = 0;
    if (d) { h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; }
    return { h, s, l, d };
  }
  // A sort key: neutrals first (clear, white, natural/beige, greys light to dark, black), then the rainbow red →
  // orange → yellow → green → teal → blue → purple → pink, then wood, skin and tan tones and browns. A multicolor spool
  // sorts by its most colorful color (black / red goes with the reds).
  function colorKey(f) {
    const all = (Array.isArray(f.hex) ? f.hex : [f.hex]).map(hsl).filter(Boolean);
    const c = all.sort((a, b) => b.d - a.d)[0];
    const fams = f.fams || [];
    if (!c) return [0, 9, 0];
    const { h, s, l, d } = c;
    if (fams.includes('Clear') && (s < 0.2 || d < 0.1)) return [0, 0, -l];
    if (s < 0.1 || d < 0.06) return [0, l > 0.85 ? 1 : l < 0.18 ? 4 : 3, -l];          // white · grey · black
    if (h >= 20 && h < 60 && l > 0.72 && s < 0.6) return [0, 2, -l];                     // natural, cream, beige
    if (h >= 8 && h < 50 && (l < 0.36 || (s < 0.55 && l < 0.6) || (d < 0.33 && l > 0.3))) return [2, 0, -l];   // wood, skin, tan, brown
    let hue = h >= 345 ? h - 360 : h;                                                   // deep reds lead
    if ((h >= 345 || h < 12) && l > 0.72) hue = 345;                                    // light reds are pinks
    return [1, hue, -l];
  }
  const cmpKey = (a, b) => { for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i]; return 0; };

  // ---- types ---------------------------------------------------------------------------------------------------
  const TYPE_ORDER = ['PLA','PETG','PCTG','TPU','ABS','ASA','PLA-CF','PETG-CF','Nylon','Other'];
  const typeRank = (t) => { const i = TYPE_ORDER.indexOf(t); return i < 0 ? TYPE_ORDER.length - 1 : i; };

  // items: [{ type, f (the filament: hex, fams), brand, name, id, ... }] → [{ type, items }] in type order, each in
  // rainbow order (same color together, then brand, color name and spool number).
  function groupByType(items) {
    const by = new Map();
    for (const it of items) { const t = it.type || 'Other'; if (!by.has(t)) by.set(t, []); by.get(t).push(it); }
    return [...by.entries()]
      .sort((a, b) => typeRank(a[0]) - typeRank(b[0]) || a[0].localeCompare(b[0]))
      .map(([type, list]) => ({ type, items: list.map(it => ({ it, k: colorKey(it.f || it) }))
        .sort((a, b) => cmpKey(a.k, b.k) || String(a.it.brand || '').localeCompare(b.it.brand || '') || String(a.it.name || '').localeCompare(b.it.name || '') || String(a.it.id).localeCompare(String(b.it.id)))
        .map(x => x.it) }));
  }

  // The printed pages: each type starts on a new sheet; `startAt` (1-based) skips the used labels of a partly used
  // first sheet. Returns [{ type, sheet, sheets, cells: [item | null] }]. On a roll every label is its own page.
  function paginate(fmt, groups, startAt = 1) {
    const per = perPage(fmt), pages = [];
    let skip = fmt.roll ? 0 : Math.max(0, Math.min(per - 1, (startAt | 0) - 1));
    for (const g of groups) {
      const cells = [...Array(skip).fill(null), ...g.items];
      skip = 0;
      const n = Math.ceil(cells.length / per);
      for (let i = 0; i < n; i++) pages.push({ type: g.type, sheet: i + 1, sheets: n, cells: cells.slice(i * per, (i + 1) * per) });
    }
    return pages;
  }

  // ---- HTML ----------------------------------------------------------------------------------------------------
  const escH = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  // it: { name, brand, type, finish, weight, noz, bed, dry, id, bg (CSS background of the swatch), qr (image URL) }
  function lines(fmt, it) {
    const tf = [it.type, it.finish && it.finish !== 'Standard' ? it.finish : '', it.weight].filter(Boolean).join(' · ');
    const L = {
      brand: it.brand,
      typefin: tf,
      temps: [it.noz ? `${it.noz} °C` : '', it.bed ? `bed ${it.bed} °C` : ''].filter(Boolean).join(' · '),
      noz: it.noz ? `Nozzle ${it.noz} °C` : '',
      bed: it.bed ? `Bed ${it.bed} °C` : '',
      dry: it.dry ? `Dry ${it.dry}` : '',
      id: `#${it.id}`,
      typeid: [it.type, `#${it.id}`].filter(Boolean).join(' · '),
    };
    return fmt.show.map(k => L[k] ? `<span class="lb-fit${k === 'id' || k === 'typeid' ? ' lb-id' : ''}">${escH(L[k])}</span>` : '').join('');
  }
  function labelHtml(fmt, it) {
    const [fn, fr] = fmt.f;
    const name = `<b class="lb-fit lb-name" style="font-size:${fn}pt">${escH(it.name)}</b>`;
    const text = `<div class="lb-t" style="font-size:${fr}pt">${name}${lines(fmt, it)}</div>`;
    const qr = fmt.qr && it.qr ? `<img class="lb-qr" alt="" src="${it.qr}" style="width:${fmt.qr}in;height:${fmt.qr}in">` : '';
    const bg = escH(it.bg || 'background:#ccc');
    const box = `width:${fmt.w}in;height:${fmt.h}in`;
    switch (fmt.kind) {
      case 'wide':
        return `<div class="lb lb-wide" style="${box}"><span class="lb-sw" style="${bg};width:${fmt.sw}in;height:${fmt.swh || fmt.sw}in"></span>${text}${qr}</div>`;
      case 'card':
        return `<div class="lb lb-card" style="${box}"><span class="lb-band" style="${bg};height:${fmt.band}in"></span><div class="lb-row">${text}${qr}</div></div>`;
      case 'square':
        return `<div class="lb lb-square" style="${box}"><span class="lb-band" style="${bg};height:${fmt.band}in"></span>${text}<div class="lb-foot" style="font-size:${fr}pt"><span class="lb-id">#${escH(it.id)}</span>${qr}</div></div>`;
      case 'round':
        return `<div class="lb lb-round" style="${box}"><span class="lb-ring" style="${bg};padding:${fmt.ring}in"><span></span></span><div class="lb-rin">${text}${qr}<span class="lb-id" style="font-size:${fr}pt">#${escH(it.id)}</span></div></div>`;
      case 'tiny':
        return `<div class="lb lb-strip lb-tiny" style="${box}"><span class="lb-stripe" style="${bg}"></span>${text}</div>`;
      default:
        return `<div class="lb lb-strip" style="${box}"><span class="lb-stripe" style="${bg}"></span>${text}${qr}</div>`;
    }
  }
  // One printed page. nudge = { x, y } in mm (positive = right / down); outline draws the label edges (for a test
  // print on plain paper).
  function pageHtml(fmt, page, { nudge = {}, outline = false } = {}) {
    const nx = (+nudge.x || 0) / 25.4, ny = (+nudge.y || 0) / 25.4;
    if (fmt.roll) {
      const it = page.cells[0];
      return `<div class="lb-page lb-rollpage${outline ? ' lb-outline' : ''}" style="width:${fmt.w}in;height:${fmt.h}in">${it ? `<div class="lb-cell" style="left:${nx}in;top:${ny}in">${labelHtml(fmt, it)}</div>` : ''}</div>`;
    }
    const cells = page.cells.map((it, i) => {
      const c = i % fmt.cols, r = Math.floor(i / fmt.cols);
      const pos = `left:${(fmt.x0 + c * fmt.dx + nx).toFixed(4)}in;top:${(fmt.y0 + r * fmt.dy + ny).toFixed(4)}in;width:${fmt.w}in;height:${fmt.h}in`;
      return `<div class="lb-cell${it ? '' : ' lb-empty'}${fmt.kind === 'round' ? ' lb-c-round' : ''}" style="${pos}">${it ? labelHtml(fmt, it) : ''}</div>`;
    }).join('');
    const head = `<div class="lb-head" style="top:${Math.max(0.12, fmt.y0 / 2 - 0.07).toFixed(3)}in">${escH(page.type)} · sheet ${page.sheet} of ${page.sheets}</div>`;
    return `<div class="lb-page${outline ? ' lb-outline' : ''}" style="width:8.5in;height:11in">${head}${cells}</div>`;
  }
  const pageCss = (fmt) => fmt.roll ? `@page{size:${fmt.w}in ${fmt.h}in;margin:0}` : '@page{size:8.5in 11in;margin:0}';

  // Shrinks text that doesn't fit its label (down to `minPt`), then lets it end in "…". The color name is sized on its
  // own; the other lines of a label shrink together so the label keeps one text size.
  function fitText(rootEl, minPt = 5.5) {
    const minPx = minPt * 96 / 72;
    const shrink = (el) => {
      let px = parseFloat(getComputedStyle(el).fontSize);
      while (el.scrollWidth > el.clientWidth + 0.5 && px > minPx) { px = Math.max(minPx, px - 0.25); el.style.fontSize = px + 'px'; }
      return px;
    };
    for (const t of rootEl.querySelectorAll('.lb-t')) {
      const name = t.querySelector('.lb-name'); if (name) shrink(name);
      const rest = [...t.querySelectorAll('.lb-fit:not(.lb-name)')];
      if (!rest.length) continue;
      const px = Math.min(...rest.map(shrink));
      for (const el of rest) el.style.fontSize = px + 'px';
    }
  }

  const api = { FORMATS, format, perPage, colorKey, groupByType, paginate, labelHtml, pageHtml, pageCss, fitText, TYPE_ORDER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SpoolLabels = api;
})(typeof window !== 'undefined' ? window : globalThis);
