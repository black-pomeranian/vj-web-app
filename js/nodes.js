// Node registry + loader.
//
// Node definitions live one-per-file in js/nodes/*.js (each default-exports its
// definition; see js/node-kit.js for the field reference). loadNodes() discovers
// them via the server's /api/nodes listing and dynamic-imports each, so adding a
// new node is just dropping a file into js/nodes/ and reloading — no edits here.
//
// NODE_TYPES and CATEGORIES are exported as stable references and populated in
// place by loadNodes(); import them anywhere, but only read them after the app
// has awaited loadNodes() (main.js / test.html do this before using the graph).
export const NODE_TYPES = {};
export const CATEGORIES = [];

// palette categories in display order (the 'out' category is intentionally
// omitted — the OUTPUT node is always present and not spawnable).
const CAT_ORDER = ['source', '3d', 'fx', 'mix', 'ctrl'];
const CAT_LABEL = { source: 'SOURCE', '3d': '3D', fx: 'FX', mix: 'MIX', ctrl: 'CONTROL' };

// Fallback list used when /api/nodes is unavailable (e.g. served by a dumb
// static host). The primary path is dynamic discovery, so a dropped-in file is
// picked up automatically; this only keeps the built-ins working offline.
const FALLBACK = [
  'gen.js', 'particles.js', 'ramp.js', 'shape.js', 'three.js', 'mesh3d.js', 'cam3d.js', 'light3d.js', 'video.js', 'camera.js', 'noise.js', 'color.js', 'text.js',
  'xform.js', 'kaleido.js', 'mirror.js', 'tile.js', 'rgb.js', 'pixel.js', 'blur.js',
  'glitch.js', 'poster.js', 'edge.js', 'invert.js', 'bw.js', 'hsv.js', 'level.js', 'chromakey.js', 'lut.js',
  'vignette.js', 'strobe.js', 'trails.js', 'mix.js', 'switch.js', 'displace.js', 'mask.js',
  'lfo.js', 'audio.js', 'beat.js', 'midi.js', 'pads.js', 'seq.js', 'mrec.js',
  'knob.js', 'math.js', 'sh.js', 'lag.js', 'out.js',
];

function register(id, def) {
  const t = { ...def, id };
  t.params = t.params || [];
  t.texIns = t.texIns || [];
  t.objIns = t.objIns || []; // 3D-object input ports (mesh/camera/light stream)
  t.cvIns = t.cvIns || [];
  t.cvOuts = t.cvOuts || [];
  t.paramsById = {};
  for (const p of t.params) t.paramsById[p.id] = p;
  // 'cv' outputs a control value, 'obj' outputs a 3D object, 'tex' outputs an image
  t.kind = t.cvOuts.length ? 'cv' : (t.objOut ? 'obj' : 'tex');
  if (t.order === undefined) t.order = 999;
  NODE_TYPES[id] = t;
}

// (re)build the palette category list from whatever is currently registered.
function rebuildCategories() {
  CATEGORIES.length = 0;
  const seen = new Set();
  for (const cat of CAT_ORDER) {
    const types = Object.values(NODE_TYPES)
      .filter((t) => t.category === cat)
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
      .map((t) => t.id);
    if (types.length) { CATEGORIES.push({ id: cat, label: CAT_LABEL[cat], types }); seen.add(cat); }
  }
  // any custom category a dropped-in / AI node introduces (except 'out') appends here
  for (const t of Object.values(NODE_TYPES)) {
    if (t.category === 'out' || seen.has(t.category)) continue;
    seen.add(t.category);
    const types = Object.values(NODE_TYPES)
      .filter((x) => x.category === t.category)
      .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name))
      .map((x) => x.id);
    CATEGORIES.push({ id: t.category, label: t.category.toUpperCase(), types });
  }
}

// Remove a node type from the live registry (used by the sidebar "delete" after
// the file is deleted on disk). Rebuilds the palette category list.
export function unregisterNode(id) {
  delete NODE_TYPES[id];
  rebuildCategories();
}

// Import one node file and register it live (used by the AI generator after it
// saves a new file). Cache-busted so re-generating the same id picks up edits.
export async function importNodeFile(file) {
  const id = file.replace(/\.js$/, '');
  const mod = await import(`./nodes/${file}?v=${Date.now()}`);
  if (!mod.default) throw new Error(`${file} has no default export`);
  register(id, mod.default);
  rebuildCategories();
  return NODE_TYPES[id];
}

async function fetchList() {
  try {
    const res = await fetch('api/nodes', { cache: 'no-store' });
    if (!res.ok) throw new Error(res.status);
    const list = await res.json();
    if (Array.isArray(list) && list.length && list.every((s) => typeof s === 'string')) return list;
  } catch { /* fall back below */ }
  console.info('[nodes] /api/nodes unavailable — using built-in fallback list');
  return FALLBACK;
}

let loaded = null;
export function loadNodes() {
  if (loaded) return loaded;
  loaded = (async () => {
    const files = await fetchList();
    const results = await Promise.all(files.map(async (file) => {
      const id = file.replace(/\.js$/, '');
      try {
        const mod = await import(`./nodes/${file}`);
        if (mod.default) return { id, def: mod.default };
        console.warn(`[nodes] ${file} has no default export — skipped`);
      } catch (err) {
        console.error(`[nodes] failed to load ${file}:`, err);
      }
      return null;
    }));
    for (const r of results) if (r) register(r.id, r.def);
    rebuildCategories();
    return NODE_TYPES;
  })();
  return loaded;
}
