// Color remix, Realistic style (2.76): a real photo of what the model shows. Claude identifies the subject from the
// model's pictures and part names, searches the web for real photos of it (not 3D prints or renders), and gives their
// addresses; the app downloads them itself (https only, images only, shrunk and re-encoded so nothing but the pixels
// is kept). A second request reads each confirmed part's color in those photos, so the Realistic schemes can pick the
// filaments closest to the real thing. Uses the user's API key; the photos are only used for this, never saved.
const { callApi, callStructured } = require('./claude');

const MAX_PHOTOS = 3;

const FIND_SYSTEM = `You find real photographs of what a 3D model depicts, so its parts can be printed in their true colours.

1. Work out the real-world subject from the pictures of the model, its part names, the file name and the user's hint (e.g. "a brown bear wearing a red knitted Santa hat", "a green sea turtle", "a 1960s red fire truck"). If it's a known character, product or species, name it exactly.
2. Search the web for photographs of the real subject, or for a fictional character its official artwork. Not 3D prints, not 3D renders of the model, not toys of it (unless the subject itself is a toy), not drawings unless no photo exists.
3. Use web_fetch on promising pages to find the direct address of the image file itself (e.g. an upload.wikimedia.org/... .jpg, or the page's og:image). Prefer large, clear, well-lit photos that show the whole subject and the parts named, from sources that allow loading the image directly (Wikimedia Commons and Wikipedia are ideal).
4. Call report_photos once with up to ${MAX_PHOTOS} photos, best first. Every image_url must be an https address of an image file (jpg, png or webp) that you saw in a fetched page or search result; never invent one.`;

const REPORT = {
  name: 'report_photos',
  description: 'Report the subject and the best real photos of it.',
  input_schema: {
    type: 'object', additionalProperties: false, required: ['subject', 'photos'],
    properties: {
      subject: { type: 'string', description: 'what the model depicts, in a few words' },
      photos: { type: 'array', maxItems: MAX_PHOTOS, items: { type: 'object', additionalProperties: false, required: ['image_url', 'page_url', 'title'],
        properties: { image_url: { type: 'string' }, page_url: { type: 'string' }, title: { type: 'string', description: 'what the photo shows, a few words' } } } },
    },
  },
};

function modelContent({ images, parts, modelName, hint, subject }) {
  const content = [];
  for (const im of images || []) {
    content.push({ type: 'text', text: im.label });
    content.push({ type: 'image', source: { type: 'base64', media_type: im.dataUrl.slice(5, im.dataUrl.indexOf(';')), data: im.dataUrl.split(',')[1] } });
  }
  content.push({ type: 'text', text: JSON.stringify({ fileName: modelName, userHint: hint || undefined, subjectSoFar: subject || undefined,
    parts: (parts || []).map(p => ({ id: p.id, name: p.name, kind: p.kind, realColor: p.realColor || undefined })) }) });
  return content;
}

// what a request cost (tokens and web searches), as Settings › AI spending counts it
const usd = (model, u) => { try { return require('./spend').costOf(model, u) || 0; } catch { return 0; } };

// Step 1: the subject and photo addresses (web search). Returns { subject, photos: [{ image_url, page_url, title }], usd }.
async function searchPhotos({ apiKey, model, ...args }) {
  const messages = [{ role: 'user', content: [...modelContent(args), { type: 'text', text: 'Find real photos of this subject.' }] }];
  let data = null, cost = 0;
  for (let turn = 0; turn < 6; turn++) {   // a long search pauses (pause_turn): send the work back to continue
    const { res, data: d, msg } = await callApi(apiKey, { model, max_tokens: 8000, system: FIND_SYSTEM, messages,
      tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 5 }, { type: 'web_fetch_20260209', name: 'web_fetch', max_uses: 6 }, REPORT] });
    if (!res.ok) {
      if (res.status === 401) throw new Error('The API key was rejected. Check it in Settings.');
      throw new Error(`The photo search failed: ${msg}`);
    }
    data = d; cost += usd(model, d.usage || {});
    if (d.stop_reason !== 'pause_turn') break;
    messages.push({ role: 'assistant', content: d.content });
  }
  if (!data || data.stop_reason === 'refusal') throw new Error('Claude declined the photo search.');
  const call = (data.content || []).find(b => b.type === 'tool_use' && b.name === REPORT.name);
  if (!call) throw new Error('Claude didn’t find a photo of this subject.');
  const photos = (call.input.photos || []).filter(p => /^https:\/\//i.test(p.image_url || '')).slice(0, MAX_PHOTOS);
  return { subject: String(call.input.subject || '').slice(0, 200), photos, usd: cost };
}

