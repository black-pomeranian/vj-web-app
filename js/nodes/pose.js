import { toggle, color, slider } from '../node-kit.js';
import { loadVision, getFileset, makeCanvasTex, nextTs, blit, stopCV, disposeCV, texToCanvas, MODELS } from './_cv.js';

// AI body tracking: MediaPipe PoseLandmarker draws a glowing skeleton over its
// image input. Feed it a CAMERA or VIDEO node. Enable to download the model
// (needs internet); shows the source untouched until then.
export default {
  name: 'POSE', category: 'fx', order: 34, desc: 'AI skeleton over its input (feed CAMERA / VIDEO · needs internet)',
  texIns: [{ id: 'in', label: 'IN' }],
  params: [
    { id: 'run', label: '▶ Enable / Disable', type: 'action' },
    toggle('video', 'SHOW SOURCE', false),
    color('col', 'COLOR', '#00ffcc'),
    slider('thick', 'THICKNESS', 1, 12, 4),
  ],
  init() { return { on: false, ready: false, cv: makeCanvasTex(640, 360) }; },
  async onAction(node) {
    const st = node.state;
    if (st.on) { stopCV(st); return; }
    st.on = true;
    try {
      const vision = await loadVision();
      st.model = await vision.PoseLandmarker.createFromOptions(await getFileset(), {
        baseOptions: { modelAssetPath: MODELS.pose }, runningMode: 'VIDEO', numPoses: 3,
      });
      st.draw = new vision.DrawingUtils(st.cv.ctx);
      st.CONN = vision.PoseLandmarker.POSE_CONNECTIONS;
      st.ready = true;
    } catch (e) { alert('POSE failed: ' + e.message); stopCV(st); }
  },
  render(node, engine, ins) {
    const st = node.state;
    const src = ins && ins[0];
    if (!st.ready || !src) return src || engine.blackTex; // pass the source through until enabled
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
