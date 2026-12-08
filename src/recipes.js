// The Quality↔Speed slider picks a recipe. Each recipe starts from Snapmaker's own U1 process preset for
// that layer height (so speeds and line widths are the ones Snapmaker tuned) plus a few deliberate tweaks.
// Only layer-dependent keys are taken from the preset, so the creator's walls/infill/supports are left alone.
const { BY_KEY } = require('./orca-settings');

const RECIPES = [
  { id: 'finest', name: 'Finest', range: [0, 15], layer: 0.12, about: '0.12 mm layers, slower outer walls, aligned seam',
    tweaks: { seam_position: 'aligned', wall_generator: 'arachne' }, scale: { outer_wall_speed: 0.7, top_surface_speed: 0.8 } },
  { id: 'fine', name: 'Fine', range: [16, 38], layer: 0.16, about: '0.16 mm layers from Snapmaker’s 0.16 mm Standard profile', tweaks: {}, scale: {} },
  { id: 'balanced', name: 'Balanced', range: [39, 61], layer: null, about: 'Stock 0.20 mm Standard profile, no recipe changes', tweaks: {}, scale: {} },
  { id: 'fast', name: 'Fast', range: [62, 84], layer: 0.24, about: '0.24 mm layers from Snapmaker’s 0.24 mm Standard profile', tweaks: {}, scale: {} },
  { id: 'fastest', name: 'Fastest', range: [85, 100], layer: 0.28, about: '0.28 mm layers, 2 walls, 12% adaptive cubic infill',
    tweaks: { wall_loops: '2', sparse_infill_density: '12%', sparse_infill_pattern: 'adaptivecubic', top_shell_layers: '4', bottom_shell_layers: '3' }, scale: {} },
];

const LAYER_DEPENDENT = /^(layer_height|initial_layer_print_height|.*line_width|top_shell_layers|bottom_shell_layers|support_top_z_distance|support_bottom_z_distance)$/;
const first = (v) => (Array.isArray(v) ? v[0] : v);

// The recipes for the selected printer: Finest uses the finest layer height the printer has a preset for
// (Snapmaker's or the user's own, e.g. 0.08 mm), and Fine sits between it and the 0.20 mm standard.
function recipesFor(lib) {
  let nozzle = 0.4;
  try { if (lib && lib.available) nozzle = lib.machineFacts().nozzle || 0.4; } catch {}
  if (Math.abs(nozzle - 0.4) > 0.01) return nozzleRecipes(lib, nozzle);
  let heights = [];
  try { if (lib && lib.available) heights = lib.layerHeights().filter(h => h >= 0.04 && h < 0.2); } catch {}
  if (!heights.length) return RECIPES;
  const finest = heights[0];
  const fine = finest < 0.12 ? (heights.find(h => Math.abs(h - 0.12) < 0.011) ? 0.12 : 0.16) : 0.16;
  return RECIPES.map(r => {
    if (r.id === 'finest' && finest !== r.layer) return { ...r, layer: finest, about: `${finest} mm layers (the finest preset for this printer), slower outer walls, aligned seam` };
    if (r.id === 'fine' && fine !== r.layer) return { ...r, layer: fine, about: `${fine} mm layers from the printer’s ${fine} mm profile` };
    return r;
  });
}

