import { THREE, slider, clamp01 } from '../node-kit.js';

// Blob tracker: reads the patched image on the GPU, finds the luminance-weighted
// centroid of its bright pixels, and outputs it as X / Y CV plus an ENERGY value
// (overall brightness = how much is lit). Feed it MOTION or BLOB to make other
// nodes follow whatever is moving. Pure readback — no AI/deps.
export default {
  name: 'TRACK', category: 'ctrl', order: 20, desc: 'Track the bright blob in an image → X / Y / ENERGY CV',
  texIns: [{ id: 'in', label: 'IN' }],
  cvOuts: [{ id: 'x', label: 'X' }, { id: 'y', label: 'Y' }, { id: 'energy', label: 'NRG' }],
  params: [
    slider('thresh', 'THRESHOLD', 0, 1, 0.35),
    slider('smooth', 'SMOOTH', 0, 0.98, 0.6),
    slider('gain', 'NRG GAIN', 0.5, 10, 3),
  ],
  init(node, engine) {
    const W = 64, H = 36;
    const rt = new THREE.WebGLRenderTarget(W, H, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
    return { engine, W, H, rt, buf: new Uint8Array(W * H * 4), x: 0.5, y: 0.5, e: 0 };
  },
  evalCv(node, ctx, h) {
    const st = node.state;
    const engine = st.engine;
    const inTex = engine.texInput(node, 'in');
    if (inTex) {
      // draw the input into a tiny y-flipped RT and read it back once per frame
      engine.previewMat.uniforms.tSrc.value = inTex;
      engine.renderQuad(engine.previewMat, st.rt);
      engine.renderer.readRenderTargetPixels(st.rt, 0, 0, st.W, st.H, st.buf);
      const b = st.buf, thr = h.pv('thresh') * 255, sm = h.pv('smooth');
      let sx = 0, sy = 0, sw = 0, sum = 0;
      for (let y = 0; y < st.H; y++) {
        for (let x = 0; x < st.W; x++) {
          const i = (y * st.W + x) * 4;
          const l = 0.299 * b[i] + 0.587 * b[i + 1] + 0.114 * b[i + 2];
          sum += l;
          if (l > thr) { sx += x * l; sy += y * l; sw += l; }
        }
      }
      if (sw > 0) {
        const nx = sx / sw / (st.W - 1);
        const ny = sy / sw / (st.H - 1); // 0 = top (previewMat is y-flipped)
        st.x = st.x * sm + nx * (1 - sm);
        st.y = st.y * sm + (1 - ny) * (1 - sm); // invert so up = 1
      }
      const nrg = clamp01((sum / (st.W * st.H * 255)) * h.pv('gain'));
      st.e = st.e * sm + nrg * (1 - sm);
    }
    return { x: clamp01(st.x), y: clamp01(st.y), energy: clamp01(st.e) };
  },
  dispose(node) { node.state?.rt?.dispose(); },
};
