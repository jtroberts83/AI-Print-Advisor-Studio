// Fuzzy skin's real slice (2.63.0): the outer walls read from Orca's G-code, and the band of layers shown.
const test = require('node:test');
const assert = require('node:assert');
const { outerWalls, wallBand } = require('../src/fuzzy.js');

// a G-code file in Orca's style: n layers, each an outer-wall square (10 mm) and an inner wall, plus travel moves
function gcode(n, { h = 0.2 } = {}) {
  const L = ['; HEADER', 'M83'];
  for (let i = 0; i < n; i++) {
    const z = +(h * (i + 1)).toFixed(3);
    L.push(';LAYER_CHANGE', `;Z:${z}`, `;HEIGHT:${h}`, `G1 Z${z} F600`);
    L.push(';TYPE:Inner wall', ';WIDTH:0.45', 'G1 X1 Y1 F3000', 'G1 X9 Y1 E0.3', 'G1 X9 Y9 E0.3');
    L.push(';TYPE:Outer wall', ';WIDTH:0.42', 'G1 X0 Y0 F3000', 'G1 X10 Y0 E0.4', 'G1 X10 Y10 E0.4', 'G1 X0 Y10 E0.4', 'G1 X0 Y0 E0.4');
    L.push(';TYPE:Sparse infill', 'G1 X2 Y2', 'G1 X8 Y8 E0.2');
  }
  L.push('; CONFIG_BLOCK_START', '; layer_height = 0.2');
  return L.join('\n');
}

test('only the outer walls are kept, as closed loops with their line width and layer height', () => {
  const w = outerWalls(gcode(3));
  assert.strictEqual(w.layers.length, 3);
  const l = w.layers[1];
  assert.strictEqual(l.z, 0.4);
  assert.strictEqual(l.h, 0.2);
  assert.strictEqual(l.paths.length, 1);
  const p = l.paths[0];
  assert.strictEqual(p.w, 0.42);
  assert.strictEqual(p.closed, true);
  assert.deepStrictEqual(p.pts, [0, 0, 10, 0, 10, 10, 0, 10]);   // the closing point is dropped
});

test('the band holds the layers nearest the height asked for, within the point budget', () => {
  const w = outerWalls(gcode(50));
  const b = wallBand(w, 5.0, 4 * 10);   // 4 points a layer: 10 layers
  assert.strictEqual(b.layers.length, 10);
  assert.ok(b.from <= 5.0 && b.to >= 5.0, `${b.from}..${b.to}`);
  assert.ok(b.layers[0].paths[0].pts instanceof Float32Array);
  // at the bottom the band grows upward only
  const low = wallBand(w, 0, 4 * 5);
  assert.strictEqual(low.from, 0.2);
  assert.strictEqual(low.layers.length, 5);
  // the whole print when it fits
  assert.strictEqual(wallBand(w, 3, 1e6).layers.length, 50);
});

test('no outer walls: no layers', () => {
  assert.strictEqual(outerWalls(';LAYER_CHANGE\n;Z:0.2\n;TYPE:Sparse infill\nG1 X1 Y1 E1\n').layers.length, 0);
  assert.strictEqual(wallBand({ layers: [] }, 1).layers.length, 0);
});
