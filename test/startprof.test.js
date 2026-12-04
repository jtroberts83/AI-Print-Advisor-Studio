// Startup profiler (src/startprof.js): a slow start names the code the time went to, without user folders in the log.
const test = require('node:test');
const assert = require('node:assert');
const { summarize } = require('../src/startprof');

test('the summary names the app code that took the time, with its own folder left off', () => {
  const appDir = 'C:\\Users\\someone\\App\\resources\\app';
  const url = (f) => 'file:///' + (appDir + '\\' + f).replace(/\\/g, '/');
  const cf = (functionName, u, lineNumber = 0) => ({ functionName, url: u, lineNumber, columnNumber: 0, scriptId: '0' });
  const profile = {
    nodes: [
      { id: 1, callFrame: cf('(root)', ''), children: [2, 5] },
      { id: 2, callFrame: cf('applyMonitorConfig', url('main.js'), 99), children: [3] },
      { id: 3, callFrame: cf('readAll', url('src\\monitor\\hub.js'), 9), children: [4] },
      { id: 4, callFrame: cf('readFileSync', 'node:fs'), children: [] },
      { id: 5, callFrame: cf('(idle)', ''), children: [] },
    ],
    samples: [4, 4, 4, 3, 5, 5],
    timeDeltas: [0, 10000e3, 10000e3, 10000e3, 1000e3, 500e3],
  };
  const s = summarize(profile, appDir);
  assert.deepStrictEqual(s.inclusive.map(([k]) => k).sort(), ['applyMonitorConfig main.js:100', 'readAll src/monitor/hub.js:10']);
  assert.ok(Math.abs(s.inclusive[0][1] - 31000) < 1, `${s.inclusive[0][1]}`);
  assert.strictEqual(s.self[0][0], 'readFileSync node:fs:1');
  assert.ok(!JSON.stringify(s).includes('someone'));
  assert.ok(!s.self.some(([k]) => k === '(idle)'));
});
