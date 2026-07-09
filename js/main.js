import { AudioEngine } from './audio.js';
import { APCMini, PAD_COLORS } from './midi.js';
import { Mixer } from './mixer.js';
import { SHADERS, THREE_SCENES } from './sources.js';

// ============================================================ state
const state = {
  xfade: 0.5, speed: 1, react: 1, master: 1, zoom: 1,
  amtRgb: 0.3, amtKaleido: 0.5, amtPixel: 0.4, strobeSpeed: 0.5,
  amtBlur: 0.5, amtGlitch: 0.5, amtShake: 0.5, amtPosterize: 0.5, amtVignette: 0.6,
  fx: {
    invert: false, mirror: false, bw: false, feedback: false, kaleido: false, rgb: false, pixel: false, strobe: false,
    blur: false, glitch: false, shake: false, posterize: false, vignette: false, edge: false,
  },
  blackout: false, freeze: false, autoFade: false,
  textOn: false, textContent: '', textSize: 0.12, textY: 0.5, textColor: '#ffffff',
  textFont: '"Segoe UI", "Yu Gothic UI", "Meiryo", sans-serif',
  lutOn: false, lutMix: 1, lutC0: '#2b0a3d', lutC1: '#e0342b', lutC2: '#f5c53c',
  blendMode: 0, bpmSync: false, strobePhase: 0,
  activeDeck: 'A',
  deck: { A: null, B: null },        // slot index or null
  deckSource: { A: null, B: null },  // slot object or null
};

// 64 clip slots (index 0 = top-left of grid / APC pads)
const slots = new Array(64).fill(null);
SHADERS.forEach((s, i) => { slots[i] = { type: 'shader', index: i, name: s.name }; });
// three.js scenes start on the next full row after the shaders
const THREE_START = Math.ceil(SHADERS.length / 8) * 8;
THREE_SCENES.forEach((s, i) => { slots[THREE_START + i] = { type: 'three', index: i, name: s.name }; });

// ============================================================ core objects
const canvas = document.getElementById('mainCanvas');
const audio = new AudioEngine();
let [RW, RH] = [1280, 720];
canvas.width = RW; canvas.height = RH;
const mixer = new Mixer(canvas, RW, RH, audio);
const stream = canvas.captureStream(60);
window.__vjGetStream = () => stream;

// ============================================================ clip grid UI
const gridEl = document.getElementById('clipGrid');
const cells = [];
for (let i = 0; i < 64; i++) {
  const cell = document.createElement('div');
  cell.className = 'cell';
  cell.dataset.slot = i;
  cell.addEventListener('click', () => triggerSlot(i, state.activeDeck));
  cell.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    triggerSlot(i, state.activeDeck === 'A' ? 'B' : 'A');
  });
  cell.addEventListener('dragover', (e) => { e.preventDefault(); cell.classList.add('dragover'); });
  cell.addEventListener('dragleave', () => cell.classList.remove('dragover'));
  cell.addEventListener('drop', (e) => {
    e.preventDefault();
    cell.classList.remove('dragover');
    const file = [...e.dataTransfer.files].find((f) => f.type.startsWith('video/'));
    if (file) assignVideo(i, file);
  });
  gridEl.appendChild(cell);
  cells.push(cell);
}

function syncGridUI() {
  for (let i = 0; i < 64; i++) {
    const cell = cells[i];
    const s = slots[i];
    cell.className = 'cell';
    if (s) {
      cell.classList.add(s.live ? 'type-live' : `type-${s.type}`);
      cell.textContent = s.name;
      if (s.thumb) cell.classList.add('has-thumb');
    } else {
      cell.textContent = '';
    }
    cell.style.backgroundImage = s && s.thumb ? `url("${s.thumb}")` : '';
    if (state.deck.A === i) cell.classList.add('on-a');
    if (state.deck.B === i) cell.classList.add('on-b');
  }
}

// ============================================================ videos / live inputs
function clearSlot(slotIdx) {
  const s = slots[slotIdx];
  if (!s) return;
  ['A', 'B'].forEach((d) => { if (state.deck[d] === slotIdx) stopDeck(d); });
  if (s.video) {
    s.video.pause();
    if (s.video.srcObject) s.video.srcObject.getTracks().forEach((t) => t.stop());
  }
  if (s.url) URL.revokeObjectURL(s.url);
  if (s.videoTex) s.videoTex.dispose();
  slots[slotIdx] = null;
  syncGridUI();
  syncLeds();
}

