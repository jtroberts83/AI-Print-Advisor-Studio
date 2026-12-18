// Prints Library "AI sort": Claude looks at each file's picture and names (English name, what it is, a category),
// then groups the files that are the same design or project, even when their names have nothing in common, and
// sorts every file into a kind of thing ("Toolhead Service Stations"). Runs only when the user clicks AI sort and
// confirms the estimated cost. Results are kept in <userData>/library/ai.json, so a later run only looks at new or
// changed files (the grouping step, text only, runs again over everything).
const fs = require('fs/promises');
const path = require('path');

const LOOK_MODELS = { quick: 'claude-haiku-5-5', thorough: 'claude-sonnet-5-5' };
const GROUP_MODEL = 'claude-sonnet-5-5';
const BATCH = 12;          // files per "look" request
const PARALLEL = 4;        // look requests at once
const CHUNK = 1500;        // files per grouping request
const MAX_PIC = 1.5e6;     // bytes: bigger embedded pictures are skipped (the name is still read)

// $ per million tokens, for the estimate shown before a run (actual costs are recorded by src/spend.js)
const PRICE = { 'claude-haiku-5-5': [0.10, 0.50], 'claude-sonnet-5-5': [2, 10] };
const LOOK_IN = 340, LOOK_OUT = 110, GROUP_IN = 60, GROUP_OUT = 8;   // tokens per file, measured on a real library

const sigOf = (r) => r.hash || `${r.size}:${r.mtime}`;
const folderOf = (r) => {
  const rel = String(r.zip ? `${r.zip}::${r.entry || ''}` : r.path).slice(String(r.root || '').length).replace(/^[\\/]+/, '');
  return rel.split(/[\\/]|::/).slice(0, -1).join(' / ');
};

function estimate(items, store, level) {
  const todo = items.filter(r => needsLook(r, store));
  const look = PRICE[LOOK_MODELS[level]] || PRICE['claude-haiku-5-5'], grp = PRICE[GROUP_MODEL];
  const usd = (todo.length * (LOOK_IN * look[0] + LOOK_OUT * look[1]) + items.length * (GROUP_IN * grp[0] + GROUP_OUT * grp[1])) / 1e6;
  return { look: todo.length, total: items.length, usd: +usd.toFixed(2) };
}
const needsLook = (r, store) => { const f = store.files[r.id]; return !f || f.sig !== sigOf(r); };

// ---------- step 1: look at each file ----------
const LOOK_SYSTEM = `You catalogue a person's 3D print files (3MF projects, STL models, G-code). For each file you get its file name, the folder it is in, any title and object names stored in it, and usually a picture of the model (drawn from the file, or the slicer's own preview).
Return for every file:
- englishName: a short, clear English name for the file (2 to 7 words, Title Case). Translate names in other languages (German, Chinese, Italian, etc.) into English. Keep meaningful product, printer and brand names (e.g. "Toolhead Service Station (PopCap)", "Gridfinity Base Set"). Drop download noise: "Meshy AI", dates, hashes, "(advisor ...)", "NoAMS", file-version clutter. If the name says nothing (e.g. "multi color", "model (7)", a hash), name it from the picture.
- nameLanguage: the ISO 639-1 code of the file name's language ("en" if English or only product codes).
- whatItIs: the specific kind of object, singular and lower case ("toolhead service station", "reindeer figure", "webcam mount", "cable clip", "flow rate calibration test").
- looks: one sentence describing what the picture shows: overall shape, the parts on the plate, distinctive features. This is used to find the same design in other files, so mention what would identify it.
- category: a broad category in Title Case, such as "3D Printer Accessories", "Christmas Decorations", "Halloween", "Animal Figures", "Characters & Figures", "Home & Organization", "Tools & Workshop", "Toys & Games", "Garden", "Tech & Mounts", "Calibration & Test Prints", "Vases & Planters", "Jewelry & Wearables", "Cosplay & Props", "Parts & Hardware".
Use the picture first; names can be misleading (unrelated files often share a download name). Answer for every file number given.`;

const lookSchema = {
  type: 'object', additionalProperties: false, required: ['files'],
  properties: { files: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['n', 'englishName', 'nameLanguage', 'whatItIs', 'looks', 'category'],
    properties: { n: { type: 'integer' }, englishName: { type: 'string' }, nameLanguage: { type: 'string' }, whatItIs: { type: 'string' }, looks: { type: 'string' }, category: { type: 'string' } } } } },
};

