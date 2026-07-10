import { THREE, color, slider } from '../node-kit.js';

export default {
  name: 'LUT', category: 'fx', order: 13, desc: 'Gradient map (luminance to 3 colors)', texIns: [{ id: 'in', label: 'IN' }],
  params: [
    color('c0', 'DARK', '#2b0a3d'),
    color('c1', 'MID', '#e0342b'),
    color('c2', 'LIGHT', '#f5c53c'),
    slider('mix', 'MIX', 0, 1, 1, true),
  ],
  extraUniforms: { tLut: null },
  init() {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 1;
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    return { canvas: c, cx: c.getContext('2d'), tex, dirty: true };
  },
  extraTex(node) {
    const st = node.state;
    if (st.dirty) {
      const g = st.cx.createLinearGradient(0, 0, 256, 0);
      g.addColorStop(0, node.params.c0);
      g.addColorStop(0.5, node.params.c1);
      g.addColorStop(1, node.params.c2);
      st.cx.fillStyle = g;
      st.cx.fillRect(0, 0, 256, 1);
      st.tex.needsUpdate = true;
      st.dirty = false;
    }
    return { tLut: st.tex };
  },
  frag: /* glsl */`
uniform sampler2D tLut;
uniform float u_mix;
void main(){
  vec3 col = texture2D(tex0, vUv).rgb;
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  vec3 g = texture2D(tLut, vec2(clamp(l, 0.005, 0.995), 0.5)).rgb;
  gl_FragColor = vec4(mix(col, g, u_mix), 1.0);
}`,
  dispose(node) { node.state?.tex?.dispose(); },
};
