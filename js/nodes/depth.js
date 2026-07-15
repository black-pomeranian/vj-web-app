import { toggle, slider } from '../node-kit.js';
import { acquireCamera, makeCanvasTex, blit, stopCV } from './_cv.js';

// AI depth estimation (EXPERIMENTAL / HEAVY): runs Depth-Anything-V2-small via
// Transformers.js to turn the webcam into a live depth map — near = bright, far =
// dark. Perfect to feed DISPLACE or as a moody depth fog. The first Start
// downloads a large model and inference is slow, so it runs a few times a second
// on a background timer, not every frame. Needs internet + webcam.
const TF = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.5.1';

let _pipe = null, _loading = null;
async function getPipe() {
  if (_pipe) return _pipe;
  if (!_loading) _loading = (async () => {
    const { pipeline, env } = await import(/* @vite-ignore */ `${TF}`);
    env.allowLocalModels = false;
    return pipeline('depth-estimation', 'onnx-community/depth-anything-v2-small');
  })();
  _pipe = await _loading;
  return _pipe;
}

export default {
  name: 'DEPTH', category: 'source', order: 35, desc: 'AI depth map — EXPERIMENTAL, large model download (Transformers.js · needs internet + webcam)',
  params: [
    { id: 'run', label: '▶ Start / Stop', type: 'action' },
    toggle('mirror', 'MIRROR', true),
    toggle('invert', 'INVERT', false),
    slider('rate', 'FPS', 1, 8, 3),
  ],
  init() { return { on: false, ready: false, busy: false, last: 0, cv: makeCanvasTex(640, 360), grab: document.createElement('canvas') }; },
  async onAction(node) {
    const st = node.state;
    if (st.on) { stopCV(st); return; }
    st.on = true;
    try {
      st.video = await acquireCamera(); st.camAcquired = true;
      st.pipe = await getPipe();
      st.ready = true;
    } catch (e) { alert('DEPTH failed (needs internet + WebGPU/WASM): ' + e.message); stopCV(st); }
  },
  render(node, engine) {
    const st = node.state;
    if (!st.ready || !st.video || st.video.readyState < 2) return engine.blackTex;
    const now = performance.now();
    const interval = 1000 / Math.max(1, +node.params.rate);
    if (!st.busy && now - st.last > interval) {
      st.busy = true; st.last = now;
      infer(st, node.params).finally(() => { st.busy = false; });
    }
    return blit(node, engine, st);
  },
  dispose(node) { stopCV(node.state); },
};

async function infer(st, params) {
  const vw = st.video.videoWidth || 640, vh = st.video.videoHeight || 360;
  const g = st.grab; g.width = 384; g.height = Math.round(384 * vh / vw);
  const gx = g.getContext('2d');
  gx.save();
  if (params.mirror) { gx.translate(g.width, 0); gx.scale(-1, 1); }
  gx.drawImage(st.video, 0, 0, g.width, g.height);
  gx.restore();
  const out = await st.pipe(g.toDataURL('image/jpeg', 0.8));
  const dc = out.depth.toCanvas();
  const { canvas, ctx } = st.cv;
  if (canvas.width !== dc.width || canvas.height !== dc.height) { canvas.width = dc.width; canvas.height = dc.height; }
  ctx.filter = params.invert ? 'invert(1)' : 'none';
  ctx.drawImage(dc, 0, 0, canvas.width, canvas.height);
  ctx.filter = 'none';
}
