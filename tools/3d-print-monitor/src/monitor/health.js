// Toolhead health: early warnings for multi-toolhead printers (Snapmaker U1: T0–T3), from the printer's own live
// counters. Klipper on the U1 keeps, per toolhead (extruder, extruder1, extruder2, extruder3):
//   switch_count  toolchanges (swaps)            retry_count  toolchanges it had to try again (pick or dock)
//   error_count   toolchanges that failed         last_maintenance_count  (the printer's own maintenance mark)
// Those are lifetime totals with no dates, and klippy.log rolls over within hours, so this records them itself: every
// change becomes a dated event (a retry on T2 at 3:12 PM during "Rocket"), with daily swap/retry/error totals so
// trends can be seen. It also watches each toolhead's fans (set speed vs measured RPM) and the printer's own
// exception list. Everything is read from what the Print Monitor already receives; nothing is sent to the printer.
//
// From those it works out a level per toolhead (ok / watch / alert) with plain-English reasons, and calls onLevel
// when a toolhead gets worse, so the Print Monitor can alert (Windows, phone, email).
'use strict';
const fs = require('fs');
const path = require('path');

const TOOLS = ['extruder', 'extruder1', 'extruder2', 'extruder3'];
const DAY_KEEP = 180, EVENT_KEEP = 400;
const FAN_MIN_SPEED = 0.3, FAN_MAX_RPM = 300, FAN_SUSTAIN_MS = 8000, FAN_REPEAT_MS = 15 * 60e3;
const LEVELS = ['ok', 'watch', 'alert'];

const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const pct = (a, b) => (b > 0 ? (100 * a) / b : 0);
const fmtPct = (p) => (p >= 10 ? Math.round(p) : p >= 1 ? p.toFixed(1) : p.toFixed(2)).toString() + '%';

function counters(st) {
  if (!st) return null;
  const s = num(st.switch_count), r = num(st.retry_count), e = num(st.error_count);
  if (s == null && r == null && e == null) return null;
  return { swaps: s || 0, retries: r || 0, errors: e || 0, maint: num(st.last_maintenance_count) || 0 };
}
function blankTool() { return { last: null, since: null, cleaned: null, days: {}, events: [], level: 'ok', fan: {} }; }

