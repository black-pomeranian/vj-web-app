// AI node generator — a chat panel that turns a plain-language description into
// a working node. The model returns an ES module; we save it to js/nodes/ via
// the server, import + register it live, and refresh the palette so it's usable
// on the spot. API calls are proxied through the local server (see server.js).
//
// Provider / key / model configuration lives on the consolidated settings page
// (settings.js) — this module only reads those values from localStorage.
import { NODE_TYPES, importNodeFile } from './nodes.js';

export const LS = {
  provider: 'spanditur.ai.provider',
  model: (p) => 'spanditur.ai.model.' + p,
  key: (p) => 'spanditur.ai.key.' + p,
  custom: (p) => 'spanditur.ai.custom.' + p, // user-added model ids (JSON array)
};

export const AI_PROVIDERS = {
  anthropic: {
    label: 'Claude (Anthropic)',
    keyHint: 'sk-ant-...',
    models: ['claude-opus-4-8', 'claude-sonnet-5', 'claude-haiku-4-5'],
    def: 'claude-opus-4-8',
  },
  openai: {
    label: 'OpenAI',
    keyHint: 'sk-...',
    models: ['gpt-4o', 'gpt-4.1', 'gpt-4o-mini'],
    def: 'gpt-4o',
  },
  gemini: {
    label: 'Gemini (Google)',
    keyHint: 'AIza...',
    models: ['gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-2.0-flash'],
    def: 'gemini-2.5-flash',
  },
};

export const lsGet = (k, d = '') => localStorage.getItem(k) ?? d;
export const lsSet = (k, v) => localStorage.setItem(k, v);
export function currentProvider() {
  const p = lsGet(LS.provider, 'anthropic');
  return AI_PROVIDERS[p] ? p : 'anthropic';
}

// user-added custom model ids for a provider
export function customModels(p) {
  try {
    const v = JSON.parse(lsGet(LS.custom(p), '[]'));
    return Array.isArray(v) ? v.filter((m) => typeof m === 'string') : [];
  } catch { return []; }
}
// built-in candidates + any custom ones the user added (deduped, custom last)
export function allModels(p = currentProvider()) {
  const base = AI_PROVIDERS[p].models;
  return [...base, ...customModels(p).filter((m) => !base.includes(m))];
}
// add a custom model id; returns the trimmed id (or '' if empty/duplicate)
export function addCustomModel(p, model) {
  model = (model || '').trim();
  if (!model || allModels(p).includes(model)) return model;
  const list = customModels(p);
  list.push(model);
  lsSet(LS.custom(p), JSON.stringify(list));
  return model;
}
// stored model, but fall back to the provider default when it isn't a known
// candidate for the selected provider (e.g. after switching providers)
export function currentModel(p = currentProvider()) {
  const stored = lsGet(LS.model(p), '');
  return allModels(p).includes(stored) ? stored : AI_PROVIDERS[p].def;
}

