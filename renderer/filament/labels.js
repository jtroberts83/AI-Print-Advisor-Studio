// Spool labels: the label formats (Avery sheets, round labels and label-printer rolls), the rainbow order of colors,
// one set of sheets per filament type, and the HTML for each label. Sizes are in inches, measured from the Avery
// templates (gLabels' Avery US file for the 51xx/5294 sheets, Avery's 0.625 in margins for the 2 in print-to-the-edge
// sheets). Used by inventory.js (the Print labels window) and test/labels.test.js.
(function (root) {
  // rows/cols, label w/h, x0/y0 = top-left of the first label, dx/dy = pitch (inches). qr: room for a QR code.
  // show: the facts under the first line (#spool · type · finish · weight). lay: force a layout (see labelHtml).
  const FORMATS = [
    { id:'5160', name:'Avery 5160 / 8160', size:'1 × 2⅝ in', w:2.625, h:1, cols:3, rows:10, x0:0.15625, y0:0.5, dx:2.78125, dy:1, qr:true, show:['brand','temps'] },
    { id:'5161', name:'Avery 5161 / 8161', size:'1 × 4 in', w:4, h:1, cols:2, rows:10, x0:0.15625, y0:0.5, dx:4.1875, dy:1, qr:true, show:['brand','temps'] },
    { id:'5162', name:'Avery 5162 / 8162', size:'1⅓ × 4 in', w:4, h:4 / 3, cols:2, rows:7, x0:0.15625, y0:0.8333, dx:4.1875, dy:4 / 3, qr:true, show:['brand','noz','bed'] },
    { id:'5163', name:'Avery 5163 / 8163', size:'2 × 4 in', w:4, h:2, cols:2, rows:5, x0:0.1625, y0:0.5, dx:4.1875, dy:2, qr:true, show:['brand','noz','bed','dry'] },
    { id:'5164', name:'Avery 5164 / 8164', size:'3⅓ × 4 in', w:4, h:10 / 3, cols:2, rows:3, x0:0.15625, y0:0.5, dx:4.1875, dy:10 / 3, qr:true, show:['noz','bed','dry'] },
    { id:'5167', name:'Avery 5167 / 8167', size:'½ × 1¾ in', w:1.75, h:0.5, cols:4, rows:20, x0:0.28125, y0:0.5, dx:2.0625, dy:0.5, qr:false, show:[] },
    { id:'pls171', name:'Premium Label Supply PLS171', size:'2⅝ × 2 in', w:2.625, h:2, cols:3, rows:5, x0:0.1875, y0:0.5, dx:2.75, dy:2, qr:true, lay:'port', show:['noz','bed','dry'] },
    { id:'r009', name:'Spartan Industrial R009', size:'2⅝ × 2 in', w:2.625, h:2, cols:3, rows:5, x0:0.1937, y0:0.4956, dx:2.75, dy:2, qr:true, lay:'port', show:['noz','bed','dry'] },
    { id:'s003', name:'Spartan Industrial S003 square', size:'2½ × 2½ in', w:2.5, h:2.5, cols:3, rows:4, x0:0.375, y0:0.25, dx:2.625, dy:2.6667, qr:true, show:['noz','bed','dry'] },
    { id:'22805', name:'Avery 22805 square', size:'1½ × 1½ in', w:1.5, h:1.5, cols:4, rows:6, x0:0.625, y0:0.625, dx:1.9167, dy:1.65, qr:true, show:['temps'] },
    { id:'22806', name:'Avery 22806 square', size:'2 × 2 in', w:2, h:2, cols:3, rows:4, x0:0.625, y0:0.625, dx:2.625, dy:2.5833, qr:true, show:['noz','bed'] },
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
  // Every label puts three things first, as big as the label allows: a color block (the swatch) with the color name
  // printed in it, and the QR code. The other facts fill the space that's left (fitText sizes all the text).
  //   wide labels (w ≥ 1.25 h): color block over the facts on the left, QR code the full height on the right
  //   square / tall labels:      color block across the top (name + brand), facts and QR code below
  //   round labels:              a thick color ring, name, facts, a big QR code and the spool number in the middle
  const escH = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
  // black or white text on the color block, whichever reads better (a gradient by its average)
  function inkFor(f) {
    const hs = (f && (Array.isArray(f.hex) ? f.hex : [f.hex])) || [];
    const lum = hs.map(h => /^#?([0-9a-f]{6})$/i.exec(String(h || '').trim())).filter(Boolean).map(m => {
      const n = parseInt(m[1], 16), c = [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
      return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    });
    if (!lum.length) return '#000';
    return lum.reduce((a, b) => a + b, 0) / lum.length > 0.2 ? '#000' : '#fff';
  }
  // A line of facts breaks only between facts ("190–230 °C" never splits), where a label lets lines wrap.
  const chunks = (list) => list.filter(Boolean).map(c => `<span class="nb">${c}</span>`).join('<span class="sep"> · </span>');
  function factLines(fmt, it, skipBrand) {
    const L = {
      brand: skipBrand ? '' : escH(it.brand),
      temps: chunks([it.noz ? `${escH(it.noz)} °C` : '', it.bed ? `bed ${escH(it.bed)} °C` : '']),
      noz: it.noz ? chunks([`Nozzle ${escH(it.noz)} °C`]) : '',
      bed: it.bed ? chunks([`Bed ${escH(it.bed)} °C`]) : '',
      dry: it.dry ? chunks([`Dry ${escH(it.dry)}`]) : '',
    };
    const first = chunks([`<b class="lb-id">#${escH(it.id)}</b>`, escH(it.type), it.finish && it.finish !== 'Standard' ? escH(it.finish) : '', escH(it.weight)]);
    return `<span class="lb-fit">${first}</span>` + fmt.show.map(k => L[k] ? `<span class="lb-fit">${L[k]}</span>` : '').join('');
  }
  const layoutOf = (fmt) => fmt.kind === 'round' || fmt.shape === 'round' ? 'round' : fmt.lay ? fmt.lay : fmt.w >= 1.25 * fmt.h ? 'land' : 'port';
  function labelHtml(fmt, it) {
    const { w, h } = fmt, lay = layoutOf(fmt);
    const pad = Math.max(0.05, Math.min(0.11, Math.min(w, h) * 0.055)), gap = pad * 0.8;
    const bg = escH(it.bg || 'background:#ccc'), ink = inkFor(it.f);
    const box = `width:${w}in;height:${h}in;padding:${pad.toFixed(3)}in;gap:${gap.toFixed(3)}in`;
    const qrImg = (q) => fmt.qr && it.qr && q > 0.3 ? `<img class="lb-qr" alt="" src="${it.qr}" style="width:${q.toFixed(3)}in;height:${q.toFixed(3)}in">` : '';
    const name = `<b class="lb-name">${escH(it.name)}</b>`;
    if (lay === 'round') {
      const ring = w * 0.075, q = w * 0.33;
      return `<div class="lb lb-round" style="width:${w}in;height:${h}in"><span class="lb-ring" style="${bg};padding:${ring.toFixed(3)}in"><span></span></span>
        <div class="lb-rin" style="inset:${(w * 0.15).toFixed(3)}in ${(w * 0.13).toFixed(3)}in"><div class="lb-rname">${name}</div><div class="lb-t">${factLines(fmt, it, false)}</div>${qrImg(q)}</div></div>`;
    }
    const iw = w - 2 * pad, ih = h - 2 * pad;
    if (lay === 'land') {
      const q = fmt.qr && it.qr ? Math.min(ih, iw * 0.42) : 0;
      const bh = ih * (fmt.show.length ? 0.5 : 0.58);
      return `<div class="lb lb-land" style="${box}"><div class="lb-main" style="gap:${(gap * 0.7).toFixed(3)}in"><div class="lb-block" style="${bg};color:${ink};height:${bh.toFixed(3)}in">${name}</div><div class="lb-t">${factLines(fmt, it, false)}</div></div>${qrImg(q)}</div>`;
    }
    const bh = ih * 0.4, q = fmt.qr && it.qr ? Math.min(ih - bh - gap, iw * 0.56) : 0;
    return `<div class="lb lb-port" style="${box}"><div class="lb-block" style="${bg};color:${ink};height:${bh.toFixed(3)}in">${name}<span class="lb-sub">${escH(it.brand)}</span></div><div class="lb-row" style="gap:${gap.toFixed(3)}in"><div class="lb-t">${factLines(fmt, it, true)}</div>${qrImg(q)}</div></div>`;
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

  // Sizes the text to fill each label: the color name as big as fits its space (on one line or wrapped onto two), and
  // the other lines together at the largest size that fits what's left. Lines still too long at `minPt` end in "…".
  function fitText(rootEl, minPt = 5.5) {
    const minPx = minPt * 96 / 72;
    const best = (lo, hi, set, fits) => {          // the largest size in [lo, hi] (px) that fits
      set(hi); if (fits()) return hi;
      for (let i = 0; i < 9; i++) { const mid = (lo + hi) / 2; set(mid); if (fits()) lo = mid; else hi = mid; }
      set(lo); return lo;
    };
    const wide = (el) => el.scrollWidth <= el.clientWidth + 0.5;
    for (const lb of rootEl.querySelectorAll('.lb')) {
      const name = lb.querySelector('.lb-name'), holder = name && name.parentElement, sub = lb.querySelector('.lb-sub');
      if (name && holder) {
        const H = holder.clientHeight, max = lb.classList.contains('lb-round') ? H : H * (sub ? 0.62 : 0.9);
        best(minPx, Math.max(minPx, max), (px) => {
          name.style.fontSize = px + 'px';
          if (sub) sub.style.fontSize = Math.max(minPx, Math.min(px * 0.42, 13)) + 'px';
        }, () => holder.scrollHeight <= holder.clientHeight + 0.5 && wide(name) && name.scrollWidth <= holder.clientWidth + 0.5);
      }
      const t = lb.querySelector('.lb-t'); if (!t) continue;
      const lines = [...t.querySelectorAll('.lb-fit')];
      const cap = name ? Math.max(minPx, parseFloat(name.style.fontSize || '12') * 0.72) : 18;
      best(minPx, Math.max(minPx, Math.min(cap, 18 * 96 / 72)), (px) => { t.style.fontSize = px + 'px'; },
        () => t.scrollHeight <= t.clientHeight + 0.5 && lines.every(wide));
    }
  }

  const api = { FORMATS, CUSTOM_DEFAULT, customFormat, format, perPage, colorKey, groupByType, paginate, labelHtml, pageHtml, pageCss, fitText, TYPE_ORDER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SpoolLabels = api;
})(typeof window !== 'undefined' ? window : globalThis);
