// The guided tour runs the real screens on preload-demo.js instead of preload.js. A screen that listens for an event
// (api.onSomething(...)) the tour doesn't provide throws while loading, and everything after it never runs: in 2.58
// that stopped the tour from opening its sample model. Every event hook the screens use must exist in the tour too.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => (e.isDirectory() ? files(path.join(dir, e.name)) : /\.js$/.test(e.name) ? [path.join(dir, e.name)] : []));
}

test('every api.on… event the screens listen for exists in the tour (preload-demo.js)', () => {
  const demo = fs.readFileSync(path.join(root, 'preload-demo.js'), 'utf8');
  const real = fs.readFileSync(path.join(root, 'preload.js'), 'utf8');
  const used = new Set();
  for (const f of files(path.join(root, 'renderer'))) for (const m of fs.readFileSync(f, 'utf8').matchAll(/\bapi\.(on[A-Z]\w*)\b/g)) used.add(m[1]);
  // only the window's own bridge (preload.js) counts: the phone page has its own api
  const defines = (src, n) => new RegExp(String.raw`\b${n}\s*[:(,]`).test(src);
  const missing = [...used].filter(n => defines(real, n) && !defines(demo, n));
  assert.deepStrictEqual(missing, []);
});
