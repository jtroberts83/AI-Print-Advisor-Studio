// Rebuilds the Snapmaker Orca profile index (profile-index.json) off the main thread: building it reads hundreds of
// profile files, which on a cold disk (or with antivirus scanning each one) can take most of a minute.
'use strict';
const { workerData, parentPort } = require('worker_threads');
const { ProfileLibrary } = require('./profiles');

const t = Date.now();
try {
  new ProfileLibrary(workerData.exe, { cacheFile: workerData.cacheFile, machine: workerData.machine });
  parentPort.postMessage({ ok: true, ms: Date.now() - t });
} catch (e) {
  parentPort.postMessage({ ok: false, error: e.message });
}