async function picture(r, thumbs) {
  const f = r.ov || r.cover || (r.pics && r.pics[0] && r.pics[0].file);
  if (!f || !/^[0-9a-f]{16}_[a-z0-9]+\.(png|jpg|webp)$/.test(f)) return null;
  try {
    const buf = await fs.readFile(path.join(thumbs, f));
    if (buf.length > MAX_PIC) return null;
    const ext = f.split('.').pop();
    return { type: 'image', source: { type: 'base64', media_type: ext === 'jpg' ? 'image/jpeg' : `image/${ext}`, data: buf.toString('base64') } };
  } catch { return null; }
}

async function lookContent(batch, thumbs) {
  const content = [];
  for (let k = 0; k < batch.length; k++) {
    const r = batch[k], i = r.info || {};
    const facts = [`File ${k + 1}: "${require('./names').fileOf(r.entry || r.path)}"`];
    const folder = folderOf(r); if (folder) facts.push(`folder: ${folder}`);
    if (i.title) facts.push(`title: ${i.title}`);
    if (i.objects && i.objects.length) facts.push(`objects: ${i.objects.slice(0, 8).join(', ')}`);
    if (i.plates && i.plates.length > 1) facts.push(`${i.plates.length} plates`);
    const pic = await picture(r, thumbs);
    content.push({ type: 'text', text: facts.join('; ') + (pic ? '' : ' (no picture)') });
    if (pic) content.push(pic);
  }
  content.push({ type: 'text', text: `Describe files 1 to ${batch.length}.` });
  return content;
}

// ---------- step 2: group and sort ----------
const GROUP_SYSTEM = `You organise a person's 3D print library. Each line is one file: number | English name | what it is | what its picture shows | category | folder | original file name | folder group.
Return:
1. groups: sets of files that are the SAME design or project: versions, remixes, colour variants, scaled copies, re-saved or re-sliced copies, the STL and the project made from it, or the parts of one model. Use the descriptions of the pictures: two files whose pictures show the same object (even from another angle, zoomed differently, or arranged differently on the plate) belong together even when their names are unrelated or in different languages. Do NOT group different designs just because they are the same kind of thing: two different reindeer models are two groups. Files in the same "folder group" were downloaded together and usually belong together, but split them if they are clearly unrelated. Only groups of 2 or more files; each file in at most one group. Name each group in English (Title Case, 2 to 6 words) after the design.
2. kinds: put EVERY file into exactly one kind of thing, named in plural Title Case ("Toolhead Service Stations", "Reindeer Figures", "Webcam Mounts", "Flow Rate Calibration Tests"), with its broad category. Merge near-synonyms into one kind. A kind with a single file is fine when nothing else is similar.
Refer to files only by their numbers.`;

const groupSchema = {
  type: 'object', additionalProperties: false, required: ['groups', 'kinds'],
  properties: {
    groups: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'members'], properties: { name: { type: 'string' }, members: { type: 'array', items: { type: 'integer' } } } } },
    kinds: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['name', 'category', 'members'], properties: { name: { type: 'string' }, category: { type: 'string' }, members: { type: 'array', items: { type: 'integer' } } } } },
  },
};

const clean = (s, n = 200) => String(s || '').replace(/[|\r\n]+/g, ' ').trim().slice(0, n);
function groupLines(rows, store, smartOf, similar) {
  const num = new Map(rows.map((r, k) => [r.id, k + 1]));
  const lines = rows.map((r, k) => {
    const f = store.files[r.id] || {};
    return [k + 1, clean(f.en, 80), clean(f.what, 60), clean(f.looks, 220), clean(f.category, 40), clean(folderOf(r), 80), clean(require('./names').fileOf(r.entry || r.path), 100), smartOf(r.id) || '-'].join(' | ');
  });
  const pairs = (similar || []).map(([a, b]) => (num.has(a) && num.has(b) ? `${num.get(a)}-${num.get(b)}` : null)).filter(Boolean).slice(0, 800);
  let text = lines.join('\n');
  if (pairs.length) text += `\n\nPairs whose pictures look almost the same (shape compared after cropping and scaling, so they may still differ in detail): ${pairs.join(', ')}`;
  return text;
}

// split a big library by category so each grouping request stays a sensible size
function chunks(rows, store) {
  if (rows.length <= CHUNK) return [rows];
  const byCat = new Map();
  for (const r of rows) { const c = (store.files[r.id] || {}).category || 'Other'; (byCat.get(c) || byCat.set(c, []).get(c)).push(r); }
  const out = []; let cur = [];
  for (const list of [...byCat.values()].sort((a, b) => b.length - a.length)) {
    for (let k = 0; k < list.length; k += CHUNK) {
      const part = list.slice(k, k + CHUNK);
      if (cur.length + part.length > CHUNK && cur.length) { out.push(cur); cur = []; }
      cur.push(...part);
    }
  }
  if (cur.length) out.push(cur);
  return out;
}

