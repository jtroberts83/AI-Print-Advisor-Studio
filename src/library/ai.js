// Prints Library "AI sort": Claude looks at each file's picture and names (English name, what it is, a category),
// then groups the files that are the same design or project, even when their names have nothing in common, and
// sorts every file into a kind of thing ("Toolhead Service Stations"). Runs only when the user clicks AI sort and
// confirms the estimated cost. Results are kept in <userData>/library/ai.json, so a later run only looks at new or
// changed files. The grouping step goes by category in parts of about 200 files; each part's answer is kept too, so a
// later run only regroups the parts whose files changed (or the parts that failed last time).
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');

const LOOK_MODELS = { quick: 'claude-haiku-5-5', thorough: 'claude-sonnet-5-5' };
const GROUP_MODEL = 'claude-sonnet-5-5';
const BATCH = 12;          // files per "look" request
const PARALLEL = 4;        // look requests at once
const PART = 200;          // files per grouping request (1,450 in one request made answers too long to finish)
const MIN_PART = 25;       // a cut-off answer splits the part in two, down to this size
const GROUP_PARALLEL = 3;
const GROUP_VERSION = 2;   // bump when the grouping prompt changes, so kept answers are asked again
const MAX_PIC = 1.5e6;     // bytes: bigger embedded pictures are skipped (the name is still read)

// $ per million tokens, for the estimate shown before a run (actual costs are recorded by src/spend.js)
const PRICE = { 'claude-haiku-5-5': [0.10, 0.50], 'claude-sonnet-5-5': [2, 10] };
const LOOK_IN = 340, LOOK_OUT = 110, GROUP_IN = 130, GROUP_OUT = 20;   // tokens per file, measured on a real library

const sigOf = (r) => r.hash || `${r.size}:${r.mtime}`;
const folderOf = (r) => {
  const rel = String(r.zip ? `${r.zip}::${r.entry || ''}` : r.path).slice(String(r.root || '').length).replace(/^[\\/]+/, '');
  return rel.split(/[\\/]|::/).slice(0, -1).join(' / ');
};

