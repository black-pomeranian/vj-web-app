import { toggle, color, slider } from '../node-kit.js';
import { loadVision, getFileset, makeCanvasTex, nextTs, blit, stopCV, disposeCV, texToCanvas, MODELS } from './_cv.js';

// AI object detection: MediaPipe ObjectDetector (EfficientDet-Lite) draws labelled
// bounding boxes around everything it recognises in its image input. Feed it a
// CAMERA or VIDEO node. Enable to download the model (needs internet).
export default {
  name: 'DETECT', category: 'fx', order: 37, desc: 'AI object detection boxes over its input (feed CAMERA / VIDEO · needs internet)',
  texIns: [{ id: 'in', label: 'IN' }],
  params: [
    { id: 'run', label: '▶ Enable / Disable', type: 'action' },
    toggle('video', 'SHOW SOURCE', true),
    toggle('labels', 'LABELS', true),
    color('col', 'COLOR', '#39ff14'),
    slider('conf', 'CONFIDENCE', 0.1, 0.9, 0.4),
  ],
  init() { return { on: false, ready: false, cv: makeCanvasTex(640, 360) }; },
  async onAction(node) {
    const st = node.state;
    if (st.on) { stopCV(st); return; }
    st.on = true;
    try {
      const vision = await loadVision();
      st.model = await vision.ObjectDetector.createFromOptions(await getFileset(), {
        baseOptions: { modelAssetPath: MODELS.object }, runningMode: 'VIDEO', scoreThreshold: 0.3, maxResults: 12,
      });
      st.ready = true;
    } catch (e) { alert('DETECT failed: ' + e.message); stopCV(st); }
  },
  render(node, engine, ins) {
    const st = node.state;
    const src = ins && ins[0];
    if (!st.ready || !src) return src || engine.blackTex;
    const frame = texToCanvas(engine, src, st);
    let res = null; try { res = st.model.detectForVideo(frame, nextTs(st)); } catch { /* skip frame */ }
    const { canvas, ctx } = st.cv;
    const W = frame.width, H = frame.height;
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    ctx.clearRect(0, 0, W, H);
    if (node.params.video) ctx.drawImage(frame, 0, 0, W, H);
    // detection coords are already in the fed-frame pixel space, so they map 1:1
    if (res && res.detections) {
      const col = node.params.col, conf = +node.params.conf;
      ctx.lineWidth = 3; ctx.strokeStyle = col; ctx.font = '600 18px "Segoe UI", sans-serif';
      for (const d of res.detections) {
        const c = d.categories[0]; if (!c || c.score < conf) continue;
        const bb = d.boundingBox;
        ctx.strokeRect(bb.originX, bb.originY, bb.width, bb.height);
        if (node.params.labels) {
          const label = `${c.categoryName} ${(c.score * 100) | 0}%`;
          const tw = ctx.measureText(label).width + 10;
          ctx.fillStyle = col; ctx.fillRect(bb.originX, bb.originY - 22, tw, 22);
          ctx.fillStyle = '#001100'; ctx.fillText(label, bb.originX + 5, bb.originY - 6);
        }
      }
    }
    return blit(node, engine, st);
  },
  dispose(node) { stopCV(node.state); disposeCV(node.state); },
};