class ToolheadHealth {
  // file: where the history is kept; onLevel({ printerId, printer, tool, level, was, reasons }) when a toolhead gets worse
  constructor({ file, onLevel = () => {}, now = () => Date.now(), log = () => {} }) {
    Object.assign(this, { file, onLevel, now, log });
    this.data = { printers: {} };
    try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); if (d && d.printers && typeof d.printers === 'object') this.data = d; } catch {}
    this.saveTimer = null;
  }
  printer(id, name) {
    const p = this.data.printers[id] || (this.data.printers[id] = { name: name || id, tools: {}, faults: [] });
    if (name) p.name = name;
    return p;
  }
  tool(p, i) { return p.tools[i] || (p.tools[i] = blankTool()); }
  save(soon = true) {
    if (!soon) return this.writeNow();
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => { this.saveTimer = null; this.writeNow(); }, 5000);
    if (this.saveTimer.unref) this.saveTimer.unref();
  }
  writeNow() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.data));
      fs.renameSync(this.file + '.tmp', this.file);
    } catch (e) { this.log(`toolhead health: saving: ${e.message}`); }
  }
  flush() { if (this.saveTimer) { clearTimeout(this.saveTimer); this.saveTimer = null; } this.writeNow(); }

  // the latest status from a printer (Moonraker objects). job: the file printing now, if any
  update(printerId, name, status, job = '') {
    if (!status) return;
    const t = this.now(), p = this.printer(printerId, name);
    let changed = false;
    TOOLS.forEach((obj, i) => {
      const c = counters(status[obj]);
      if (!c) return;
      const th = this.tool(p, i);
      if (!th.since) th.since = { at: t, ...c };
      const prev = th.last, prevAt = th.lastAt || 0;
      th.last = c; th.lastAt = t;
      // counts that changed while the app wasn't watching (closed, or the printer was off its network) have no exact time
      const away = prev && prevAt && t - prevAt > 10 * 60e3 ? prevAt : 0;
      const when = away ? ` (between ${new Date(away).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} and now, while the app wasn’t watching)` : '';
      if (!prev) { changed = true; return; }
      // a counter that went down: the printer was reset or replaced; start again from here
      if (c.swaps < prev.swaps || c.retries < prev.retries || c.errors < prev.errors) {
        th.events.push({ t, kind: 'reset', note: 'The printer’s counters started again from zero (reset or firmware change).' });
        th.since = { at: t, ...c }; th.cleaned = null; changed = true; return;
      }
      const d = { s: c.swaps - prev.swaps, r: c.retries - prev.retries, e: c.errors - prev.errors };
      if (!d.s && !d.r && !d.e) { if (away) changed = true; return; }
      const day = th.days[dayKey(t)] || (th.days[dayKey(t)] = { s: 0, r: 0, e: 0 });
      day.s += d.s; day.r += d.r; day.e += d.e;
      if (d.r > 0) th.events.push({ t, kind: 'retry', n: d.r, job: away ? '' : job, away: away || undefined, note: `${d.r === 1 ? 'A toolchange' : `${d.r} toolchanges`} had to be tried again${when}` });
      if (d.e > 0) th.events.push({ t, kind: 'error', n: d.e, job: away ? '' : job, away: away || undefined, note: `${d.e === 1 ? 'A toolchange' : `${d.e} toolchanges`} failed${when}` });
      changed = true;
    });
    // fans: a fan told to run that reports almost no RPM (stalled, blocked by a string of plastic, or unplugged)
    TOOLS.forEach((_obj, i) => {
      for (const [fanObj, label] of [[`heater_fan e${i}_nozzle_fan`, 'hotend fan'], [`fan_generic e${i}_fan`, 'part cooling fan']]) {
        const f = status[fanObj];
        if (!f) continue;
        const speed = num(f.speed), rpm = num(f.rpm);
        if (speed == null || rpm == null) continue;
        const th = this.tool(p, i), st = th.fan[fanObj] || (th.fan[fanObj] = { lowSince: 0, lastEvent: 0 });
        if (speed >= FAN_MIN_SPEED && rpm < FAN_MAX_RPM) {
          if (!st.lowSince) st.lowSince = t;
          if (t - st.lowSince >= FAN_SUSTAIN_MS && t - st.lastEvent >= FAN_REPEAT_MS) {
            st.lastEvent = t;
            th.events.push({ t, kind: 'fan', n: 1, job, note: `The ${label} was set to ${Math.round(speed * 100)}% but measured ${Math.round(rpm)} RPM` });
            changed = true;
          }
        } else st.lowSince = 0;
      }
    });
    // the printer's own error list (Snapmaker firmware): each new entry is kept, on its toolhead when it names one
    const ex = status.exception_manager && Array.isArray(status.exception_manager.exceptions) ? status.exception_manager.exceptions : null;
    if (ex) {
      p.seenFaults = p.seenFaults || [];
      for (const x of ex.slice(0, 20)) {
        const key = JSON.stringify(x).slice(0, 400);
        if (p.seenFaults.includes(key)) continue;
        p.seenFaults.push(key); p.seenFaults = p.seenFaults.slice(-50);
        const msg = String((x && (x.msg || x.message || x.desc)) || key).slice(0, 200);
        const idx = Number.isInteger(x && x.index) && x.index >= 0 && x.index <= 3 ? x.index : (/\b(?:e|extruder|T)([0-3])\b/i.exec(msg) || [])[1];
        const ev = { t, kind: 'fault', n: 1, job, note: `Printer error${x && x.code != null ? ` ${x.code}` : ''}: ${msg}` };
        if (idx != null) this.tool(p, +idx).events.push(ev); else p.faults.push(ev);
        changed = true;
      }
      p.faults = p.faults.slice(-EVENT_KEEP);
    }
    if (!changed) return;
    for (const th of Object.values(p.tools)) {
      if (th.events.length > EVENT_KEEP) th.events = th.events.slice(-EVENT_KEEP);
      const keys = Object.keys(th.days).sort();
      for (const k of keys.slice(0, Math.max(0, keys.length - DAY_KEEP))) delete th.days[k];
    }
    this.evaluate(printerId);
    this.save();
  }

  // "I cleaned / serviced it": the warnings start again from now (the lifetime totals stay visible)
  markMaintained(printerId, tool) {
    const p = this.data.printers[printerId];
    const th = p && p.tools[tool];
    if (!th || !th.last) return false;
    const t = this.now();
    th.cleaned = { at: t, ...th.last };
    th.events.push({ t, kind: 'maintained', note: 'Marked as cleaned / serviced' });
    th.level = 'ok';
    this.evaluate(printerId, { quiet: true });
    this.save(false);
    return true;
  }
  forget(printerId) { delete this.data.printers[printerId]; this.save(false); }

  // ------------------------------------------------------------ analysis
  fleetRetryRate() {
    const rates = [];
    for (const p of Object.values(this.data.printers)) for (const th of Object.values(p.tools)) if (th.last && th.last.swaps >= 200) rates.push(th.last.retries / th.last.swaps);
    if (!rates.length) return 0;
    rates.sort((a, b) => a - b);
    return rates[Math.floor(rates.length / 2)];
  }
  // totals over the last `days` days (from the daily records)
  recent(th, days) {
    const cut = dayKey(this.now() - days * 86400e3);
    let s = 0, r = 0, e = 0;
    for (const [k, v] of Object.entries(th.days)) if (k > cut) { s += v.s; r += v.r; e += v.e; }
    return { s, r, e };
  }
  assess(th, fleet) {
    const reasons = [];
    let level = 0;
    const raise = (l, why) => { level = Math.max(level, l); reasons.push({ level: LEVELS[l], text: why }); };
    if (!th.last) return { level: 'ok', reasons };
    const base = th.cleaned || { swaps: 0, retries: 0, errors: 0 };
    const S = th.last.swaps - base.swaps, R = th.last.retries - base.retries, E = th.last.errors - base.errors;
    const since = th.cleaned ? 'since it was cleaned' : 'in its life';
    const rate = pct(R, S);
    if (S >= 100 && R >= 10 && rate >= 3) raise(2, `${fmtPct(rate)} of toolchanges needed a retry ${since} (${R.toLocaleString()} of ${S.toLocaleString()}); most toolheads stay well under 1%.`);
    else if (S >= 100 && R >= 5 && rate >= 1) raise(1, `${fmtPct(rate)} of toolchanges needed a retry ${since} (${R.toLocaleString()} of ${S.toLocaleString()}).`);
    else if (S >= 200 && R >= 5 && rate >= 0.5 && fleet > 0 && rate / 100 >= 4 * fleet) raise(1, `It retries toolchanges ${Math.round(rate / 100 / fleet)}× as often as your other toolheads (${fmtPct(rate)}).`);
    const cleanedAt = th.cleaned ? th.cleaned.at : 0;
    const r30 = this.recent(th, 30), r7 = this.recent(th, 7), f7 = th.events.filter(e => e.kind === 'fan' && e.t > Math.max(cleanedAt, this.now() - 7 * 86400e3)).length;
    const weekClean = !cleanedAt || this.now() - cleanedAt > 7 * 86400e3;   // cleaned this week: "since cleaned" covers it
    const errs30 = th.events.filter(e => (e.kind === 'error' || e.kind === 'fault') && e.t > Math.max(cleanedAt, this.now() - 30 * 86400e3)).reduce((a, e) => a + (e.n || 1), 0);
    if (errs30 >= 2) raise(2, `${errs30} failed toolchanges or printer errors in the last 30 days.`);
    else if (errs30 === 1) raise(1, 'A toolchange failed (or the printer reported an error) in the last 30 days.');
    else if (!th.cleaned && E >= 3) raise(1, `${E} failed toolchanges in its life.`);
    // getting worse: this week's retry rate well above its usual rate
    const wk = pct(r7.r, r7.s), usual = pct(R, S);
    if (!weekClean) { /* counted since cleaning above */ } else if (r7.s >= 50 && r7.r >= 3 && wk >= 5) raise(2, `Retries are climbing: ${fmtPct(wk)} of this week’s toolchanges (${r7.r} of ${r7.s}).`);
    else if (r7.s >= 50 && r7.r >= 3 && wk >= Math.max(1, 2 * usual)) raise(1, `Retries are rising: ${fmtPct(wk)} this week against ${fmtPct(usual)} usually.`);
    if (f7 >= 3) raise(2, `Its fans ran far slower than set ${f7} times this week.`);
    else if (f7 >= 1) raise(1, `A fan ran far slower than set this week (${f7}×).`);
    return { level: LEVELS[level], reasons, swaps: S, retries: R, errors: E, rate, week: { ...r7, rate: wk }, month: r30, fanWeek: f7 };
  }
  evaluate(printerId, { quiet = false } = {}) {
    const p = this.data.printers[printerId];
    if (!p) return;
    const fleet = this.fleetRetryRate();
    for (const [i, th] of Object.entries(p.tools)) {
      const a = this.assess(th, fleet), was = th.level || 'ok';
      th.level = a.level;
      if (!quiet && LEVELS.indexOf(a.level) > LEVELS.indexOf(was)) {
        try { this.onLevel({ printerId, printer: p.name, tool: +i, level: a.level, was, reasons: a.reasons }); } catch {}
      }
    }
  }

  // everything the Toolhead health page shows
  report() {
    const fleet = this.fleetRetryRate();
    return {
      fleetRetryPct: 100 * fleet,
      printers: Object.entries(this.data.printers).map(([id, p]) => ({
        id, name: p.name,
        faults: (p.faults || []).slice(-30).reverse(),
        tools: Object.entries(p.tools).sort((a, b) => a[0] - b[0]).map(([i, th]) => {
          const a = this.assess(th, fleet);
          const days = Object.entries(th.days).sort((x, y) => (x[0] < y[0] ? -1 : 1)).slice(-60).map(([d, v]) => ({ d, ...v }));
          return { tool: +i, level: a.level, reasons: a.reasons, lifetime: th.last, tracking: th.since ? th.since.at : null, cleaned: th.cleaned,
            since: { swaps: a.swaps, retries: a.retries, errors: a.errors, ratePct: a.rate }, week: a.week, month: a.month, fanWeek: a.fanWeek,
            days, events: th.events.slice(-120).reverse() };
        }),
      })),
    };
  }
}

module.exports = { ToolheadHealth, TOOLS };
