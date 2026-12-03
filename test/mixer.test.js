// Color mixer: blends, top coats, closest matches (renderer/mixer.js) and writing mixes into a 3MF (src/mixed.js).
const test = require('node:test');
const assert = require('node:assert');
const M = require('../renderer/mixer.js');
const { addMix, assignFilament, parseMixes } = require('../src/mixed');

test('layer blends mix as light does; the Orca swatch is the plain average', () => {
  const parts = [{ hex: '#000000', pct: 50 }, { hex: '#FFFFFF', pct: 50 }];
  assert.strictEqual(M.orcaSwatch(parts), '#808080');
  assert.strictEqual(M.blend(parts), '#BCBCBC');   // half black, half white layers look lighter than mid grey
  assert.strictEqual(M.blend([{ hex: '#FF0000', pct: 100 }]), '#FF0000');
  const ry = M.blend([{ hex: '#FF0000', pct: 50 }, { hex: '#FFFF00', pct: 50 }]);
  assert.strictEqual(M.hueName(ry), 'orange');
});

test('candidates cover every pair in steps and 3-filament blends', () => {
  const src = [{ key: 'a', hex: '#FF0000' }, { key: 'b', hex: '#0000FF' }, { key: 'c', hex: '#FFFF00' }];
  const all = M.candidates(src);
  assert.strictEqual(all.filter(c => c.parts.length === 2).length, 3 * 9);
  assert.ok(all.filter(c => c.parts.length === 3).length >= 6);
  for (const c of all) assert.strictEqual(c.parts.reduce((s, p) => s + p.pct, 0), 100);
});

test('closest finds the recipe for a wanted color, one per filament combination', () => {
  const src = [{ key: 'T1', hex: '#FFFFFF' }, { key: 'T2', hex: '#D32F2F' }, { key: 'T3', hex: '#1E5BD0' }, { key: 'T4', hex: '#111111' }];
  const pink = M.closest('#F2A0A8', src, { count: 4 });
  assert.deepStrictEqual(pink[0].parts.map(p => p.key).sort(), ['T1', 'T2']);
  assert.ok(pink[0].dE < 12, `pink ΔE ${pink[0].dE}`);
  assert.strictEqual(new Set(pink.map(c => c.parts.map(p => p.key).sort().join('+'))).size, pink.length);
});

test('a top coat takes over by its TD, like HueForge', () => {
  const steps = M.glazeSteps('#DE1619', '#00C3FF', 4.7, 0.12, 8);
  assert.strictEqual(steps.length, 9);
  assert.strictEqual(steps[0].hex, '#DE1619');
  assert.strictEqual(Math.round(steps[1].base * 100), 93);   // one 0.12 mm layer of a TD 4.7 filament: 93 % base
  assert.strictEqual(Math.round(steps[8].base * 100), 54);
  assert.ok(steps.every((s, i) => i === 0 || s.base < steps[i - 1].base));
  assert.ok(M.defaultTD({ finish: 'Translucent', hex: '#00C3FF' }) > M.defaultTD({ finish: 'Semi-Translucent', hex: '#00C3FF' }));
  assert.ok(M.defaultTD({ finish: 'Semi-Translucent', hex: '#00C3FF' }) > M.defaultTD({ finish: 'Matte', hex: '#DE1619' }));
  assert.ok(M.defaultTD({ finish: 'Standard', hex: '#FFFFFF' }) > M.defaultTD({ finish: 'Standard', hex: '#000000' }));
  assert.deepStrictEqual(M.coatOrder({ td: 0.4 }, { td: 4.7 }).top, { td: 4.7 });
});

test('a mix is added as Snapmaker Orca writes it and numbered after the live mixes', () => {
  // the demo rocket's project settings: 4 filaments and three mixes (one a 3-filament blend)
  const ps = { filament_colour: ['#FFFFFF', '#D32F2F', '#1E5BD0', '#8A8A8A'],
    mixed_filament_definitions: '1,2,1,1,40,0,g,w,m2,z0,xa0,xb0,d0,o0,u1,cm0;4,2,1,1,46,0,g421,w23/57/20,m0,z0,xa0,xb0,d0,o0,u2,cm0;1,2,0,1,57,0,g,w,m2,z0,xa0,xb0,d1,o0,u3,cm0' };
  const id = addMix(ps, [{ slot: 3, pct: 70 }, { slot: 4, pct: 30 }]);
  assert.strictEqual(id, 7);   // 4 filaments + 2 live mixes before it (the deleted one doesn't count)
  assert.match(ps.mixed_filament_definitions, /;3,4,1,1,30,0,g,w,m2,z0,xa0,xb0,d0,o0,u4,cm0$/);
  const id3 = addMix(ps, [{ slot: 1, pct: 20 }, { slot: 2, pct: 30 }, { slot: 3, pct: 50 }]);
  assert.strictEqual(id3, 8);
  assert.match(ps.mixed_filament_definitions, /;1,2,1,1,60,0,g123,w20\/30\/50,m0,z0,xa0,xb0,d0,o0,u5,cm0$/);
  const mixes = parseMixes(ps);
  assert.deepStrictEqual(mixes.find(m => m.id === 8).parts, [{ slot: 1, pct: 20 }, { slot: 2, pct: 30 }, { slot: 3, pct: 50 }]);
  assert.throws(() => addMix(ps, [{ slot: 1, pct: 50 }, { slot: 5, pct: 50 }]), /isn't one of this file's 4 filaments/);
  assert.throws(() => addMix(ps, [{ slot: 1, pct: 100 }]), /2 to 4/);
});

test('an object or one of its parts can be set to print with the mix', () => {
  const xml = `<config>
  <object id="2">
    <metadata key="name" value="Rocket"/>
    <metadata key="extruder" value="1"/>
    <part id="1" subtype="normal_part">
      <metadata key="name" value="Body"/>
      <metadata key="extruder" value="2"/>
    </part>
    <part id="2" subtype="normal_part">
      <metadata key="name" value="Fins"/>
    </part>
    <part id="3" subtype="modifier_part">
      <metadata key="name" value="Infill modifier"/>
      <metadata key="extruder" value="0"/>
    </part>
  </object>
  <object id="5">
    <metadata key="name" value="Stand"/>
  </object>
</config>`;
  const whole = assignFilament(xml, '2', null, 7);
  assert.match(whole, /value="Rocket"\/>\s*<metadata key="extruder" value="7"\/>/);
  assert.match(whole, /value="Body"\/>\s*<metadata key="extruder" value="7"\/>/);
  assert.match(whole, /value="Fins"\/>\s*<metadata key="extruder" value="7"\/>/);
  assert.match(whole, /value="Infill modifier"\/>\s*<metadata key="extruder" value="0"\/>/);   // modifiers stay
  assert.match(whole, /value="Stand"\/>\s*<\/object>/);
  const part = assignFilament(xml, '2', '2', 6);
  assert.match(part, /value="Fins"\/>\s*<metadata key="extruder" value="6"\/>/);
  assert.match(part, /value="Rocket"\/>\s*<metadata key="extruder" value="1"\/>/);
  assert.match(part, /value="Body"\/>\s*<metadata key="extruder" value="2"\/>/);
  assert.match(assignFilament(xml, '5', null, 5), /value="Stand"\/>\s*<metadata key="extruder" value="5"\/>/);
  assert.throws(() => assignFilament(xml, '9', null, 5), /no longer in the model/);
});
