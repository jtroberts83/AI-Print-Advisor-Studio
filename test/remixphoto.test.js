// Color remix, Realistic with a real photo (2.76): photos are downloaded by the app itself (https images only,
// the page's own picture as a fallback), and each part's photo color comes with the closest filaments for it.
const test = require('node:test');
const assert = require('node:assert');
const { downloadPhotos, pageImage } = require('../src/remixphoto');
const { closestFilaments } = require('../src/remix');

test('the photos Claude found are downloaded, falling back to the page’s own picture', async () => {
  const fetched = [];
  const fetchImage = async (url) => { fetched.push(url); if (/broken/.test(url)) throw new Error('HTTP 403'); return { type: 'image/jpeg', base64: 'AAAA' }; };
  const fetchText = async () => '<html><head><meta property="og:image" content="https://cdn.example.org/bear.jpg"></head></html>';
  const shrink = async () => 'data:image/jpeg;base64,BBBB';
  const out = await downloadPhotos([
    { image_url: 'https://upload.wikimedia.org/a.jpg', page_url: 'https://commons.wikimedia.org/wiki/File:A.jpg', title: 'Brown bear' },
    { image_url: 'https://broken.example.com/b.jpg', page_url: 'https://www.example.org/bears', title: 'Bear in a hat' },
    { image_url: 'https://broken.example.com/c.jpg', page_url: 'http://insecure.example.com/', title: 'skipped' },
  ], { fetchImage, fetchText, shrink });
  assert.strictEqual(out.length, 2);
  assert.deepStrictEqual(out.map(p => p.host), ['commons.wikimedia.org', 'example.org']);
  assert.ok(fetched.includes('https://cdn.example.org/bear.jpg'));
  assert.ok(out.every(p => p.dataUrl.startsWith('data:image/jpeg;base64,')));
});

test('a page’s picture is only taken from an https address', () => {
  assert.strictEqual(pageImage('<meta property="og:image" content="/img/x.png">', 'https://site.example/p'), 'https://site.example/img/x.png');
  assert.strictEqual(pageImage('<meta property="og:image" content="http://site.example/x.png">', 'https://site.example/p'), null);
  assert.strictEqual(pageImage('<p>no picture</p>', 'https://site.example/p'), null);
});

test('each photo color gets the closest filaments of the user’s, closest first', () => {
  const fil = [{ id: 'red', hex: '#C0392B' }, { id: 'maroon', hex: '#6E1414' }, { id: 'brown', hex: '#8B5A2B' }, { id: 'white', hex: '#F4F4F4' }, { id: 'gradient', hex: ['#FFFF00', '#7A2018'] }];
  const near = closestFilaments('#6F110F', fil);
  assert.strictEqual(near.length, 4);
  assert.strictEqual(near[0].id, 'maroon');
  assert.strictEqual(near[1].id, 'gradient');          // its closest color counts, not its first
  assert.ok(near.every((x, i) => i === 0 || x.deltaE >= near[i - 1].deltaE));
  assert.ok(!near.some(x => x.id === 'white'));
});
