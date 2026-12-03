// Color mixer window: the colors you can make from the filaments you have (renderer/mixer.js does the math).
//   Layer blends  every blend of 2 or 3 filaments (Snapmaker Orca "Full Spectrum" mixes), in 10 % steps
//   Find a color  pick the color you want; the closest blends you can make, with how close they are
//   Top coat      an opaque base glazed with 1–8 thin layers of a see-through filament (each filament's TD)
// A blend can be added to the open print as a new mixed filament, optionally printing an object or part with it.
// Spools from the library can join in; adding a blend that uses one loads it on a toolhead you pick.
const M = window.Mixer;

export function initMixer(d) {
  const { $, esc, api, state, toast, prepare, renderMaterials, matchPreset } = d;
  const X = { prep: null, lib: new Set(), sel: null, tab: 'blend', three: false, mixMat: false, target: '#E07A2F', base: '', top: '', lh: 0.12, loadOn: {}, slotUndo: [] };
  const dlg = $('mixerDialog');

  // ---------------------------------------------------------------- the filaments to mix
  const finishWord = (s) => ({ translucent: 'Translucent', matte: 'Matte', silk: 'Silk', galaxy: 'Galaxy', chrome: 'Metallic' }[s.finish]
    || (/semi[- ]?(translucent|transparent)/i.test(s.preset || '') ? 'Semi-Translucent' : /translucent|transparent|clear/i.test(s.preset || '') ? 'Translucent' : /matte/i.test(s.preset || '') ? 'Matte' : /silk/i.test(s.preset || '') ? 'Silk' : 'Standard'));
  const tdKeyTool = (hex, type) => `th:${String(hex).toUpperCase()}:${String(type || 'PLA').replace(/[^A-Za-z0-9 _.-]/g, '').slice(0, 20)}`;
  function sources() {
    const p = X.prep;
    if (!p) return [];
    const td = p.td || {};
    const nPhys = p.nPhys || state.slots.length;
    const tools = state.slots.filter(s => s.slot <= Math.max(nPhys, 1)).map(s => {
      const f = { hex: String(s.color).slice(0, 7).toUpperCase(), type: s.type, finish: finishWord(s) };
      const key = tdKeyTool(f.hex, f.type);
      return { key: `T${s.slot}`, slot: s.slot, label: `T${s.slot}`, name: (s.preset || s.type || '').replace(/@.*$/, '').trim(), ...f, tdKey: key, td: td[key] || M.defaultTD(f), tdSet: td[key] != null };
    });
    const lib = p.library.filter(f => X.lib.has(f.id)).map(f => {
      const key = `lib:${f.id}`.slice(0, 80);
      return { key: `L${f.id}`, lib: f, label: 'Library', name: f.name, hex: String(f.hex).toUpperCase(), type: f.type, finish: f.finish, tdKey: key, td: td[key] || M.defaultTD(f), tdSet: td[key] != null };
    });
    return tools.concat(lib);
  }
  const srcOf = (key) => sources().find(s => s.key === key);
  const fam = (s) => M.family(s.type);
  const pairOk = (list) => X.mixMat || new Set(list.map(fam)).size === 1;
  const recipeText = (parts) => parts.map(p => { const s = srcOf(p.key); return `${s ? (s.slot ? s.label : s.name) : p.key} ${Math.round(p.pct)}%`; }).join(' + ');
  // multicolor spools (gradient, dual/tri color, rainbow, color change) aren't one color, so they can't be mixed like one
  const solid = (f) => !/gradient|color ?change|rainbow|multi|dual|tri[- ]?colou?r|tri[- ]?color|chameleon/i.test(`${f.finish || ''} ${f.name || ''}`);
  const dot = (hex) => `<i class="mx-dot" style="background:${esc(hex)}"></i>`;

  function renderSources() {
    const list = sources();
    const libAll = X.prep ? X.prep.library : [];
    $('mxSources').innerHTML = list.map(s => `<div class="mx-src ${s.lib ? 'lib' : ''}">
        <span class="mx-sw" style="background:${esc(s.hex)}"></span>
        <div class="mx-src-t"><b>${s.slot ? esc(s.label) : 'Spool'}</b> <span>${esc(s.name || s.type)}</span><small>${esc(s.type)} · ${esc(s.finish)} · ${esc(s.hex)}${s.lib ? ' · not loaded' : ''}</small></div>
        ${s.lib ? `<button type="button" class="mx-x" data-unlib="${esc(s.lib.id)}" aria-label="Remove ${esc(s.name)}" title="Leave this spool out">×</button>` : ''}
      </div>`).join('') || '<p class="hint">No filaments yet.</p>';
    $('mxLibCount').textContent = libAll.length ? `${X.lib.size ? `${X.lib.size} added · ` : ''}${libAll.length} in your library` : 'Your library is empty';
    const q = $('mxLibSearch').value.trim().toLowerCase();
    const fams = new Set(list.filter(s => s.slot).map(fam));
    const pool = libAll.filter(f => solid(f) && (!q || `${f.name} ${f.type} ${f.finish}`.toLowerCase().includes(q)) && (X.mixMat || !fams.size || fams.has(M.family(f.type))));
    $('mxLibList').innerHTML = pool.slice(0, 120).map(f => `<label class="mx-lib"><input type="checkbox" data-lib="${esc(f.id)}" ${X.lib.has(f.id) ? 'checked' : ''}>
      <span class="mx-sw sm" style="background:${esc(f.hex)}"></span><span class="grow">${esc(f.name)} <small>${esc(f.type)} · ${esc(f.finish || 'Standard')}</small></span></label>`).join('') || '<p class="hint">No spools match.</p>';
  }
  $('mxSources').addEventListener('click', (e) => { const b = e.target.closest('[data-unlib]'); if (b) { X.lib.delete(b.dataset.unlib); renderAll(); } });
  $('mxLibList').addEventListener('change', (e) => {
    const c = e.target.closest('[data-lib]');
    if (!c) return;
    if (c.checked) { if (X.lib.size >= 10) { c.checked = false; toast('Up to 10 spools at a time.', 3000); return; } X.lib.add(c.dataset.lib); } else X.lib.delete(c.dataset.lib);
    renderAll();
  });
  $('mxLibSearch').addEventListener('input', renderSources);
  $('mxLibToggle').addEventListener('click', () => { const open = $('mxLibBox').classList.toggle('hidden') === false; $('mxLibToggle').setAttribute('aria-expanded', open); if (open) $('mxLibSearch').focus(); });

  // ---------------------------------------------------------------- tabs
  function setTab(t) {
    X.tab = t;
    for (const [id, k] of [['mxTabBlend', 'blend'], ['mxTabFind', 'find'], ['mxTabCoat', 'coat']]) $(id).setAttribute('aria-selected', String(k === t));
    $('mxBlend').classList.toggle('hidden', t !== 'blend');
    $('mxFind').classList.toggle('hidden', t !== 'find');
    $('mxCoat').classList.toggle('hidden', t !== 'coat');
    $('mxPick').classList.toggle('hidden', t === 'coat' || !X.sel);
    renderTab();
  }
  $('mxTabBlend').onclick = () => setTab('blend');
  $('mxTabFind').onclick = () => setTab('find');
  $('mxTabCoat').onclick = () => setTab('coat');

  // ---------------------------------------------------------------- layer blends
  function tile(parts, hex, extra = '') {
    const sig = parts.map(p => `${p.key}:${p.pct}`).join(',');
    const on = X.sel && X.sel.parts.map(p => `${p.key}:${p.pct}`).join(',') === sig;
    return `<button type="button" class="mx-tile ${on ? 'on' : ''}" data-pick="${esc(sig)}" style="background:${esc(hex)}" title="${esc(recipeText(parts))} · ${esc(hex)}${extra ? ' · ' + esc(extra) : ''}"><span>${parts.length === 2 ? parts[1].pct + '%' : ''}</span></button>`;
  }
  function renderBlend() {
    const src = sources();
    if (src.length < 2) { $('mxBlendList').innerHTML = '<p class="hint">Blends need at least two filaments. Add spools from your library on the left.</p>'; return; }
    let html = '';
    for (let i = 0; i < src.length; i++) for (let j = i + 1; j < src.length; j++) {
      const a = src[i], b = src[j];
      if (!pairOk([a, b])) continue;
      const tiles = [];
      for (let p = 10; p < 100; p += 10) {
        const parts = [{ key: a.key, pct: 100 - p }, { key: b.key, pct: p }];
        tiles.push(tile(parts, M.blend([{ hex: a.hex, pct: 100 - p }, { hex: b.hex, pct: p }])));
      }
      html += `<div class="mx-pair"><div class="mx-pl">${dot(a.hex)}<b>${esc(a.slot ? a.label : a.name)}</b> <span>+</span> ${dot(b.hex)}<b>${esc(b.slot ? b.label : b.name)}</b></div>
        <div class="mx-strip"><span class="mx-end" style="background:${esc(a.hex)}" title="${esc(a.name)} on its own"></span>${tiles.join('')}<span class="mx-end" style="background:${esc(b.hex)}" title="${esc(b.name)} on its own"></span></div></div>`;
    }
    if (X.three && src.length >= 3) {
      for (let i = 0; i < src.length; i++) for (let j = i + 1; j < src.length; j++) for (let k = j + 1; k < src.length; k++) {
        const t = [src[i], src[j], src[k]];
        if (!pairOk(t)) continue;
        const tiles = [];
        for (let a = 20; a < 100; a += 20) for (let b = 20; a + b < 100; b += 20) {
          const c = 100 - a - b;
          const parts = [{ key: t[0].key, pct: a }, { key: t[1].key, pct: b }, { key: t[2].key, pct: c }];
          tiles.push(tile(parts, M.blend([{ hex: t[0].hex, pct: a }, { hex: t[1].hex, pct: b }, { hex: t[2].hex, pct: c }]), `${a}/${b}/${c}`));
        }
        html += `<div class="mx-pair"><div class="mx-pl">${t.map(s => `${dot(s.hex)}<b>${esc(s.slot ? s.label : s.name)}</b>`).join(' <span>+</span> ')}</div><div class="mx-strip three">${tiles.join('')}</div></div>`;
      }
    }
    $('mxBlendList').innerHTML = html || '<p class="hint">These filaments are different materials. Tick “Mix different materials” to see their blends anyway.</p>';
  }
  $('mxThree').onchange = (e) => { X.three = e.target.checked; renderBlend(); };
  $('mxMixMat').onchange = (e) => { X.mixMat = e.target.checked; renderAll(); };
  function pickFrom(sig) {
    const parts = sig.split(',').map(x => { const [key, pct] = x.split(':'); return { key, pct: +pct }; });
    select(parts);
  }
  $('mxBlendList').addEventListener('click', (e) => { const t = e.target.closest('[data-pick]'); if (t) pickFrom(t.dataset.pick); });

  // ---------------------------------------------------------------- find a color
  function renderFind() {
    $('mxTarget').value = X.target; $('mxTargetHex').value = X.target.toUpperCase();
    const src = sources();
    const groups = X.mixMat ? [src] : [...new Set(src.map(fam))].map(f => src.filter(s => fam(s) === f));
    let best = [];
    for (const g of groups) if (g.length) best = best.concat(M.closest(X.target, g, { count: 8 }));
    best.sort((a, b) => a.dE - b.dE);
    best = best.slice(0, best.length && best[0].dE >= 12 ? 3 : 8);   // when nothing is close, a few are enough
    const word = (dE) => (dE < 3 ? 'a match' : dE < 6 ? 'very close' : dE < 12 ? 'close' : dE < 25 ? 'in the same family' : 'far off');
    $('mxFindList').innerHTML = best.map(c => {
      const sig = c.parts.map(p => `${p.key}:${p.pct}`).join(',');
      return `<button type="button" class="mx-find ${X.sel && X.sel.parts.map(p => `${p.key}:${p.pct}`).join(',') === sig ? 'on' : ''}" data-pick="${esc(sig)}">
        <span class="mx-vs"><i style="background:${esc(X.target)}" title="The color you want"></i><i style="background:${esc(c.hex)}" title="What you can make"></i></span>
        <span class="grow"><b>${esc(c.parts.length === 1 ? `${recipeText(c.parts).replace(/ 100%$/, '')} on its own` : recipeText(c.parts))}</b><small>${esc(c.hex)} · ${word(c.dE)} (ΔE ${c.dE.toFixed(1)})</small></span></button>`;
    }).join('') || '<p class="hint">Add filaments to mix on the left.</p>';
    // nothing close: which spools from the library would get there (same material as what you mix)
    const note = $('mxFindNote');
    note.innerHTML = '';
    if (best.length && best[0].dE >= 6 && X.prep && X.prep.library.length) {
      const fams = new Set(src.map(fam));
      const pool = X.prep.library.filter(f => solid(f) && !X.lib.has(f.id) && (X.mixMat || fams.has(M.family(f.type))));
      const groupSrc = X.mixMat ? src : src.filter(s => fam(s) === fam(src[0]));
      const sug = M.spoolsFor(X.target, groupSrc, pool, { count: 3 });
      note.innerHTML = sug.length ? `<b>Get closer with a spool you have:</b> ${sug.map(x => `<button type="button" class="mx-sug" data-addlib="${esc(x.spool.id)}" title="Add it to the filaments to mix">
          <i style="background:${esc(x.spool.hex)}"></i>${esc(x.spool.name)} <small>→ ${x.dE < 3 ? 'a match' : x.dE < 6 ? 'very close' : 'close'} (ΔE ${x.dE.toFixed(1)})</small></button>`).join('')}`
        : 'Nothing you have gets very close, and no spool in your library would help much.';
    }
  }
  $('mxTarget').oninput = (e) => { X.target = e.target.value; renderFind(); };
  $('mxTargetHex').onchange = (e) => { const v = e.target.value.trim(); if (/^#?[0-9a-f]{6}$/i.test(v)) { X.target = (v[0] === '#' ? v : '#' + v).toUpperCase(); renderFind(); } };
  $('mxFindList').addEventListener('click', (e) => { const t = e.target.closest('[data-pick]'); if (t) pickFrom(t.dataset.pick); });
  $('mxFindNote').addEventListener('click', (e) => { const b = e.target.closest('[data-addlib]'); if (b) { X.lib.add(b.dataset.addlib); renderAll(); } });

  // ---------------------------------------------------------------- top coat
  function renderCoat() {
    const src = sources();
    if (src.length < 2) { $('mxCoatBody').innerHTML = '<p class="hint">A top coat needs two filaments. Add spools from your library on the left.</p>'; return; }
    if (!srcOf(X.base) || !srcOf(X.top) || X.base === X.top) {
      // the most see-through one on top of the most opaque
      const byTd = [...src].sort((a, b) => a.td - b.td);
      X.base = byTd[0].key; X.top = byTd[byTd.length - 1].key;
    }
    const base = srcOf(X.base), top = srcOf(X.top);
    const steps = M.glazeSteps(base.hex, top.hex, top.td, X.lh, 8);
    const opt = (sel) => src.map(s => `<option value="${esc(s.key)}" ${s.key === sel ? 'selected' : ''}>${esc(s.slot ? `${s.label} ${s.name}` : s.name)} (${esc(s.hex)})</option>`).join('');
    const tdRow = (s) => `<div class="mx-td"><span class="mx-sw sm" style="background:${esc(s.hex)}"></span><b class="grow">${esc(s.slot ? `${s.label} ${s.name}` : s.name)}</b>
        <span class="mx-op">${M.opacityWord(s.td)}</span>
        <input type="range" min="0.2" max="30" step="0.1" value="${s.td}" data-td="${esc(s.key)}" aria-label="TD of ${esc(s.name)}">
        <input type="number" min="0.1" max="100" step="0.1" value="${s.td}" data-tdn="${esc(s.key)}" aria-label="TD in mm"> mm
        ${s.tdSet ? `<button type="button" class="link small" data-tdreset="${esc(s.key)}" title="Back to the app's guess from the finish and color">guess</button>` : '<small class="muted">guessed</small>'}</div>`;
    $('mxCoatBody').innerHTML = `
      <div class="mx-coat-pick">
        <label class="field"><span>Base (printed underneath)</span><select data-coat="base">${opt(X.base)}</select></label>
        <button type="button" class="btn small" id="mxSwap" title="Swap base and top coat">⇄</button>
        <label class="field"><span>Top coat (thin layers over it)</span><select data-coat="top">${opt(X.top)}</select></label>
        <div class="field"><span>Layer height</span><div class="mx-seg">${[0.08, 0.12, 0.16, 0.2].map(v => `<button type="button" class="chip" data-lh="${v}" aria-pressed="${v === X.lh}">${v.toFixed(2)} mm</button>`).join('')}</div></div>
      </div>
      <p class="mx-coat-note"><b>${top.td >= 4.5 ? 'See-through top coat' : 'Mostly opaque top coat'}:</b> print ${esc(base.slot ? `${base.label} (${base.name})` : base.name)} underneath, then cover it with 1 to 8 thin layers of ${esc(top.slot ? `${top.label} (${top.name})` : top.name)} (TD ${top.td} mm). ${top.td < 2 ? 'This top coat hides the base within a layer or two, so only a hint of the base shows.' : 'The base shows through less with every layer.'}</p>
      <div class="mx-coat-strip" style="background:linear-gradient(90deg, ${steps.map(s => s.hex).join(', ')})"></div>
      <div class="mx-coat">${steps.map(s => `<button type="button" class="mx-ctile" data-copy="${esc(s.hex)}" title="Click to copy ${esc(s.hex)}">
          <span class="mx-csw" style="background:${esc(s.hex)}"><em>${s.layers ? `+${s.layers}L` : 'BASE'}</em></span>
          <b>${esc(s.hex)}</b><small>${s.thickness.toFixed(2)} mm · ${Math.round(s.base * 100)}% base</small></button>`).join('')}</div>
      <h3 class="mx-h3">Transmission distance (TD)</h3>
      <p class="hint">How thick a filament has to be before you can't see through it, as HueForge measures it. The app guesses it from the finish and color; print a test swatch (or use a TD meter) and set the real value here. It's remembered for each filament.</p>
      ${tdRow(base)}${tdRow(top)}
      <p class="hint">To print it: in Snapmaker Orca, add a height range modifier for the top layers of the part and set it to the top-coat filament.</p>`;
  }
  async function saveTd(key, td) {
    const s = srcOf(key);
    if (!s) return;
    try { X.prep.td = await api.mixerTd({ key: s.tdKey, td }); } catch (e) { toast(String(e.message || e), 4000); }
    renderCoat();
  }
  $('mxCoatBody').addEventListener('input', (e) => {
    const r = e.target.closest('[data-td]');
    if (r) { const n = $('mxCoatBody').querySelector(`[data-tdn="${CSS.escape(r.dataset.td)}"]`); if (n) n.value = r.value; }
  });
  $('mxCoatBody').addEventListener('change', (e) => {
    const c = e.target.closest('[data-coat]');
    if (c) { if (c.dataset.coat === 'base') X.base = c.value; else X.top = c.value; if (X.base === X.top) [X.base, X.top] = [X.top, sources().find(s => s.key !== X.top).key]; renderCoat(); return; }
    const r = e.target.closest('[data-td]'), n = e.target.closest('[data-tdn]');
    if (r) saveTd(r.dataset.td, +r.value);
    else if (n && +n.value >= 0.1) saveTd(n.dataset.tdn, +n.value);
  });
  $('mxCoatBody').addEventListener('click', (e) => {
    if (e.target.closest('#mxSwap')) { [X.base, X.top] = [X.top, X.base]; renderCoat(); return; }
    const lh = e.target.closest('[data-lh]'); if (lh) { X.lh = +lh.dataset.lh; renderCoat(); return; }
    const rs = e.target.closest('[data-tdreset]'); if (rs) { saveTd(rs.dataset.tdreset, null); return; }
    const cp = e.target.closest('[data-copy]'); if (cp) { navigator.clipboard.writeText(cp.dataset.copy).then(() => toast(`Copied ${cp.dataset.copy}`, 2000)).catch(() => {}); }
  });

  // ---------------------------------------------------------------- the chosen blend: fine-tune and add to the print
  function select(parts) {
    X.sel = { parts: parts.map(p => ({ ...p })) };
    // spools from the library need a toolhead: one the model doesn't use, else the first not in the blend
    const used = new Set(state.analysis?.totals.extrudersUsed || []);
    const inBlend = new Set(parts.map(p => srcOf(p.key)?.slot).filter(Boolean));
    const nPhys = X.prep.nPhys || state.slots.length;
    const free = state.slots.filter(s => s.slot <= nPhys && !inBlend.has(s.slot));
    for (const p of parts) {
      const s = srcOf(p.key);
      if (s && s.lib && !X.loadOn[p.key]) {
        const taken = new Set(Object.values(X.loadOn));
        const pick = free.find(x => !used.has(x.slot) && !taken.has(x.slot)) || free.find(x => !taken.has(x.slot));
        if (pick) X.loadOn[p.key] = pick.slot;
      }
    }
    renderPick(); renderTab();
  }
  function renderPick() {
    const box = $('mxPick');
    box.classList.toggle('hidden', !X.sel || X.tab === 'coat');
    if (!X.sel) return;
    const parts = X.sel.parts.map(p => ({ ...p, s: srcOf(p.key) })).filter(p => p.s);
    if (parts.length < 1) { X.sel = null; box.classList.add('hidden'); return; }
    const hexParts = parts.map(p => ({ hex: p.s.hex, pct: p.pct }));
    const look = M.blend(hexParts), orca = M.orcaSwatch(hexParts);
    const p = X.prep, nPhys = p.nPhys || 0;
    const used = new Set(state.analysis?.totals.extrudersUsed || []);
    const libParts = parts.filter(x => x.s.lib);
    const plan = parts.map(x => (x.s.lib ? X.loadOn[x.key] : x.s.slot));
    const clash = new Set(plan).size !== plan.length || plan.some(v => !v);
    const objOpts = p.objects.map(o => `<option value="${esc(o.objectId)}">${esc(o.name)}</option>${o.parts.length > 1 ? o.parts.map(pt => `<option value="${esc(o.objectId)}:${esc(pt.id)}">  ${esc(o.name)} › ${esc(pt.name)}</option>`).join('') : ''}`).join('');
    const single = parts.length === 1;
    box.innerHTML = `
      <div class="mx-pick-sw"><span class="mx-big" style="background:${esc(look)}"></span><small>How it looks · ${esc(look)}</small><span class="mx-orca"><i style="background:${esc(orca)}"></i>Snapmaker Orca shows ${esc(orca)}</span></div>
      <div class="mx-pick-main">
        <div class="mx-recipe"><b>${single ? 'A filament on its own' : 'Layer blend'}</b> ${parts.map(x => `${dot(x.s.hex)}${esc(x.s.slot ? `${x.s.label} ${x.s.name}` : x.s.name)}`).join(' + ')}</div>
        ${single ? '' : `<div class="mx-sliders">${parts.map((x, i) => `<label>${dot(x.s.hex)}<span>${esc(x.s.slot ? x.s.label : x.s.name)}</span><input type="range" min="5" max="95" step="5" value="${x.pct}" data-pct="${i}" aria-label="Share of ${esc(x.s.name)}"><b>${Math.round(x.pct)}%</b></label>`).join('')}</div>`}
        ${libParts.map(x => `<label class="mx-load">Load <b>${esc(x.s.name)}</b> on <select data-load="${esc(x.key)}">${state.slots.filter(s => s.slot <= nPhys).map(s => `<option value="${s.slot}" ${X.loadOn[x.key] === s.slot ? 'selected' : ''}>T${s.slot}${used.has(s.slot) ? ' (the model uses it: its color changes)' : ''}</option>`).join('')}</select></label>`).join('')}
        ${single ? '<p class="hint">That’s one of your filaments as it is; pick a blend to add a new color.</p>' : p.canSave ? `
          <div class="mx-add">
            <label>Print with it: <select id="mxAssign"><option value="">Nothing yet (paint or assign it in Snapmaker Orca)</option>${objOpts}</select></label>
            <button type="button" class="btn primary" id="mxAddBtn" ${clash ? 'disabled' : ''}>Add to this print</button>
          </div>
          <p class="hint">${clash ? 'Each filament in the blend needs its own toolhead.' : `Adds it as a new mixed filament (filament ${nPhys + (p.mixes || []).length + 1} in Snapmaker Orca): thin layers of these filaments in turn, which blend into this color.`}</p>`
          : `<p class="hint">${state.file ? 'This file has no Snapmaker Orca filament list yet, so a blend can’t be saved into it. Set it up for your printer first (it happens when you open or prepare it).' : 'Open a model to add a blend to it.'}</p>`}
      </div>`;
  }
  // moving one share moves the others with it (in proportion), so they always add up to 100 %
  function rebalance(parts, i, v) {
    const n = parts.length;
    v = Math.max(5, Math.min(100 - 5 * (n - 1), Math.round(v / 5) * 5));
    const others = parts.map((p, k) => k).filter(k => k !== i);
    const rest = others.reduce((a, k) => a + parts[k].pct, 0) || others.length;
    parts[i].pct = v;
    let left = 100 - v;
    others.forEach((k, j) => {
      if (j === others.length - 1) { parts[k].pct = left; return; }
      const want = Math.max(5, Math.round((((parts[k].pct || 1) / rest) * (100 - v)) / 5) * 5);
      parts[k].pct = Math.min(want, left - 5 * (others.length - 1 - j));
      left -= parts[k].pct;
    });
  }
  $('mxPick').addEventListener('input', (e) => {
    const r = e.target.closest('[data-pct]');
    if (!r || !X.sel) return;
    rebalance(X.sel.parts, +r.dataset.pct, +r.value);
    // update in place (rebuilding would stop the drag)
    const parts = X.sel.parts.map(p => ({ ...p, s: srcOf(p.key) }));
    $('mxPick').querySelectorAll('[data-pct]').forEach((el) => { const k = +el.dataset.pct; if (el !== r) el.value = parts[k].pct; el.nextElementSibling.textContent = `${parts[k].pct}%`; });
    const hexParts = parts.map(p => ({ hex: p.s.hex, pct: p.pct })), look = M.blend(hexParts), orca = M.orcaSwatch(hexParts);
    $('mxPick').querySelector('.mx-big').style.background = look;
    $('mxPick').querySelector('.mx-pick-sw small').textContent = `How it looks · ${look}`;
    const o = $('mxPick').querySelector('.mx-orca'); o.lastChild.textContent = `Snapmaker Orca shows ${orca}`; o.firstChild.style.background = orca;
  });
  $('mxPick').addEventListener('change', (e) => { if (e.target.closest('[data-pct]')) renderTab(); });
  $('mxPick').addEventListener('change', (e) => { const l = e.target.closest('[data-load]'); if (l) { X.loadOn[l.dataset.load] = +l.value; renderPick(); } });
  $('mxPick').addEventListener('click', async (e) => {
    if (!e.target.closest('#mxAddBtn') || !X.sel) return;
    const parts = X.sel.parts.map(p => ({ ...p, s: srcOf(p.key) }));
    const a = $('mxAssign').value;
    const assign = a ? { objectId: a.split(':')[0], partId: a.includes(':') ? a.split(':')[1] : null } : null;
    // spools from the library go on their toolheads first (like Swap colors)
    const before = state.slots.map(s => ({ ...s }));
    const loads = [];
    for (const p of parts) {
      if (!p.s.lib) continue;
      const slot = state.slots.find(s => s.slot === X.loadOn[p.key]);
      const f = p.s.lib;
      Object.assign(slot, { color: f.hex, type: f.type, preset: f.preset || matchPreset(f.type), finish: /translucent|clear/i.test(f.finish || '') ? 'translucent' : /matte/i.test(f.finish || '') ? 'matte' : /silk/i.test(f.finish || '') ? 'silk' : undefined, name: f.name });
      loads.push(`${f.name} on T${slot.slot}`);
    }
    const mixParts = parts.map(p => ({ slot: p.s.lib ? X.loadOn[p.key] : p.s.slot, pct: p.pct }));
    try {
      const r = await api.mixerAdd({ parts: mixParts, assign });
      X.slotUndo.push(loads.length ? before : null);
      X.prep.mixes = r.mixes; X.prep.undo = true;
      $('mxUndo').classList.remove('hidden');
      dlg.close();
      state.compare = null; state.result = null;
      renderMaterials(); await prepare();
      toast(`Added the blend as filament ${r.id}${r.assigned ? ` and set ${r.assigned} to print with it` : ''}.${loads.length ? ` Loaded ${loads.join(', ')}.` : ''} ${r.assigned ? '' : 'Paint or assign it in Snapmaker Orca, or pick a part next time.'} Save it with Save as 3MF.`, 10000);
    } catch (err) {
      state.slots = before;
      toast(`Couldn’t add the blend: ${String(err.message || err).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`, 8000);
    }
  });
  $('mxUndo').onclick = async () => {
    if (!(await api.mixerUndo())) { $('mxUndo').classList.add('hidden'); return; }
    const slots = X.slotUndo.pop();
    if (slots) state.slots = slots;
    if (!X.slotUndo.length) $('mxUndo').classList.add('hidden');
    dlg.close();
    state.compare = null; state.result = null;
    renderMaterials(); await prepare();
    toast('The last blend is taken out again.', 5000);
  };
  $('mxClose').onclick = () => dlg.close();

  function renderTab() { if (X.tab === 'blend') renderBlend(); else if (X.tab === 'find') renderFind(); else renderCoat(); }
  function renderAll() { renderSources(); renderTab(); renderPick(); }

  async function open() {
    if (!api.mixerPrepare) { toast('The Color mixer isn’t part of the guided tour. Finish the tour to try it on your own models.', 5000); return; }
    if (!state.file) { toast('Open a model first: the mixer starts from its filaments.', 3500); return; }
    try { X.prep = await api.mixerPrepare(); } catch (e) { toast(String(e.message || e), 5000); return; }
    // spools no longer in the library drop out
    const ids = new Set(X.prep.library.map(f => f.id));
    for (const id of [...X.lib]) if (!ids.has(id)) X.lib.delete(id);
    $('mxUndo').classList.toggle('hidden', !X.prep.undo);
    $('mxLibBox').classList.add('hidden');
    $('mxThree').checked = X.three; $('mxMixMat').checked = X.mixMat;
    if (X.sel && X.sel.parts.some(p => !srcOf(p.key))) X.sel = null;
    dlg.showModal();
    setTab(X.tab);
    renderAll();
  }
  return { open };
}
