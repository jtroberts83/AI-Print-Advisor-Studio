// Printer profiles read the way Bambu Studio reads them (2.61.2): G-code templates pulled in with "include",
// and the newer profiles the slicer downloaded into its data folder used over the installed ones.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

function write(file, obj) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof obj === 'string' ? obj : JSON.stringify(obj)); }

function fakeBambu(root, { installed, downloaded }) {
  const exe = path.join(root, 'Bambu Studio', 'bambu-studio.exe');
  write(exe, '');
  const put = (dir, version, gcode) => {
    const list = [
      { name: 'fdm_common', sub_path: 'machine/fdm_common.json' },
      { name: 'Test H3 template machine_start_gcode', sub_path: 'machine/Test H3 template machine_start_gcode.json' },
      { name: 'Test H3 0.4 nozzle', sub_path: 'machine/Test H3 0.4 nozzle.json' },
      { name: 'Test H3 0.2 nozzle', sub_path: 'machine/Test H3 0.2 nozzle.json' },
    ];
    write(path.join(dir, 'BBL.json'), { name: 'Bambu Lab', version, machine_list: list, process_list: [], filament_list: [] });
    write(path.join(dir, 'BBL/machine/fdm_common.json'), { type: 'machine', name: 'fdm_common', instantiation: 'false', machine_start_gcode: 'COMMON START', machine_end_gcode: 'COMMON END', printable_height: '250' });
    write(path.join(dir, 'BBL/machine/Test H3 template machine_start_gcode.json'), { name: 'Test H3 template machine_start_gcode', instantiation: 'false', machine_start_gcode: gcode });
    write(path.join(dir, 'BBL/machine/Test H3 0.4 nozzle.json'), { type: 'machine', name: 'Test H3 0.4 nozzle', inherits: 'fdm_common', instantiation: 'true', printer_model: 'Test H3', printable_height: '325', include: ['Test H3 template machine_start_gcode'] });
    write(path.join(dir, 'BBL/machine/Test H3 0.2 nozzle.json'), { type: 'machine', name: 'Test H3 0.2 nozzle', inherits: 'Test H3 0.4 nozzle', instantiation: 'true', nozzle_diameter: ['0.2'] });
  };
  put(path.join(root, 'Bambu Studio', 'resources', 'profiles'), installed, 'H3 START (installed)');
  if (downloaded) put(path.join(root, 'AppData', 'BambuStudio', 'system'), downloaded, 'H3 START (downloaded)');
  return exe;
}

function withAppData(dir, fn) {
  const old = process.env.APPDATA;
  process.env.APPDATA = dir;
  try { return fn(); } finally { if (old === undefined) delete process.env.APPDATA; else process.env.APPDATA = old; }
}

test('a printer whose G-code is in an "include" template gets that G-code, not the common one', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aipa-prof-'));
  const exe = fakeBambu(root, { installed: '02.09.00.74' });
  withAppData(path.join(root, 'AppData'), () => {
    const { ProfileLibrary } = require('../src/profiles.js');
    const lib = new ProfileLibrary(exe, { machine: 'Test H3 0.4 nozzle' });
    const m = lib.flatten('machine', 'Test H3 0.4 nozzle');
    assert.strictEqual(m.machine_start_gcode, 'H3 START (installed)');
    assert.strictEqual(m.machine_end_gcode, 'COMMON END');          // not in a template: inherited as before
    assert.strictEqual(m.printable_height, '325');                  // the printer's own value
    assert.strictEqual(m.include, undefined);                       // resolved, not passed on to the slicer
    assert.strictEqual(m.name, 'Test H3 0.4 nozzle');
    // a nozzle size that inherits the printer inherits its templates too
    assert.strictEqual(lib.flatten('machine', 'Test H3 0.2 nozzle').machine_start_gcode, 'H3 START (installed)');
  });
});

test('newer profiles the slicer downloaded are used over the installed ones; older ones are not', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aipa-prof-'));
  const exe = fakeBambu(root, { installed: '02.09.00.74', downloaded: '02.09.00.83' });
  withAppData(path.join(root, 'AppData'), () => {
    const { ProfileLibrary } = require('../src/profiles.js');
    const lib = new ProfileLibrary(exe, { machine: 'Test H3 0.4 nozzle' });
    assert.strictEqual(lib.flatten('machine', 'Test H3 0.4 nozzle').machine_start_gcode, 'H3 START (downloaded)');
  });
  const root2 = fs.mkdtempSync(path.join(os.tmpdir(), 'aipa-prof-'));
  const exe2 = fakeBambu(root2, { installed: '02.10.00.10', downloaded: '02.09.00.83' });
  withAppData(path.join(root2, 'AppData'), () => {
    const { ProfileLibrary } = require('../src/profiles.js');
    const lib = new ProfileLibrary(exe2, { machine: 'Test H3 0.4 nozzle' });
    assert.strictEqual(lib.flatten('machine', 'Test H3 0.4 nozzle').machine_start_gcode, 'H3 START (installed)');
  });
});

test('a preset from another brand loads just that preset; a base preset no brand has reads nothing more', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aipa-prof-'));
  const exe = fakeBambu(root, { installed: '02.09.00.74' });
  const dir = path.join(root, 'Bambu Studio', 'resources', 'profiles');
  for (const v of ['Other', 'Third']) {
    write(path.join(dir, `${v}.json`), { name: v, version: '1.0', machine_list: [], process_list: [], filament_list: [{ name: `${v} PLA`, sub_path: `filament/${v} PLA.json` }] });
    write(path.join(dir, v, 'filament', `${v} PLA.json`), { type: 'filament', name: `${v} PLA`, instantiation: 'true', filament_type: ['PLA'] });
  }
  withAppData(path.join(root, 'AppData'), () => {
    const { ProfileLibrary } = require('../src/profiles.js');
    const lib = new ProfileLibrary(exe, { machine: 'Test H3 0.4 nozzle', cacheFile: path.join(root, 'index.json') });
    assert.deepStrictEqual([...lib.loadedVendors].sort(), ['BBL']);
    assert.deepStrictEqual(lib.flatten('filament', 'Other PLA').filament_type, ['PLA']);
    assert.ok(lib.byType.filament.has('Other PLA') && !lib.byType.filament.has('Third PLA'));   // just that preset's file
    assert.throws(() => lib.flatten('filament', 'Generic PCTG'), /no filament preset named "Generic PCTG"/);
    assert.ok(!lib.loadedVendors.has('Third') && !lib.allLoaded);
    // the brands' lists are kept in the saved index, so the next start needn't read them again
    const again = new ProfileLibrary(exe, { machine: 'Test H3 0.4 nozzle', cacheFile: path.join(root, 'index.json') });
    assert.deepStrictEqual(again.presetVendors().get('filament:Third PLA'), ['Third', 'filament/Third PLA.json']);
  });
});