function assignVideo(slotIdx, file) {
  const old = slots[slotIdx];
  if (old && old.type === 'video') clearSlot(slotIdx);
  else if (old) return; // don't overwrite generative slots by drop
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.src = url;
  video.loop = true;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  const name = file.name.replace(/\.[^.]+$/, '').slice(0, 18);
  const slot = { type: 'video', name, video, videoTex: mixer.makeVideoTexture(video), url };
  slots[slotIdx] = slot;
  // grab a thumbnail once metadata is in
  video.addEventListener('loadeddata', () => {
    const onSeeked = () => {
      video.removeEventListener('seeked', onSeeked);
      const c = document.createElement('canvas');
      c.width = 96; c.height = 54;
      c.getContext('2d').drawImage(video, 0, 0, 96, 54);
      slot.thumb = c.toDataURL('image/jpeg', 0.6);
      video.currentTime = 0;
      syncGridUI();
    };
    video.addEventListener('seeked', onSeeked);
    video.currentTime = Math.min(0.5, (video.duration || 1) * 0.25);
  }, { once: true });
  syncGridUI();
  syncLeds();
}

function addLiveSlot(mediaStream, name) {
  const idx = slots.findIndex((s) => !s);
  if (idx < 0) {
    mediaStream.getTracks().forEach((t) => t.stop());
    alert('空きスロットがありません');
    return;
  }
  const video = document.createElement('video');
  video.srcObject = mediaStream;
  video.muted = true;
  video.playsInline = true;
  video.play().catch(() => {});
  slots[idx] = { type: 'video', name, video, videoTex: mixer.makeVideoTexture(video), live: true };
  const track = mediaStream.getVideoTracks()[0];
  if (track) track.addEventListener('ended', () => clearSlot(idx));
  syncGridUI();
  syncLeds();
}

document.getElementById('btnCamera').addEventListener('click', async () => {
  try {
    const ms = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } });
    addLiveSlot(ms, 'CAMERA');
  } catch (err) { alert('カメラを開始できませんでした: ' + err.message); }
});
document.getElementById('btnScreen').addEventListener('click', async () => {
  try {
    const ms = await navigator.mediaDevices.getDisplayMedia({ video: true });
    addLiveSlot(ms, 'SCREEN');
  } catch (err) { /* user cancelled */ }
});

document.getElementById('fileInput').addEventListener('change', (e) => {
  const files = [...e.target.files];
  let idx = 0;
  for (const f of files) {
    while (idx < 64 && slots[idx]) idx++;
    if (idx >= 64) break;
    assignVideo(idx, f);
    idx++;
  }
  e.target.value = '';
});

function updateVideoPlayback() {
  const used = new Set([state.deck.A, state.deck.B]);
  slots.forEach((s, i) => {
    if (s && s.type === 'video') {
      if (used.has(i)) s.video.play().catch(() => {});
      else s.video.pause();
    }
  });
}

// ============================================================ deck / trigger
const deckCards = { A: document.getElementById('deckCardA'), B: document.getElementById('deckCardB') };
const nowEls = { A: document.getElementById('nowA'), B: document.getElementById('nowB') };

function syncDeckCards() {
  for (const d of ['A', 'B']) {
    const idx = state.deck[d];
    const s = idx !== null ? slots[idx] : null;
    nowEls[d].textContent = s ? `▶ ${s.name}` : '—';
    nowEls[d].classList.toggle('playing', !!s);
  }
}

function triggerSlot(slotIdx, deck) {
  if (!slots[slotIdx]) return;
  if (state.deck[deck] === slotIdx) {
    stopDeck(deck);
    return;
  }
  state.deck[deck] = slotIdx;
  state.deckSource[deck] = slots[slotIdx];
  updateVideoPlayback();
  syncGridUI();
  syncDeckCards();
  syncLeds();
}

function stopDeck(deck) {
  state.deck[deck] = null;
  state.deckSource[deck] = null;
  updateVideoPlayback();
  syncGridUI();
  syncDeckCards();
  syncLeds();
}

