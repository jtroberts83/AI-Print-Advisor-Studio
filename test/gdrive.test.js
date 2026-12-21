// Google Drive copy of the filament library PDF (2.84): sign-in, the same file updated in place, the quiet time.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { GDrive, pkce, looksLikeClientId } = require('../src/gdrive');

const tmp = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gd-')), 'google-drive.json');
const enc = (s) => ({ v: Buffer.from(s).toString('base64'), e: true }), dec = (o) => Buffer.from(o.v, 'base64').toString();
const CID = '123456789-abcdefg.apps.googleusercontent.com';
const res = (status, body) => ({ ok: status < 300, status, json: async () => body });
// a fake Google: records calls, answers like Drive
function fakeGoogle() {
  const calls = [], files = new Map(); let fid = 0;
  let n = 0;
  const f = async (url, o = {}) => {
    calls.push({ url, method: o.method || 'GET', headers: o.headers || {}, body: o.body });
    if (url.includes('/token')) {
      const q = new URLSearchParams(o.body);
      if (q.get('grant_type') === 'refresh_token' && q.get('refresh_token') === 'dead') return res(400, { error: 'invalid_grant' });
      return res(200, { access_token: `at${++n}`, expires_in: 3600, refresh_token: q.get('grant_type') === 'authorization_code' ? 'rt1' : undefined });
    }
    if (url.includes('/about')) return res(200, { user: { displayName: 'Test User', emailAddress: 'test@example.com' } });
    if (url.includes('/revoke')) return res(200, {});
    const m = /\/upload\/drive\/v3\/files(?:\/([^?]+))?\?/.exec(url);
    if (m && o.method === 'POST') { const id = `file${++fid}`; files.set(id, o.body); return res(200, { id, name: 'Filament Library.pdf', webViewLink: `https://drive.google.com/file/d/${id}/view?usp=drivesdk` }); }
    if (m && o.method === 'PATCH') { if (!files.has(m[1])) return res(404, { error: { message: 'File not found' } }); files.set(m[1], o.body); return res(200, { id: m[1], name: 'Filament Library.pdf', webViewLink: `https://drive.google.com/file/d/${m[1]}/view?usp=drivesdk` }); }
    return res(404, {});
  };
  return { f, calls, files };
}

test('google drive: client ID checked; PKCE pair', () => {
  assert.ok(looksLikeClientId(CID));
  assert.ok(!looksLikeClientId('hello'));
  const { verifier, challenge } = pkce();
  assert.ok(verifier.length >= 43 && /^[A-Za-z0-9_-]+$/.test(challenge));
  const d = new GDrive({ file: tmp(), enc, dec, fetch: async () => res(200, {}) });
  assert.throws(() => d.setClient({ clientId: 'nope', clientSecret: 'x'.repeat(20) }), /client ID/);
  d.setClient({ clientId: CID, clientSecret: 'GOCSPX-secretsecret' });
  const saved = JSON.parse(fs.readFileSync(d.file, 'utf8'));
  assert.notStrictEqual(saved.clientSecret, 'GOCSPX-secretsecret');   // kept encrypted
  assert.strictEqual(d.status().hasSecret, true);
  assert.ok(!JSON.stringify(d.status()).includes('secretsecret'));
});

test('google drive: sign-in in the browser comes back to the app (loopback + PKCE), drive.file only', async () => {
  const G = fakeGoogle();
  let opened = '';
  const d = new GDrive({ file: tmp(), enc, dec, fetch: G.f, openExternal: async (url) => {
    opened = url;
    const u = new URL(url);
    assert.strictEqual(u.searchParams.get('scope'), 'https://www.googleapis.com/auth/drive.file');
    assert.strictEqual(u.searchParams.get('code_challenge_method'), 'S256');
    const back = `${u.searchParams.get('redirect_uri')}/?code=abc&state=${u.searchParams.get('state')}`;
    setTimeout(() => http.get(back, (r) => r.resume()), 10);
  } });
  d.setClient({ clientId: CID, clientSecret: 'GOCSPX-secretsecret' });
  const st = await d.connect();
  assert.ok(opened.startsWith('https://accounts.google.com/'));
  assert.strictEqual(st.connected, true);
  assert.strictEqual(st.email, 'test@example.com');
  const tok = new URLSearchParams(G.calls.find(c => c.url.includes('/token')).body);
  assert.strictEqual(tok.get('code'), 'abc');
  assert.ok(tok.get('code_verifier'));
  assert.ok(!fs.readFileSync(d.file, 'utf8').includes('rt1'));   // the refresh token is kept encrypted
});

test('google drive: the first upload makes the file, later ones replace its contents (same link); a deleted file is made again', async () => {
  const G = fakeGoogle();
  const d = new GDrive({ file: tmp(), enc, dec, fetch: G.f });
  d.cfg = { clientId: CID, clientSecret: enc('s'), refresh: enc('rt1') };
  const a = await d.upload(Buffer.from('%PDF-1 one'), 'Filament Library.pdf');
  const b = await d.upload(Buffer.from('%PDF-1 two'), 'Filament Library.pdf');
  assert.strictEqual(a.fileId, 'file1');
  assert.strictEqual(b.fileId, 'file1');
  assert.strictEqual(a.link, b.link);
  assert.strictEqual(G.files.get('file1').toString(), '%PDF-1 two');
  const patch = G.calls.find(c => c.method === 'PATCH');
  assert.match(patch.url, /uploadType=media/);
  assert.strictEqual(patch.headers['content-type'], 'application/pdf');
  G.files.delete('file1');
  const c = await d.upload(Buffer.from('%PDF-1 three'), 'Filament Library.pdf');
  assert.strictEqual(c.fileId, 'file2');
  assert.strictEqual(c.linkChanged, true);
});

test('google drive: Upload now answers with the finished status (not still busy)', async () => {
  const G = fakeGoogle();
  const d = new GDrive({ file: tmp(), enc, dec, fetch: G.f, render: async () => ({ pdf: Buffer.from('%PDF'), name: 'L.pdf' }) });
  d.cfg = { clientId: CID, clientSecret: enc('s'), refresh: enc('rt1') };
  const seen = []; d.onStatus(st => seen.push(st.busy));
  const [a, b] = await Promise.all([d.runNow(), d.runNow()]);
  assert.strictEqual(a.busy, false);
  assert.strictEqual(b.busy, false);
  assert.ok(a.fileId);
  assert.strictEqual(seen[seen.length - 1], false);
});

test('google drive: updates wait until nothing has changed for the quiet time; access that ended asks to sign in again', async () => {
  const G = fakeGoogle();
  let renders = 0;
  const d = new GDrive({ file: tmp(), enc, dec, fetch: G.f, quietMs: 60, render: async () => { renders++; return { pdf: Buffer.from('%PDF'), name: 'L.pdf' }; } });
  d.cfg = { clientId: CID, clientSecret: enc('s'), refresh: enc('rt1') };
  d.changed();   // auto is off: nothing
  await new Promise(r => setTimeout(r, 100));
  assert.strictEqual(renders, 0);
  d.setAuto(true);
  for (let i = 0; i < 5; i++) { d.changed(); await new Promise(r => setTimeout(r, 25)); }   // a burst of changes
  assert.strictEqual(renders, 0);
  await new Promise(r => setTimeout(r, 120));
  assert.strictEqual(renders, 1);   // one upload after the burst
  assert.ok(!d.status().pendingSince);
  // signed-out access
  d.cfg.refresh = enc('dead'); d.access = null;
  await assert.rejects(d.runNow(), /Sign in again/);
  assert.strictEqual(d.status().connected, false);
});
