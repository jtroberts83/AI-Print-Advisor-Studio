// More filaments than toolheads (2.76): every filament keeps its own number and color (a 5-color model on a
// 4-toolhead U1 used to have its 5th color folded into T1), and the purge table is sized to the filaments
// (Snapmaker Orca crashes slicing 5 filaments with a 2 × 2 table).
const test = require('node:test');
const assert = require('node:assert');
const JSZip = require('jszip');
const { Slicer, fitFlushTable } = require('../src/slicer');

async function project(extruders) {
  const zip = new JSZip();
  const objs = extruders.map((e, i) => `<object id="${i + 1}"><metadata key="name" value="p${i}"/><metadata key="extruder" value="${e}"/></object>`).join('');
  const plate = `<plate><metadata key="plater_id" value="1"/>${extruders.map((_, i) => `<model_instance><metadata key="object_id" value="${i + 1}"/></model_instance>`).join('')}</plate>`;
  zip.file('Metadata/model_settings.config', `<?xml version="1.0"?><config>${objs}${plate}</config>`);
  return zip.generateAsync({ type: 'nodebuffer' });
}

test('five filaments numbered 1–5 on a 4-toolhead printer are kept, not merged', async () => {
  assert.strictEqual(await Slicer.compactFilaments(await project([1, 5, 3, 1, 3, 2, 3, 4]), 4), null);
});

test('gaps are still closed, and filaments beyond the toolheads get numbers of their own', async () => {
  const c = await Slicer.compactFilaments(await project([1, 3, 5]), 4);
  assert.deepStrictEqual(c.map, { 1: 1, 3: 2, 5: 3 });
  const d = await Slicer.compactFilaments(await project([1, 3, 5, 7, 9]), 4);
  assert.deepStrictEqual(Object.values(d.map).sort(), [1, 2, 3, 4, 5]);
  assert.strictEqual(d.merged, 1);
});

test('the purge table is filaments × filaments, keeping the values it had', () => {
  const ps = { filament_settings_id: ['a', 'b', 'c', 'd', 'e'], flush_volumes_matrix: ['0', '561', '285', '0'], flush_volumes_vector: ['140', '140'] };
  assert.strictEqual(fitFlushTable(ps), true);
  assert.strictEqual(ps.flush_volumes_matrix.length, 25);
  assert.strictEqual(ps.flush_volumes_matrix[1], '561');          // kept
  assert.strictEqual(ps.flush_volumes_matrix[4], '280');          // new filament
  assert.ok([0, 6, 12, 18, 24].every(i => ps.flush_volumes_matrix[i] === '0'));
  assert.strictEqual(ps.flush_volumes_vector.length, 10);
  assert.strictEqual(fitFlushTable(ps), false);                   // already right
});
