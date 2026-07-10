// App shell: header controls, sidebar (monitor / module palette / patch mgmt),
// audio + MIDI + BPM clock, and the render loop driving the graph engine.
import { AudioEngine } from './audio.js';
import { APCMini, PAD_COLORS } from './midi.js';
import { Engine } from './engine.js';
import { Editor, serializeGraph, deserializeGraph } from './editor.js';
import { NODE_TYPES, CATEGORIES, loadNodes, unregisterNode } from './nodes.js';
import { PRESETS, EMPTY_PATCH } from './patches.js';
import { initAI } from './ai.js';
import { initSettings, getResolution, getRecMbps, getRender3DScale, shouldRestore, getHiddenSet } from './settings.js';

// discover + register every node in js/nodes/ before touching the graph.
// (top-level await — this whole module waits until the registry is populated.)
await loadNodes();

const AUTOSAVE_KEY = 'spanditur.patch.autosave';

// ============================================================ core objects
const canvas = document.getElementById('mainCanvas');
const audio = new AudioEngine();
let [RW, RH] = getResolution(); // from the settings page (default 1280×720)
canvas.width = RW; canvas.height = RH;

const engine = new Engine(canvas, RW, RH, audio);
engine.quality3d = getRender3DScale(); // 3D render scale from the settings page
const stream = canvas.captureStream(60);
window.__spanditurStream = () => stream;

const midiVals = new Array(9).fill(0);
const bpmClock = { value: 120, active: false, taps: [], start: performance.now() };

// ============================================================ patch editor + autosave
let saveTimer = null;
function scheduleSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(serializeGraph(editor.graph, editor.view)));
    } catch { /* storage full */ }
  }, 400);
}

// every graph mutation (from the editor) both autosaves and records undo history
function onGraphChange() {
  scheduleSave();
  scheduleCapture();
}

const editor = new Editor(document.getElementById('patch'), engine, onGraphChange);

function loadPatchData(data, view) {
  const r = deserializeGraph(data);
  editor.setGraph(r.graph, view !== undefined ? view : r.view);
}

// ============================================================ undo / redo
// Debounced snapshots of the serialized graph (view excluded so pan/zoom never
// creates history). Rapid edits within the debounce window coalesce into one
// undo step. Restoring keeps the current pan/zoom to avoid jarring jumps.
const history = { past: [], future: [], present: null, timer: null };
const HISTORY_MAX = 60;
const btnUndo = document.getElementById('btnUndo');
const btnRedo = document.getElementById('btnRedo');

const snapshot = () => JSON.stringify(serializeGraph(editor.graph));

function refreshHistoryButtons() {
  btnUndo.disabled = history.past.length === 0;
  btnRedo.disabled = history.future.length === 0;
}
function captureHistory() {
  clearTimeout(history.timer);
  const snap = snapshot();
  if (snap === history.present) return;
  if (history.present !== null) {
    history.past.push(history.present);
    if (history.past.length > HISTORY_MAX) history.past.shift();
  }
  history.present = snap;
  history.future.length = 0;
  refreshHistoryButtons();
}
function scheduleCapture() {
  clearTimeout(history.timer);
  history.timer = setTimeout(captureHistory, 350);
}
function applyHistory(snap) {
  clearTimeout(history.timer);
  history.present = snap;            // keep baseline in sync with what's shown
  loadPatchData(JSON.parse(snap));  // no view arg → current pan/zoom preserved
  scheduleSave();
  refreshHistoryButtons();
}
function undo() {
  if (snapshot() !== history.present) captureHistory(); // fold in a pending edit
  if (!history.past.length) return;
  history.future.push(history.present);
  applyHistory(history.past.pop());
}
function redo() {
  if (!history.future.length) return;
  history.past.push(history.present);
  applyHistory(history.future.pop());
}
btnUndo.addEventListener('click', undo);
btnRedo.addEventListener('click', redo);

(function boot() {
  // ?preset=N opens a factory patch directly (bypasses the autosave)
  const forced = new URLSearchParams(location.search).get('preset');
  if (forced !== null && PRESETS[+forced]) {
    loadPatchData(PRESETS[+forced].data, { x: 30, y: 20, s: 0.82 });
    return;
  }
  // restore the last patch unless disabled on the settings page
  if (shouldRestore()) {
    const raw = localStorage.getItem(AUTOSAVE_KEY);
    if (raw) {
      try { loadPatchData(JSON.parse(raw)); return; } catch { /* fall through */ }
    }
  }
  loadPatchData(PRESETS[0].data, { x: 30, y: 20, s: 0.82 });
})();

