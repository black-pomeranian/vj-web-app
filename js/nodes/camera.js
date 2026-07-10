import { THREE } from '../node-kit.js';

export default {
  name: 'CAMERA', category: 'source', order: 3, desc: 'Webcam input',
  params: [{ id: 'run', label: '📷 Start / Stop', type: 'action' }],
  init() { return { video: null, tex: null, stream: null }; },
  async onAction(node) {
    const st = node.state;
    if (st.stream) {
      st.stream.getTracks().forEach((t) => t.stop());
      st.stream = null; st.tex?.dispose(); st.tex = null; st.video = null;
      return;
    }
    try {
      const ms = await navigator.mediaDevices.getUserMedia({ video: { width: 1280, height: 720 } });
      const video = document.createElement('video');
      video.srcObject = ms; video.muted = true; video.playsInline = true;
      video.play().catch(() => {});
      st.stream = ms; st.video = video;
      st.tex = new THREE.VideoTexture(video);
      st.tex.minFilter = st.tex.magFilter = THREE.LinearFilter;
    } catch (err) { alert('Could not start camera: ' + err.message); }
  },
  render(node, engine) {
    const st = node.state;
    if (!st.tex) return engine.blackTex;
    return engine.renderVideoFit(node, st.video, st.tex);
  },
  dispose(node) {
    const st = node.state;
    if (!st) return;
    if (st.stream) st.stream.getTracks().forEach((t) => t.stop());
    st.tex?.dispose();
  },
};
