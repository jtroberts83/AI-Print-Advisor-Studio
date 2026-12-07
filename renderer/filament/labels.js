// Spool labels: the label formats (Avery sheets, round labels and label-printer rolls), the rainbow order of colors,
// one set of sheets per filament type, and the HTML for each label. Sizes are in inches, measured from the Avery
// templates (gLabels' Avery US file for the 51xx/5294 sheets, Avery's 0.625 in margins for the 2 in print-to-the-edge
// sheets). Used by inventory.js (the Print labels window) and test/labels.test.js.
(function (root) {
  // rows/cols, label w/h, x0/y0 = top-left of the first label, dx/dy = pitch (inches). qr: room for a QR code.
  // show: the facts under the first line (#spool · type · finish · weight). lay: force a layout (see labelHtml).
  const FORMATS = [
    { id:'5160', name:'Avery 5160 / 8160', size:'1 × 2⅝ in', w:2.625, h:1, cols:3, rows:10, x0:0.15625, y0:0.5, dx:2.78125, dy:1, qr:true, show:['temps'] },
    { id:'5161', name:'Avery 5161 / 8161', size:'1 × 4 in', w:4, h:1, cols:2, rows:10, x0:0.15625, y0:0.5, dx:4.1875, dy:1, qr:true, show:['brand','temps'] },
    { id:'5162', name:'Avery 5162 / 8162', size:'1⅓ × 4 in', w:4, h:4 / 3, cols:2, rows:7, x0:0.15625, y0:0.8333, dx:4.1875, dy:4 / 3, qr:true, show:['brand','noz','bed'] },
    { id:'5163', name:'Avery 5163 / 8163', size:'2 × 4 in', w:4, h:2, cols:2, rows:5, x0:0.1625, y0:0.5, dx:4.1875, dy:2, qr:true, show:['brand','noz','bed','dry'] },
    { id:'5164', name:'Avery 5164 / 8164', size:'3⅓ × 4 in', w:4, h:10 / 3, cols:2, rows:3, x0:0.15625, y0:0.5, dx:4.1875, dy:10 / 3, qr:true, show:['noz','bed','dry'] },
    { id:'5167', name:'Avery 5167 / 8167', size:'½ × 1¾ in', w:1.75, h:0.5, cols:4, rows:20, x0:0.28125, y0:0.5, dx:2.0625, dy:0.5, qr:false, show:[] },
    { id:'pls171', name:'Premium Label Supply PLS171', size:'2⅝ × 2 in', w:2.625, h:2, cols:3, rows:5, x0:0.1875, y0:0.5, dx:2.75, dy:2, qr:true, lay:'port', show:['brand','noz','bed'] },
    { id:'r009', name:'Spartan Industrial R009', size:'2⅝ × 2 in', w:2.625, h:2, cols:3, rows:5, x0:0.1937, y0:0.4956, dx:2.75, dy:2, qr:true, lay:'port', show:['brand','noz','bed'] },
    { id:'s003', name:'Spartan Industrial S003 square', size:'2½ × 2½ in', w:2.5, h:2.5, cols:3, rows:4, x0:0.375, y0:0.25, dx:2.625, dy:2.6667, qr:true, show:['brand','noz','bed','dry'] },
    { id:'22805', name:'Avery 22805 square', size:'1½ × 1½ in', w:1.5, h:1.5, cols:4, rows:6, x0:0.625, y0:0.625, dx:1.9167, dy:1.65, qr:true, show:['temps'] },
    { id:'pls289', name:'Premium Label Supply PLS289 square', size:'2 × 2 in', w:2, h:2, cols:4, rows:5, x0:0.25, y0:0.25, dx:2, dy:2.125, qr:true, show:['brand','noz','bed'] },
    { id:'22806', name:'Avery 22806 square', size:'2 × 2 in', w:2, h:2, cols:3, rows:4, x0:0.625, y0:0.625, dx:2.625, dy:2.5833, qr:true, show:['brand','noz','bed'] },
    { id:'22807', name:'Avery 22807 round', size:'2 in round', kind:'round', w:2, h:2, cols:3, rows:4, x0:0.625, y0:0.625, dx:2.625, dy:2.5833, qr:true, show:['temps'] },
    { id:'5294', name:'Avery 5294 round', size:'2½ in round', kind:'round', w:2.5, h:2.5, cols:3, rows:4, x0:0.21, y0:0.425, dx:2.75, dy:2.515, qr:true, show:['brand','temps'] },
    { id:'roll-30334', name:'Label printer roll', size:'2¼ × 1¼ in (e.g. DYMO 30334)', roll:true, w:2.25, h:1.25, qr:true, show:['brand','temps'] },
    { id:'roll-30336', name:'Label printer roll', size:'1 × 2⅛ in (e.g. DYMO 30336)', roll:true, w:2.125, h:1, qr:true, show:['brand','temps'] },
    { id:'roll-30252', name:'Label printer roll', size:'1⅛ × 3½ in (e.g. DYMO 30252)', roll:true, w:3.5, h:1.125, qr:true, show:['brand','temps'] },
  ];
  const OLD = { sheet:'5160', roll:'roll-30334' };   // the two formats before 2.64

  // A sheet the user measured (Custom sheet): c = { shape:'rect'|'round', w, h, cols, rows, x0, y0, dx, dy } in inches.
  // The layout, font sizes and QR code follow the label size.
  const CUSTOM_DEFAULT = { shape:'rect', w:2.5, h:2.5, cols:3, rows:4, x0:0.5, y0:0.5, dx:2.75, dy:2.5 };
  function customFormat(c) {
    const n = (v, d, lo, hi) => { v = +v; return Number.isFinite(v) && v >= lo && v <= hi ? v : d; };
    const D = CUSTOM_DEFAULT, round = c && c.shape === 'round';
    const w = n(c?.w, D.w, 0.4, 8.5), h = round ? w : n(c?.h, D.h, 0.4, 11);
    const cols = Math.round(n(c?.cols, D.cols, 1, 20)), rows = Math.round(n(c?.rows, D.rows, 1, 40));
    const dx = Math.max(w, n(c?.dx, w + 0.125, 0, 8.5)), dy = Math.max(h, n(c?.dy, h, 0, 11));
    const m = Math.min(w, h);
    const base = { id:'custom', name:'Custom sheet', size:`${+w.toFixed(3)} × ${+h.toFixed(3)} in${round ? ' round' : ''}`, custom:true, shape: round ? 'round' : 'rect',
      w, h, cols, rows, x0:n(c?.x0, D.x0, 0, 8), y0:n(c?.y0, D.y0, 0, 10), dx, dy };
    const fs = (k, lo, hi) => +Math.max(lo, Math.min(hi, m * k)).toFixed(1);
    const tiny = h <= 0.65 || w <= 0.8;
    const show = round ? (w >= 2.3 ? ['brand','temps'] : ['temps']) : tiny ? [] : m >= 1.8 ? ['brand','noz','bed','dry'] : m >= 1.2 ? ['brand','temps'] : ['brand','temps'];
    return { ...base, kind: round ? 'round' : '', qr: !tiny && m >= 0.85, show };
  }
  const format = (id, custom) => id === 'custom' ? customFormat(custom) : FORMATS.find(f => f.id === (OLD[id] || id)) || FORMATS[0];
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

  // The printed pages (2.74): the types follow each other on the same sheets, each one led by a divider label with
  // the type's name ("PCTG labels"), so no sheet goes out with only one or two labels on it. A divider never sits
  // alone in the last spot of a sheet. `startAt` (1-based) skips the used labels of a partly used first sheet.
  // Returns [{ type ("PLA, PETG"), types, sheet, sheets, cells: [item | divider | null] }]. On a roll every label
  // is its own page (nothing is wasted there, so no dividers).
  function paginate(fmt, groups, startAt = 1) {
    const per = perPage(fmt), pages = [];
    if (fmt.roll) {
      for (const g of groups) g.items.forEach((it, i) => pages.push({ type: g.type, types: [g.type], sheet: i + 1, sheets: g.items.length, cells: [it] }));
      return pages;
    }
    const cells = Array(Math.max(0, Math.min(per - 1, (startAt | 0) - 1))).fill(null), typeOf = new Map();
    const dividers = groups.length > 1;
    for (const g of groups) {
      if (dividers) {
        if (cells.length % per === per - 1) cells.push(null);
        const d = { divider: true, type: g.type, count: g.items.length };
        typeOf.set(d, g.type); cells.push(d);
      }
      for (const it of g.items) { typeOf.set(it, g.type); cells.push(it); }
    }
    const n = Math.ceil(cells.length / per);
    for (let i = 0; i < n; i++) {
      const c = cells.slice(i * per, (i + 1) * per), types = [...new Set(c.filter(Boolean).map(x => typeOf.get(x)))];
      pages.push({ type: types.join(', '), types, sheet: i + 1, sheets: n, cells: c });
    }
    return pages;
  }

  // ---- HTML ----------------------------------------------------------------------------------------------------
  // Every label leads with a clean color swatch (nothing printed on it) and a big QR code; the color name and the
  // facts sit next to or under them (fitText sizes the text to the space left).
  //   wide labels (w ≥ 1.25 h): swatch | name + facts | QR code
  //   square / tall labels:      swatch and QR code side by side on top, name + facts underneath
  //   round labels:              name on top, swatch and QR code side by side in the middle, facts underneath
  const escH = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  // A line of facts breaks only between facts ("190–230 °C" never splits), where a label lets lines wrap.
  const chunks = (list) => list.filter(Boolean).map(c => `<span class="nb">${c}</span>`).join('<span class="sep"> · </span>');
  function factLines(fmt, it, skipBrand) {
    const L = {
      brand: skipBrand ? '' : escH(productLine(it)),
      temps: chunks([it.noz ? `${escH(it.noz)} °C` : '', it.bed ? `bed ${escH(it.bed)} °C` : '']),
      noz: it.noz ? chunks([`Nozzle ${escH(it.noz)} °C`]) : '',
      bed: it.bed ? chunks([`Bed ${escH(it.bed)} °C`]) : '',
      dry: it.dry ? chunks([`Dry ${escH(it.dry)}`]) : '',
    };
    const first = chunks([it.shelf ? '' : `<b class="lb-id">#${escH(it.id)}</b>`, escH(it.type), escH(it.weight)]);
    return `<span class="lb-fit">${first}</span>` + fmt.show.map(k => L[k] ? `<span class="lb-fit">${L[k]}</span>` : '').join('');
  }
  // The finish goes after the color name, smaller and in capitals ("Rosewood - WOOD"); a finish word already in the
  // name moves there ("Silk Red Blue Green" → "Red Blue Green - SILK"). Standard shows nothing.
  const FINISH_WORDS = { 'Silk':'silk\\+?', 'Matte':'matte', 'Metallic':'metall?ic', 'Galaxy':'galaxy', 'Wood':'wood',
    'Carbon Fiber':'carbon[- ]?fib(?:er|re)|cf', 'Semi-Translucent':'semi[- ]?translucent', 'Translucent':'translucent|transparent',
    'Gradient':'gradient', 'Color Change':'colou?r[- ]?chang(?:e|ing)' };
  const finishRe = (finish) => new RegExp(`(^|\\s)(?:${FINISH_WORDS[finish] || finish.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?=\\s|$)`, 'ig');
  function nameParts(name, finish) {
    name = String(name || '').trim();
    if (!finish || finish === 'Standard') return { name, finish: '' };
    const rest = name.replace(finishRe(finish), ' ').replace(/\s+/g, ' ').trim();
    return { name: rest || name, finish: finish.toUpperCase() };
  }
  // the brand and product line without the finish already shown after the name: "PM Panchroma Matte" under
  // "Charcoal Black - MATTE" becomes "PM Panchroma" (2.72)
  function productLine(it) {
    const b = String(it.brand || '').trim();
    if (!it.finish || it.finish === 'Standard') return b;
    return b.replace(finishRe(it.finish), ' ').replace(/\s+/g, ' ').trim() || b;
  }
  const nameHtml = (it) => { const p = nameParts(it.name, it.finish); return escH(p.name) + (p.finish ? ` <small class="lb-fin">- ${escH(p.finish)}</small>` : ''); };
  // labels that can take the corner QR code layout: 2 × 2 and 2½ × 2½ in squares (custom sheets of about those sizes too)
  const cornerQrFits = (fmt) => !!fmt && !fmt.roll && fmt.kind !== 'round' && fmt.shape !== 'round' && Math.abs(fmt.w - fmt.h) <= 0.15 && fmt.w >= 1.85 && fmt.w <= 2.65;
  const layoutOf = (fmt) => fmt.kind === 'round' || fmt.shape === 'round' ? 'round' : fmt.lay ? fmt.lay : fmt.w >= 1.25 * fmt.h ? 'land' : 'port';
  function labelHtml(fmt, it) {
    const { w, h } = fmt, lay = layoutOf(fmt);
    if (it.divider) {   // where a new type starts on the sheet: the type's name, big
      const len = Math.max(3, String(it.type).length), big = Math.min(h * 0.42, w * 0.86 / (len * 0.62), w * 0.42) * 72;
      return `<div class="lb lb-div${lay === 'round' ? ' lb-round' : ''}" style="width:${w}in;height:${h}in"><b style="font-size:${big.toFixed(1)}pt">${escH(it.type)}</b>`
        + `<span style="font-size:${Math.max(6, Math.min(big * 0.36, 14)).toFixed(1)}pt">labels · ${it.count}</span></div>`;
    }
    const bg = escH(it.bg || 'background:#ccc');
    const hasQr = !!(fmt.qr && it.qr);
    const qrImg = (q) => hasQr ? `<img class="lb-qr" alt="" src="${it.qr}" style="width:${q.toFixed(3)}in;height:${q.toFixed(3)}in">` : '';
    const sw = (sw, sh) => `<span class="lb-sw" style="${bg};width:${sw.toFixed(3)}in;height:${sh.toFixed(3)}in"></span>`;
    const text = (skipBrand) => `<div class="lb-t"><b class="lb-name">${nameHtml(it)}</b>${factLines(fmt, it, skipBrand)}</div>`;
    if (lay === 'round') {
      const inner = w * 0.7, q = hasQr ? inner * 0.41 : 0, s = hasQr ? inner * 0.53 : inner * 0.6, sH = hasQr ? inner * 0.48 : s;
      return `<div class="lb lb-round" style="width:${w}in;height:${h}in"><div class="lb-rin" style="inset:${(w * 0.11).toFixed(3)}in ${(w * 0.15).toFixed(3)}in">
        <div class="lb-t lb-rtop"><b class="lb-name">${nameHtml(it)}</b></div>
        <div class="lb-pair" style="gap:${(w * 0.04).toFixed(3)}in">${sw(s, sH)}${qrImg(q)}</div>
        <div class="lb-t">${factLines(fmt, it, false)}</div></div></div>`;
    }
    const pad = Math.max(0.05, Math.min(0.11, Math.min(w, h) * 0.055)), gap = pad * 0.9;
    const iw = w - 2 * pad, ih = h - 2 * pad;
    const box = `width:${w}in;height:${h}in;padding:${pad.toFixed(3)}in;gap:${gap.toFixed(3)}in`;
    if (lay === 'land') {
      const q = hasQr ? Math.min(ih, iw * 0.33) : 0;
      const s = iw * (hasQr ? 0.3 : 0.22);   // the swatch is wider than the QR code is tall on short labels
      return `<div class="lb lb-land" style="${box}">${sw(s, ih)}${text(false)}${qrImg(q)}</div>`;
    }
    // 2½ in squares with the corner QR option (2.71): the swatch across the top, the name and facts bottom-left, the
    // QR code (when on) in the bottom-right corner
    if (fmt.corner && h > w * 1.15) {
      // tall labels (a 2⅝ × 2 in label turned on end, 2.73.1): the swatch across the top, the name big across the
      // full width under it, then the facts beside a big QR code in the bottom-right corner
      const top = ih * 0.4, nameH = ih * 0.18, bot = ih - top - nameH - 2 * gap, q = hasQr ? Math.min(bot, iw * 0.47) : 0;
      return `<div class="lb lb-port lb-corner lb-tall" style="${box}">${sw(iw, top)}<div class="lb-t lb-nrow" style="flex:none;height:${nameH.toFixed(3)}in"><b class="lb-name">${nameHtml(it)}</b></div>`
        + `<div class="lb-row" style="gap:${gap.toFixed(3)}in;height:${bot.toFixed(3)}in"><div class="lb-t">${factLines(fmt, it, false)}</div>${qrImg(q)}</div></div>`;
    }
    if (fmt.corner) {
      const top = ih * 0.46, bot = ih - top - gap, q = hasQr ? Math.min(bot, iw * (w < 2.3 ? 0.38 : 0.42)) : 0;   // 2 in labels: a bit more room for the text
      return `<div class="lb lb-port lb-corner" style="${box}">${sw(iw, top)}<div class="lb-row" style="gap:${gap.toFixed(3)}in;height:${bot.toFixed(3)}in">${text(false)}${qrImg(q)}</div></div>`;
    }
    // square / tall: the swatch and QR code share the top ~55% (the swatch the bigger of the two), the text gets the rest
    const top = Math.min(ih * (w > h * 1.1 ? 0.5 : 0.56), hasQr ? (iw - gap) * 0.55 : ih * 0.5), q = hasQr ? Math.min(top, (iw - gap) * 0.42) : 0;
    const swW = hasQr ? iw - gap - q : iw;
    return `<div class="lb lb-port" style="${box}"><div class="lb-pair" style="gap:${gap.toFixed(3)}in;height:${top.toFixed(3)}in">${sw(swW, top)}${qrImg(q)}</div>${text(false)}</div>`;
  }
  // A turned label (2.73, fmt.rotate): laid out for the label stood on end (2⅝ × 2 in → 2 × 2⅝ in tall), then printed
  // turned a quarter turn so it lands on the sheet's label.
  const canRotate = (fmt) => !!fmt && fmt.kind !== 'round' && fmt.shape !== 'round' && Math.abs(fmt.w - fmt.h) > 0.15;
  function cellHtml(fmt, it) {
    if (!fmt.rotate) return labelHtml(fmt, it);
    const tall = { ...fmt, w: fmt.h, h: fmt.w, rotate: false, lay: 'port', corner: true };
    // the unturned box ends at the label's bottom edge (it sticks out above instead): a box reaching past the bottom of
    // the sheet gets split off onto the next page when printing, and the bottom row lost its details and QR code (2.74.1)
    const d = +(fmt.w - fmt.h).toFixed(4);
    return `<div class="lb-rot" style="top:${-d}in;width:${fmt.h}in;height:${fmt.w}in;transform:translate(${fmt.w}in,${d}in) rotate(90deg)">${labelHtml(tall, it)}</div>`;
  }
  // One printed page. nudge = { x, y } in mm (positive = right / down); outline draws the label edges (for a test
  // print on plain paper).
  function pageHtml(fmt, page, { nudge = {}, outline = false } = {}) {
    const nx = (+nudge.x || 0) / 25.4, ny = (+nudge.y || 0) / 25.4;
    if (fmt.roll) {
      const it = page.cells[0];
      return `<div class="lb-page lb-rollpage${outline ? ' lb-outline' : ''}" style="width:${fmt.w}in;height:${fmt.h}in">${it ? `<div class="lb-cell" style="left:${nx}in;top:${ny}in">${cellHtml(fmt, it)}</div>` : ''}</div>`;
    }
    const cells = page.cells.map((it, i) => {
      const c = i % fmt.cols, r = Math.floor(i / fmt.cols);
      const pos = `left:${(fmt.x0 + c * fmt.dx + nx).toFixed(4)}in;top:${(fmt.y0 + r * fmt.dy + ny).toFixed(4)}in;width:${fmt.w}in;height:${fmt.h}in`;
      return `<div class="lb-cell${it ? '' : ' lb-empty'}${fmt.kind === 'round' ? ' lb-c-round' : ''}" style="${pos}">${it ? cellHtml(fmt, it) : ''}</div>`;
    }).join('');
    const head = `<div class="lb-head" style="top:${Math.max(0.12, fmt.y0 / 2 - 0.07).toFixed(3)}in">${escH((page.types || [page.type]).join(' · '))} · sheet ${page.sheet} of ${page.sheets}</div>`;
    return `<div class="lb-page${outline ? ' lb-outline' : ''}" style="width:8.5in;height:11in">${head}${cells}</div>`;
  }
  const pageCss = (fmt) => fmt.roll ? `@page{size:${fmt.w}in ${fmt.h}in;margin:0}` : '@page{size:8.5in 11in;margin:0}';

  // Sizes each label's text to fill the space next to / under the swatch and QR code: the facts at the largest size
  // that fits, the color name a bit bigger (wrapping onto two lines if it must). Lines too long at `minPt` end in "…".
  function fitText(rootEl, minPt = 5.5) {
    const minPx = minPt * 96 / 72;
    // a little slack: printing draws text a touch wider than the screen does
    // (a one-line name is an inline block, so its own width is the text's width)
    const wide = (el) => getComputedStyle(el).whiteSpace === 'nowrap' ? el.scrollWidth <= el.parentElement.clientWidth * 0.94 : el.scrollWidth <= el.clientWidth + 0.5;
    const used = (el) => { const a = el.firstElementChild, b = el.lastElementChild; return a ? b.offsetTop + b.offsetHeight - a.offsetTop : 0; };
    const tall = (el) => used(el) <= el.clientHeight * 0.96 && el.scrollHeight <= el.clientHeight + 1;
    for (const lb of rootEl.querySelectorAll('.lb')) {
      const boxes = [...lb.querySelectorAll('.lb-t')];
      const els = boxes.flatMap(t => [...t.querySelectorAll('.lb-name, .lb-fit')]);
      const minSide = Math.min(lb.offsetWidth, lb.offsetHeight) / 96;                        // inches
      const capPx = Math.max(8, Math.min(12, minSide * 5.2)) * 96 / 72;                    // facts at most this
      const set = (px) => { for (const el of els) el.style.fontSize = (el.classList.contains('lb-name') ? Math.min(px * 1.45, capPx * 1.45) : px) + 'px'; };
      const inner = lb.querySelector('.lb-rin');
      const names = els.filter(el => el.classList.contains('lb-name'));
      const body = boxes.filter(t => !t.classList.contains('lb-rtop') && !t.classList.contains('lb-nrow'));   // a name row is sized after
      // every line fits across too (a line of facts can't break inside "Nozzle 205–235 °C", the finish can't wrap)
      const lines = els.filter(el => el.classList.contains('lb-fit'));
      const fits = () => body.every(tall) && body.every(t => t.scrollWidth <= t.clientWidth + 1) && lines.every(el => el.scrollWidth <= el.clientWidth + 1) && names.filter(n => !n.closest('.lb-nrow')).every(wide) && (!inner || inner.scrollHeight <= inner.clientHeight + 0.5);
      let lo = minPx, hi = capPx;
      set(hi);
      if (!fits()) { for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2; set(mid); if (fits()) lo = mid; else hi = mid; } set(lo); }
      // a name with its own row (tall labels) then grows as big as that row allows
      const nrow = lb.querySelector('.lb-nrow'), nm = nrow && nrow.querySelector('.lb-name');
      if (nm) {
        const ok = () => nrow.scrollHeight <= nrow.clientHeight + 1 && nrow.scrollWidth <= nrow.clientWidth + 1 && wide(nm);
        let a = minPx, b = capPx * 1.85;   // the same size for most names: short ones don't balloon ("White")
        for (let i = 0; i < 9; i++) { const mid = (a + b) / 2; nm.style.fontSize = mid + 'px'; if (ok()) a = mid; else b = mid; }
        nm.style.fontSize = a + 'px';
      }
    }
  }

  // ---- which spools a print covers (2.69) ----------------------------------------------------------------------
  // spools: [{ id, status, labeled }] (labeled = when its label was printed, missing = never). inStock: the statuses
  // of spools on the shelf. 'new' = on the shelf without a printed label, 'all' = on the shelf, 'pick' = the ids
  // the user ticked (any status, in the order of the list).
  function spoolsFor(mode, spools, { inStock = null, picked = [] } = {}) {
    const shelf = (s) => !inStock || inStock.has(s.status);
    if (mode === 'pick') { const p = new Set(picked); return spools.filter(s => p.has(s.id)); }
    if (mode === 'new') return spools.filter(s => shelf(s) && !s.labeled);
    return spools.filter(shelf);
  }
  // search: every word typed must appear somewhere in the spool's text (any order, any case)
  function matches(text, q) {
    const t = String(text || '').toLowerCase();
    return String(q || '').toLowerCase().split(/\s+/).filter(Boolean).every(w => t.includes(w));
  }

  const api = { FORMATS, CUSTOM_DEFAULT, customFormat, format, perPage, colorKey, groupByType, paginate, labelHtml, pageHtml, nameParts, productLine, cornerQrFits, canRotate, pageCss, fitText, TYPE_ORDER, spoolsFor, matches };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SpoolLabels = api;
})(typeof window !== 'undefined' ? window : globalThis);
