import { toggle, slider } from '../node-kit.js';
import { makeCanvasTex, blit, stopCV, disposeCV, texToCanvas } from './_cv.js';

// AI depth estimation (EXPERIMENTAL / HEAVY): runs Depth-Anything-V2-small via
// Transformers.js to turn its image input into a live depth map — near = bright,
// far = dark. Feed a CAMERA or VIDEO node, then send the result into DISPLACE or
// use it as depth fog. The first Enable downloads a large model and inference is
// slow, so it runs a few times a second on a timer, not every frame. Needs internet.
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
  name: 'DEPTH', category: 'fx', order: 39, desc: 'AI depth map from its input — EXPERIMENTAL, large download (feed CAMERA / VIDEO · needs internet)',
  texIns: [{ id: 'in', label: 'IN' }],
  params: [
    { id: 'run', label: '▶ Enable / Disable', type: 'action' },
    toggle('invert', 'INVERT', false),
    slider('rate', 'FPS', 1, 8, 3),
  ],
  init() { return { on: false, ready: false, busy: false, last: 0, cv: makeCanvasTex(640, 360) }; },
  async onAction(node) {
    const st = node.state;
    if (st.on) { stopCV(st); return; }
    st.on = true;
    try { st.pipe = await getPipe(); st.ready = true; }
    catch (e) { alert('DEPTH failed (needs internet + WebGPU/WASM): ' + e.message); stopCV(st); }
  },
  render(node, engine, ins) {
    const st = node.state;
    const src = ins && ins[0];
    if (!st.ready || !src) return src || engine.blackTex;
    const now = performance.now();
    const interval = 1000 / Math.max(1, +node.params.rate);
    if (!st.busy && now - st.last > interval) {
      st.busy = true; st.last = now;
      const frame = texToCanvas(engine, src, st);
      infer(st, node.params, frame).finally(() => { st.busy = false; });
    }
    return blit(node, engine, st);
  },
  dispose(node) { stopCV(node.state); disposeCV(node.state); },
};

async function infer(st, params, frame) {
  const url = frame.toDataURL('image/jpeg', 0.8); // snapshot the frame now (sync)
  const out = await st.pipe(url);
  const dc = out.depth.toCanvas();
  const { canvas, ctx } = st.cv;
  if (canvas.width !== dc.width || canvas.height !== dc.height) { canvas.width = dc.width; canvas.height = dc.height; }
  ctx.filter = params.invert ? 'invert(1)' : 'none';
  ctx.drawImage(dc, 0, 0, canvas.width, canvas.height);
  ctx.filter = 'none';
}
