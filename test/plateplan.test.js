// Fitting a model and its purge tower on a smaller Bambu plate (2.77.2): slide and turn the model, never scale it;
// say plainly when it can't fit. And Snapmaker Orca's percentage line widths become mm for Bambu Studio.
const test = require('node:test');
const assert = require('node:assert');
const { plan, hull, moveMatrix } = require('../src/plateplan');
const { noPercent } = require('../src/slicer');

const rect = (x0, y0, w, d) => [[x0, y0], [x0 + w, y0], [x0 + w, y0 + d], [x0, y0 + d]];
const inside = (pts, W, D) => pts.every(([x, y]) => x >= -1e-6 && y >= -1e-6 && x <= W + 1e-6 && y <= D + 1e-6);
const apply = (pts, M) => pts.map(([x, y]) => [x * M[0] + y * M[3] + M[9], x * M[1] + y * M[4] + M[10]]);

test('a model that fits as it is stays put', () => {
  const p = plan({ outline: rect(40, 40, 60, 60), W: 180, D: 180, tower: 0 });
  assert.deepStrictEqual([p.angle, p.dx, p.dy], [0, 0, 0]);
});

test('a model hanging off the plate is slid back on; one too wide flat is turned until it fits', () => {
  const p = plan({ outline: rect(150, 20, 60, 60), W: 180, D: 180 });
  assert.strictEqual(p.angle, 0);
  assert.ok(inside(apply(rect(150, 20, 60, 60), moveMatrix(p)), 180, 180));
  const long = rect(0, 80, 210, 20);   // 210 mm long: only fits across the diagonal of a 180 mm plate
  const q = plan({ outline: long, W: 180, D: 180 });
  assert.ok(q && !q.tooBig && q.angle !== 0, JSON.stringify(q));
  assert.ok(inside(apply(long, moveMatrix(q)), 180, 180));
});

test('too big at every angle, or no room for the tower: said so instead of guessing', () => {
  assert.deepStrictEqual(plan({ outline: rect(0, 0, 250, 250), W: 180, D: 180 }), { tooBig: true });
  assert.deepStrictEqual(plan({ outline: rect(0, 0, 135, 162), W: 180, D: 180, tower: 66 }), { noRoom: true });
});

test('a tapered model leaves room for the tower beside its narrow end', () => {
  const tree = [[0, 0], [135, 0], [67.5, 162]];   // 135 × 162: its box leaves no room, its outline does
  const p = plan({ outline: tree, W: 180, D: 180, tower: 40, gap: 5 });
  assert.ok(p && p.tower, JSON.stringify(p));
  const moved = apply(tree, moveMatrix(p));
  assert.ok(inside(moved, 180, 180));
  assert.ok(p.tower.x >= 0 && p.tower.x + 40 <= 180 && p.tower.y >= 0 && p.tower.y + 40 <= 180);
});

test('the outline is the convex hull', () => {
  assert.strictEqual(hull([[0, 0], [10, 0], [5, 5], [10, 10], [0, 10], [5, 2]]).length, 4);
});

test('percentage line widths become mm of the Bambu nozzle; other percentages keep Bambu’s value', () => {
  const base = { skin_infill_line_width: '0.45', nozzle_diameter: ['0.4'], top_shell_thickness: '1', infill_wall_overlap: '15%' };
  assert.strictEqual(noPercent('skin_infill_line_width', '100%', base), '0.4');
  assert.strictEqual(noPercent('top_shell_thickness', '50%', base), null);
  assert.strictEqual(noPercent('infill_wall_overlap', '25%', base), '25%');
  assert.strictEqual(noPercent('skin_infill_line_width', '0.42', base), '0.42');
});
