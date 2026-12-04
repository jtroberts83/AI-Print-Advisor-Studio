// The prime tower survives conversion (Snapmaker Orca's command line turned it off on its own), and the app knows
// which plates print more than one color.
const test = require('node:test');
const assert = require('node:assert');
const { restoreProcessSettings } = require('../src/slicer');
const { plateFilaments } = require('../src/threemf');

test('process settings the converter changed on its own are put back; others are left alone', () => {
  const out = { enable_prime_tower: '0', top_shell_thickness: '1', layer_height: '0.2', wipe_tower_x: ['15'], ooze_prevention: '1', filament_type: ['PLA'] };
  const intended = { enable_prime_tower: '1', top_shell_thickness: '1.0', layer_height: '0.2', wipe_tower_x: ['165'], ooze_prevention: '1', filament_type: ['PETG'], description: 'x' };
  const r = restoreProcessSettings(out, intended);
  assert.deepStrictEqual(r.map(x => x.key), ['enable_prime_tower']);
  assert.strictEqual(out.enable_prime_tower, '1');
  assert.strictEqual(out.top_shell_thickness, '1');          // the same number written differently
  assert.deepStrictEqual(out.wipe_tower_x, ['15']);           // tower position isn't a process setting
  assert.deepStrictEqual(out.filament_type, ['PLA']);         // filaments are the swap's job
  assert.ok(!('description' in out));                          // a key the slicer doesn't write isn't added
});

test('each plate lists the filaments it prints: parts, paint and color mixes count, modifiers do not', () => {
  const project = {
    mixes: [{ id: 5, parts: [{ slot: 2, pct: 50 }, { slot: 3, pct: 50 }] }],
    items: [
      { objectId: '1', extruder: 1, parts: [], paintStates: [] },
      { objectId: '2', extruder: 1, parts: [{ extruder: 2, subtype: 'normal_part' }, { extruder: 3, subtype: 'normal_part' }], paintStates: [] },
      { objectId: '3', extruder: 4, parts: [{ extruder: 1, subtype: 'modifier_part' }], paintStates: [2] },
      { objectId: '4', extruder: 1, parts: [], paintStates: [] },
    ],
    plates: [{ index: 1, objectIds: ['1'] }, { index: 2, objectIds: ['2'] }, { index: 3, objectIds: ['3'] }, { index: 4, objectIds: ['1', '4'] }],
  };
  assert.deepStrictEqual(plateFilaments(project).map(p => p.slots), [[1], [2, 3], [2, 4], [1]]);
});
