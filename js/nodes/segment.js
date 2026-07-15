import { toggle, select, color } from '../node-kit.js';
import { loadVision, getFileset, acquireCamera, makeCanvasTex, nextTs, blit, stopCV, MODELS } from './_cv.js';

// AI person segmentation: MediaPipe's Selfie Segmenter separates the person from
// the background as a soft matte. Use it to punch yourself out onto black, show
// a clean silhouette, or replace the background with a colour (feed the result
// into MIX to drop a generative source behind you). Needs internet + webcam.
const hexRgb = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };

export default {
  name: 'SEGMENT', category: 'source', order: 34, desc: 'AI person / background matte (MediaPipe · needs internet + webcam)',
  params: [
    { id: 'run', label: '▶ Start / Stop', type: 'action' },
    select('mode', 'MODE', ['SILHOUETTE', 'CUTOUT', 'REPLACE BG'], 1),
    toggle('mirror', 'MIRROR', true),
    color('col', 'BG COLOR', '#000000'),
  ],
  init() { return { on: false, ready: false, cv: makeCanvasTex(256, 256) }; },
  async onAction(node) {
    const st = node.state;
    if (st.on) { stopCV(st); return; }
    st.on = true;
    try {
      st.video = await acquireCamera(); st.camAcquired = true;
      const vision = await loadVision();
      st.model = await vision.ImageSegmenter.createFromOptions(await getFileset(), {
        baseOptions: { modelAssetPath: MODELS.segment }, runningMode: 'VIDEO',
        outputConfidenceMasks: true, outputCategoryMask: false,
      });
      st.ready = true;
    } catch (e) { alert('SEGMENT failed: ' + e.message); stopCV(st); }
  },
  render(node, engine) {
    const st = node.state;
    if (!st.ready || !st.video || st.video.readyState < 2) return engine.blackTex;
    try {
      st.model.segmentForVideo(st.video, nextTs(st), (result) => {
        composite(st, node.params, result);
        result.close?.();
      });
    } catch { /* skip frame */ }
    return blit(node, engine, st);
  },
  dispose(node) { stopCV(node.state); },
};

function composite(st, params, result) {
  const mask = result.confidenceMasks && result.confidenceMasks[0];
  if (!mask) return;
  const mw = mask.width, mh = mask.height;
  const f = mask.getAsFloat32Array();
  const { canvas, ctx } = st.cv;
  if (canvas.width !== mw || canvas.height !== mh) { canvas.width = mw; canvas.height = mh; }
  // sample the current video frame at mask resolution
  const work = st.work || (st.work = document.createElement('canvas'));
  if (work.width !== mw || work.height !== mh) { work.width = mw; work.height = mh; }
  const wctx = st.wctx || (st.wctx = work.getContext('2d', { willReadFrequently: true }));
  wctx.drawImage(st.video, 0, 0, mw, mh);
  const vd = wctx.getImageData(0, 0, mw, mh).data;
  const od = ctx.createImageData(mw, mh);
  const o = od.data;
  const mode = +params.mode, [br, bg, bb] = hexRgb(params.col), mir = params.mirror;
  for (let y = 0; y < mh; y++) {
    for (let x = 0; x < mw; x++) {
      const di = (y * mw + x) * 4;               // destination pixel
      const sxp = mir ? (mw - 1 - x) : x;         // mirror by flipping the source column
      const si = (y * mw + sxp) * 4;
      const a = Math.min(1, Math.max(0, f[y * mw + sxp])); // person probability
      if (mode === 0) { o[di] = o[di + 1] = o[di + 2] = a * 255; }            // white matte
      else if (mode === 1) { o[di] = vd[si] * a; o[di + 1] = vd[si + 1] * a; o[di + 2] = vd[si + 2] * a; } // cutout on black
      else { o[di] = br + (vd[si] - br) * a; o[di + 1] = bg + (vd[si + 1] - bg) * a; o[di + 2] = bb + (vd[si + 2] - bb) * a; } // replace bg
      o[di + 3] = 255;
    }
  }
  ctx.putImageData(od, 0, 0);
}
