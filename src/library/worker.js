// Prints Library worker: reads print files one at a time, so the app keeps responding while thousands are indexed.
const { parentPort } = require('worker_threads');
const fs = require('fs/promises');
const path = require('path');
const { parseFile, dropZip } = require('./parse');

parentPort.on('message', async (m) => {
  if (m.type === 'drop-zip') { dropZip(); return; }
  if (m.type !== 'parse') return;
  const { job, dir, mesh, target } = m;
  try {
    const r = await parseFile(job, { mesh, target });
    const pics = [];
    if (!m.meshOnly) {
      for (const p of r.pics) { const f = `${job.id}_p${p.plate}.${p.ext}`; await fs.writeFile(path.join(dir, f), p.data); pics.push({ plate: p.plate, file: f }); }
      if (r.cover) { const f = `${job.id}_c.${r.cover.ext}`; await fs.writeFile(path.join(dir, f), r.cover.data); r.coverFile = f; }
    }
    const msh = r.mesh;
    const transfer = msh ? [msh.pos.buffer, msh.col.buffer, msh.plate.buffer] : [];
    parentPort.postMessage({ type: 'done', seq: m.seq, ok: true, id: job.id,
      result: { hash: r.hash, fp: r.fp, info: r.info, links: r.links, pics, cover: r.coverFile || null, mesh: msh } }, transfer);
  } catch (e) {
    parentPort.postMessage({ type: 'done', seq: m.seq, ok: false, id: job.id, error: String(e && e.message || e).slice(0, 300) });
  }
});
