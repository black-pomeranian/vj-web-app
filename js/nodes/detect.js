import { toggle, color, slider } from '../node-kit.js';
import { loadVision, getFileset, acquireCamera, makeCanvasTex, nextTs, blit, stopCV, MODELS } from './_cv.js';

// AI object detection: MediaPipe ObjectDetector (EfficientDet-Lite) draws labelled
// bounding boxes around everything it recognises in the webcam feed. Start to
// grant camera + download the model (needs internet).
export default {
  name: 'DETECT', category: 'source', order: 33, desc: 'AI object detection boxes (MediaPipe · needs internet + webcam)',
  params: [
    { id: 'run', label: '▶ Start / Stop', type: 'action' },
    toggle('video', 'SHOW VIDEO', true),
    toggle('mirror', 'MIRROR', true),
    toggle('labels', 'LABELS', true),
    color('col', 'COLOR', '#39ff14'),
    slider('conf', 'CONFIDENCE', 0.1, 0.9, 0.4),
  ],
  init() { return { on: false, ready: false, cv: makeCanvasTex(1280, 720) }; },
  async onAction(node) {
    const st = node.state;
    if (st.on) { stopCV(st); return; }
    st.on = true;
    try {
      st.video = await acquireCamera(); st.camAcquired = true;
      const vision = await loadVision();
      st.model = await vision.ObjectDetector.createFromOptions(await getFileset(), {
        baseOptions: { modelAssetPath: MODELS.object }, runningMode: 'VIDEO', scoreThreshold: 0.3, maxResults: 12,
      });
      st.ready = true;
    } catch (e) { alert('DETECT failed: ' + e.message); stopCV(st); }
  },
  render(node, engine) {
    const st = node.state;
    if (!st.ready || !st.video || st.video.readyState < 2) return engine.blackTex;
    const { canvas, ctx } = st.cv;
    const W = canvas.width, H = canvas.height, mirror = node.params.mirror;
    let res = null; try { res = st.model.detectForVideo(st.video, nextTs(st)); } catch { /* skip frame */ }
    ctx.clearRect(0, 0, W, H);
    if (node.params.video) {
      ctx.save();
      if (mirror) { ctx.translate(W, 0); ctx.scale(-1, 1); }
      ctx.drawImage(st.video, 0, 0, W, H);
      ctx.restore();
    }
    // boxes + labels are drawn UN-mirrored (coords flipped by hand) so text stays readable
    if (res && res.detections) {
      const col = node.params.col, conf = +node.params.conf;
      ctx.lineWidth = 3; ctx.strokeStyle = col; ctx.font = '600 22px "Segoe UI", sans-serif';
      const vw = st.video.videoWidth || W, vh = st.video.videoHeight || H;
      for (const d of res.detections) {
        const c = d.categories[0]; if (!c || c.score < conf) continue;
        const bb = d.boundingBox;
        const sx = W / vw, sy = H / vh;
        let x = bb.originX * sx; const y = bb.originY * sy, w = bb.width * sx, h = bb.height * sy;
        if (mirror) x = W - (x + w);
        ctx.strokeRect(x, y, w, h);
        if (node.params.labels) {
          const label = `${c.categoryName} ${(c.score * 100) | 0}%`;
          const tw = ctx.measureText(label).width + 10;
          ctx.fillStyle = col; ctx.fillRect(x, y - 26, tw, 26);
          ctx.fillStyle = '#001100'; ctx.fillText(label, x + 5, y - 6);
        }
      }
    }
    return blit(node, engine, st);
  },
  dispose(node) { stopCV(node.state); },
};
