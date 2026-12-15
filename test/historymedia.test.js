const test = require('node:test');
const assert = require('node:assert');
const { stemKey, nameTime, matchMedia } = require('../src/historymedia');

test('history media: names match across the G-code, the timelapse and its cover', () => {
  assert.strictEqual(stemKey('Solid Dampers.gcode'), 'solid dampers');
  assert.strictEqual(stemKey('Solid Dampers_20261214095331.mp4'), 'solid dampers');
  assert.strictEqual(stemKey('5 Dampers_and_Handles_20261214014248_cover.jpg'), '5 dampers and handles');
  assert.strictEqual(stemKey('sub/5 Dampers_and_Handles.gcode'), '5 dampers and handles');
  assert.strictEqual(nameTime('Solid Dampers_20261214095331.mp4'), Date.UTC(2026, 11, 14, 9, 53, 31) / 1000);
  assert.strictEqual(nameTime('Fox.mp4'), null);
});

test('history media: each print gets its own photo and timelapse, not a reprint’s', () => {
  const iso = (s) => new Date(s * 1000).toISOString();
  const st1 = Date.UTC(2026, 11, 14, 9, 53, 31) / 1000, en1 = st1 + 36717;   // completed
  const st2 = en1 + 4500, en2 = st2 + 9741;                                    // the same file again, cancelled
  const jobs = [
    { id: 'a', printer: 'U1 #1', filename: 'Solid Dampers.gcode', start: iso(st1), end: iso(en1) },
    { id: 'b', printer: 'U1 #1', filename: 'Solid Dampers.gcode', start: iso(st2), end: iso(en2) },
    { id: 'c', printer: 'U1 #2', filename: 'Solid Dampers.gcode', start: iso(st1), end: iso(en1) },
    { id: 'd', printer: 'U1 #1', filename: 'Other.gcode', start: iso(st1), end: iso(en1) },
  ];
  const photos = [
    { pid: 'p1', file: 'x.jpg', printer_name: 'U1 #1', job: 'Solid Dampers.gcode', taken: en1 - 300 },
    { pid: 'p1', file: 'y.jpg', printer_name: 'U1 #1', job: 'Solid Dampers.gcode', taken: en2 - 5 },
  ];
  const videos = { 'U1 #1': [
    { pid: 'p1', path: 'Solid Dampers_20261214095331.mp4', modified: en1 + 17 },
    // no time in the name (another firmware): matched by when it was written
    { pid: 'p1', path: 'Solid_Dampers.mp4', modified: en2 + 20 },
  ] };
  const m = matchMedia(jobs, { photos, videos });
  assert.deepStrictEqual(m.a.photos.map(p => p.file), ['x.jpg']);
  assert.deepStrictEqual(m.a.videos.map(v => v.path), ['Solid Dampers_20261214095331.mp4']);
  assert.deepStrictEqual(m.b.photos.map(p => p.file), ['y.jpg']);
  assert.deepStrictEqual(m.b.videos.map(v => v.path), ['Solid_Dampers.mp4']);
  assert.strictEqual(m.c, undefined);   // another printer
  assert.strictEqual(m.d, undefined);   // another file
});