captureHistory(); // seed the initial state so the first edit is undoable

// ============================================================ sidebar: module palette
const paletteEl = document.getElementById('palette');
function buildPalette() {
  const hidden = getHiddenSet();
  paletteEl.innerHTML = '';
  for (const cat of CATEGORIES) {
    const types = cat.types.filter((id) => !hidden.has(id));
    if (!types.length) continue;
    const head = document.createElement('div');
    head.className = `pal-cat cat-${cat.id}`;
    head.textContent = cat.label;
    paletteEl.appendChild(head);
    const wrap = document.createElement('div');
    wrap.className = 'pal-grid';
    for (const typeId of types) {
      const type = NODE_TYPES[typeId];
      const btn = document.createElement('button');
      btn.className = `pal-btn cat-${cat.id}`;
      btn.textContent = type.name;
      btn.title = (type.desc || '') + '  ·  click: add · drag: place · right-click: hide / delete';
      btn.draggable = true;
      btn.addEventListener('dragstart', (e) => {
        e.dataTransfer.setData('application/x-spanditur-node', typeId);
        e.dataTransfer.effectAllowed = 'copy';
      });
      btn.addEventListener('click', () => editor.spawn(typeId));
      btn.addEventListener('contextmenu', (e) => { e.preventDefault(); showPalMenu(e.clientX, e.clientY, typeId); });
      wrap.appendChild(btn);
    }
    paletteEl.appendChild(wrap);
  }
}

// ---- palette right-click menu: hide (reversible) / delete (removes the file)
const palMenu = document.createElement('div');
palMenu.id = 'palMenu';
document.body.appendChild(palMenu);
function hidePalMenu() { palMenu.classList.remove('open'); }
function showPalMenu(x, y, typeId) {
  const type = NODE_TYPES[typeId];
  if (!type) return;
  palMenu.innerHTML = '';
  const title = document.createElement('div');
  title.className = 'pal-menu-title';
  title.textContent = type.name;
  const hide = document.createElement('button');
  hide.textContent = '🙈 Hide';
  hide.addEventListener('click', () => { hidePalMenu(); settings.hide(typeId); });
  const del = document.createElement('button');
  del.className = 'danger';
  del.textContent = '🗑 Delete (removes file)';
  del.addEventListener('click', () => { hidePalMenu(); deleteNodeType(typeId); });
  palMenu.append(title, hide, del);
  palMenu.style.left = Math.min(x, window.innerWidth - 200) + 'px';
  palMenu.style.top = y + 'px';
  palMenu.classList.add('open');
}
window.addEventListener('click', hidePalMenu);
window.addEventListener('blur', hidePalMenu);
window.addEventListener('keydown', (e) => { if (e.key === 'Escape') hidePalMenu(); });

async function deleteNodeType(typeId) {
  const type = NODE_TYPES[typeId];
  if (!type) return;
  const count = [...editor.graph.nodes.values()].filter((n) => n.type === typeId).length;
  let msg = `Delete "${type.name}" permanently?\nThis removes the file js/nodes/${typeId}.js and cannot be undone (use "Hide" if you only want to hide it).`;
  if (count) msg += `\n\n${count} instance(s) are placed in this patch and will also be removed.`;
  if (!confirm(msg)) return;
  editor.removeNodesOfType(typeId);
  unregisterNode(typeId);
  buildPalette();
  settings.refreshHidden();
  scheduleSave();
  try {
    const res = await fetch('api/nodes/delete', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ filename: typeId + '.js' }),
    });
    const j = await res.json();
    if (!res.ok) alert('Could not delete the file: ' + (j.error || res.status) + '\n(It is gone from this session but will return on reload.)');
  } catch (err) {
    alert('Could not delete the file: ' + err.message);
  }
}

buildPalette();

// ============================================================ settings page + AI panel
function applyResolution(w, h) {
  RW = w; RH = h;
  canvas.width = w; canvas.height = h;
  engine.setSize(w, h);
}
function applyRender3DScale(scale) { engine.quality3d = scale; } // 3D nodes recreate their RTs at the new size
const settings = initSettings({ applyResolution, applyRender3DScale, rebuildPalette: buildPalette });
document.getElementById('btnSettings').addEventListener('click', settings.open);

