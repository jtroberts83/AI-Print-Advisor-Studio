// Print history ↔ the Print Monitor's camera media: the final photo it took of a print (kept on this PC, in
// monitor/gallery/<printer id>/<file>.jpg with a .json beside it) and the timelapse video the printer recorded
// (on the printer, e.g. "Solid Dampers_20261214095331.mp4": the G-code's name and the print's start time in UTC).

// "Solid Dampers.gcode", "Solid Dampers_20261214095331.mp4" and "solid_dampers" all become "solid dampers"
const stemKey = (f) => String(f || '').split('/').pop().replace(/\.(gcode|mp4|jpe?g)$/i, '').replace(/(_cover)?$/i, '')
  .replace(/_\d{14}$/, '').toLowerCase().replace(/[\s_]+/g, ' ').trim();

// the time in a timelapse's name (UTC), in seconds; null when it has none
function nameTime(p) {
  const m = /_(\d{14})(?:_cover)?\.\w+$/.exec(String(p || ''));
  if (!m) return null;
  const s = m[1], t = Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12), +s.slice(12, 14)) / 1000;
  return Number.isFinite(t) ? t : null;
}

// jobs: Print history jobs ({ id, printer, filename, start, end } with ISO times)
// photos: [{ pid, file, printer_name, job, taken }] from the gallery; videos: { <printer name>: [{ pid, path, root, size, modified, cover }] }
// → { <job id>: { photos: [...newest first], videos: [...] } } for the jobs that have any
function matchMedia(jobs, { photos = [], videos = {} } = {}, now = Date.now() / 1000) {
  const out = {};
  for (const j of jobs || []) {
    const st = j.start ? Date.parse(j.start) / 1000 : NaN, en = j.end ? Date.parse(j.end) / 1000 : null;
    if (!Number.isFinite(st)) continue;
    const key = stemKey(j.filename);
    if (!key) continue;
    // the photo is taken near the end (at 99 %), or when the print stops
    const hi = (en || now) + 900;
    const ph = photos.filter(p => p.printer_name === j.printer && stemKey(p.job) === key && p.taken >= st - 60 && p.taken <= hi)
      .sort((a, b) => b.taken - a.taken);
    const vs = (videos[j.printer] || []).filter((v) => {
      if (stemKey(v.path) !== key) return false;
      const t = nameTime(v.path);
      if (t != null && Math.abs(t - st) < 300) return true;   // named by the start time
      return !!en && v.modified >= en - 900 && v.modified <= en + 3600;   // or written when the print ended
    });
    if (ph.length || vs.length) out[j.id] = { photos: ph, videos: vs };
  }
  return out;
}

module.exports = { stemKey, nameTime, matchMedia };
