// Consolidated full-screen settings page. Opened from the ⚙ header button (and
// from the AI panel). Groups every persistent app setting in one place:
//   OUTPUT — resolution, recording bitrate
//   AI     — provider / API key / model (read back by ai.js from localStorage)
//   DATA   — restore-last-patch toggle, clear saved keys & settings
import { NODE_TYPES } from './nodes.js';
import { AI_PROVIDERS, LS, lsGet, lsSet, currentProvider, currentModel, allModels, addCustomModel } from './ai.js';

export const SETTINGS = {
  res: 'spanditur.res',
  recMbps: 'spanditur.recMbps',
  gfx3d: 'spanditur.gfx3d',
  autorestore: 'spanditur.autorestore',
  hidden: 'spanditur.hidden',
};

// hidden palette modules: node-type ids the user has hidden from the sidebar.
// Read statically (no settings instance needed) so buildPalette can filter.
export function getHiddenSet() {
  try { return new Set(JSON.parse(lsGet(SETTINGS.hidden, '[]'))); } catch { return new Set(); }
}
function saveHiddenSet(set) { lsSet(SETTINGS.hidden, JSON.stringify([...set])); }
export const RES_DEFAULT = '1280x720';
const RES_OPTS = ['960x540', '1280x720', '1920x1080'];
const REC_OPTS = [['8', '8 Mbps (light)'], ['12', '12 Mbps (standard)'], ['20', '20 Mbps'], ['40', '40 Mbps (high quality)']];
// 3D render scale: fraction of output resolution the 3D SCENE / PARTICLES nodes
// render at. <1 is faster (upscaled), >1 supersamples for smoother edges.
const GFX3D_DEFAULT = '1';
const GFX3D_OPTS = [
  ['0.5', '50% (fastest)'], ['0.75', '75%'], ['1', '100% (default)'],
  ['1.5', '150%'], ['2', '200% (best, slow)'],
];

// helpers for the render loop / recorder to read the stored settings
export const getResolution = () => (lsGet(SETTINGS.res, RES_DEFAULT).split('x').map(Number));
export const getRecMbps = () => (parseInt(lsGet(SETTINGS.recMbps, '12'), 10) || 12);
export const getRender3DScale = () => (parseFloat(lsGet(SETTINGS.gfx3d, GFX3D_DEFAULT)) || 1);
export const shouldRestore = () => lsGet(SETTINGS.autorestore, '1') !== '0';

