'use strict';
// Google Drive for the filament library PDF (2.84): the person signs in with Google once (in their own browser), and the
// app keeps ONE PDF file in their Drive up to date. Updating replaces the file's contents (Drive keeps the same file,
// so its share link keeps working); Drive keeps the old copies as versions.
//
// Sign-in: OAuth 2.0 for desktop apps (loopback redirect to 127.0.0.1 with PKCE), scope drive.file only: the app can
// see and change only the files it made itself, nothing else in the person's Drive. Google needs an OAuth client for
// that: the person makes one in their own Google Cloud project (a "Desktop app" client) and pastes its ID and secret in
// the app (docs/USER-GUIDE.md "Google Drive"). The secret of a desktop client isn't really secret (Google says so);
// it's kept encrypted anyway, like the refresh token.
//
// Kept in <userData>/google-drive.json: { clientId, clientSecret (encrypted), refresh (encrypted), name, email,
// fileId, fileName, link, lastUpload, lastError, auto, pendingSince }
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const API = 'https://www.googleapis.com';
const SCOPE = 'https://www.googleapis.com/auth/drive.file';
const QUIET_MS = 10 * 60e3;   // update the Drive copy this long after the last change

const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function pkce() {
  const verifier = b64url(crypto.randomBytes(48));
  return { verifier, challenge: b64url(crypto.createHash('sha256').update(verifier).digest()) };
}
const looksLikeClientId = (s) => /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/i.test(String(s || '').trim());
const viewLink = (id) => `https://drive.google.com/file/d/${encodeURIComponent(id)}/view`;

