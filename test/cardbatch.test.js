// Batch NFC card writer (2.83): one card per filament in stock, in rack order, each one checked by reading it back.
const test = require('node:test');
const assert = require('node:assert');
const CB = require('../renderer/filament/cardbatch');
const LB = require('../renderer/filament/labels');

const F = (id, type, hex, qty = 1, extra = {}) => ({ id, type, hex, fams: [], brand: 'Elegoo', color: id, qty, ...extra });

test('card batch: in-stock filaments without a checked card, by type then rainbow; a written-unchecked one resumes at its check', () => {
  const fils = [F('petg-blue', 'PETG', '#1E5BD0'), F('pla-green', 'PLA', '#2E9E44'), F('pla-red', 'PLA', '#D32F2F'), F('pla-white', 'PLA', '#FFFFFF'),
    F('tpu-black', 'TPU', '#111111'), F('pla-empty', 'PLA', '#FFAA00', 0), F('pla-done', 'PLA', '#FFFF00'), F('pla-half', 'PLA', '#FB8C00')];
  const fil = { 'pla-done': { cards: [{ id: 'uid:01', written: 'x', verified: 'y' }] }, 'pla-half': { cards: [{ id: 'uid:02', written: 'x', verified: null }] } };
  const plan = CB.plan(fils, fil, LB.groupByType);
  assert.deepStrictEqual(plan.map(p => p.fid), ['pla-white', 'pla-red', 'pla-half', 'pla-green', 'petg-blue', 'tpu-black']);
  assert.strictEqual(plan.find(p => p.fid === 'pla-half').resume, 'uid:02');
  assert.strictEqual(CB.carded(fils, fil), 1);
});

test('card batch: a card belongs to one place (taken off another filament and off a spool), and is found again', () => {
  const fil = { a: { cards: [{ id: 'uid:AA', written: 't', verified: 't' }] }, b: { notes: 'x' } };
  const spools = { '001': { id: '001', tags: ['uid:AA', 'bambu:1'], log: [] } };
  CB.linkCard(fil, spools, 'b', 'uid:AA', 'now');
  assert.strictEqual(fil.a.cards, undefined);
  assert.deepStrictEqual(spools['001'].tags, ['bambu:1']);
  assert.strictEqual(spools['001'].log[0].type, 'untag');
  assert.deepStrictEqual(CB.filamentForTag(fil, 'uid:AA'), { fid: 'b', card: { id: 'uid:AA', written: 'now', verified: null } });
  CB.markVerified(fil, 'b', 'uid:AA', 'later');
  assert.strictEqual(fil.b.cards[0].verified, 'later');
  // written again (a failed check): not checked any more
  CB.linkCard(fil, spools, 'b', 'uid:AA', 'again');
  assert.deepStrictEqual(fil.b.cards, [{ id: 'uid:AA', written: 'again', verified: null }]);
  assert.ok(CB.unlinkCard(fil, 'b', 'uid:AA'));
  assert.strictEqual(CB.filamentForTag(fil, 'uid:AA'), null);
});

test('card batch: the check needs the same card, reading back the same filament, linked to it', () => {
  const fil = { f1: { cards: [{ id: 'uid:04A1', written: 't', verified: null }] } };
  const expect = { id: 'uid:04A1', fid: 'f1', tag: { brand: 'Bambu Lab', type: 'PA', hex: '#1E5BD0' } };
  const scan = (o = {}) => ({ status: 'decoded', spoolId: 'uid:04A1', tag: { uid: '04A1' }, filament: { manufacturer: 'Bambu Lab', material: 'PA', colorHex: '#1e5bd0' }, ...o });
  const own = (s) => CB.filamentForTag(fil, s.spoolId);
  let s = scan(); assert.deepStrictEqual(CB.verifyScan(s, expect, own(s)), { ok: true });
  s = scan({ spoolId: 'uid:0BB0' }); assert.ok(CB.verifyScan(s, expect, own(s)).other);
  s = scan({ filament: { manufacturer: 'Bambu Lab', material: 'PA', colorHex: '#FF0000' } }); assert.match(CB.verifyScan(s, expect, own(s)).why, /color/);
  s = scan({ status: 'unrecognized', filament: null }); assert.match(CB.verifyScan(s, expect, own(s)).why, /missing/);
  s = scan(); assert.match(CB.verifyScan(s, { ...expect, fid: 'f2' }, own(s)).why, /isn’t linked/);
  assert.match(CB.verifyScan({ status: 'read_error' }, expect, null).why, /couldn’t be read/);
  // Nylon is written as PA, PLA+ as PLA
  s = scan({ filament: { manufacturer: 'Bambu Lab', material: 'PA', colorHex: '#1E5BD0' } });
  assert.ok(CB.verifyScan(s, { ...expect, tag: { ...expect.tag, type: 'Nylon' } }, own(s)).ok);
});

test('card batch: the numbers (median time per card, time left, first-try rate)', () => {
  const items = [{ state: 'done', ms: 20000 }, { state: 'done', ms: 30000 }, { state: 'done', ms: 400000 }, { state: 'written' }, { state: 'todo' }, { state: 'todo' }, { state: 'skip' }];
  const s = CB.stats(items, { started: 0, now: 0, tries: 1, cards: 4 });
  assert.strictEqual(s.total, 7); assert.strictEqual(s.skipped, 1); assert.strictEqual(s.verified, 3); assert.strictEqual(s.written, 4);
  assert.strictEqual(s.todo, 3); assert.strictEqual(s.pct, 50); assert.strictEqual(s.perCardMs, 30000); assert.strictEqual(s.etaMs, 90000);
  assert.strictEqual(s.firstTry, 67);
  assert.strictEqual(CB.dur(90000), '1 min 30 s'); assert.strictEqual(CB.dur(3900000), '1 h 05 min'); assert.strictEqual(CB.dur(12000), '12 s');
});