function setActiveDeck(d) {
  state.activeDeck = d;
  deckCards.A.classList.toggle('active', d === 'A');
  deckCards.B.classList.toggle('active', d === 'B');
  syncLeds();
}

deckCards.A.addEventListener('click', () => setActiveDeck('A'));
deckCards.B.addEventListener('click', () => setActiveDeck('B'));
document.getElementById('stopA').addEventListener('click', (e) => { e.stopPropagation(); stopDeck('A'); });
document.getElementById('stopB').addEventListener('click', (e) => { e.stopPropagation(); stopDeck('B'); });

// ============================================================ sliders / toggles
const sliderDefs = [
  { id: 'xfade', key: 'xfade' },
  { id: 'master', key: 'master', valEl: 'masterVal' },
  { id: 'speed', key: 'speed', valEl: 'speedVal' },
  { id: 'zoom', key: 'zoom', valEl: 'zoomVal' },
  { id: 'react', key: 'react', valEl: 'reactVal' },
  { id: 'amtRgb', key: 'amtRgb' },
  { id: 'amtKaleido', key: 'amtKaleido' },
  { id: 'amtPixel', key: 'amtPixel' },
  { id: 'strobeSpeed', key: 'strobeSpeed' },
  { id: 'amtBlur', key: 'amtBlur' },
  { id: 'amtGlitch', key: 'amtGlitch' },
  { id: 'amtShake', key: 'amtShake' },
  { id: 'amtPosterize', key: 'amtPosterize' },
  { id: 'amtVignette', key: 'amtVignette' },
  { id: 'textSize', key: 'textSize', valEl: 'textSizeVal', after: redrawText },
  { id: 'textY', key: 'textY', valEl: 'textYVal', after: redrawText },
  { id: 'lutMix', key: 'lutMix', valEl: 'lutMixVal' },
];
const sliderEls = {};
for (const d of sliderDefs) {
  const el = document.getElementById(d.id);
  sliderEls[d.key] = { el, valEl: d.valEl ? document.getElementById(d.valEl) : null };
  el.addEventListener('input', () => {
    state[d.key] = parseFloat(el.value);
    if (d.key === 'xfade') state.autoFade = false, syncToggleButtons();
    updateSliderVal(d.key);
    if (d.after) d.after();
  });
  updateSliderVal(d.key);
}
function updateSliderVal(key) {
  const s = sliderEls[key];
  if (s.valEl) s.valEl.textContent = state[key].toFixed(2);
}
function setSliderFromMidi(key, value) {
  state[key] = value;
  sliderEls[key].el.value = value;
  updateSliderVal(key);
}

const fxButtons = [...document.querySelectorAll('.fx-toggle')];
for (const btn of fxButtons) {
  btn.addEventListener('click', () => toggleFx(btn.dataset.fx));
}
function toggleFx(name) {
  state.fx[name] = !state.fx[name];
  syncToggleButtons();
  syncLeds();
}

const btnBlackout = document.getElementById('btnBlackout');
const btnFreeze = document.getElementById('btnFreeze');
const btnAutoFade = document.getElementById('btnAutoFade');
btnBlackout.addEventListener('click', () => { state.blackout = !state.blackout; syncToggleButtons(); syncLeds(); });
btnFreeze.addEventListener('click', () => { state.freeze = !state.freeze; syncToggleButtons(); syncLeds(); });
btnAutoFade.addEventListener('click', () => { state.autoFade = !state.autoFade; syncToggleButtons(); syncLeds(); });

function syncToggleButtons() {
  for (const btn of fxButtons) btn.classList.toggle('on', state.fx[btn.dataset.fx]);
  btnBlackout.classList.toggle('on', state.blackout);
  btnFreeze.classList.toggle('on', state.freeze);
  btnAutoFade.classList.toggle('on', state.autoFade);
  btnText.classList.toggle('on', state.textOn);
  btnLut.classList.toggle('on', state.lutOn);
  btnBpmSync.classList.toggle('on', state.bpmSync);
}

// ============================================================ blend mode
const blendEl = document.getElementById('blendMode');
blendEl.addEventListener('change', () => { state.blendMode = parseInt(blendEl.value, 10); });