export function initSettings({ applyResolution, applyRender3DScale, rebuildPalette }) {
  const page = document.createElement('div');
  page.id = 'settingsPage';
  page.innerHTML = `
    <div class="set-head">
      <button class="set-back">← Back</button>
      <span class="set-title">Settings</span>
    </div>
    <div class="set-body">
      <section class="set-sec">
        <h3>Output</h3>
        <label class="set-row"><span>Resolution</span><select id="setRes"></select></label>
        <label class="set-row"><span>3D render quality</span><select id="setGfx3d"></select></label>
        <label class="set-row"><span>Recording bitrate</span><select id="setRec"></select></label>
        <p class="set-note">Resolution applies immediately. 3D render quality scales the internal resolution of the 3D SCENE / PARTICLES nodes — lower it if 3D patches drop frames, raise it for smoother edges. Recording bitrate applies to the next recording.</p>
      </section>

      <section class="set-sec">
        <h3>AI node generation</h3>
        <label class="set-row"><span>Provider</span><select id="setProvider"></select></label>
        <label class="set-row"><span>API key</span><input id="setKey" type="password" autocomplete="off" spellcheck="false"></label>
        <label class="set-row"><span>Model</span><select id="setModel"></select></label>
        <p class="set-note" id="setKeyState"></p>
        <p class="set-note">Choose “＋ Add custom model…” to enter any model id the provider supports. Keys are stored only in this browser (localStorage) and relayed only to the selected provider via the local server. Open the 🤖 AI button in the header to chat and generate nodes.</p>
      </section>

      <section class="set-sec">
        <h3>Hidden modules</h3>
        <div id="setHidden" class="set-hidden"></div>
        <p class="set-note">Modules you right-click → hide in the sidebar appear here. Use "Show" to return them to the sidebar.</p>
      </section>

      <section class="set-sec">
        <h3>Data</h3>
        <label class="set-row"><span>Restore last patch on startup</span><button id="setRestore" class="set-toggle"></button></label>
        <button id="setClear" class="set-btn danger">Clear saved keys &amp; settings and reload</button>
        <p class="set-note">Clears API keys and the settings above (your created nodes and saved patches are kept).</p>
      </section>
    </div>`;
  document.body.appendChild(page);

  const $ = (s) => page.querySelector(s);
  const resSel = $('#setRes');
  const gfx3dSel = $('#setGfx3d');
  const recSel = $('#setRec');
  const provSel = $('#setProvider');
  const keyInput = $('#setKey');
  const modelSel = $('#setModel');
  const keyState = $('#setKeyState');
  const restoreBtn = $('#setRestore');
  const hiddenEl = $('#setHidden');

  for (const v of RES_OPTS) resSel.appendChild(new Option(v.replace('x', ' × '), v));
  for (const [v, label] of GFX3D_OPTS) gfx3dSel.appendChild(new Option(label, v));
  for (const [v, label] of REC_OPTS) recSel.appendChild(new Option(label, v));
  for (const [id, p] of Object.entries(AI_PROVIDERS)) provSel.appendChild(new Option(p.label, id));

  function refreshKeyState() {
    const set = Object.entries(AI_PROVIDERS)
      .filter(([id]) => lsGet(LS.key(id)))
      .map(([, p]) => p.label);
    keyState.textContent = set.length ? 'Key set: ' + set.join(' / ') : 'No key set';
  }
  const ADD_MODEL = '__add_custom__'; // sentinel option value

  // (re)build the model dropdown from the provider's candidates + custom models,
  // with a trailing "add custom" entry. Selects the current (validated) model.
  function fillModelSelect(p) {
    modelSel.innerHTML = '';
    for (const m of allModels(p)) modelSel.appendChild(new Option(m, m));
    modelSel.appendChild(new Option('＋ Add custom model…', ADD_MODEL));
    modelSel.value = currentModel(p); // currentModel falls back to a valid one
  }
  function loadProviderFields() {
    const p = provSel.value;
    keyInput.value = lsGet(LS.key(p));
    keyInput.placeholder = AI_PROVIDERS[p].keyHint;
    fillModelSelect(p);
    // persist the fallback if the previously stored model is no longer valid
    if (lsGet(LS.model(p)) !== modelSel.value) lsSet(LS.model(p), modelSel.value);
    refreshKeyState();
  }
  function renderHidden() {
    const set = getHiddenSet();
    hiddenEl.innerHTML = '';
    const ids = [...set].filter((id) => NODE_TYPES[id]); // skip deleted ones
    if (!ids.length) {
      hiddenEl.innerHTML = '<span class="set-empty">No hidden modules</span>';
      return;
    }
    for (const id of ids) {
      const row = document.createElement('div');
      row.className = 'set-hidden-row';
      const name = document.createElement('span');
      name.textContent = NODE_TYPES[id].name;
      const btn = document.createElement('button');
      btn.className = 'set-mini';
      btn.textContent = 'Show';
      btn.addEventListener('click', () => show(id));
      row.append(name, btn);
      hiddenEl.appendChild(row);
    }
  }
  function populate() {
    resSel.value = lsGet(SETTINGS.res, RES_DEFAULT);
    gfx3dSel.value = String(getRender3DScale());
    recSel.value = String(getRecMbps());
    provSel.value = currentProvider();
    loadProviderFields();
    restoreBtn.classList.toggle('on', shouldRestore());
    restoreBtn.textContent = shouldRestore() ? 'ON' : 'OFF';
    renderHidden();
  }

  // hide / show a palette module (storage + palette rebuild + list refresh)
  function hide(id) {
    const set = getHiddenSet(); set.add(id); saveHiddenSet(set);
    if (rebuildPalette) rebuildPalette();
    renderHidden();
  }
  function show(id) {
    const set = getHiddenSet(); set.delete(id); saveHiddenSet(set);
    if (rebuildPalette) rebuildPalette();
    renderHidden();
  }

  const changed = () => window.dispatchEvent(new Event('spanditur-ai-changed'));

  resSel.addEventListener('change', () => {
    lsSet(SETTINGS.res, resSel.value);
    const [w, h] = resSel.value.split('x').map(Number);
    applyResolution(w, h);
  });
  gfx3dSel.addEventListener('change', () => {
    lsSet(SETTINGS.gfx3d, gfx3dSel.value);
    if (applyRender3DScale) applyRender3DScale(parseFloat(gfx3dSel.value) || 1);
  });
  recSel.addEventListener('change', () => lsSet(SETTINGS.recMbps, recSel.value));
  provSel.addEventListener('change', () => { lsSet(LS.provider, provSel.value); loadProviderFields(); changed(); });
  keyInput.addEventListener('input', () => { lsSet(LS.key(provSel.value), keyInput.value.trim()); refreshKeyState(); });
  modelSel.addEventListener('change', () => {
    const p = provSel.value;
    if (modelSel.value === ADD_MODEL) {
      const name = addCustomModel(p, prompt('Custom model id (exact name from the provider):'));
      if (name) { fillModelSelect(p); modelSel.value = name; lsSet(LS.model(p), name); changed(); }
      else modelSel.value = currentModel(p); // cancelled / empty → revert
      return;
    }
    lsSet(LS.model(p), modelSel.value);
    changed();
  });
  restoreBtn.addEventListener('click', () => {
    const on = !shouldRestore();
    lsSet(SETTINGS.autorestore, on ? '1' : '0');
    restoreBtn.classList.toggle('on', on);
    restoreBtn.textContent = on ? 'ON' : 'OFF';
  });
  $('#setClear').addEventListener('click', () => {
    if (!confirm('Clear API keys and settings, then reload. Continue?')) return;
    for (const k of Object.keys(localStorage)) {
      if (k.startsWith('spanditur.ai.') || Object.values(SETTINGS).includes(k)) localStorage.removeItem(k);
    }
    location.reload();
  });

  function open() { populate(); page.classList.add('open'); }
  function close() { page.classList.remove('open'); }
  $('.set-back').addEventListener('click', close);
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && page.classList.contains('open')) close(); });

  // deep link: ?settings=open opens the page on load
  if (new URLSearchParams(location.search).get('settings') === 'open') open();

  return { open, close, hide, show, refreshHidden: renderHidden };
}
