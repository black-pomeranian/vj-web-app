import { toggle, color, slider } from '../node-kit.js';
import { loadVision, getFileset, acquireCamera, makeCanvasTex, nextTs, blit, stopCV, MODELS } from './_cv.js';

// AI face mesh: MediaPipe FaceLandmarker draws the 468-point wireframe mask over
// each face from the webcam — a shimmering tesselation plus coloured feature
// contours. Start to grant camera + download the model (needs internet).
export default {
  name: 'FACEMESH', category: 'source', order: 32, desc: 'AI 468-point face mesh (MediaPipe · needs internet + webcam)',
  params: [
    { id: 'run', label: '▶ Start / Stop', type: 'action' },
    toggle('video', 'SHOW VIDEO', false),
    toggle('mirror', 'MIRROR', true),
    color('col', 'CONTOUR', '#ff2a6d'),
    slider('thick', 'THICKNESS', 0.5, 6, 1.5),
  ],
  init() { return { on: false, ready: false, cv: makeCanvasTex(1280, 720) }; },
  async onAction(node) {
    const st = node.state;
    if (st.on) { stopCV(st); return; }
    st.on = true;
    try {
      st.video = await acquireCamera(); st.camAcquired = true;
      const vision = await loadVision();
      st.FaceLandmarker = vision.FaceLandmarker;
      st.model = await vision.FaceLandmarker.createFromOptions(await getFileset(), {
        baseOptions: { modelAssetPath: MODELS.face }, runningMode: 'VIDEO', numFaces: 2,
      });
      st.draw = new vision.DrawingUtils(st.cv.ctx);
      st.ready = true;
    } catch (e) { alert('FACEMESH failed: ' + e.message); stopCV(st); }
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
    if (res && res.faceLandmarks) {
      const F = st.FaceLandmarker, col = node.params.col, lw = +node.params.thick;
      for (const lm of res.faceLandmarks) {
        st.draw.drawConnectors(lm, F.FACE_LANDMARKS_TESSELATION, { color: 'rgba(255,255,255,0.35)', lineWidth: lw * 0.5 });
        st.draw.drawConnectors(lm, F.FACE_LANDMARKS_FACE_OVAL, { color: col, lineWidth: lw });
        st.draw.drawConnectors(lm, F.FACE_LANDMARKS_LEFT_EYE, { color: col, lineWidth: lw });
        st.draw.drawConnectors(lm, F.FACE_LANDMARKS_RIGHT_EYE, { color: col, lineWidth: lw });
        st.draw.drawConnectors(lm, F.FACE_LANDMARKS_LIPS, { color: col, lineWidth: lw });
      }
    }
    ctx.restore();
    return blit(node, engine, st);
  },
  dispose(node) { stopCV(node.state); },
};
