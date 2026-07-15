import { toggle, color, slider } from '../node-kit.js';
import { loadVision, getFileset, makeCanvasTex, nextTs, blit, stopCV, disposeCV, texToCanvas, MODELS } from './_cv.js';

// AI hand tracking: MediaPipe HandLandmarker draws the 21-point skeleton of both
// hands over its image input. Feed it a CAMERA or VIDEO node. Enable to download
// the model (needs internet); passes the source through until then.
export default {
  name: 'HAND', category: 'fx', order: 35, desc: 'AI hand / finger tracking over its input (feed CAMERA / VIDEO · needs internet)',
  texIns: [{ id: 'in', label: 'IN' }],
  params: [
    { id: 'run', label: '▶ Enable / Disable', type: 'action' },
    toggle('video', 'SHOW SOURCE', false),
    color('col', 'COLOR', '#ffcc22'),
    slider('thick', 'THICKNESS', 1, 12, 4),
  ],
  init() { return { on: false, ready: false, cv: makeCanvasTex(640, 360) }; },
  async onAction(node) {
    const st = node.state;
    if (st.on) { stopCV(st); return; }
    st.on = true;
    try {
      const vision = await loadVision();
      st.model = await vision.HandLandmarker.createFromOptions(await getFileset(), {
        baseOptions: { modelAssetPath: MODELS.hand }, runningMode: 'VIDEO', numHands: 2,
      });
      st.draw = new vision.DrawingUtils(st.cv.ctx);
      st.CONN = vision.HandLandmarker.HAND_CONNECTIONS;
      st.ready = true;
    } catch (e) { alert('HAND failed: ' + e.message); stopCV(st); }
  },
  render(node, engine, ins) {
    const st = node.state;
    const src = ins && ins[0];
    if (!st.ready || !src) return src || engine.blackTex;
    const frame = texToCanvas(engine, src, st);
    let res = null; try { res = st.model.detectForVideo(frame, nextTs(st)); } catch { /* skip frame */ }
    const { canvas, ctx } = st.cv;
    if (canvas.width !== frame.width || canvas.height !== frame.height) { canvas.width = frame.width; canvas.height = frame.height; }
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (node.params.video) ctx.drawImage(frame, 0, 0, canvas.width, canvas.height);
    if (res && res.landmarks) {
      const col = node.params.col, lw = +node.params.thick;
      for (const lm of res.landmarks) {
        st.draw.drawConnectors(lm, st.CONN, { color: col, lineWidth: lw });
        st.draw.drawLandmarks(lm, { color: '#ffffff', radius: lw * 0.7 });
      }
    }
    return blit(node, engine, st);
  },
  dispose(node) { stopCV(node.state); disposeCV(node.state); },
};