class GDrive {
  // enc/dec: encrypt/decrypt a string for the file (main.js, safeStorage); openExternal(url): the person's browser
  // render(): Promise<{ pdf: Buffer, name }> the PDF to upload; fetch for tests
  constructor({ file, enc, dec, openExternal, render, log = () => {}, fetch: f, now = () => Date.now(), quietMs = QUIET_MS, endpoints = {} }) {
    Object.assign(this, { file, enc, dec, openExternal, render, log, now, quietMs });
    this.fetch = f || ((...a) => globalThis.fetch(...a));
    this.ep = { auth: AUTH_URL, token: TOKEN_URL, revoke: REVOKE_URL, api: API, ...endpoints };
    this.cfg = {};
    try { const d = JSON.parse(fs.readFileSync(file, 'utf8')); if (d && typeof d === 'object') this.cfg = d; } catch {}
    this.access = null;   // { token, until }
    this.timer = null;
    this.running = null;
    this.listeners = new Set();
  }
  onStatus(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit() { const s = this.status(); for (const fn of this.listeners) { try { fn(s); } catch {} } }
  save() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.cfg, null, 1));
      fs.renameSync(this.file + '.tmp', this.file);
    } catch (e) { this.log(`google drive: saving settings: ${e.message}`); }
  }
  get connected() { return !!(this.cfg.refresh && this.cfg.clientId); }
  // what the Export window shows (never the secret or tokens)
  status() {
    const c = this.cfg;
    return { clientId: c.clientId || '', hasSecret: !!c.clientSecret, connected: this.connected, name: c.name || '', email: c.email || '',
      fileId: c.fileId || '', fileName: c.fileName || '', link: c.fileId ? (c.link || viewLink(c.fileId)) : '', lastUpload: c.lastUpload || 0,
      lastError: c.lastError || '', auto: !!c.auto, pendingSince: c.pendingSince || 0,
      dueAt: this.timer && c.pendingSince ? this.dueAt : 0, busy: !!this.running, linkChanged: !!c.linkChanged, quietMin: Math.round(this.quietMs / 60e3) };
  }
  setClient({ clientId, clientSecret }) {
    const id = String(clientId || '').trim(), secret = String(clientSecret || '').trim();
    if (!looksLikeClientId(id)) throw new Error('That doesn’t look like an OAuth client ID (it ends in .apps.googleusercontent.com).');
    if (secret.length < 10) throw new Error('Paste the client secret too.');
    if (id !== this.cfg.clientId) { delete this.cfg.refresh; this.access = null; }
    this.cfg.clientId = id;
    this.cfg.clientSecret = this.enc(secret);
    this.save(); this.emit();
  }
  secret() { return this.cfg.clientSecret ? this.dec(this.cfg.clientSecret) : ''; }

  // Sign in: Google's page opens in the person's browser; it sends them back to a one-time address on this PC
  async connect({ timeoutMs = 5 * 60e3 } = {}) {
    if (!this.cfg.clientId || !this.secret()) throw new Error('Paste your OAuth client ID and secret first.');
    const { verifier, challenge } = pkce(), state = b64url(crypto.randomBytes(16));
    const server = http.createServer();
    await new Promise((res, rej) => { server.once('error', rej); server.listen(0, '127.0.0.1', res); });
    const redirect = `http://127.0.0.1:${server.address().port}`;
    const page = (title, text) => `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font:16px Segoe UI,sans-serif;display:flex;align-items:center;justify-content:center;height:90vh;background:#f4f6f8;color:#1d232b"><div style="background:#fff;padding:32px 40px;border-radius:14px;box-shadow:0 8px 30px rgba(0,0,0,.08);max-width:460px"><h2 style="margin:0 0 8px">${title}</h2><p style="margin:0;color:#5b6570">${text}</p></div>`;
    const code = await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('Google sign-in timed out. Try again.')), timeoutMs);
      server.on('request', (req, res) => {
        const u = new URL(req.url, redirect);
        if (u.pathname !== '/') { res.writeHead(404); res.end(); return; }
        const err = u.searchParams.get('error');
        if (u.searchParams.get('state') !== state) { res.writeHead(400, { 'content-type': 'text/html; charset=utf-8' }); res.end(page('That didn’t work', 'The answer from Google didn’t match. Start again from the app.')); return; }
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        if (err) { res.end(page('Not connected', 'You cancelled, or Google refused. You can close this tab.')); clearTimeout(t); reject(new Error(err === 'access_denied' ? 'Google sign-in was cancelled.' : `Google said: ${err}`)); return; }
        res.end(page('Connected to Google Drive', 'You can close this tab and go back to AI 3D Print Advisor Studio.'));
        clearTimeout(t); resolve(u.searchParams.get('code'));
      });
      const q = new URLSearchParams({ client_id: this.cfg.clientId, redirect_uri: redirect, response_type: 'code', scope: SCOPE,
        code_challenge: challenge, code_challenge_method: 'S256', state, access_type: 'offline', prompt: 'consent' });
      Promise.resolve(this.openExternal(`${this.ep.auth}?${q}`)).catch((e) => { clearTimeout(t); reject(e); });
    }).finally(() => server.close());
    const tok = await this.tokenCall({ code, client_id: this.cfg.clientId, client_secret: this.secret(), redirect_uri: redirect, grant_type: 'authorization_code', code_verifier: verifier });
    if (!tok.refresh_token) throw new Error('Google didn’t give the app lasting access. Remove the app’s access in your Google account and try again.');
    this.cfg.refresh = this.enc(tok.refresh_token);
    this.access = { token: tok.access_token, until: this.now() + (tok.expires_in || 3600) * 1000 - 60e3 };
    delete this.cfg.lastError;
    try {
      const me = await this.api('GET', '/drive/v3/about?fields=user(displayName,emailAddress)');
      this.cfg.name = (me.user && me.user.displayName) || ''; this.cfg.email = (me.user && me.user.emailAddress) || '';
    } catch {}
    this.save(); this.emit();
    return this.status();
  }
  async disconnect() {
    const r = this.cfg.refresh ? this.dec(this.cfg.refresh) : '';
    if (r) { try { await this.fetch(`${this.ep.revoke}?token=${encodeURIComponent(r)}`, { method: 'POST' }); } catch {} }
    this.cancel();
    for (const k of ['refresh', 'name', 'email', 'pendingSince', 'lastError']) delete this.cfg[k];
    this.cfg.auto = false; this.access = null;
    this.save(); this.emit();
  }
  async tokenCall(form) {
    const r = await this.fetch(this.ep.token, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString() });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      if (j.error === 'invalid_grant') { delete this.cfg.refresh; this.save(); throw Object.assign(new Error('Google Drive access has ended (removed, or expired). Sign in again.'), { code: 'SIGNIN' }); }
      throw new Error(`Google sign-in: ${j.error_description || j.error || `HTTP ${r.status}`}`);
    }
    return j;
  }
  async token() {
    if (this.access && this.access.until > this.now()) return this.access.token;
    if (!this.connected) throw Object.assign(new Error('Not signed in to Google Drive.'), { code: 'SIGNIN' });
    const j = await this.tokenCall({ client_id: this.cfg.clientId, client_secret: this.secret(), refresh_token: this.dec(this.cfg.refresh), grant_type: 'refresh_token' });
    this.access = { token: j.access_token, until: this.now() + (j.expires_in || 3600) * 1000 - 60e3 };
    return this.access.token;
  }
  async api(method, p, { body, headers = {}, raw = false } = {}) {
    const r = await this.fetch(this.ep.api + p, { method, headers: { authorization: `Bearer ${await this.token()}`, ...headers }, body });
    if (raw) return r;
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(`Google Drive: ${(j.error && j.error.message) || `HTTP ${r.status}`}`), { status: r.status });
    return j;
  }

  // Put the PDF in Drive: the same file again when there is one (same link), a new file the first time (or when the
  // old one was deleted). Returns the status.
  async upload(pdf, name) {
    const fileName = String(name || 'Filament library.pdf').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 120) || 'Filament library.pdf';
    let id = this.cfg.fileId, linkChanged = false;
    if (id) {
      const r = await this.api('PATCH', `/upload/drive/v3/files/${encodeURIComponent(id)}?uploadType=media&fields=id,name,webViewLink,trashed`, { body: pdf, headers: { 'content-type': 'application/pdf' }, raw: true });
      if (r.status === 404) { id = ''; linkChanged = true; }
      else {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw Object.assign(new Error(`Google Drive: ${(j.error && j.error.message) || `HTTP ${r.status}`}`), { status: r.status });
        if (j.trashed) { id = ''; linkChanged = true; }   // in the bin: start a new file rather than update a binned one
        else { this.cfg.link = j.webViewLink || viewLink(id); this.cfg.fileName = j.name || this.cfg.fileName; }
      }
    }
    if (!id) {
      const boundary = 'aipa' + crypto.randomBytes(8).toString('hex');
      const meta = { name: fileName, mimeType: 'application/pdf', description: 'Filament library from AI 3D Print Advisor Studio. Updated automatically; the link stays the same.' };
      const body = Buffer.concat([
        Buffer.from(`--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\ncontent-type: application/pdf\r\n\r\n`),
        Buffer.from(pdf), Buffer.from(`\r\n--${boundary}--\r\n`)]);
      const j = await this.api('POST', '/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink', { body, headers: { 'content-type': `multipart/related; boundary=${boundary}` } });
      this.cfg.fileId = j.id; this.cfg.fileName = j.name || fileName; this.cfg.link = j.webViewLink || viewLink(j.id);
      this.cfg.linkChanged = linkChanged;
    } else this.cfg.linkChanged = false;
    this.cfg.lastUpload = this.now();
    delete this.cfg.lastError;
    this.save(); this.emit();
    return this.status();
  }

  // ---------------------------------------------------------------- automatic updates
  setAuto(on) { this.cfg.auto = !!on && this.connected; if (!this.cfg.auto) this.cancel(); this.save(); this.emit(); }
  // the filament library changed: update Drive once nothing has changed for quietMs
  changed() {
    if (!this.cfg.auto || !this.connected) return;
    // (a change during an upload gets its own mark, so the upload finishing doesn't clear it)
    this.cfg.pendingSince = this.running ? this.now() + 1 : this.cfg.pendingSince || this.now();
    this.schedule(this.quietMs);
    this.save();
  }
  schedule(ms) {
    if (this.timer) clearTimeout(this.timer);
    this.dueAt = this.now() + ms;
    this.timer = setTimeout(() => { this.timer = null; this.runNow('auto').catch(() => {}); }, ms);
    if (this.timer.unref) this.timer.unref();
    this.emit();
  }
  cancel() { if (this.timer) clearTimeout(this.timer); this.timer = null; delete this.cfg.pendingSince; }
  // at start-up: a change the app didn't get to upload before it closed goes up after the quiet time
  resume() { if (this.cfg.auto && this.connected && this.cfg.pendingSince) this.schedule(this.quietMs); }
  async runNow(why = 'now') {
    if (this.running) return this.running.then(() => this.status());
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const startedFrom = this.cfg.pendingSince || 0;
    this.running = (async () => {
      this.emit();
      try {
        const { pdf, name } = await this.render();
        await this.upload(pdf, name);
        // a change made while it was uploading waits for its own quiet time
        if (this.cfg.pendingSince === startedFrom) delete this.cfg.pendingSince;
        this.log(`google drive: filament PDF ${why === 'auto' ? 'updated automatically' : 'updated'} (${Math.round(pdf.length / 1024)} KB)`);
      } catch (e) {
        this.cfg.lastError = e.message;
        this.log(`google drive: ${e.message}`);
        // try again later unless signing in again is needed
        if (why === 'auto' && e.code !== 'SIGNIN' && this.cfg.auto) this.schedule(30 * 60e3);
        throw e;
      } finally {
        this.save();
        this.running = null;
        this.emit();
      }
    })();
    // the status after the upload has finished (busy cleared), not from inside it
    return this.running.then(() => this.status());
  }
}

module.exports = { GDrive, pkce, looksLikeClientId, viewLink, SCOPE, QUIET_MS };