// ============================================================ BPM clock / tap tempo
const bpmClock = { value: 120, active: false, taps: [], start: performance.now() };
const btnTap = document.getElementById('btnTap');
const btnBpmSync = document.getElementById('btnBpmSync');
const bpmDisplay = document.getElementById('bpmDisplay');
const STROBE_DIVS = [0.5, 1, 2, 4, 8]; // strobe flashes per beat, picked by the STROBE slider

function tapTempo() {
  const now = performance.now();
  if (bpmClock.taps.length && now - bpmClock.taps[bpmClock.taps.length - 1] > 2000) bpmClock.taps = [];
  bpmClock.taps.push(now);
  bpmClock.start = now; // re-phase to the tap
  state.strobePhase = 0;
  if (bpmClock.taps.length >= 2) {
    const n = bpmClock.taps.length;
    const iv = (bpmClock.taps[n - 1] - bpmClock.taps[0]) / (n - 1);
    bpmClock.value = Math.round((60000 / iv) * 10) / 10;
    bpmClock.active = true;
  }
  bpmDisplay.textContent = bpmClock.active ? bpmClock.value.toFixed(1) : '---';
}
btnTap.addEventListener('click', tapTempo);
btnBpmSync.addEventListener('click', () => { state.bpmSync = !state.bpmSync; syncToggleButtons(); });

// ============================================================ scenes (state presets)
const SCENE_SCALARS = [
  'xfade', 'speed', 'react', 'master', 'zoom',
  'amtRgb', 'amtKaleido', 'amtPixel', 'strobeSpeed',
  'amtBlur', 'amtGlitch', 'amtShake', 'amtPosterize', 'amtVignette',
  'blendMode', 'blackout', 'autoFade', 'bpmSync',
  'textOn', 'textContent', 'textSize', 'textY', 'textColor', 'textFont',
  'lutOn', 'lutMix', 'lutC0', 'lutC1', 'lutC2',
];
const sceneBtns = [...document.querySelectorAll('.scene-btn')];

function sceneKey(i) { return 'vj808.scene.' + i; }

function saveScene(i) {
  const snap = {};
  SCENE_SCALARS.forEach((k) => { snap[k] = state[k]; });
  snap.fx = { ...state.fx };
  snap.deck = { ...state.deck };
  localStorage.setItem(sceneKey(i), JSON.stringify(snap));
  markSceneButtons();
  const btn = sceneBtns[i];
  btn.classList.add('saved');
  setTimeout(() => btn.classList.remove('saved'), 350);
}

function loadScene(i) {
  const raw = localStorage.getItem(sceneKey(i));
  if (!raw) return;
  let snap;
  try { snap = JSON.parse(raw); } catch { return; }
  SCENE_SCALARS.forEach((k) => { if (snap[k] !== undefined) state[k] = snap[k]; });
  if (snap.fx) state.fx = { ...state.fx, ...snap.fx };
  ['A', 'B'].forEach((d) => {
    const idx = snap.deck ? snap.deck[d] : null;
    if (idx !== null && idx !== undefined && slots[idx]) {
      state.deck[d] = idx;
      state.deckSource[d] = slots[idx];
    } else {
      state.deck[d] = null;
      state.deckSource[d] = null;
    }
  });
  updateVideoPlayback();
  syncAllUI();
}

function markSceneButtons() {
  sceneBtns.forEach((btn, i) => btn.classList.toggle('has', !!localStorage.getItem(sceneKey(i))));
}

sceneBtns.forEach((btn, i) => {
  btn.addEventListener('click', () => loadScene(i));
  btn.addEventListener('contextmenu', (e) => { e.preventDefault(); saveScene(i); });
});

