// The splash screen (src/splash): a self-contained page, shown for a minimum time, and switched off for tests.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

test('the splash page loads nothing from outside and locks itself down', () => {
  const html = fs.readFileSync(path.join(__dirname, '..', 'src', 'splash', 'splash.html'), 'utf8');
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
  assert.doesNotMatch(html, /\b(src|href)=["']https?:/i);
  assert.match(html, /window\.splash = /);
});

test('the splash stays up at least 2.5 s and can be turned off', () => {
  const S = require('../src/splash');
  assert.strictEqual(S.MIN_MS, 2500);
  process.env.AIPA_NO_SPLASH = '1';
  try { assert.strictEqual(S.start({ version: '1.0.0' }), null); } finally { delete process.env.AIPA_NO_SPLASH; }
});