// Other nozzle sizes (2.75): only the layer heights Snapmaker Orca offers for that nozzle (e.g. 0.18, 0.24 and
// 0.30 mm on a 0.6 mm nozzle; a 0.6 mm nozzle can't print 0.08 mm layers). Finest = the finest of them,
// Balanced = the printer's default for the nozzle, Fine sits between; Fast and Fastest use the coarser ones, and when
// there are none coarser than the default, the slider's speed end is one "Fastest" step on the default layer height.
function nozzleRecipes(lib, nozzle) {
  let heights = [], def = null;
  try {
    heights = lib.layerHeights();
    def = lib.layerOfProcess(lib.defaultProcess());
  } catch {}
  if (!heights.length) return RECIPES;
  if (!def || !heights.includes(def)) def = heights[Math.floor(heights.length / 2)];
  const below = heights.filter(h => h < def), above = heights.filter(h => h > def);
  const R = Object.fromEntries(RECIPES.map(r => [r.id, r]));
  const mm = (h) => `${h} mm layers`;
  const list = [];
  if (below.length) list.push({ ...R.finest, layer: below[0], about: `${mm(below[0])} (the finest Snapmaker Orca offers for the ${nozzle} mm nozzle), slower outer walls, aligned seam` });
  if (below.length > 1) list.push({ ...R.fine, layer: below[below.length - 1], about: `${mm(below[below.length - 1])} from the ${nozzle} mm nozzle’s profile` });
  list.push({ ...R.balanced, layer: null, shows: def, about: `Stock ${def} mm Standard profile for the ${nozzle} mm nozzle, no recipe changes` });
  if (above.length > 1) list.push({ ...R.fast, layer: above[0], about: `${mm(above[0])} from the ${nozzle} mm nozzle’s profile` });
  const top = above.length ? above[above.length - 1] : def;
  list.push({ ...R.fastest, layer: top, about: `${mm(top)}, 2 walls, 12% adaptive cubic infill` });
  // Balanced keeps the middle of the slider (39–61, where it starts); the steps on each side share the rest
  const bi = list.findIndex(r => r.id === 'balanced'), lo = list.slice(0, bi), hi = list.slice(bi + 1);
  const spread = (arr, a, b) => arr.map((r, i) => ({ ...r, range: [Math.round(a + i * (b - a + 1) / arr.length), Math.round(a + (i + 1) * (b - a + 1) / arr.length) - 1] }));
  return [...spread(lo, 0, 38), { ...list[bi], range: [39, 61] }, ...spread(hi, 62, 100)];
}

function recipeFor(slider, lib = null) {
  const list = recipesFor(lib);
  return list.find(r => slider >= r.range[0] && slider <= r.range[1]) || list.find(r => r.id === 'balanced') || list[0];
}

// Changes (relative to the base project settings) that apply the recipe.
// The settings a quality recipe decides (layer height, layer-dependent values and speeds), whether or not they
// differ from the model's own. A version like "Finest + recommendations" keeps these from the recipe even when the
// model already matched it, so the AI's own layer height or speeds don't override the recipe.
function recipeGoverns(recipe, lib) {
  const keys = new Set(['layer_height']);
  if (recipe.layer && lib && lib.available) {
    try {
      for (const k of Object.keys(lib.flatten('process', lib.processForLayer(recipe.layer)))) {
        const meta = BY_KEY[k];
        if (meta && meta.scope === 'process' && (meta.group === 'Speed' || LAYER_DEPENDENT.test(k))) keys.add(k);
      }
    } catch {}
  }
  for (const k of [...Object.keys(recipe.scale || {}), ...Object.keys(recipe.tweaks || {})]) keys.add(k);
  return [...keys];
}

function recipeChanges(recipe, baseSettings, lib) {
  const out = new Map();
  if (recipe.layer) {
    let preset = null;
    if (lib && lib.available) {
      try { preset = lib.flatten('process', lib.processForLayer(recipe.layer)); } catch {}
    }
    if (preset) {
      for (const [k, v] of Object.entries(preset)) {
        const meta = BY_KEY[k];
        if (!meta || meta.scope !== 'process') continue;
        if (!(meta.group === 'Speed' || LAYER_DEPENDENT.test(k))) continue;
        const nv = String(first(v));
        if (nv !== String(first(baseSettings[k]))) out.set(k, nv);
      }
    } else {
      out.set('layer_height', String(recipe.layer));
    }
  }
  for (const [k, f] of Object.entries(recipe.scale)) {
    const cur = parseFloat(out.get(k) ?? first(baseSettings[k]));
    if (Number.isFinite(cur)) out.set(k, String(Math.round(cur * f)));
  }
  for (const [k, v] of Object.entries(recipe.tweaks)) if (String(first(baseSettings[k])) !== v) out.set(k, v);
  return [...out.entries()].map(([key, value]) => ({ key, value, source: 'recipe' }));
}

module.exports = { RECIPES, recipesFor, recipeFor, recipeChanges, recipeGoverns };