// AI node generator panel (chat only; provider/key/model live on the settings page)
initAI({ editor, buildPalette, openSettings: settings.open });

// ============================================================ sidebar: presets / patch mgmt
const presetRow = document.getElementById('presetRow');
PRESETS.forEach((p, i) => {
  const btn = document.createElement('button');
  btn.className = 'btn preset-btn';
  btn.textContent = p.name;
  btn.title = p.desc;
  btn.addEventListener('click', () => {
    if (!confirm(`Load "${p.name}"? This replaces the current patch.`)) return;
    loadPatchData(p.data, { x: 30, y: 20, s: 0.82 });
  });
  presetRow.appendChild(btn);
});

document.getElementById('btnNew').addEventListener('click', () => {
  if (!confirm('Create a new patch? This replaces the current patch.')) return;
  loadPatchData(EMPTY_PATCH, { x: 60, y: 60, s: 1 });
});

document.getElementById('btnExport').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(serializeGraph(editor.graph, editor.view), null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  a.download = `spanditur_patch_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
});

document.getElementById('importFile').addEventListener('change', (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try { loadPatchData(JSON.parse(reader.result)); }
    catch { alert('Could not read the patch file'); }
  };
  reader.readAsText(file);
});

// ============================================================ BPM clock / tap tempo
const btnTap = document.getElementById('btnTap');
const bpmDisplay = document.getElementById('bpmDisplay');
function tapTempo() {
  const now = performance.now();
  if (bpmClock.taps.length && now - bpmClock.taps[bpmClock.taps.length - 1] > 2000) bpmClock.taps = [];
  bpmClock.taps.push(now);
  bpmClock.start = now; // re-phase to the tap
  if (bpmClock.taps.length >= 2) {
    const n = bpmClock.taps.length;
    const iv = (bpmClock.taps[n - 1] - bpmClock.taps[0]) / (n - 1);
    bpmClock.value = Math.round((60000 / iv) * 10) / 10;
    bpmClock.active = true;
  }
  bpmDisplay.textContent = bpmClock.active ? bpmClock.value.toFixed(1) : '120.0';
}
btnTap.addEventListener('click', tapTempo);

// ============================================================ audio
const audioStatus = document.getElementById('audioStatus');
document.getElementById('btnAudio').addEventListener('click', async () => {
  try {
    await audio.init();
    audioStatus.classList.add('on');
    const b = document.getElementById('btnAudio');
    b.classList.add('on');
    b.title = 'Microphone active';
  } catch (err) {
    alert('Could not start microphone: ' + err.message);
  }
});

// ============================================================ MIDI (APC mini mk2)
// faders -> MIDI CV node / pads -> PADS & STEP SEQ nodes (with LED feedback)
const padHeld = new Uint8Array(64);
let padEdges = [];
const apc = new APCMini((ev) => {
  if (ev.type === 'fader') midiVals[ev.index] = ev.value;
  else if (ev.type === 'pad') { padHeld[ev.slot] = 1; padEdges.push({ slot: ev.slot, down: true }); }
  else if (ev.type === 'padUp') { padHeld[ev.slot] = 0; padEdges.push({ slot: ev.slot, down: false }); }
});
const midiStatus = document.getElementById('midiStatus');
const ledSent = new Int32Array(64).fill(-1);
apc.onConnectionChange = (connected) => {
  midiStatus.classList.toggle('on', connected);
  if (connected) { apc.clearAll(); ledSent.fill(-1); }
};
apc.init().then(() => {
  midiStatus.classList.toggle('on', apc.connected);
  if (apc.connected) { apc.clearAll(); ledSent.fill(-1); }
}).catch(() => { /* Web MIDI unavailable */ });

// pad LED feedback: PERFORM nodes (PADS / STEP SEQ) publish their row state
function syncPadLeds(ctx) {
  if (!apc.connected) return;
  const want = new Int32Array(64); // 0 = off
  for (const node of editor.graph.nodes.values()) {
    const type = NODE_TYPES[node.type];
    if (!type.leds || !node.state) continue;
    for (const l of type.leds(node, ctx)) {
      if (l.slot < 0 || l.slot > 63) continue;
      want[l.slot] = (PAD_COLORS[l.color] || 0) | (l.bright ? 256 : 0) | (l.pulse ? 512 : 0);
    }
  }
  for (let i = 0; i < 64; i++) {
    if (want[i] === ledSent[i]) continue;
    ledSent[i] = want[i];
    apc.setPadColor(i, want[i] & 255, !!(want[i] & 512), !(want[i] & 256));
  }
}

// ============================================================ recording
const btnRec = document.getElementById('btnRec');
let recorder = null;
let recChunks = [];
btnRec.addEventListener('click', () => {
  if (recorder) { recorder.stop(); return; }
  const recStream = new MediaStream(stream.getVideoTracks());
  if (audio.ready && audio.micStream) {
    const at = audio.micStream.getAudioTracks()[0];
    if (at) recStream.addTrack(at);
  }
  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
  recorder = new MediaRecorder(recStream, { mimeType: mime, videoBitsPerSecond: getRecMbps() * 1_000_000 });
  recChunks = [];
  recorder.ondataavailable = (e) => { if (e.data.size) recChunks.push(e.data); };
  recorder.onstop = () => {
    const blob = new Blob(recChunks, { type: 'video/webm' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    a.download = `spanditur_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.webm`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    recorder = null;
    btnRec.classList.remove('rec-on');
    btnRec.textContent = '⏺';
    btnRec.title = 'Record output (webm)';
  };
  recorder.start(1000);
  btnRec.classList.add('rec-on');
  btnRec.textContent = '⏹';
  btnRec.title = 'Stop recording';
});

// ============================================================ output window
let outputWin = null;
document.getElementById('btnOutput').addEventListener('click', () => {
  if (outputWin && !outputWin.closed) { outputWin.focus(); return; }
  outputWin = window.open('output.html', 'spanditur-output', 'width=960,height=540');
});

// ============================================================ keyboard shortcuts
window.addEventListener('keydown', (e) => {
  const tag = (e.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
  if (e.ctrlKey || e.metaKey) {
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); return; }
    if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); redo(); return; } // Ctrl+Shift+Z / Ctrl+Y
    return;
  }
  if (e.code === 'Space') { e.preventDefault(); tapTempo(); return; }
});

// ============================================================ render loop
let last = performance.now();
let frameCount = 0;

function frame(now) {
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  const t = now / 1000;

  audio.update();

  const beats = ((now - bpmClock.start) / 1000) * (bpmClock.value / 60);
  if (bpmClock.active) {
    // BPM beat pulse also drives audio-reactive sources when there is no mic
    audio.beat = Math.max(audio.beat, Math.exp(-5 * (beats % 1)));
    bpmDisplay.classList.toggle('tick', beats % 1 < 0.15);
  }

  const ctx = {
    t, dt, audio,
    beats, bpm: bpmClock.value, bpmActive: bpmClock.active,
    midi: midiVals, padHeld, padEdges,
  };
  engine.render(editor.graph, ctx);
  padEdges.length = 0; // pad edge events are one-frame only
  syncPadLeds(ctx);

  // hidden tabs are not composited, so push captured frames explicitly
  if (document.hidden && vTrack.requestFrame) {
    try { vTrack.requestFrame(); } catch { /* not a CanvasCaptureMediaStreamTrack */ }
  }

  // nodes flag _uiDirty when they change their own params (SEQ pads, MOTION REC auto-stop)
  if (++frameCount % 30 === 0) {
    for (const node of editor.graph.nodes.values()) {
      if (node._uiDirty) { editor.refreshNode(node.id); node._uiDirty = false; }
    }
  }
}

function loop(now) {
  requestAnimationFrame(loop);
  frame(now);
}
requestAnimationFrame(loop);

// ============================================================ background keep-alive
// rAF stops when the tab is hidden (minimized / fully occluded). Fall back to a
// Web Worker metronome — worker timers are exempt from background throttling —
// so the output window and REC keep running. start.bat additionally launches
// Chrome with --disable-background-timer-throttling etc. as a belt-and-braces.
const vTrack = stream.getVideoTracks()[0];
const tickWorker = new Worker(URL.createObjectURL(new Blob([
  'let iv=null;onmessage=(e)=>{clearInterval(iv);iv=null;if(e.data>0)iv=setInterval(()=>postMessage(0),e.data);};',
], { type: 'text/javascript' })));
tickWorker.onmessage = () => {
  if (document.hidden) frame(performance.now()); // rAF path resumes when visible
};
document.addEventListener('visibilitychange', () => {
  tickWorker.postMessage(document.hidden ? 33 : 0); // ~30fps while hidden
});

window.addEventListener('beforeunload', () => { if (apc.connected) apc.clearAll(); });