// turn the numbered answer back into file ids; ignores numbers out of range and files listed twice
function readSort(ans, rows) {
  const idOf = (n) => (Number.isInteger(n) && n >= 1 && n <= rows.length ? rows[n - 1].id : null);
  const used = new Set(), groups = [];
  for (const g of ans.groups || []) {
    const ids = [...new Set((g.members || []).map(idOf).filter(Boolean))].filter(id => !used.has(id));
    if (ids.length < 2) continue;
    ids.forEach(id => used.add(id));
    groups.push({ name: clean(g.name, 80) || 'Group', ids });
  }
  const placed = new Set(), kinds = new Map();
  for (const k of ans.kinds || []) {
    const name = clean(k.name, 60); if (!name) continue;
    const kk = kinds.get(name.toLowerCase()) || { name, category: clean(k.category, 40) || 'Other', ids: [] };
    for (const id of (k.members || []).map(idOf)) if (id && !placed.has(id)) { placed.add(id); kk.ids.push(id); }
    kinds.set(name.toLowerCase(), kk);
  }
  return { groups, kinds: [...kinds.values()].filter(k => k.ids.length) };
}

// ---------- the run ----------
// items: index records; store: loaded ai.json; call: (args) => callStructured(args); onProgress({phase, done, total})
async function run({ items, store, level = 'quick', apiKey, call, thumbs, similar = [], smartOf = () => null, onProgress = () => {}, save = async () => {}, cancelled = () => false }) {
  const model = LOOK_MODELS[level] || LOOK_MODELS.quick;
  const todo = items.filter(r => needsLook(r, store));
  let done = 0, failed = 0, lastErr = null;
  onProgress({ phase: 'look', done, total: todo.length });
  const batches = [];
  for (let k = 0; k < todo.length; k += BATCH) batches.push(todo.slice(k, k + BATCH));
  let next = 0;
  const worker = async () => {
    while (next < batches.length && !cancelled()) {
      const batch = batches[next++];
      try {
        const ans = await call({ apiKey, model, system: LOOK_SYSTEM, content: await lookContent(batch, thumbs), schema: lookSchema });
        for (const f of ans.files || []) {
          const r = batch[f.n - 1]; if (!r) continue;
          store.files[r.id] = { sig: sigOf(r), en: clean(f.englishName, 80), lang: clean(f.nameLanguage, 8).toLowerCase(), what: clean(f.whatItIs, 60), looks: clean(f.looks, 240), category: clean(f.category, 40), model };
        }
      } catch (e) {
        failed += batch.length; lastErr = e;
        if (/API key|credits|not found/i.test(e.message)) throw e;   // nothing else will work either
      }
      done += batch.length;
      onProgress({ phase: 'look', done, total: todo.length });
      await save();
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL, batches.length) }, worker));
  if (cancelled()) return { cancelled: true, looked: done, failed };
  if (failed && failed === todo.length) throw lastErr || new Error('Claude could not look at the files.');

  const rows = items.filter(r => store.files[r.id]);
  const parts = chunks(rows, store);
  const sorted = { groups: [], kinds: [] };
  for (let k = 0; k < parts.length && !cancelled(); k++) {
    onProgress({ phase: 'group', done: k, total: parts.length });
    const ans = await call({ apiKey, model: GROUP_MODEL, system: GROUP_SYSTEM, content: [{ type: 'text', text: groupLines(parts[k], store, smartOf, similar) }], schema: groupSchema });
    const s = readSort(ans, parts[k]);
    sorted.groups.push(...s.groups);
    for (const kd of s.kinds) {
      const have = sorted.kinds.find(x => x.name.toLowerCase() === kd.name.toLowerCase());
      if (have) have.ids.push(...kd.ids); else sorted.kinds.push(kd);
    }
  }
  if (cancelled()) return { cancelled: true, looked: done, failed };
  store.sort = { at: Date.now(), level, groups: sorted.groups, kinds: sorted.kinds };
  await save();
  onProgress({ phase: 'done', done: 1, total: 1 });
  return { looked: done, failed, groups: sorted.groups.length, kinds: sorted.kinds.length };
}

const blank = () => ({ v: 1, files: {}, sort: null });
async function load(dir) {
  try { const s = JSON.parse(await fs.readFile(path.join(dir, 'ai.json'), 'utf8')); return s && s.v === 1 ? { ...blank(), ...s } : blank(); } catch { return blank(); }
}
async function store(dir, s) {
  await fs.writeFile(path.join(dir, 'ai.json.tmp'), JSON.stringify(s));
  await fs.rename(path.join(dir, 'ai.json.tmp'), path.join(dir, 'ai.json'));
}

module.exports = { run, estimate, load, store, blank, readSort, groupLines, chunks, lookContent, sigOf, LOOK_MODELS, GROUP_MODEL };
