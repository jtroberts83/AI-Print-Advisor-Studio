// Printer, nozzles and filament from the library (2.75).
//   Printer      pick the printer the print is for: the app reads its toolheads' nozzles (size, Standard / High
//                Flow; hardened steel from the size or Settings) and the filament loaded on each, and sets the
//                project up for those nozzles (Snapmaker Orca's U1 0.2 / 0.4 / 0.6 / 0.8 mm profiles).
//   Library      pick a toolhead's filament from your Filament library: search by color, color name, type and
//                brand, or sort by how close the color is to a swatch.
//   Print usage  when a print on one of your printers ends, which spools did it use? Confirm (or change) and the
//                grams come off those spools. Earlier prints can be changed afterwards. Nothing is sent to a printer.
// The Filament screen (renderer/filament, in its own frame) does every library change, through window.__filApi.

export function initPrinterUI(d) {
  const { $, esc, api, state, toast, prepare, renderMaterials, matchPreset, deltaE, drawLayers, refreshRecipe, loadFilamentFrame, startEdit, isEditing, saveSession } = d;
  const P = { printers: [], loaded: [], busy: false, read: null, offline: null, track: false };
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));
  const setup = () => state.info.printerSetup || null;
  const firstHex = (h) => String(Array.isArray(h) ? h[0] : h || '#888888').slice(0, 7).toUpperCase();
  const baseT = (t) => String(t || '').toUpperCase().replace(/[\s_]+/g, ' ').trim().split(' ')[0];

  // ------------------------------------------------------------------ the library, through the Filament frame
  async function fil() {
    loadFilamentFrame();
    for (let i = 0; i < 150; i++) {
      const f = document.querySelector('#filamentView iframe');
      try { if (f && f.contentWindow && f.contentWindow.__filApi) return f.contentWindow.__filApi; } catch {}
      await sleep(100);
    }
    throw new Error('The Filament library didn’t open. Open Filament once, then try again.');
  }
  const filName = (f) => `${f.color}${f.finish && !/^standard$/i.test(f.finish) && !`${f.color} ${f.line || ''}`.toLowerCase().includes(String(f.finish).toLowerCase()) ? ` ${f.finish}` : ''}`;
  const filLine = (f) => [f.brand, f.line].filter(Boolean).join(' ');
  // "BIQU PLA" + "PLA" says it once
  const withType = (f) => { const l = filLine(f); return new RegExp('\\b' + String(f.type).replace(/[^A-Za-z0-9]/g, '.') + '\\b', 'i').test(l) ? l : `${l} ${f.type}`; };

  // ------------------------------------------------------------------ printer row
  const box = $('printerPick');
  function nozzleText(h) { return h ? `${h.size} mm${h.flow === 'high_flow' ? ' High Flow' : ''}${h.hardened ? ' hardened' : ''}` : ''; }
  function renderPrinter() {
    if (!box) return;
    const S = setup() || {};
    const opts = [`<option value="">No printer picked (stock ${S.printer ? 0.4 : S.nozzle || 0.4} mm nozzles)</option>`]
      .concat(P.printers.map(n => `<option ${n === S.printer ? 'selected' : ''}>${esc(n)}</option>`)).join('');
    const loadedAny = P.loaded.some(h => h && h.loaded && h.type && h.type !== 'NONE');
    box.innerHTML = `<div class="pp-row"><label for="ppSel">Printer</label>
        <select id="ppSel" ${P.busy ? 'disabled' : ''} aria-label="The printer this print is for">${opts}</select>
        ${S.printer ? `<button type="button" class="btn small" id="ppRefresh" title="Read the nozzles and the loaded filament from ${esc(S.printer)} again" ${P.busy ? 'disabled' : ''}>⟳</button>` : ''}</div>
      ${P.printers.length ? '' : '<p class="hint">Add your printers in Settings (the gear) to read their nozzles and loaded filament.</p>'}
      ${S.printer ? `<p class="pp-about">Nozzles: <b>${esc(S.about || '')}</b>${S.profile ? ` <span class="muted">· set up with “${esc(S.profile)}”</span>` : ''}${P.offline ? ` <span class="warn">(${esc(P.offline)}: as read last time)</span>` : ''}</p>
        ${S.mixed ? `<p class="pp-warn">The toolheads have different nozzle sizes. Snapmaker Orca sets a U1 print up for one size, so it’s set up for ${S.nozzle} mm; print with toolheads that have ${S.nozzle} mm nozzles.</p>` : ''}
        ${loadedAny ? `<button type="button" class="link small" id="ppUseLoaded" title="Set T1–T4 to the filament loaded on ${esc(S.printer)} (from your library where it knows the spool)">Use the filament loaded on ${esc(S.printer)}</button>` : ''}` : ''}
      ${P.track ? '<button type="button" class="link small" id="ppUsage" title="Which spools your prints used: confirm or change, and the grams come off them">Filament used by prints…</button>' : ''}`;
    $('ppSel').onchange = (e) => selectPrinter(e.target.value);
    $('ppRefresh') && ($('ppRefresh').onclick = () => selectPrinter(S.printer));
    $('ppUseLoaded') && ($('ppUseLoaded').onclick = () => useLoaded());
    $('ppUsage') && ($('ppUsage').onclick = () => openUsage());
  }

  async function selectPrinter(name, { quiet = false } = {}) {
    const before = setup() ? setup().profile : null;
    P.busy = true; renderPrinter();
    try {
      const r = await api.printerSelect(name || null);
      const oldList = state.info.filaments;
      state.info = { ...state.info, ...r.info };
      P.loaded = r.loaded || []; P.offline = r.offline || null; P.read = Date.now();
      if (r.offline && !quiet) toast(`${name} didn’t answer (${r.offline}), so its nozzles are as read last time.`, 6000);
      const after = setup() ? setup().profile : null;
      if (after !== before) {
        // the filament presets are per nozzle size ("… @U1 0.4 nozzle" → "… @U1 0.6 nozzle")
        const nz = setup() ? setup().nozzle : 0.4;
        for (const s of state.slots) {
          const want = String(s.preset || '').replace(/\b[\d.]+ nozzle\b/, `${nz} nozzle`);
          s.preset = state.info.filaments.some(f => f.name === want) ? want : matchPreset(s.type, s.preset);
        }
        drawLayers(); refreshRecipe();
        if (oldList !== state.info.filaments) renderMaterials();
        if (state.file) { toast(`Setting the project up for ${nz} mm nozzles…`, 4000); saveSession(); await prepare(); }
        else if (!quiet) toast(`Set up for ${setup() && setup().about ? setup().about : `${nz} mm`} nozzles. The Quality–Speed slider now offers this nozzle’s layer heights.`, 6000);
      }
    } catch (e) {
      toast(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), 7000);
    } finally {
      P.busy = false; renderPrinter(); renderMaterials();
    }
  }

  // T1–T4 ← what's loaded on the printer: the library's spool on that toolhead when it knows one, else the printer's
  // own description (type and color)
  async function useLoaded() {
    const S = setup(); if (!S || !S.printer) return;
    let A = null, lib = [];
    try { A = await fil(); lib = A.list(); } catch {}
    if (!isEditing()) startEdit();
    let n = 0;
    for (const h of P.loaded) {
      if (!h || !h.loaded || !h.type || h.type === 'NONE') continue;
      const slotNo = h.index + 1;
      let slot = state.slots.find(s => s.slot === slotNo);
      if (!slot) continue;
      const sid = A ? A.spoolAt(S.printer, slotNo) : null;
      const f = sid && lib.find(x => x.spools.some(sp => sp.id === sid));
      if (f) applyFilament(slot, f, f.spools.find(sp => sp.id === sid), { load: false });
      else {
        const type = [h.type, h.subType].filter(x => x && x !== 'NONE').join(' ');
        // the printer's own words for it ("Snapmaker" "PLA" "Wood") pick the slicer preset ("Snapmaker PLA Wood @U1 0.6 nozzle")
        const words = [h.vendor, h.type, h.subType].filter(x => x && x !== 'NONE' && x !== 'Generic').join(' ');
        Object.assign(slot, { type: h.type, preset: matchPreset(words) || matchPreset(h.type), color: h.color || slot.color,
          name: `${h.vendor && h.vendor !== 'NONE' ? h.vendor + ' ' : ''}${type}`.trim(), fid: null, spool: null, finish: undefined });
      }
      n++;
    }
    renderMaterials();
    toast(n ? `Set ${n} toolhead${n === 1 ? '' : 's'} to the filament loaded on ${S.printer}. Click ✓ Done to set the project up.` : `Nothing is loaded on ${S.printer}.`, 6000);
  }

  // a library filament (and one of its spools) on a toolhead
  function applyFilament(slot, f, spool, { load = true } = {}) {
    const type = /^PETG HF/i.test(f.type) ? 'PETG-HF' : f.type;
    Object.assign(slot, { fid: f.id, spool: spool ? spool.id : null, color: firstHex(f.hex), type,
      preset: matchPreset(/matte/i.test(f.finish) && /^PLA$/i.test(type) ? 'PLA Matte' : /silk/i.test(f.finish) && /^PLA$/i.test(type) ? 'PLA Silk' : type, f.preset),
      name: `${filName(f)} ${filLine(f)}`.trim(), finish: undefined, sparkle: undefined });
    const S = setup();
    if (load && spool && S && S.printer) fil().then(A => A.load(spool.id, S.printer, slot.slot)).catch(() => {});
  }

  // under each toolhead: its nozzle, what the printer has loaded there, and the library filament / spool
  function decorate() {
    const S = setup();
    const heads = (S && S.heads) || [];
    document.querySelectorAll('#materials .mat-row[data-slot]').forEach(row => {
      const n = Number(row.dataset.slot), slot = state.slots.find(s => s.slot === n);
      if (!slot) return;
      const h = heads.find(x => x.index === n - 1);
      const ld = P.loaded.find(x => x && x.index === n - 1);
      const ldText = ld && ld.loaded && ld.type && ld.type !== 'NONE' ? `<span class="ms-dot" style="background:${esc(ld.color || '#888')}"></span>${esc([ld.vendor !== 'NONE' ? ld.vendor : '', ld.type, ld.subType !== 'NONE' ? ld.subType : ''].filter(Boolean).join(' '))}` : ld ? '<span class="muted">nothing loaded</span>' : '';
      const sub = document.createElement('div');
      sub.className = 'mat-sub';
      sub.innerHTML = `${h ? `<span class="ms-nz${h.hardened ? ' hard' : ''}" title="The nozzle on T${n}, read from ${esc(S.printer || 'the printer')}">${esc(nozzleText(h))}</span>` : ''}
        <button type="button" class="link small ms-pick" title="Pick T${n}’s filament from your Filament library">Library…</button>
        ${slot.fid ? `<span class="ms-lib" title="From your Filament library">📚 ${esc(slot.name || '')}${slot.spool ? ` <span class="muted">#${esc(slot.spool)}</span>` : ''}</span>` : ''}
        ${ldText ? `<span class="ms-ld" title="What ${esc(S.printer || 'the printer')} reports loaded on T${n}">Loaded: ${ldText}</span>` : ''}`;
      row.after(sub);
      sub.querySelector('.ms-pick').onclick = async () => {
        const r = await pickFilament({ title: `Filament for T${n}`, near: slot.color, type: slot.type, slotNo: n });
        if (!r) return;
        if (!isEditing()) startEdit();
        applyFilament(slot, r.filament, r.spool, { load: r.load });
        renderMaterials();
      };
    });
  }

  // ------------------------------------------------------------------ library picker
  let pickDlg = null;
  function pickFilament({ title = 'Pick a filament', near = null, type = '', slotNo = null, spoolOnly = false, keep = [] } = {}) {
    return new Promise(async (resolve) => {
      let A, list;
      try { A = await fil(); list = A.list(keep); } catch (e) { toast(String(e.message || e), 6000); return resolve(null); }
      if (!list.length) { toast('Your Filament library has no spools on hand yet. Add them in Filament (top right).', 6000); return resolve(null); }
      if (!pickDlg) { pickDlg = document.createElement('dialog'); pickDlg.className = 'libpick'; pickDlg.setAttribute('aria-label', 'Pick a filament from your library'); document.body.appendChild(pickDlg); }
      const S = setup();
      const types = [...new Set(list.map(f => f.type))].sort(), brands = [...new Set(list.map(f => f.brand))].sort((a, b) => a.localeCompare(b));
      const fams = [...new Set(list.flatMap(f => f.fams || []))];
      const st = { q: '', type: '', brand: '', fam: '', near: near ? firstHex(near) : '', byColor: !!near, open: null };
      const done = (v) => { resolve(v); pickDlg.close(); };
      pickDlg.innerHTML = `<form method="dialog" class="lp">
        <header><h2>${esc(title)}</h2><button class="x" value="cancel" aria-label="Close">×</button></header>
        <div class="lp-filters">
          <input type="search" id="lpQ" placeholder="Search color, name, type, brand…" aria-label="Search your filament">
          <select id="lpType" aria-label="Type"><option value="">All types</option>${types.map(t => `<option>${esc(t)}</option>`).join('')}</select>
          <select id="lpBrand" aria-label="Brand"><option value="">All brands</option>${brands.map(t => `<option>${esc(t)}</option>`).join('')}</select>
          <label class="lp-near" title="Sort by how close each filament's color is to this one"><input type="checkbox" id="lpBy" ${st.byColor ? 'checked' : ''}> Closest to <input type="color" id="lpNear" value="${esc(st.near || '#888888')}"></label>
        </div>
        <div class="lp-fams">${fams.map(x => `<button type="button" class="chip" data-fam="${esc(x)}">${esc(x)}</button>`).join('')}</div>
        <div class="lp-list" id="lpList" role="list"></div>
        ${S && S.printer && slotNo && !spoolOnly ? `<label class="check small lp-load"><input type="checkbox" id="lpLoad" checked> The spool is on ${esc(S.printer)} · T${slotNo}: move it there in the library (so print usage comes off it)</label>` : ''}
      </form>`;
      const draw = () => {
        const words = st.q.toLowerCase().split(/\s+/).filter(Boolean);
        let rows = list.filter(f => {
          const hay = `${f.color} ${f.finish} ${f.type} ${f.brand} ${f.line} ${(f.fams || []).join(' ')} ${f.spools.map(s => '#' + s.id).join(' ')}`.toLowerCase();
          return words.every(w => hay.includes(w)) && (!st.type || f.type === st.type) && (!st.brand || f.brand === st.brand) && (!st.fam || (f.fams || []).includes(st.fam));
        });
        if (st.byColor && st.near) rows = rows.map(f => ({ f, d: deltaE(firstHex(f.hex), st.near) })).sort((a, b) => a.d - b.d).map(x => x.f);
        else rows.sort((a, b) => (baseT(a.type) === baseT(type) ? 0 : 1) - (baseT(b.type) === baseT(type) ? 0 : 1) || a.color.localeCompare(b.color));
        $('lpList').innerHTML = rows.slice(0, 200).map(f => `<div class="lp-item ${st.open === f.id ? 'open' : ''}" role="listitem" data-id="${esc(f.id)}">
            <button type="button" class="lp-main" data-pick="${esc(f.id)}"><span class="lp-sw" style="${esc(f.swatch)}"></span>
              <span class="lp-t"><b>${esc(filName(f))}</b><span class="muted">${esc(filLine(f))} · ${esc(f.type)}</span></span>
              <span class="lp-g">${f.spools.length} spool${f.spools.length === 1 ? '' : 's'} · ${f.remG} g${st.byColor && st.near ? ` · ΔE ${deltaE(firstHex(f.hex), st.near).toFixed(0)}` : ''}</span></button>
            ${st.open === f.id ? `<div class="lp-spools">${f.spools.map(s => `<button type="button" class="btn small" data-spool="${esc(s.id)}">#${esc(s.id)} · ${s.rem} g${s.loc ? ` · ${esc(s.loc)}` : ''}</button>`).join('')}</div>` : ''}
          </div>`).join('') || '<p class="hint">No filament matches.</p>';
      };
      const choose = (f, s) => done({ filament: f, spool: s, load: !!($('lpLoad') && $('lpLoad').checked) });
      pickDlg.onclick = (e) => {
        const fam = e.target.closest('[data-fam]');
        if (fam) { st.fam = st.fam === fam.dataset.fam ? '' : fam.dataset.fam; pickDlg.querySelectorAll('[data-fam]').forEach(b => b.classList.toggle('on', b.dataset.fam === st.fam)); return draw(); }
        const pk = e.target.closest('[data-pick]');
        if (pk) {
          const f = list.find(x => x.id === pk.dataset.pick);
          if (f.spools.length === 1) return choose(f, f.spools[0]);
          st.open = st.open === f.id ? null : f.id; return draw();
        }
        const sp = e.target.closest('[data-spool]');
        if (sp) { const f = list.find(x => x.id === st.open); return choose(f, f.spools.find(s => s.id === sp.dataset.spool)); }
      };
      $('lpQ').oninput = (e) => { st.q = e.target.value; draw(); };
      $('lpType').onchange = (e) => { st.type = e.target.value; draw(); };
      $('lpBrand').onchange = (e) => { st.brand = e.target.value; draw(); };
      $('lpBy').onchange = (e) => { st.byColor = e.target.checked; draw(); };
      $('lpNear').oninput = (e) => { st.near = e.target.value.toUpperCase(); st.byColor = true; $('lpBy').checked = true; draw(); };
      pickDlg.addEventListener('close', () => resolve(null), { once: true });
      draw();
      pickDlg.showModal();
      $('lpQ').focus();
    });
  }

  // ------------------------------------------------------------------ filament used by prints
  let usageDlg = null;
  const when = (t) => { try { return new Date(t * 1000).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); } catch { return ''; } };
  const jobName = (r) => String(r.file || 'Print').replace(/^.*\//, '').replace(/\.gcode$/i, '');
  const statusText = (r) => r.status === 'completed' ? 'Finished' : `${r.status === 'cancelled' ? 'Cancelled' : 'Stopped'} at ${Math.round((r.part || 0) * 100)}% of its filament`;
  // the spool a job's filament most likely came from: the one on that toolhead in the library, else the closest match
  function suggest(A, lib, r, f) {
    if (f.head != null) { const sid = A.spoolAt(r.printer, f.head + 1); if (sid) return sid; }
    let best = null, bd = Infinity;
    for (const fl of lib) {
      if (baseT(fl.type) !== baseT(f.type)) continue;
      const dd = f.color ? deltaE(firstHex(fl.hex), f.color) : 50;
      if (dd < bd) { bd = dd; best = fl; }
    }
    if (!best || bd > 12) return null;
    const open = best.spools.find(s => ['active', 'opened'].includes(s.status)) || best.spools[0];
    return open ? open.id : null;
  }
  function spoolLabel(lib, sid) {
    for (const f of lib) { const s = f.spools.find(x => x.id === sid); if (s) return { f, s, text: `#${s.id} ${filName(f)} · ${withType(f)} · ${s.rem} g left` }; }
    return null;
  }
  async function openUsage({ auto = false } = {}) {
    let data, A, lib;
    try { data = await api.usageList(); A = await fil(); } catch (e) { toast(String(e.message || e), 6000); return; }
    const keep = data.recent.flatMap(r => (r.applied || []).map(a => a.spool));
    lib = A.list(keep);
    if (auto && !data.pending.length) return;
    if (!usageDlg) { usageDlg = document.createElement('dialog'); usageDlg.className = 'usage'; usageDlg.setAttribute('aria-label', 'Filament used by prints'); document.body.appendChild(usageDlg); }
    const edits = {};   // key → { rows: [{ idx, grams, spool }] }
    const rowsFor = (r) => edits[r.key] || (edits[r.key] = { rows: r.filaments.map(f => {
      const a = (r.applied || []).find(x => x.idx === f.idx);
      return { idx: f.idx, grams: a ? a.grams : f.grams, spool: a ? a.spool : r.state === 'pending' ? suggest(A, lib, r, f) : null };
    }) });
    const editing = new Set(data.pending.map(r => r.key));
    const card = (r) => {
      const ed = editing.has(r.key), E = rowsFor(r);
      return `<section class="us-job ${r.state}" data-key="${esc(r.key)}">
        <h3>${esc(jobName(r))}</h3>
        <p class="muted">${esc(r.printer)} · ${esc(statusText(r))}${r.end ? ` · ${esc(when(r.end))}` : ''}${r.state === 'skipped' ? ' · <b>not counted</b>' : ''}</p>
        ${r.filaments.map((f, i) => {
          const row = E.rows[i], lab = row.spool ? spoolLabel(lib, row.spool) : null;
          return `<div class="us-row" data-i="${i}"><span class="us-sw" style="background:${esc(f.color || '#888')}"></span>
            <span class="us-what">${f.head != null ? `T${f.head + 1} · ` : ''}${esc(f.type || 'Filament')}</span>
            ${ed ? `<span class="us-gw"><input type="number" class="us-g" min="0" step="0.1" value="${row.grams}" aria-label="Grams used"> g</span>` : `<span class="us-gv">${row.grams} g</span>`}
            <span class="us-spool">${lab ? `<span class="us-ssw" style="${esc(lab.f.swatch)}"></span><span>${esc(lab.text)}${ed && row.grams > lab.s.rem ? `<br><small class="warn">More than the ${lab.s.rem} g left on it: the spool will be marked empty.</small>` : ''}</span>` : `<span class="muted">${ed ? 'No spool picked (not counted)' : r.state === 'applied' ? 'not counted' : ''}</span>`}</span>
            ${ed ? `<span class="us-btns"><button type="button" class="btn small" data-choose="${i}">${lab ? 'Change…' : 'Pick spool…'}</button>${lab ? `<button type="button" class="link small" data-none="${i}" title="Don't count this filament" aria-label="Don't count this filament">×</button>` : ''}</span>` : ''}</div>`;
        }).join('')}
        <div class="us-acts">${ed ? `<button type="button" class="btn primary small" data-apply>${r.state === 'applied' ? 'Save the change' : 'Take it off these spools'}</button>
          ${r.state === 'pending' ? '<button type="button" class="btn small" data-skip>Don’t count this print</button>' : '<button type="button" class="link small" data-cancel>Cancel</button>'}`
          : `<button type="button" class="link small" data-edit>${r.state === 'applied' ? 'Change which spools…' : 'Count it…'}</button>`}</div>
      </section>`;
    };
    const draw = () => {
      const pend = data.recent.filter(r => r.state === 'pending'), done = data.recent.filter(r => r.state !== 'pending');
      usageDlg.innerHTML = `<div class="us">
        <header><h2>Filament used by prints</h2><button class="x" data-close aria-label="Close">×</button></header>
        <p class="hint">When a print on your printers ends, it shows here. Pick the spool each filament came from and its grams come off that spool in your Filament library. Stopped prints count the share they used. Nothing is sent to the printer.</p>
        ${pend.length ? pend.map(card).join('') : '<p class="muted">No prints waiting.</p>'}
        ${done.length ? `<details ${pend.length ? '' : 'open'}><summary>Earlier prints (${done.length})</summary>${done.map(card).join('')}</details>` : ''}
        <footer><label class="check small"><input type="checkbox" id="usPrompt" ${data.prompt ? 'checked' : ''}> Ask me which spools after every print</label>
          <span class="muted small">Turn tracking off in Filament library › Settings.</span>
          <button type="button" class="link small" id="usCheck">Check the printers now</button></footer></div>`;
    };
    const rec = (el) => data.recent.find(r => r.key === el.closest('[data-key]').dataset.key);
    usageDlg.onclick = async (e) => {
      const t = e.target;
      if (t.closest('[data-close]')) return usageDlg.close();
      if (t.id === 'usCheck') { t.disabled = true; await api.usageCheck(); data = await api.usageList(); data.pending.forEach(r => editing.add(r.key)); lib = A.list(keep); return draw(); }
      const host = t.closest('[data-key]'); if (!host) return;
      const r = rec(host), E = rowsFor(r);
      const ch = t.closest('[data-choose]');
      if (ch) {
        const i = +ch.dataset.choose, f = r.filaments[i];
        const got = await pickFilament({ title: `Which spool did ${f.type || 'this filament'}${f.head != null ? ` on T${f.head + 1}` : ''} come from?`, near: f.color, type: f.type, spoolOnly: true, keep });
        if (got && got.spool) { E.rows[i].spool = got.spool.id; lib = A.list(keep); }
        return draw();
      }
      if (t.closest('[data-none]')) { E.rows[+t.closest('[data-none]').dataset.none].spool = null; return draw(); }
      if (t.closest('[data-edit]')) { editing.add(r.key); return draw(); }
      if (t.closest('[data-cancel]')) { editing.delete(r.key); delete edits[r.key]; return draw(); }
      if (t.closest('[data-skip]')) {
        await api.usageResolve(r.key, null);
        Object.assign(r, { state: 'skipped', applied: [] }); editing.delete(r.key); return draw();
      }
      if (t.closest('[data-apply]')) {
        host.querySelectorAll('.us-row').forEach(el => { const g = el.querySelector('.us-g'); if (g) E.rows[+el.dataset.i].grams = Math.max(0, +g.value || 0); });
        const note = `${jobName(r)} on ${r.printer}`;
        try {
          // a change: give back what the earlier choice took, then take the new amounts
          if (r.state === 'applied' && r.applied.length) A.giveBack(r.applied.map(a => ({ spool: a.spool, grams: a.grams, note })));
          const items = E.rows.filter(x => x.spool && x.grams > 0);
          A.use(items.map(x => ({ spool: x.spool, grams: x.grams, note })));
          const applied = items.map(x => ({ idx: x.idx, spool: x.spool, grams: x.grams }));
          const out = await api.usageResolve(r.key, applied.length ? applied : null);
          Object.assign(r, { state: out ? out.state : 'applied', applied });
          editing.delete(r.key); delete edits[r.key];
          lib = A.list(keep);
          toast(applied.length ? `Took ${applied.reduce((t2, a) => t2 + a.grams, 0).toFixed(1).replace(/\.0$/, '')} g off ${applied.length} spool${applied.length === 1 ? '' : 's'} for “${jobName(r)}”.` : `“${jobName(r)}” isn’t counted.`, 5000);
        } catch (err) { toast(String(err.message || err), 6000); }
        return draw();
      }
    };
    // typed grams are kept when the list is drawn again (picking a spool)
    usageDlg.oninput = (e) => {
      if (!e.target.classList.contains('us-g')) return;
      const host = e.target.closest('[data-key]'), row = e.target.closest('.us-row');
      rowsFor(rec(host)).rows[+row.dataset.i].grams = Math.max(0, +e.target.value || 0);
    };
    usageDlg.onchange = async (e) => { if (e.target.id === 'usPrompt') { data.prompt = await api.usageSetting(e.target.checked); } };
    draw();
    if (!usageDlg.open) usageDlg.showModal();
  }
  // tracking turned on or off (Filament library › Settings)
  if (api.onUsageTrack) api.onUsageTrack((m) => { P.track = !!(m && m.on); renderPrinter(); if (!P.track && usageDlg && usageDlg.open) usageDlg.close(); });
  // a print ended: ask (unless another window is open: then a note says so)
  if (api.onUsagePending) api.onUsagePending((m) => {
    if (document.querySelector('dialog[open]')) { toast(`${m.count} print${m.count === 1 ? '' : 's'} finished: click “Filament used by prints…” under Toolheads to count the filament.`, 8000); return; }
    openUsage({ auto: true });
  });

  // ------------------------------------------------------------------ start
  async function init() {
    try {
      const c = await api.printerChoices();
      P.printers = c.printers || [];
      state.info = { ...state.info, printerSetup: c.setup };
      renderPrinter(); drawLayers();
      // read the picked printer again in the background (its nozzles or loaded filament may have changed)
      if (c.setup && c.setup.printer && P.printers.includes(c.setup.printer)) selectPrinter(c.setup.printer, { quiet: true });
      // prints that ended while the app was closed
      const u = await api.usageList();
      if (P.track !== !!u.track) { P.track = !!u.track; renderPrinter(); }
      if (u.track && u.prompt && u.pending.length) setTimeout(() => { if (!document.querySelector('dialog[open]')) openUsage({ auto: true }); }, 4000);
    } catch (e) { console.warn('printer setup', e); }
  }
  return { init, renderPrinter, decorate, pickFilament, openUsage, selectPrinter, refreshPrinters: async () => { const c = await api.printerChoices(); P.printers = c.printers || []; renderPrinter(); } };
}
