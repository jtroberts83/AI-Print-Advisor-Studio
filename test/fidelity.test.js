// A converted project stays as close to the original as the printer allows (2.68.0): the creator's settings, the
// settings on single objects, sunk objects and the trivial cut records Bambu Studio writes.
const test = require('node:test');
const assert = require('node:assert');
const JSZip = require('jszip');
const { designerSettings, restoreObjectSettings, Slicer } = require('../src/slicer');
const { liftSunk, putBack } = require('../src/sink');

test("the creator's settings are carried, translated to Snapmaker Orca's names; the printer's own are not", () => {
  const cps = {
    wall_loops: '3', sparse_infill_density: '8%', sparse_infill_pattern: 'zig-zag', ensure_vertical_shell_thickness: 'enabled',
    ironing_type: 'top', seam_position: 'back', brim_type: 'no_brim',
    outer_wall_speed: '300', default_acceleration: '10000', enable_prime_tower: '0', enable_arc_fitting: '1',   // printer: not carried
    line_width: '0.82',                                     // a 0.8 mm nozzle's: not carried to a 0.4 mm one
    support_filament: '5', wall_filament: '0',              // filament 5 is now T4; 0 = the object's own
    tree_support_wall_count: '-1',                          // a value Snapmaker Orca refuses
    nozzle_diameter: ['0.8'],
  };
  const base = { wall_loops: '2', sparse_infill_density: '15%', seam_position: 'aligned', brim_type: 'auto_brim', outer_wall_speed: '200', line_width: '0.42' };
  const got = Object.fromEntries(designerSettings(cps, base, { slotMap: { 1: 1, 3: 2, 4: 3, 5: 4 }, sameNozzle: false }).map(c => [c.key, c.value]));
  assert.strictEqual(got.wall_loops, '3');
  assert.strictEqual(got.sparse_infill_density, '8%');
  assert.strictEqual(got.sparse_infill_pattern, 'zigzag');
  assert.strictEqual(got.ensure_vertical_shell_thickness, 'ensure_all');
  assert.strictEqual(got.ironing_type, 'top');
  assert.strictEqual(got.seam_position, 'back');
  assert.strictEqual(got.brim_type, 'no_brim');
  assert.strictEqual(got.support_filament, '4');
  for (const k of ['outer_wall_speed', 'default_acceleration', 'enable_prime_tower', 'enable_arc_fitting', 'line_width', 'wall_filament', 'tree_support_wall_count', 'nozzle_diameter']) assert.ok(!(k in got), k);
});

test('settings on single objects and parts come back after the conversion dropped them', () => {
  const orig = `<config>
  <object id="2">
    <metadata key="name" value="Ball"/>
    <metadata key="extruder" value="1"/>
    <metadata key="enable_support" value="0"/>
    <metadata key="sparse_infill_density" value="15%"/>
    <metadata key="ironing_speed" value="20"/>
    <part id="1" subtype="normal_part">
      <metadata key="name" value="Shell"/>
      <metadata key="fuzzy_skin" value="external"/>
    </part>
  </object>
  <object id="4">
    <metadata key="name" value="Stand"/>
    <metadata key="wall_loops" value="5"/>
  </object>
</config>`;
  const out = `<config>
  <object id="2">
    <metadata key="name" value="Ball"/>
    <metadata key="extruder" value="1"/>
    <part id="1" subtype="normal_part">
      <metadata key="name" value="Shell"/>
    </part>
  </object>
  <object id="4">
    <metadata key="name" value="Something else"/>
  </object>
</config>`;
  const r = restoreObjectSettings(orig, out);
  assert.strictEqual(r.restored, 3);
  assert.match(r.xml, /value="Ball"\/>\s*<metadata key="enable_support" value="0"\/>\s*<metadata key="sparse_infill_density" value="15%"\/>/);
  assert.match(r.xml, /value="Shell"\/>\s*<metadata key="fuzzy_skin" value="external"\/>|<metadata key="fuzzy_skin" value="external"\/>\s*<metadata key="name" value="Shell"\/>/);
  assert.ok(!/ironing_speed/.test(r.xml));                    // a speed is the printer's
  assert.ok(!/wall_loops/.test(r.xml));                       // object 4 isn't the same object any more (other name)
});

async function model(items) {
  const zip = new JSZip();
  const objs = items.map((it, i) => `<object id="${i + 1}" type="model"><mesh><vertices><vertex x="0" y="0" z="${it.zMin}"/><vertex x="10" y="0" z="${it.zMin}"/><vertex x="0" y="10" z="${it.zMin + 20}"/></vertices><triangles><triangle v1="0" v2="1" v3="2"/></triangles></mesh></object>`).join('');
  const build = items.map((it, i) => `<item objectid="${i + 1}" transform="1 0 0 0 1 0 0 0 1 50 50 ${it.tz}" printable="1"/>`).join('');
  zip.file('3D/3dmodel.model', `<?xml version="1.0"?><model unit="millimeter"><resources>${objs}</resources><build>${build}</build></model>`);
  return zip;
}

test('objects sitting partly below the bed are lifted for the converter and put back at their depth', async () => {
  const zip = await model([{ zMin: -2, tz: 1.6 }, { zMin: 0, tz: 5 }, { zMin: 0, tz: -1.2e-14 }]);
  const lifts = await liftSunk(zip);
  assert.deepStrictEqual(lifts.map(l => l.index), [0, 2]);   // 0.4 mm below; a rounding error below; not the one above
  const lifted = await zip.file('3D/3dmodel.model').async('string');
  assert.match(lifted, /objectid="1" transform="1 0 0 0 1 0 0 0 1 50 50 2\.001"/);
  assert.strictEqual(await putBack(zip, lifts), 2);
  const back = await zip.file('3D/3dmodel.model').async('string');
  assert.match(back, /objectid="1" transform="1 0 0 0 1 0 0 0 1 50 50 1\.6"/);
  assert.match(back, /objectid="2" transform="1 0 0 0 1 0 0 0 1 50 50 5"/);
});

test('a cut record that says nothing is left out for the converter; real cuts stay', async () => {
  const project = { items: [], plates: [] };
  const make = async (cut) => {
    const zip = await model([{ zMin: 0, tz: 0 }]);
    zip.file('Metadata/model_settings.config', '<config><object id="1"><metadata key="name" value="A"/></object><plate><metadata key="plater_id" value="1"/></plate></config>');
    zip.file('Metadata/cut_information.xml', cut);
    const out = await JSZip.loadAsync(await Slicer.cliReady(await zip.generateAsync({ type: 'nodebuffer' }), project));
    return !!out.file('Metadata/cut_information.xml');
  };
  assert.strictEqual(await make('<objects><object id="1"><cut_id id="0" check_sum="1" connectors_cnt="0"/></object></objects>'), false);
  assert.strictEqual(await make('<objects><object id="1"><cut_id id="1712" check_sum="2" connectors_cnt="2"/></object></objects>'), true);
});
