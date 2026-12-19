// Filament NFC cards (2.83): one NFC card (NTAG215/216) per filament, not per spool, written in one sitting by the batch
// card writer and checked by reading each card back. Scanning a card later (on the PC's reader or a phone) opens that
// filament. Pure helpers with no page state, shared by inventory.js (as window.CardBatch) and test/cardbatch.test.js.
//
// A filament's cards live in its own settings: state.fil[fid].cards = [{ id: 'uid:04A1…', written: ISO, verified: ISO|null }]
// (id is the same tag id a scan reports, see tags.js).
(function (root) {
  const cardsOf = (fil, fid) => ((fil && fil[fid] && fil[fid].cards) || []);

  // The filament a card belongs to: { fid, card } or null
  function filamentForTag(fil, id) {
    if (!id) return null;
    for (const [fid, fx] of Object.entries(fil || {})) {
      const card = (fx && fx.cards || []).find(c => c.id === id);
      if (card) return { fid, card };
    }
    return null;
  }

  // Link a written card to a filament. A card belongs to one place only: it's taken off any other filament, and off any
  // spool it was linked to (spools: state.spools). Returns the card record.
  function linkCard(fil, spools, fid, id, now) {
    for (const [f, fx] of Object.entries(fil || {})) {
      if (f === fid || !fx || !fx.cards) continue;
      fx.cards = fx.cards.filter(c => c.id !== id);
      if (!fx.cards.length) delete fx.cards;
    }
    for (const s of Object.values(spools || {})) {
      if (!Array.isArray(s.tags) || !s.tags.includes(id)) continue;
      s.tags = s.tags.filter(x => x !== id);
      if (!s.tags.length) delete s.tags;
      (s.log ||= []).push({ t: now, type: 'untag', id, note: 'Now a filament card' });
    }
    const fx = (fil[fid] ||= {});
    const cards = (fx.cards ||= []);
    let card = cards.find(c => c.id === id);
    if (card) { card.written = now; card.verified = null; }
    else cards.push(card = { id, written: now, verified: null });
    return card;
  }
  function markVerified(fil, fid, id, now) {
    const card = cardsOf(fil, fid).find(c => c.id === id);
    if (card) card.verified = now;
    return card || null;
  }
  function unlinkCard(fil, fid, id) {
    const fx = fil && fil[fid]; if (!fx || !fx.cards) return false;
    const n = fx.cards.length;
    fx.cards = fx.cards.filter(c => c.id !== id);
    if (!fx.cards.length) delete fx.cards;
    return fx.cards ? fx.cards.length !== n : n > 0;
  }

  // The filaments to write, in rack order: in stock (qty > 0) and without a checked card yet. One written but not yet
  // checked comes back at its check (resume). filaments: allFilaments() rows ({ id, type, hex, fams, brand, color, qty });
  // order: (items) → [{ type, items }] (SpoolLabels.groupByType: type order, then rainbow). → [{ fid, type, resume }]
  function plan(filaments, fil, order) {
    const items = [];
    for (const f of filaments) {
      if (!(f.qty > 0)) continue;
      const cards = cardsOf(fil, f.id);
      if (cards.some(c => c.verified)) continue;
      const pending = cards.filter(c => !c.verified).pop();
      items.push({ type: f.type, f, brand: f.brand, name: f.color, id: f.id, resume: pending ? pending.id : null });
    }
    const groups = order ? order(items) : [{ type: '', items }];
    return groups.flatMap(g => g.items.map(it => ({ fid: it.id, type: it.type, resume: it.resume })));
  }
  // how many in-stock filaments already have a checked card
  const carded = (filaments, fil) => filaments.filter(f => f.qty > 0 && cardsOf(fil, f.id).some(c => c.verified)).length;

  const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '');
  const hex6 = (h) => (/^#?([0-9a-f]{6})/i.exec(String(h || '')) || [])[1]?.toUpperCase() || '';
  // Is this scan the card just written for this filament? expect: { id: 'uid:…', fid, tag: what was written (brand, type,
  // hex) }, owner: filamentForTag(fil, scan.spoolId). → { ok } or { ok: false, why, other } (other: a different card)
  function verifyScan(scan, expect, owner) {
    if (!scan || scan.status === 'read_error') return { ok: false, why: 'The card couldn’t be read. Hold it flat and still on the reader.' };
    const id = scan.spoolId || (scan.tag && scan.tag.uid ? `uid:${scan.tag.uid}` : '');
    if (id !== expect.id) return { ok: false, other: true, why: 'That’s a different card. Tap the card you just wrote.' };
    if (scan.status !== 'decoded' || !scan.filament) return { ok: false, why: 'The card was read, but its filament details are missing or unreadable.' };
    const f = scan.filament, t = expect.tag || {};
    const bad = [];
    // (the card holds the brand cut to 40 characters, and the material as other readers name it: PA for nylon, PLA for PLA+)
    const mat = (x) => { const n = norm(String(x || '').replace(/\+$/, '')); return n === 'nylon' ? 'pa' : n.replace(/^nylon/, 'pa'); };
    if (t.brand && !(norm(f.manufacturer) && norm(t.brand).startsWith(norm(f.manufacturer)))) bad.push(`brand “${f.manufacturer}”`);
    if (t.type && mat(f.material) !== mat(t.type)) bad.push(`type “${f.material}”`);
    if (t.hex && hex6(f.colorHex) !== hex6(t.hex)) bad.push(`color ${f.colorHex || 'missing'}`);
    if (bad.length) return { ok: false, why: `The card reads back wrong (${bad.join(', ')}).` };
    if (!owner || owner.fid !== expect.fid) return { ok: false, why: 'The card isn’t linked to this filament.' };
    return { ok: true };
  }

  // How the batch is going. items: [{ state: 'todo'|'skip'|'written'|'done', ms?: time taken (done) }]; started (ms),
  // now (ms), tries: failed writes + failed checks. → the numbers for the KPI tiles
  function stats(items, { started = 0, now = 0, tries = 0, cards = 0 } = {}) {
    const total = items.length;
    const skipped = items.filter(i => i.state === 'skip').length;
    const verified = items.filter(i => i.state === 'done').length;
    const written = verified + items.filter(i => i.state === 'written').length;
    const todo = total - skipped - verified;
    const times = items.filter(i => i.state === 'done' && i.ms > 0).map(i => i.ms);
    // the typical time per card: the median of the last 10 (a coffee break doesn't throw the estimate off)
    const last = times.slice(-10).sort((a, b) => a - b);
    const per = last.length ? last[Math.floor(last.length / 2)] : 0;
    const elapsed = started ? Math.max(0, now - started) : 0;
    return { total, skipped, verified, written, todo, cards, tries,
      pct: total - skipped > 0 ? Math.round(1000 * verified / (total - skipped)) / 10 : 100,
      perCardMs: per, etaMs: per ? per * todo : 0, elapsedMs: elapsed,
      perHour: elapsed > 60000 && verified ? Math.round(verified / (elapsed / 3600000)) : 0,
      firstTry: verified ? Math.round(100 * Math.max(0, verified - tries) / verified) : 100 };
  }
  // 1 h 05 min · 4 min 10 s · 12 s
  function dur(ms) {
    const s = Math.round(ms / 1000);
    if (s < 60) return `${s} s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m} min${s % 60 && m < 10 ? ` ${s % 60} s` : ''}`;
    return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`;
  }

  const api = { filamentForTag, linkCard, markVerified, unlinkCard, plan, carded, verifyScan, stats, dur };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CardBatch = api;
})(typeof window !== 'undefined' ? window : globalThis);