// refresh every control from state (after scene load)
function syncAllUI() {
  for (const key of Object.keys(sliderEls)) {
    sliderEls[key].el.value = state[key];
    updateSliderVal(key);
  }
  blendEl.value = String(state.blendMode);
  textInput.value = state.textContent;
  textColorEl.value = state.textColor;
  const fontOk = [...textFontEl.options].some((o) => o.value === state.textFont);
  if (fontOk) textFontEl.value = state.textFont;
  lutColorEls.forEach((el, i) => { el.value = state['lutC' + i]; });
  lutPresetEl.value = 'custom';
  redrawText();
  redrawLut();
  syncToggleButtons();
  syncGridUI();
  syncDeckCards();
  syncLeds();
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
  recorder = new MediaRecorder(recStream, { mimeType: mime, videoBitsPerSecond: 12_000_000 });
  recChunks = [];
  recorder.ondataavailable = (e) => { if (e.data.size) recChunks.push(e.data); };
  recorder.onstop = () => {
    const blob = new Blob(recChunks, { type: 'video/webm' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    a.download = `vj808_${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.webm`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    recorder = null;
    btnRec.classList.remove('rec-on');
    btnRec.textContent = '⏺ REC';
  };
  recorder.start(1000);
  btnRec.classList.add('rec-on');
  btnRec.textContent = '⏹ 録画中';
});

// ============================================================ keyboard shortcuts
window.addEventListener('keydown', (e) => {
  const tag = (e.target.tagName || '').toLowerCase();
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
  if (e.code === 'Space') { e.preventDefault(); tapTempo(); return; }
  const k = e.key.toLowerCase();
  if (k === 'b') { state.blackout = !state.blackout; syncToggleButtons(); syncLeds(); }
  else if (k === 'f') { state.freeze = !state.freeze; syncToggleButtons(); syncLeds(); }
  else if (k === 't') { state.textOn = !state.textOn; syncToggleButtons(); syncLeds(); }
});

// ============================================================ LUT color grade
const LUT_PRESETS = {
  sunset: ['#2b0a3d', '#e0342b', '#f5c53c'],
  v808:   ['#1a0505', '#e0342b', '#f2e8d5'],
  neon:   ['#0b0033', '#ff2bd6', '#00eaff'],
  ocean:  ['#001030', '#0077aa', '#aef1ff'],
  purple: ['#10002b', '#7b2cbf', '#e0aaff'],
  forest: ['#04160a', '#2d6a4f', '#d8f3dc'],
};
const btnLut = document.getElementById('btnLut');
const lutPresetEl = document.getElementById('lutPreset');
const lutColorEls = ['lutC0', 'lutC1', 'lutC2'].map((id) => document.getElementById(id));
const lutBar = document.getElementById('lutBar');
const lutCtx = mixer.lutCanvas.getContext('2d');

function redrawLut() {
  const W = mixer.lutCanvas.width, H = mixer.lutCanvas.height;
  const g = lutCtx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, state.lutC0);
  g.addColorStop(0.5, state.lutC1);
  g.addColorStop(1, state.lutC2);
  lutCtx.fillStyle = g;
  lutCtx.fillRect(0, 0, W, H);
  mixer.lutTex.needsUpdate = true;
  lutBar.style.background = `linear-gradient(90deg, ${state.lutC0}, ${state.lutC1}, ${state.lutC2})`;
}

lutColorEls.forEach((el, i) => {
  el.addEventListener('input', () => {
    state['lutC' + i] = el.value;
    lutPresetEl.value = 'custom';
    if (!state.lutOn) { state.lutOn = true; syncToggleButtons(); }
    redrawLut();
  });
});
lutPresetEl.addEventListener('change', () => {
  const p = LUT_PRESETS[lutPresetEl.value];
  if (!p) return;
  [state.lutC0, state.lutC1, state.lutC2] = p;
  lutColorEls.forEach((el, i) => { el.value = p[i]; });
  if (!state.lutOn) { state.lutOn = true; syncToggleButtons(); }
  redrawLut();
});
btnLut.addEventListener('click', () => { state.lutOn = !state.lutOn; syncToggleButtons(); });

// ============================================================ text overlay
const textInput = document.getElementById('textInput');
const btnText = document.getElementById('btnText');
const textColorEl = document.getElementById('textColor');
const textCtx = mixer.textCanvas.getContext('2d');

