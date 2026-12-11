// Printer nozzles (2.75): read from the printer, the slicer profile for them, the Quality–Speed steps they allow,
// High Flow toolheads, and the filament a finished print used.
const test = require('node:test');
const assert = require('node:assert');
const N = require('../src/nozzles');
const { recipesFor } = require('../src/recipes');
const { applyNozzleFlow } = require('../src/slicer');
const { jobRecord, parseList, UsageLog } = require('../src/usage');
const fs = require('fs');
const os = require('os');
const path = require('path');

// what a U1 reports (extruder … extruder3), trimmed
const u1 = (size, flow = 'standard') => Object.fromEntries(['extruder', 'extruder1', 'extruder2', 'extruder3'].map(k => [k, { nozzle_diameter: size, nozzle_volume_type: flow, temperature: 30 }]));

test('nozzles from the printer: size, flow, hardened by size or by setting', () => {
  const h = N.headsFromStatus({ ...u1(0.6), print_stats: {} });
  assert.deepStrictEqual(h.map(x => [x.index, x.size, x.flow, x.hardened]), [[0, 0.6, 'standard', true], [1, 0.6, 'standard', true], [2, 0.6, 'standard', true], [3, 0.6, 'standard', true]]);
  assert.strictEqual(N.headsFromStatus(u1(0.4, 'high_flow'))[0].flow, 'high_flow');
  assert.strictEqual(N.headsFromStatus(u1(0.4))[0].hardened, false);
  assert.strictEqual(N.headsFromStatus(u1(0.4), 'yes')[0].hardened, true);
  assert.strictEqual(N.headsFromStatus(u1(0.6), 'no')[0].hardened, false);
  assert.strictEqual(N.headsFromStatus({ webhooks: {} }), null);
  assert.strictEqual(N.sizeOf(0.40000001), 0.4);
});

test('one size to slice for, the matching U1 profile, and a short description', () => {
  const mixed = [{ index: 0, size: 0.6 }, { index: 1, size: 0.6 }, { index: 2, size: 0.6 }, { index: 3, size: 0.4 }];
  assert.deepStrictEqual(N.sliceSize(mixed), { size: 0.6, mixed: true });
  assert.deepStrictEqual(N.sliceSize(N.headsFromStatus(u1(0.4))), { size: 0.4, mixed: false });
  const has = (n) => ['Snapmaker U1 (0.4 nozzle)', 'Snapmaker U1 (0.6 nozzle)'].includes(n);
  assert.strictEqual(N.machineForSize('Snapmaker U1 (0.4 nozzle)', 0.6, has), 'Snapmaker U1 (0.6 nozzle)');
  assert.strictEqual(N.machineForSize('Snapmaker U1 (0.4 nozzle)', 0.8, has), 'Snapmaker U1 (0.4 nozzle)');   // no 0.8 profile: stays
  assert.strictEqual(N.describeHeads(N.headsFromStatus(u1(0.6))), '0.6 mm hardened');
  const m = mixed.map(x => ({ ...x, flow: 'standard', hardened: x.size !== 0.4 }));
  assert.strictEqual(N.describeHeads(m), 'T1–T3 0.6 mm hardened · T4 0.4 mm');
  assert.deepStrictEqual(N.layerRange(0.6, { minLayer: 0.12, maxLayer: 0.42 }), { min: 0.12, max: 0.42 });
});

// a stand-in for the profile library with Snapmaker Orca's U1 0.6 mm presets
function lib(nozzle, heights, def) {
  return { available: true, machineFacts: () => ({ nozzle }), layerHeights: () => heights, defaultProcess: () => `${def}mm Standard`, layerOfProcess: (n) => parseFloat(n),
    processForLayer: (l) => `${l}mm Standard`, flatten: () => { throw new Error('none'); } };
}

test('the Quality–Speed steps on a 0.6 mm nozzle are only the layer heights Orca offers for it (0.18, 0.24, 0.30)', () => {
  const r = recipesFor(lib(0.6, [0.18, 0.24, 0.3], 0.3));
  assert.deepStrictEqual(r.map(x => [x.id, x.layer]), [['finest', 0.18], ['fine', 0.24], ['balanced', null], ['fastest', 0.3]]);
  assert.strictEqual(r.find(x => x.id === 'balanced').shows, 0.3);
  assert.deepStrictEqual(r.map(x => x.range), [[0, 19], [20, 38], [39, 61], [62, 100]]);   // Balanced stays in the middle
  assert.ok(!r.some(x => x.layer != null && x.layer < 0.18));     // never 0.08 mm on a 0.6 mm nozzle
  // the slider is covered end to end
  assert.strictEqual(r[0].range[0], 0); assert.strictEqual(r[r.length - 1].range[1], 100);
  for (let i = 1; i < r.length; i++) assert.strictEqual(r[i].range[0], r[i - 1].range[1] + 1);
  // a 0.8 mm nozzle with coarser presets than its default gets Fast too
  const r8 = recipesFor(lib(0.8, [0.24, 0.32, 0.4, 0.48, 0.56], 0.4));
  assert.deepStrictEqual(r8.map(x => [x.id, x.layer]), [['finest', 0.24], ['fine', 0.32], ['balanced', null], ['fast', 0.48], ['fastest', 0.56]]);
  // 0.4 mm keeps the usual five
  assert.strictEqual(recipesFor(lib(0.4, [0.08, 0.12, 0.16, 0.2, 0.24, 0.28], 0.2)).length, 5);
});

