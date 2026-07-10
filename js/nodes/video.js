import { THREE } from '../node-kit.js';

export default {
  name: 'VIDEO', category: 'source', order: 2, desc: 'Video file (drag & drop onto the node)',
  params: [{ id: 'fname', label: '📁 Select video', type: 'file' }],
  init() { return { video: null, tex: null, url: null }; },
  onFile(node, file, engine) {
    const st = node.state;
    if (st.video) { st.video.pause(); if (st.url) URL.revokeObjectURL(st.url); st.tex?.dispose(); }
    st.url = URL.createObjectURL(file);
    const video = document.createElement('video');
    video.src = st.url;
    video.loop = true; video.muted = true; video.playsInline = true; video.preload = 'auto';
    video.play().catch(() => {});
    st.video = video;
    st.tex = new THREE.VideoTexture(video);
    st.tex.minFilter = st.tex.magFilter = THREE.LinearFilter;
    node.params.fname = file.name.slice(0, 22);
  },
  render(node, engine) {
    const st = node.state;
    if (!st.tex) return engine.blackTex;
    return engine.renderVideoFit(node, st.video, st.tex);
  },
  dispose(node) {
    const st = node.state;
    if (!st) return;
    if (st.video) st.video.pause();
    if (st.url) URL.revokeObjectURL(st.url);
    st.tex?.dispose();
  },
};