function redrawText() {
  const W = mixer.textCanvas.width, H = mixer.textCanvas.height;
  textCtx.clearRect(0, 0, W, H);
  const lines = state.textContent.split('\n');
  if (state.textContent.trim()) {
    const size = state.textSize * H;
    textCtx.font = `bold ${size}px ${state.textFont}`;
    textCtx.textAlign = 'center';
    textCtx.textBaseline = 'middle';
    textCtx.fillStyle = state.textColor;
    textCtx.shadowColor = state.textColor;
    textCtx.shadowBlur = size * 0.25;
    const lineH = size * 1.2;
    const y0 = state.textY * H - ((lines.length - 1) * lineH) / 2;
    lines.forEach((l, i) => textCtx.fillText(l, W / 2, y0 + i * lineH));
  }
  mixer.textTex.needsUpdate = true;
}

textInput.addEventListener('input', () => {
  state.textContent = textInput.value;
  if (state.textContent.trim() && !state.textOn) { state.textOn = true; syncToggleButtons(); syncLeds(); }
  redrawText();
});
textColorEl.addEventListener('input', () => { state.textColor = textColorEl.value; redrawText(); });
const textFontEl = document.getElementById('textFont');
textFontEl.addEventListener('change', () => { state.textFont = textFontEl.value; redrawText(); });
btnText.addEventListener('click', () => { state.textOn = !state.textOn; syncToggleButtons(); syncLeds(); });

// ============================================================ audio
const audioStatus = document.getElementById('audioStatus');
document.getElementById('btnAudio').addEventListener('click', async () => {
  try {
    await audio.init();
    audioStatus.classList.add('on');
    document.getElementById('btnAudio').textContent = '🎤 マイク動作中';
  } catch (err) {
    alert('マイクを開始できませんでした: ' + err.message);
  }
});

// ============================================================ MIDI (APC mini mk2)
// scene buttons (right column, top→bottom) = FX toggles in UI order
const SCENE_FX = ['invert', 'mirror', 'bw', 'feedback', 'kaleido', 'rgb', 'pixel', 'strobe'];
// faders CC48-56: crossfade, speed, react, rgb, kaleido, pixel, strobe, zoom, master
const FADER_MAP = [
  { key: 'xfade', min: 0, max: 1 },
  { key: 'speed', min: 0, max: 2 },
  { key: 'react', min: 0, max: 2 },
  { key: 'amtRgb', min: 0, max: 1 },
  { key: 'amtKaleido', min: 0, max: 1 },
  { key: 'amtPixel', min: 0, max: 1 },
  { key: 'strobeSpeed', min: 0, max: 1 },
  { key: 'zoom', min: 0.5, max: 3 },
  { key: 'master', min: 0, max: 1 },
];

const apc = new APCMini((ev) => {
  if (ev.type === 'pad') {
    triggerSlot(ev.slot, state.activeDeck);
  } else if (ev.type === 'fader') {
    const m = FADER_MAP[ev.index];
    if (!m) return;
    if (m.key === 'xfade') { state.autoFade = false; syncToggleButtons(); }
    setSliderFromMidi(m.key, m.min + (m.max - m.min) * ev.value);
  } else if (ev.type === 'scene') {
    const fx = SCENE_FX[ev.index];
    if (fx) toggleFx(fx);
  } else if (ev.type === 'track') {
    switch (ev.index) {
      case 0: setActiveDeck('A'); break;
      case 1: setActiveDeck('B'); break;
      case 2: stopDeck('A'); break;
      case 3: stopDeck('B'); break;
      case 4: state.blackout = !state.blackout; break;
      case 5: state.freeze = !state.freeze; break;
      case 6: state.autoFade = !state.autoFade; break;
      case 7: state.textOn = !state.textOn; break;
    }
    syncToggleButtons();
    syncLeds();
  }
});

const midiStatus = document.getElementById('midiStatus');
apc.onConnectionChange = (connected) => {
  midiStatus.classList.toggle('on', connected);
  if (connected) { apc.clearAll(); syncLeds(); }
};
apc.init().then(() => {
  midiStatus.classList.toggle('on', apc.connected);
  if (apc.connected) { apc.clearAll(); syncLeds(); }
}).catch(() => { /* Web MIDI unavailable */ });

function slotColor(s) {
  if (!s) return PAD_COLORS.off;
  if (s.type === 'shader') return PAD_COLORS.cyan;
  if (s.type === 'three') return PAD_COLORS.purple;
  return PAD_COLORS.orange;
}