test('High Flow toolheads are set up as High Flow in the project', () => {
  const ps = { nozzle_volume_type: ['standard', 'standard', 'standard', 'standard'], filament_volume_type: ['standard', 'standard', 'standard', 'standard'], printer_flow_support: ['standard', 'high_flow'] };
  const note = applyNozzleFlow(ps, [{ index: 0, flow: 'high_flow' }, { index: 1, flow: 'standard' }, { index: 2, flow: 'high_flow' }, { index: 3, flow: 'standard' }]);
  assert.deepStrictEqual(ps.nozzle_volume_type, ['high_flow', 'standard', 'high_flow', 'standard']);
  assert.deepStrictEqual(ps.filament_volume_type, ['high_flow', 'standard', 'high_flow', 'standard']);
  assert.match(note, /T1, T3 for High Flow/);
  assert.strictEqual(applyNozzleFlow({ nozzle_diameter: ['0.4'] }, [{ index: 0, flow: 'high_flow' }]), '');   // no such setting: untouched
});

// a job from a U1's history (as Moonraker returns it)
const JOB = { job_id: '00000F', filename: 'T-piece_PETG.gcode', status: 'completed', end_time: 1796528745, start_time: 1796500000, filament_used: 44852.9,
  metadata: { filament_type: 'PETG;"TPU 90A', filament_colors: "['#000000', '#FF8000']", filament_weight: '[134.87, 0.0]', filament_total: '44858.42', filament_used_mm: '[44858.42, 0.0]' } };

test('a finished print: grams per filament, on the toolhead the printer used', () => {
  assert.deepStrictEqual(parseList("['#000000', '#FF8000']"), ['#000000', '#FF8000']);
  assert.deepStrictEqual(parseList('[134.87, 0.0]'), [134.87, 0]);
  assert.deepStrictEqual(parseList('PETG;"TPU 90A'), ['PETG', 'TPU 90A']);
  const r = jobRecord('U1 #4', JOB, { live: { filename: 'T-piece_PETG.gcode', mapTable: [2, 1, 0, 0] } });
  assert.strictEqual(r.key, 'U1 #4#00000F');
  assert.deepStrictEqual(r.filaments.map(f => [f.idx, f.grams, f.type, f.color, f.head]), [[0, 134.9, 'PETG', '#000000', 2]]);   // the TPU wasn't used
  assert.strictEqual(r.state, 'pending');
  // not seen printing: the loaded toolhead with the same type and nearest color
  const g = jobRecord('U1 #4', JOB, { loaded: [{ index: 0, loaded: true, type: 'PLA', color: '#000000' }, { index: 3, loaded: true, type: 'PETG', color: '#111111' }] });
  assert.strictEqual(g.filaments[0].head, 3);
  // cancelled halfway: half the filament
  const c = jobRecord('U1 #4', { ...JOB, status: 'cancelled', filament_used: 22429.21 });
  assert.strictEqual(c.filaments[0].grams, 67.4);
  assert.strictEqual(c.part, 0.5);
});

test('the usage log only asks about prints that end after the printer was first seen, once each', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-'));
  const U = new UsageLog(dir);
  assert.deepStrictEqual(U.ingest('U1 #4', [JOB]), []);              // first look: old jobs are just marked seen
  const later = { ...JOB, job_id: '000010', end_time: JOB.end_time + 100 };
  const running = { ...JOB, job_id: '000011', status: 'in_progress', end_time: null };
  assert.deepStrictEqual(U.ingest('U1 #4', [running, later, JOB]).map(r => r.jobId), ['000010']);
  assert.deepStrictEqual(U.ingest('U1 #4', [running, later, JOB]), []);   // not twice
  assert.strictEqual(U.pending().length, 1);
  U.resolve('U1 #4#000010', [{ idx: 0, spool: '0042', grams: 134.9 }]);
  assert.strictEqual(U.pending().length, 0);
  assert.deepStrictEqual(U.get('U1 #4#000010').applied, [{ idx: 0, spool: '0042', grams: 134.9 }]);
  U.resolve('U1 #4#000010', null);
  assert.strictEqual(U.get('U1 #4#000010').state, 'skipped');
  fs.rmSync(dir, { recursive: true, force: true });
});

test('turning tracking on again starts from then: prints from while it was off aren\u2019t asked about', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'usage-'));
  const U = new UsageLog(dir);
  U.ingest('U1 #4', [JOB]);                                            // seen while tracking was on
  const whileOff = { ...JOB, job_id: '000020', end_time: JOB.end_time + 500 };
  U.restart();                                                         // turned on again
  assert.deepStrictEqual(U.ingest('U1 #4', [whileOff, JOB]), []);
  const next = { ...JOB, job_id: '000021', end_time: JOB.end_time + 900 };
  assert.deepStrictEqual(U.ingest('U1 #4', [next, whileOff, JOB]).map(r => r.jobId), ['000021']);
  fs.rmSync(dir, { recursive: true, force: true });
});