// The authoring contract handed to the model. Kept in sync with node-kit.js /
// engine.js: the generic GLSL path provides tex0/tex1/res/time + u_<paramId>.
const SYSTEM_PROMPT = `You generate nodes for "Spanditur", a browser modular video synth (three.js + WebGL). The user describes an effect or source; you output ONE JavaScript ES module that default-exports a node definition.

REPLY FORMAT: one short English sentence, then the module in a single \`\`\`js code block. Output nothing after the code block.

RULES
- First line MUST be a comment: // nodefile: <id>.js  — <id> is a short unique lowercase identifier (a-z 0-9 _ -) naming the node. Reuse the SAME id when the user asks you to revise a node you already made.
- Import helpers from '../node-kit.js'. Helpers: slider(id,label,min,max,def,cv=false,step=0.001), select(id,label,[options],defIndex), color(id,label,'#rrggbb'), toggle(id,label,defBool). For 3D you may also import { THREE } from '../node-kit.js'.
- export default { name, category, desc, params, ... }.
  name: SHORT uppercase label (e.g. 'RIPPLE'). category: one of 'source' (makes an image), 'fx' (image in→out), 'mix' (two images in), 'ctrl' (outputs a control value). desc: one short English sentence.
- Set cv:true on a slider to let it be modulated by LFO/AUDIO/etc.
- MOST nodes are GLSL: give a \`frag\` string containing a GLSL fragment body. The engine PREPENDS these declarations — DO NOT redeclare them:
    precision highp float; varying vec2 vUv; uniform vec2 res; uniform float time; uniform sampler2D tex0, tex1;
    float nhash(vec2); float nnoise(vec2); float nfbm(vec2);
  You DO declare one uniform per param: \`uniform float u_<id>;\` for slider/select/toggle, \`uniform vec3 u_<id>;\` for color. Read the input image from tex0. End with gl_FragColor = vec4(rgb, 1.0);
- 'fx' MUST include texIns: [{ id:'in', label:'IN' }] and read tex0.
- 'mix' MUST include texIns: [{ id:'a', label:'A' }, { id:'b', label:'B' }] and read tex0 (A) and tex1 (B).
- 'source' has no texIns; ignore tex0. Use time / vUv / nfbm to synthesize.
- 'ctrl' outputs a value instead of an image: no frag; add cvOuts: [{ id:'out', label:'OUT' }] and evalCv(node, ctx){ return { out: <0..1 number> }; }. ctx has: dt, beats (BPM position), audio.bass/mid/treble/level/beat. Read a param with node.params.<id>.
- Self-contained only: import nothing except '../node-kit.js'. No DOM, no network.

EXAMPLE
\`\`\`js
// nodefile: ripple.js
import { slider } from '../node-kit.js';

export default {
  name: 'RIPPLE', category: 'fx', desc: 'Warp with a ripple from the center',
  texIns: [{ id: 'in', label: 'IN' }],
  params: [
    slider('amt', 'AMOUNT', 0, 0.2, 0.05, true),
    slider('freq', 'FREQ', 1, 40, 12, true),
    slider('speed', 'SPEED', 0, 5, 1),
  ],
  frag: \`
uniform float u_amt, u_freq, u_speed;
void main(){
  vec2 c = vUv - 0.5;
  float off = sin(length(c) * u_freq - time * u_speed) * u_amt;
  gl_FragColor = texture2D(tex0, vUv + normalize(c) * off);
}\`,
};
\`\`\``;

function extractCode(text) {
  const m = text.match(/```(?:js|javascript)?\s*([\s\S]*?)```/);
  return m ? m[1].trim() : null;
}
function extractExplanation(text) {
  return text.replace(/```[\s\S]*?```/g, '').trim() || 'Node generated.';
}

