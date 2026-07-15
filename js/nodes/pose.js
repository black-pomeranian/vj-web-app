import { toggle, color, slider } from '../node-kit.js';
import { loadVision, getFileset, acquireCamera, makeCanvasTex, nextTs, blit, stopCV, MODELS } from './_cv.js';

// AI body tracking: MediaPipe PoseLandmarker draws a glowing skeleton for up to
// a few people straight from the webcam. Great over a dark stage. Press Start to
// grant the camera + download the model (needs internet).
export default {
  name: 'POSE', category: 'source', order: 30, desc: 'AI skeleton tracking (MediaPipe · needs internet + webcam)',
  params: [
    { id: 'run', label: '▶ Start / Stop', type: 'action' },
    toggle('video', 'SHOW VIDEO', false),
    toggle('mirror', 'MIRROR', true),
    color('col', 'COLOR', '#00ffcc'),
    slider('thick', 'THICKNESS', 1, 12, 4),
  ],
  init() { return { on: false, ready: false, cv: makeCanvasTex(1280, 720) }; },
  async onAction(node) {
    const st = node.state;
    if (st.on) { stopCV(st); return; }
    st.on = true;
    try {
      st.video = await acquireCamera(); st.camAcquired = true;
      const vision = await loadVision();
      st.model = await vision.PoseLandmarker.createFromOptions(await getFileset(), {
        baseOptions: { modelAssetPath: MODELS.pose }, runningMode: 'VIDEO', numPoses: 3,
      });
      st.draw = new vision.DrawingUtils(st.cv.ctx);
      st.CONN = vision.PoseLandmarker.POSE_CONNECTIONS;
      st.ready = true;
    } catch (e) { alert('POSE failed: ' + e.message); stopCV(st); }
  },
  render(node, engine) {
    const st = node.state;
    if (!st.ready || !st.video || st.video.readyState < 2) return engine.blackTex;
    const { canvas, ctx } = st.cv;
    let res = null; try { res = st.model.detectForVideo(st.video, nextTs(st)); } catch { /* skip frame */ }
    ctx.save();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (node.params.mirror) { ctx.translate(canvas.width, 0); ctx.scale(-1, 1); }
    if (node.params.video) ctx.drawImage(st.video, 0, 0, canvas.width, canvas.height);
    if (res && res.landmarks) {
      const col = node.params.col, lw = +node.params.thick;
      for (const lm of res.landmarks) {
        st.draw.drawConnectors(lm, st.CONN, { color: col, lineWidth: lw });
        st.draw.drawLandmarks(lm, { color: '#ffffff', radius: lw * 0.7 });
      }
    }
    ctx.restore();
    return blit(node, engine, st);
  },
  dispose(node) { stopCV(node.state); },
};