function syncLeds() {
  if (!apc.connected) return;
  for (let i = 0; i < 64; i++) {
    const onA = state.deck.A === i;
    const onB = state.deck.B === i;
    let color = slotColor(slots[i]);
    let pulse = false;
    // match the UI: Deck A = red LED, Deck B = white LED
    if (onA && onB) { color = PAD_COLORS.magenta; pulse = true; }
    else if (onA) { color = PAD_COLORS.red; pulse = true; }
    else if (onB) { color = PAD_COLORS.white; pulse = true; }
    apc.setPadColor(i, color, pulse);
  }
  apc.setTrackLed(0, state.activeDeck === 'A' ? 1 : 0);
  apc.setTrackLed(1, state.activeDeck === 'B' ? 1 : 0);
  apc.setTrackLed(2, state.deck.A !== null ? 1 : 0);
  apc.setTrackLed(3, state.deck.B !== null ? 1 : 0);
  apc.setTrackLed(4, state.blackout ? 2 : 0);
  apc.setTrackLed(5, state.freeze ? 2 : 0);
  apc.setTrackLed(6, state.autoFade ? 1 : 0);
  apc.setTrackLed(7, state.textOn ? 1 : 0);
  SCENE_FX.forEach((fx, i) => apc.setSceneLed(i, state.fx[fx] ? 1 : 0));
}

// ============================================================ output window
let outputWin = null;
document.getElementById('btnOutput').addEventListener('click', () => {
  if (outputWin && !outputWin.closed) { outputWin.focus(); return; }
  outputWin = window.open('output.html', 'vj-output', 'width=960,height=540');
});

// ============================================================ resolution
document.getElementById('selRes').addEventListener('change', (e) => {
  const [w, h] = e.target.value.split('x').map(Number);
  RW = w; RH = h;
  canvas.width = w; canvas.height = h;
  mixer.setSize(w, h);
});

// ============================================================ render loop
const mBass = document.getElementById('mBass');
const mMid = document.getElementById('mMid');
const mTreble = document.getElementById('mTreble');
const mBeat = document.getElementById('mBeat');

let last = performance.now();
let autoFadePhase = 0;
function loop(now) {
  requestAnimationFrame(loop);
  const dt = Math.min((now - last) / 1000, 0.1);
  last = now;
  const t = now / 1000;

  audio.update();

  const bpmOn = state.bpmSync && bpmClock.active;

  // strobe frequency: BPM-synced divisions when the clock runs, free-run otherwise
  const strobeHz = bpmOn
    ? (bpmClock.value / 60) * STROBE_DIVS[Math.min(4, Math.floor(state.strobeSpeed * 5))]
    : 2 + 16 * state.strobeSpeed;
  state.strobePhase = (state.strobePhase + dt * strobeHz) % 1024;

  if (bpmOn) {
    // beat pulse drives the visuals even without mic input
    const beatPhase = ((now - bpmClock.start) / 1000) * (bpmClock.value / 60);
    audio.beat = Math.max(audio.beat, Math.exp(-5 * (beatPhase % 1)));
    bpmDisplay.classList.toggle('tick', beatPhase % 1 < 0.15);
  } else {
    bpmDisplay.classList.remove('tick');
  }

  if (state.autoFade) {
    // full A->B->A cycle: 16 beats when synced, ~15s free-run
    const period = bpmOn ? (16 * 60) / bpmClock.value : 15;
    autoFadePhase = (autoFadePhase + dt / period) % 1;
    state.xfade = 0.5 - 0.5 * Math.cos(autoFadePhase * Math.PI * 2);
    sliderEls.xfade.el.value = state.xfade;
  }

  if (!state.freeze) mixer.render(state, t, dt);

  mBass.style.width = `${Math.min(audio.bass * 130, 100)}%`;
  mMid.style.width = `${Math.min(audio.mid * 130, 100)}%`;
  mTreble.style.width = `${Math.min(audio.treble * 130, 100)}%`;
  mBeat.style.width = `${audio.beat * 100}%`;
}

// ============================================================ init
redrawLut();
markSceneButtons();
syncGridUI();
syncDeckCards();
setActiveDeck('A');
syncToggleButtons();
triggerSlot(0, 'A'); // start with something on screen
requestAnimationFrame(loop);

window.addEventListener('beforeunload', () => { if (apc.connected) apc.clearAll(); });