export function initAI({ editor, buildPalette, openSettings }) {
  const builtinIds = new Set(Object.keys(NODE_TYPES)); // never overwrite these files
  const history = []; // [{role, content}] shared across the session for iteration

  const panel = document.createElement('aside');
  panel.id = 'aiPanel';
  panel.innerHTML = `
    <div class="ai-head">
      <span class="ai-title">🤖 AI NODE GEN</span>
      <button class="ai-close" title="Close">×</button>
    </div>
    <div class="ai-chatbar">
      <span id="aiProvLabel"></span>
      <button id="aiToSettings" class="ai-mini" title="Open AI settings">⚙</button>
    </div>
    <div class="ai-msgs" id="aiMsgs"></div>
    <div class="ai-attach" id="aiAttach" hidden></div>
    <div class="ai-input">
      <button id="aiAttachBtn" class="ai-btn ai-icon" title="Attach image or file">📎</button>
      <input id="aiFile" type="file" multiple hidden
             accept="image/*,application/pdf,text/*,.js,.json,.md,.glsl,.frag,.vert,.txt,.csv" />
      <textarea id="aiText" rows="2" placeholder="Describe a node — attach a reference image or file (📎 / paste / drop)"></textarea>
      <button id="aiSend" class="ai-btn primary">Generate</button>
    </div>`;
  document.body.appendChild(panel);

  // AI node gen is a core feature — shown by default. Start off-screen (the CSS
  // default) and add .open on the next frame so it slides in from the right on
  // load, matching the open/close animation used for the toggle button.
  requestAnimationFrame(() => requestAnimationFrame(() => panel.classList.add('open')));

  const $ = (s) => panel.querySelector(s);
  const provLabel = $('#aiProvLabel');
  const msgsEl = $('#aiMsgs');
  const textEl = $('#aiText');
  const sendBtn = $('#aiSend');
  const attachEl = $('#aiAttach');
  const fileInput = $('#aiFile');
  const attachBtn = $('#aiAttachBtn');

  // Pending attachments for the next message. Each: { id, name, kind, part, url }
  // where `part` is the normalized shape the server understands and `url` (data:)
  // is kept only for image thumbnails.
  let attachments = [];
  const MAX_BYTES = 8 * 1024 * 1024; // per-file guard (base64 inflates payloads)

  // Turn a File into a normalized content part. Images and PDFs are sent as
  // base64 blobs the model reads natively; anything else is inlined as text.
  function readFilePart(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onerror = () => reject(new Error('Could not read ' + file.name));
      const mt = file.type || '';
      const isImage = mt.startsWith('image/');
      const isPdf = mt === 'application/pdf';
      if (isImage || isPdf) {
        r.onload = () => {
          const url = String(r.result);
          const data = url.split(',')[1] || '';
          resolve({
            kind: isImage ? 'image' : 'document', name: file.name, url: isImage ? url : '',
            part: { type: isImage ? 'image' : 'document', mediaType: mt || 'application/octet-stream', data, name: file.name },
          });
        };
        r.readAsDataURL(file);
      } else {
        r.onload = () => resolve({
          kind: 'text', name: file.name, url: '',
          part: { type: 'text', text: `--- attached file: ${file.name} ---\n${r.result}` },
        });
        r.readAsText(file);
      }
    });
  }

  function renderAttachments() {
    attachEl.hidden = attachments.length === 0;
    attachEl.innerHTML = '';
    attachments.forEach((a) => {
      const chip = document.createElement('div');
      chip.className = 'ai-chip';
      chip.innerHTML = a.url
        ? `<img src="${a.url}" alt=""><span>${a.name}</span>`
        : `<span class="ai-chip-ico">${a.kind === 'document' ? '📄' : '📃'}</span><span>${a.name}</span>`;
      const x = document.createElement('button');
      x.className = 'ai-chip-x'; x.textContent = '×'; x.title = 'Remove';
      x.addEventListener('click', () => { attachments = attachments.filter((v) => v !== a); renderAttachments(); });
      chip.appendChild(x);
      attachEl.appendChild(chip);
    });
  }

  async function addFiles(files) {
    for (const file of files) {
      if (!file) continue;
      if (file.size > MAX_BYTES) { addMsg('system', `⚠ ${file.name} is too large (max 8 MB).`); continue; }
      try {
        const a = await readFilePart(file);
        a.id = Date.now() + '_' + Math.random().toString(36).slice(2, 7);
        attachments.push(a);
      } catch (err) { addMsg('system', '⚠ ' + err.message); }
    }
    renderAttachments();
  }

  attachBtn.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', () => { addFiles([...fileInput.files]); fileInput.value = ''; });

  // Paste images straight from the clipboard into the composer.
  textEl.addEventListener('paste', (e) => {
    const files = [...(e.clipboardData?.items || [])]
      .filter((it) => it.kind === 'file').map((it) => it.getAsFile()).filter(Boolean);
    if (files.length) { e.preventDefault(); addFiles(files); }
  });

  // Drag-and-drop files anywhere onto the panel.
  panel.addEventListener('dragover', (e) => { e.preventDefault(); panel.classList.add('ai-drag'); });
  panel.addEventListener('dragleave', (e) => { if (e.target === panel) panel.classList.remove('ai-drag'); });
  panel.addEventListener('drop', (e) => {
    e.preventDefault(); panel.classList.remove('ai-drag');
    if (e.dataTransfer?.files?.length) addFiles([...e.dataTransfer.files]);
  });

  function refreshBar() {
    const p = currentProvider();
    provLabel.textContent = `${AI_PROVIDERS[p].label} · ${currentModel(p)}`;
  }
  window.addEventListener('spanditur-ai-changed', refreshBar); // settings page edits

  $('.ai-close').addEventListener('click', () => panel.classList.remove('open'));
  $('#aiToSettings').addEventListener('click', () => openSettings && openSettings());

  const btnAI = document.getElementById('btnAI');
  if (btnAI) {
    btnAI.addEventListener('click', () => {
      panel.classList.toggle('open');
      if (panel.classList.contains('open')) refreshBar();
    });
  }

  function addMsg(role, text, atts) {
    const el = document.createElement('div');
    el.className = 'ai-msg ' + role;
    if (atts && atts.length) {
      const tray = document.createElement('div');
      tray.className = 'ai-msg-atts';
      atts.forEach((a) => {
        const t = document.createElement('span');
        t.className = 'ai-msg-att';
        t.innerHTML = a.url ? `<img src="${a.url}" alt="">` : `${a.kind === 'document' ? '📄' : '📃'} ${a.name}`;
        tray.appendChild(t);
      });
      el.appendChild(tray);
    }
    if (text) { const t = document.createElement('div'); t.textContent = text; el.appendChild(t); }
    msgsEl.appendChild(el);
    msgsEl.scrollTop = msgsEl.scrollHeight;
    return el;
  }
  function addNodeCard(type) {
    const el = document.createElement('div');
    el.className = 'ai-nodecard';
    el.innerHTML = `<span>✓ Added <b>${type.name}</b></span>`;
    const btn = document.createElement('button');
    btn.className = 'ai-btn';
    btn.textContent = '＋ Place';
    btn.addEventListener('click', () => editor.spawn(type.id));
    el.appendChild(btn);
    msgsEl.appendChild(el);
    msgsEl.scrollTop = msgsEl.scrollHeight;
  }

  function uniqueFilename(code) {
    let id;
    const m = code.match(/\/\/\s*nodefile:\s*([a-zA-Z0-9_-]+)\.js/);
    if (m) id = m[1];
    else {
      const nm = code.match(/name:\s*['"]([^'"]+)['"]/);
      id = (nm ? nm[1].toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') : '') || ('ai_node_' + Date.now());
    }
    if (builtinIds.has(id)) id += '_ai'; // don't clobber a built-in node file
    return id + '.js';
  }

  async function send() {
    const prompt = textEl.value.trim();
    const atts = attachments;
    if ((!prompt && !atts.length) || sendBtn.disabled) return;
    const provider = currentProvider();
    const apiKey = lsGet(LS.key(provider));
    if (!apiKey) {
      addMsg('system', 'No API key set. Add one on the settings page.');
      if (openSettings) openSettings();
      return;
    }

    // Build the message: attachment parts first, then the typed prompt. Plain
    // text (no attachments) stays a string so simple turns look unchanged.
    const content = atts.length
      ? [...atts.map((a) => a.part), ...(prompt ? [{ type: 'text', text: prompt }] : [])]
      : prompt;

    textEl.value = '';
    attachments = [];
    renderAttachments();
    addMsg('user', prompt, atts);
    history.push({ role: 'user', content });
    sendBtn.disabled = true;
    const pending = addMsg('system', 'Generating…');

    try {
      const res = await fetch('api/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ provider, apiKey, model: currentModel(provider), system: SYSTEM_PROMPT, messages: history }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
      const text = data.text || '';
      history.push({ role: 'assistant', content: text });
      pending.remove();
      addMsg('assistant', extractExplanation(text));

      const code = extractCode(text);
      if (!code) { addMsg('system', 'Could not extract code — try rephrasing.'); return; }
      const filename = uniqueFilename(code);
      const save = await fetch('api/nodes/save', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ filename, code }),
      });
      const sj = await save.json();
      if (!save.ok) throw new Error(sj.error || 'Failed to save');
      const type = await importNodeFile(filename);
      buildPalette();
      addNodeCard(type);
    } catch (err) {
      pending.remove();
      addMsg('system', '⚠ ' + err.message);
    } finally {
      sendBtn.disabled = false;
    }
  }
  sendBtn.addEventListener('click', send);
  textEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); }
  });

  refreshBar();
}
