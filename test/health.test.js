// Toolhead health (src/monitor/health.js): counters become dated events, levels and reasons, fan faults, cleaning.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ToolheadHealth } = require('../src/monitor/health');

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'aipa-health-')), 'health.json');
const ex = (s, r, e = 0) => ({ switch_count: s, retry_count: r, error_count: e, last_maintenance_count: 0 });
function status(t0, t1, t2, t3, extra = {}) { return { extruder: ex(...t0), extruder1: ex(...t1), extruder2: ex(...t2), extruder3: ex(...t3), ...extra }; }

test('lifetime counters alone already flag a toolhead that retries a lot', () => {
  let now = Date.UTC(2026, 11, 3, 18);
  const h = new ToolheadHealth({ file: tmp(), now: () => now });
  // numbers like a real U1: T2 retries 7% of its toolchanges, T3 3%, the rest almost never
  h.update('p1', 'U1 #1', status([3504, 6], [2427, 0], [3014, 216, 1], [3103, 93, 3]));
  const r = h.report().printers[0];
  assert.deepStrictEqual(r.tools.map(t => t.level), ['ok', 'ok', 'alert', 'watch']);
  assert.match(r.tools[2].reasons[0].text, /7\.2% of toolchanges needed a retry in its life \(216 of 3,014\)/);
  assert.match(r.tools[3].reasons.map(x => x.text).join(' '), /3 failed toolchanges in its life/);
});

test('changes become dated events on their toolhead, with the print that was running', () => {
  let now = Date.UTC(2026, 11, 3, 18);
  const h = new ToolheadHealth({ file: tmp(), now: () => now });
  h.update('p1', 'U1 #1', status([100, 0], [100, 0], [100, 0], [100, 0]));
  now += 60e3;
  h.update('p1', 'U1 #1', status([110, 0], [104, 1], [100, 0], [100, 0]), 'Rocket');
  const t1 = h.report().printers[0].tools[1];
  assert.strictEqual(t1.events[0].kind, 'retry');
  assert.strictEqual(t1.events[0].job, 'Rocket');
  assert.strictEqual(t1.events[0].t, now);
  assert.deepStrictEqual(t1.days.at(-1), { d: t1.days.at(-1).d, s: 4, r: 1, e: 0 });
  // counts that changed while the app was closed say so, and aren't pinned on the print running now
  now += 3 * 3600e3;
  h.update('p1', 'U1 #1', status([110, 0], [120, 3], [100, 0], [100, 0]), 'Vase');
  const ev = h.report().printers[0].tools[1].events[0];
  assert.match(ev.note, /2 toolchanges had to be tried again \(between .* while the app wasn’t watching\)/);
  assert.strictEqual(ev.job, '');
});

test('a jump in retries this week raises a warning even with a clean history', () => {
  let now = Date.UTC(2026, 11, 3, 18);
  const h = new ToolheadHealth({ file: tmp(), now: () => now });
  h.update('p1', 'U1', status([2000, 2], [2000, 2], [2000, 2], [2000, 2]));
  const alerts = [];
  h.onLevel = (a) => alerts.push(a);
  for (let i = 1; i <= 6; i++) { now += 600e3; h.update('p1', 'U1', status([2000, 2], [2000 + 20 * i, 2 + i], [2000, 2], [2000, 2])); }
  const t1 = h.report().printers[0].tools[1];
  assert.strictEqual(t1.level, 'alert');
  assert.match(t1.reasons.map(r => r.text).join(' '), /Retries are climbing: 5\.0% of this week’s toolchanges \(6 of 120\)/);
  assert.deepStrictEqual(alerts.map(a => [a.tool, a.was, a.level]), [[1, 'ok', 'alert']]);
});

test('a fan that is told to run but reports no RPM for a while is recorded once', () => {
  let now = Date.UTC(2026, 11, 3, 18);
  const h = new ToolheadHealth({ file: tmp(), now: () => now });
  const base = [[10, 0], [10, 0], [10, 0], [10, 0]];
  const fan = (rpm) => ({ 'fan_generic e1_fan': { speed: 1, rpm }, 'heater_fan e1_nozzle_fan': { speed: 1, rpm: 9000 } });
  h.update('p1', 'U1', status(...base, fan(9000)));
  for (let i = 0; i < 12; i++) { now += 1000; h.update('p1', 'U1', status(...base, fan(0))); }
  const t1 = h.report().printers[0].tools[1];
  assert.strictEqual(t1.events.filter(e => e.kind === 'fan').length, 1);
  assert.match(t1.events[0].note, /part cooling fan was set to 100% but measured 0 RPM/);
  assert.strictEqual(t1.level, 'watch');
  // cleaning it clears the warning; the fan fault stays in the history
  now += 1000; h.markMaintained('p1', 1);
  const after = h.report().printers[0].tools[1];
  assert.strictEqual(after.level, 'ok');
  assert.ok(after.events.some(e => e.kind === 'fan'));
});

test('“I cleaned it” starts the warnings again and the history is saved', () => {
  let now = Date.UTC(2026, 11, 3, 18);
  const file = tmp();
  const h = new ToolheadHealth({ file, now: () => now });
  h.update('p1', 'U1 #1', status([3504, 6], [2427, 0], [3014, 216, 1], [3103, 93, 3]));
  assert.ok(h.markMaintained('p1', 2));
  const t2 = h.report().printers[0].tools[2];
  assert.strictEqual(t2.level, 'ok');
  assert.deepStrictEqual([t2.since.swaps, t2.since.retries], [0, 0]);
  assert.strictEqual(t2.lifetime.retries, 216);
  h.flush();
  const again = new ToolheadHealth({ file, now: () => now });
  assert.strictEqual(again.report().printers[0].tools[2].cleaned.retries, 216);
  // counters that go backwards (printer reset) start fresh instead of counting negative
  now += 1000;
  again.update('p1', 'U1 #1', status([5, 0], [5, 0], [5, 0], [5, 0]));
  assert.strictEqual(again.report().printers[0].tools[0].events[0].kind, 'reset');
});

test('the printer’s own error list is kept on the toolhead it names', () => {
  let now = Date.UTC(2026, 11, 3, 18);
  const h = new ToolheadHealth({ file: tmp(), now: () => now });
  const base = [[10, 0], [10, 0], [10, 0], [10, 0]];
  h.update('p1', 'U1', status(...base, { exception_manager: { exceptions: [] } }));
  h.update('p1', 'U1', status(...base, { exception_manager: { exceptions: [{ id: 523, index: 2, code: 0, msg: 'e2 filament runout' }] } }));
  h.update('p1', 'U1', status(...base, { exception_manager: { exceptions: [{ id: 523, index: 2, code: 0, msg: 'e2 filament runout' }] } }));
  const t2 = h.report().printers[0].tools[2];
  assert.strictEqual(t2.events.length, 1);
  assert.match(t2.events[0].note, /Printer error 0: e2 filament runout/);
});