// look: files Claude still has to look at; group: files in grouping parts that have to be asked (again)
function estimate(items, store, level, { force = false } = {}) {
  const todo = items.filter(r => needsLook(r, store));
  const known = items.filter(r => !needsLook(r, store));
  let group = 0;
  for (const p of parts(known, store)) if (force || !(store.parts || {})[p.key]) group += p.rows.length;
  // new files land in parts we can't know yet: count them and some of their part-mates
  if (todo.length) group = Math.min(items.length, group + todo.length + Math.min(known.length, todo.length * 20));
  const look = PRICE[LOOK_MODELS[level]] || PRICE['claude-haiku-5-5'], grp = PRICE[GROUP_MODEL];
  const usd = (todo.length * (LOOK_IN * look[0] + LOOK_OUT * look[1]) + group * (GROUP_IN * grp[0] + GROUP_OUT * grp[1])) / 1e6;
  return { look: todo.length, group, total: items.length, usd: +usd.toFixed(2) };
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

// the grouping parts: one per category (small categories share one), big categories cut into slices of about PART
// files in folder order, so files downloaded together stay together. Stable, so unchanged parts keep their key.
function parts(rows, store) {
  const catOf = (r) => (store.files[r.id] || {}).category || 'Other';
  const byCat = new Map();
  for (const r of rows) { const c = catOf(r); (byCat.get(c) || byCat.set(c, []).get(c)).push(r); }
  const small = [], buckets = [];
  for (const [c, list] of [...byCat].sort((a, b) => a[0].localeCompare(b[0]))) (list.length < 8 ? small : buckets).push(...(list.length < 8 ? list : [list]));
  if (small.length) buckets.push(small);
  const order = (r) => `${catOf(r)}\u0000${folderOf(r).toLowerCase()}\u0000${require('./names').fileOf(r.entry || r.path).toLowerCase()}\u0000${r.id}`;
  const out = [];
  for (const list of buckets) {
    list.sort((a, b) => (order(a) < order(b) ? -1 : 1));
    const n = Math.ceil(list.length / PART), size = Math.ceil(list.length / n);
    for (let k = 0; k < list.length; k += size) {
      const slice = list.slice(k, k + size);
      const h = crypto.createHash('sha1').update(String(GROUP_VERSION));
      for (const r of slice) { const f = store.files[r.id] || {}; h.update(`|${r.id}:${f.sig}:${f.model}`); }
      out.push({ key: h.digest('hex').slice(0, 20), rows: slice });
    }
  }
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
async function run({ items, store, level = 'quick', apiKey, call, thumbs, similar = [], smartOf = () => null, onProgress = () => {}, save = async () => {}, signal, force = false }) {
  const cancelled = () => !!(signal && signal.aborted);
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
        const ans = await call({ apiKey, model, system: LOOK_SYSTEM, content: await lookContent(batch, thumbs), schema: lookSchema, signal });
        for (const f of ans.files || []) {
          const r = batch[f.n - 1]; if (!r) continue;
          store.files[r.id] = { sig: sigOf(r), en: clean(f.englishName, 80), lang: clean(f.nameLanguage, 8).toLowerCase(), what: clean(f.whatItIs, 60), looks: clean(f.looks, 240), category: clean(f.category, 40), model };
        }
      } catch (e) {
        if (e.stopped || e.name === 'AbortError' || cancelled()) return;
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

  // step 2, part by part; kept answers are reused
  const rows = items.filter(r => store.files[r.id]);
  const all = parts(rows, store);
  store.parts = store.parts || {};
  const asks = all.filter(p => force || !store.parts[p.key]);
  let gdone = 0, gfailed = 0, gErr = null;
  onProgress({ phase: 'group', done: 0, total: asks.length });
  const ask = async (part) => {
    try {
      const ans = await call({ apiKey, model: GROUP_MODEL, system: GROUP_SYSTEM, content: [{ type: 'text', text: groupLines(part, store, smartOf, similar) }],
        schema: groupSchema, maxTokens: 16000, cutoffFails: true, signal });
      return readSort(ans, part);
    } catch (e) {
      if (!e.cutoff || part.length < MIN_PART * 2) throw e;
      const half = Math.ceil(part.length / 2);   // too long to answer in one go: ask for each half
      const x = await ask(part.slice(0, half)), y = await ask(part.slice(half));
      return { groups: [...x.groups, ...y.groups], kinds: [...x.kinds, ...y.kinds] };
    }
  };
  let gnext = 0;
  const gworker = async () => {
    while (gnext < asks.length && !cancelled()) {
      const p = asks[gnext++];
      try { store.parts[p.key] = { at: Date.now(), ...(await ask(p.rows)) }; }
      catch (e) {
        if (e.stopped || e.name === 'AbortError' || cancelled()) return;
        gfailed += p.rows.length; gErr = e;
        if (/API key|credits|not found/i.test(e.message)) { fatal = fatal || e; return; }
      }
      gdone++;
      onProgress({ phase: 'group', done: gdone, total: asks.length });
      await save();
    }
  };
  let fatal = null;
  await Promise.all(Array.from({ length: Math.min(GROUP_PARALLEL, asks.length) }, gworker));
  if (fatal) throw fatal;

  // put the kept parts together (a part that failed this time is left out until a later run)
  const live = new Set(all.map(p => p.key));
  for (const k of Object.keys(store.parts)) if (!live.has(k)) delete store.parts[k];
  const sorted = { groups: [], kinds: [] };
  for (const p of all) {
    const s = store.parts[p.key]; if (!s) continue;
    sorted.groups.push(...s.groups);
    for (const kd of s.kinds) {
      const have = sorted.kinds.find(x => x.name.toLowerCase() === kd.name.toLowerCase());
      if (have) have.ids.push(...kd.ids); else sorted.kinds.push({ ...kd, ids: [...kd.ids] });
    }
  }
  const unsorted = all.filter(p => !store.parts[p.key]).reduce((t, p) => t + p.rows.length, 0);
  store.problem = (failed || unsorted) ? { at: Date.now(), looks: failed, unsorted, message: String((gErr || lastErr || {}).message || '').slice(0, 300) } : null;
  if (sorted.groups.length || sorted.kinds.length) store.sort = { at: Date.now(), level, groups: sorted.groups, kinds: sorted.kinds };
  await save();
  if (cancelled()) return { cancelled: true, looked: done, failed };
  if (!store.sort) throw gErr || new Error('Claude could not group the files.');
  onProgress({ phase: 'done', done: 1, total: 1 });
  return { looked: done, failed, unsorted, asked: asks.length, groups: sorted.groups.length, kinds: sorted.kinds.length, problem: store.problem && store.problem.message };
}

const blank = () => ({ v: 1, files: {}, sort: null, parts: {}, problem: null });
async function load(dir) {
  try { const s = JSON.parse(await fs.readFile(path.join(dir, 'ai.json'), 'utf8')); return s && s.v === 1 ? { ...blank(), ...s } : blank(); } catch { return blank(); }
}
async function store(dir, s) {
  await fs.writeFile(path.join(dir, 'ai.json.tmp'), JSON.stringify(s));
  await fs.rename(path.join(dir, 'ai.json.tmp'), path.join(dir, 'ai.json'));
}

module.exports = { run, estimate, load, store, blank, readSort, groupLines, parts, lookContent, sigOf, LOOK_MODELS, GROUP_MODEL, PART };