// the page's own main picture, when the address Claude gave isn't an image the app can load
function pageImage(html, base) {
  const m = /<meta[^>]+(?:property|name)=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i.exec(html) || /<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']og:image["']/i.exec(html)
    || /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i.exec(html);
  if (!m) return null;
  try { const u = new URL(m[1].replace(/&amp;/g, '&'), base); return u.protocol === 'https:' ? u.href : null; } catch { return null; }
}

// Step 2: download them. fetchImage(url) → { type, base64 } (throws if not an image); fetchText(url) → html;
// shrink({ type, base64 }) → data URL (re-encoded, smaller). Photos that can't be loaded are left out.
async function downloadPhotos(photos, { fetchImage, fetchText, shrink }) {
  const out = [];
  for (const p of photos) {
    let img = null;
    try { img = await fetchImage(p.image_url); } catch {}
    if (!img && /^https:\/\//i.test(p.page_url || '')) {
      try { const alt = pageImage(await fetchText(p.page_url), p.page_url); if (alt) img = await fetchImage(alt); } catch {}
    }
    if (!img) continue;
    let dataUrl = null;
    try { dataUrl = await shrink(img); } catch {}
    if (!dataUrl) continue;
    let host = ''; try { host = new URL(p.page_url || p.image_url).hostname.replace(/^www\./, ''); } catch {}
    out.push({ dataUrl, title: String(p.title || '').slice(0, 120), page: /^https:\/\//i.test(p.page_url || '') ? p.page_url : p.image_url, host });
  }
  return out;
}

// Step 3: each part's color in the photos. → { parts: [{ id, hex, seen }] }
const COLOR_SYSTEM = `You read colours from photographs for a 3D-printing colour match. You get real photos of a subject, pictures of a 3D model of it with its numbered parts, and the list of parts. For each part, give the colour that part has on the real subject in the photos, as one solid filament colour (hex): the part's typical colour in even light, ignoring shadows, highlights, reflections and the background. If a part isn't visible in any photo, give its natural colour and say so in "seen". Never give one part another part's colour.`;
const COLOR_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['parts'],
  properties: { parts: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'hex', 'seen'],
    properties: { id: { type: 'integer' }, hex: { type: 'string', description: '#RRGGBB' }, seen: { type: 'string', description: '"in the photo", or why not' } } } } },
};
async function readPartColors({ apiKey, model, photos, shots, parts, subject, partsAre }) {
  const content = [];
  photos.forEach((p, i) => { content.push({ type: 'text', text: `Real photo ${i + 1}: ${p.title}` }); content.push({ type: 'image', source: { type: 'base64', media_type: p.dataUrl.slice(5, p.dataUrl.indexOf(';')), data: p.dataUrl.split(',')[1] } }); });
  for (const s of shots || []) { content.push({ type: 'text', text: s.label }); content.push({ type: 'image', source: { type: 'base64', media_type: s.dataUrl.slice(5, s.dataUrl.indexOf(';')), data: s.dataUrl.split(',')[1] } }); }
  content.push({ type: 'text', text: JSON.stringify({ subject, partsAre: partsAre || undefined, parts: parts.map(p => ({ id: p.id, name: p.name, kind: p.kind })) }) });
  const r = await callStructured({ apiKey, model, system: COLOR_SYSTEM, content, schema: COLOR_SCHEMA });
  const ids = new Set(parts.map(p => p.id));
  return (r.parts || []).filter(p => ids.has(p.id) && /^#?[0-9a-f]{6}$/i.test(String(p.hex).trim()))
    .map(p => ({ id: p.id, hex: `#${String(p.hex).trim().replace('#', '').toUpperCase()}`, seen: String(p.seen || '').slice(0, 120) }));
}

module.exports = { searchPhotos, downloadPhotos, readPartColors, pageImage, MAX_PHOTOS };
