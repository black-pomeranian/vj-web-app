import { toggle, select, color } from '../node-kit.js';
import { loadVision, getFileset, makeCanvasTex, nextTs, blit, stopCV, disposeCV, texToCanvas, MODELS } from './_cv.js';

// AI person segmentation: MediaPipe's Selfie Segmenter separates the person from
// the background of its image input as a soft matte. Punch the subject out onto
// black, show a clean silhouette, or replace the background with a colour (feed
// the result into MIX to drop a generative source behind them). Feed a CAMERA or
// VIDEO node. Enable to download the model (needs internet).
const hexRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

export default {
  name: 'SEGMENT', category: 'fx', order: 38, desc: 'AI person / background matte from its input (feed CAMERA / VIDEO · needs internet)',
  texIns: [{ id: 'in', label: 'IN' }],
  params: [
    { id: 'run', label: '▶ Enable / Disable', type: 'action' },
    select('mode', 'MODE', ['SILHOUETTE', 'CUTOUT', 'REPLACE BG'], 1),
    color('col', 'BG COLOR', '#000000'),
  ],
  init() { return { on: false, ready: false, cv: makeCanvasTex(256, 256) }; },
  async onAction(node) {
    const st = node.state;
    if (st.on) { stopCV(st); return; }
    st.on = true;
    try {
      const vision = await loadVision();
      st.model = await vision.ImageSegmenter.createFromOptions(await getFileset(), {
        baseOptions: { modelAssetPath: MODELS.segment }, runningMode: 'VIDEO',
        outputConfidenceMasks: true, outputCategoryMask: false,
      });
      st.ready = true;
    } catch (e) { alert('SEGMENT failed: ' + e.message); stopCV(st); }
  },
  render(node, engine, ins) {
    const st = node.state;
    const src = ins && ins[0];
    if (!st.ready || !src) return src || engine.blackTex;
    const frame = texToCanvas(engine, src, st);
    try {
      st.model.segmentForVideo(frame, nextTs(st), (result) => {
        composite(st, node.params, result, frame);
        result.close?.();
      });
    } catch { /* skip frame */ }
    return blit(node, engine, st);
  },
  dispose(node) { stopCV(node.state); disposeCV(node.state); },
};

function composite(st, params, result, frame) {
  const mask = result.confidenceMasks && result.confidenceMasks[0];
  if (!mask) return;
  const mw = mask.width, mh = mask.height;
  const f = mask.getAsFloat32Array();
  const { canvas, ctx } = st.cv;
  if (canvas.width !== mw || canvas.height !== mh) { canvas.width = mw; canvas.height = mh; }
  // sample the fed frame at mask resolution
  const work = st.work || (st.work = document.createElement('canvas'));
  if (work.width !== mw || work.height !== mh) { work.width = mw; work.height = mh; }
  const wctx = st.wctx || (st.wctx = work.getContext('2d', { willReadFrequently: true }));
  wctx.drawImage(frame, 0, 0, mw, mh);
  const vd = wctx.getImageData(0, 0, mw, mh).data;
  const od = ctx.createImageData(mw, mh);
  const o = od.data;
  const mode = +params.mode, [br, bg, bb] = hexRgb(params.col);
  for (let i = 0; i < mw * mh; i++) {
    const di = i * 4;
    const a = Math.min(1, Math.max(0, f[i])); // person probability
    if (mode === 0) { o[di] = o[di + 1] = o[di + 2] = a * 255; }                                   // white matte
    else if (mode === 1) { o[di] = vd[di] * a; o[di + 1] = vd[di + 1] * a; o[di + 2] = vd[di + 2] * a; } // cutout on black
    else { o[di] = br + (vd[di] - br) * a; o[di + 1] = bg + (vd[di + 1] - bg) * a; o[di + 2] = bb + (vd[di + 2] - bb) * a; } // replace bg
    o[di + 3] = 255;
  }
  ctx.putImageData(od, 0, 0);
}
