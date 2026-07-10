import { THREE, select, slider, color, bgParams, TEXT_FONTS } from '../node-kit.js';

export default {
  name: 'TEXT', category: 'source', order: 6, desc: 'Text over a backdrop (BG ALPHA 0 = transparent for MIX ADD)',
  params: [
    { id: 'text', label: 'TEXT', type: 'text', def: 'Spanditur' },
    select('font', 'FONT', TEXT_FONTS.map((f) => f.name), 0),
    slider('size', 'SIZE', 0.04, 0.4, 0.14),
    slider('ypos', 'POS Y', 0, 1, 0.5),
    color('col', 'COLOR', '#f2e8d5'),
    ...bgParams('#000000', 1),
  ],
  init() {
    const c = document.createElement('canvas');
    c.width = 1280; c.height = 720;
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    return { canvas: c, cx: c.getContext('2d'), tex, dirty: true };
  },
  render(node) {
    const st = node.state;
    if (st.dirty) {
      const { canvas: c, cx } = st;
      // backdrop premultiplied over black: BG at BG ALPHA opacity (0 = black)
      cx.fillStyle = '#000';
      cx.fillRect(0, 0, c.width, c.height);
      cx.globalAlpha = Math.max(0, Math.min(1, +node.params.bga));
      cx.fillStyle = node.params.bg;
      cx.fillRect(0, 0, c.width, c.height);
      cx.globalAlpha = 1;
      const text = String(node.params.text || '');
      if (text.trim()) {
        const size = node.params.size * c.height;
        const font = TEXT_FONTS[+node.params.font | 0] || TEXT_FONTS[0];
        cx.font = `bold ${size}px ${font.stack}`;
        cx.textAlign = 'center'; cx.textBaseline = 'middle';
        cx.fillStyle = node.params.col;
        cx.shadowColor = node.params.col;
        cx.shadowBlur = size * 0.25;
        const lines = text.split('\n');
        const lineH = size * 1.2;
        const y0 = node.params.ypos * c.height - ((lines.length - 1) * lineH) / 2;
        lines.forEach((l, i) => cx.fillText(l, c.width / 2, y0 + i * lineH));
      }
      st.tex.needsUpdate = true;
      st.dirty = false;
    }
    return st.tex;
  },
  dispose(node) { node.state?.tex?.dispose(); },
};
