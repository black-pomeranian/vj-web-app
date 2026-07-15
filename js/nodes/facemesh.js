import { toggle, color, slider } from '../node-kit.js';
import { loadVision, getFileset, makeCanvasTex, nextTs, blit, stopCV, disposeCV, texToCanvas, MODELS } from './_cv.js';

// AI face mesh: MediaPipe FaceLandmarker draws the 468-point wireframe mask and
// coloured feature contours over its image input. Feed it a CAMERA or VIDEO node.
// Enable to download the model (needs internet); passes the source through until then.
export default {
  name: 'FACEMESH', category: 'fx', order: 36, desc: 'AI 468-point face mesh over its input (feed CAMERA / VIDEO · needs internet)',
  texIns: [{ id: 'in', label: 'IN' }],
  params: [
    { id: 'run', label: '▶ Enable / Disable', type: 'action' },
    toggle('video', 'SHOW SOURCE', false),
    color('col', 'CONTOUR', '#ff2a6d'),
    slider('thick', 'THICKNESS', 0.5, 6, 1.5),
  ],
  init() { return { on: false, ready: false, cv: makeCanvasTex(640, 360) }; },
  async onAction(node) {
    const st = node.state;
    if (st.on) { stopCV(st); return; }
    st.on = true;
    try {
      const vision = await loadVision();
      st.FaceLandmarker = vision.FaceLandmarker;
      st.model = await vision.FaceLandmarker.createFromOptions(await getFileset(), {
        baseOptions: { modelAssetPath: MODELS.face }, runningMode: 'VIDEO', numFaces: 2,
      });
      st.draw = new vision.DrawingUtils(st.cv.ctx);
      st.ready = true;
    } catch (e) { alert('FACEMESH failed: ' + e.message); stopCV(st); }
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
    return blit(node, engine, st);
  },
  dispose(node) { stopCV(node.state); disposeCV(node.state); },
};
