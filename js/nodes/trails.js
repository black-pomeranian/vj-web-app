import { slider } from '../node-kit.js';

export default {
  name: 'TRAILS', category: 'fx', order: 16, desc: 'Feedback trails (zoom/rotate for an infinite tunnel)', texIns: [{ id: 'in', label: 'IN' }],
  params: [
    slider('amt', 'AMOUNT', 0, 0.99, 0.9, true),
    slider('fzoom', 'FB ZOOM', 0.9, 1.1, 0.99, true),
    slider('frot', 'FB ROT', -0.1, 0.1, 0, true),
  ],
  extraUniforms: { tPrev: null },
  init() { return { flip: false }; },
  frag: /* glsl */`
uniform sampler2D tPrev;
uniform float u_amt, u_fzoom, u_frot;
void main(){
  vec2 uv = vUv - 0.5;
  float c = cos(u_frot), s = sin(u_frot);
  uv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c) * u_fzoom;
  vec3 pv = texture2D(tPrev, uv + 0.5).rgb;
  vec3 src = texture2D(tex0, vUv).rgb;
  gl_FragColor = vec4(max(src, pv * u_amt), 1.0);
}`,
  render(node, engine, ins) {
    const st = node.state;
    const rtA = engine.ensureRT(node, 'a');
    const rtB = engine.ensureRT(node, 'b');
    st.flip = !st.flip;
    const dst = st.flip ? rtA : rtB;
    const prev = st.flip ? rtB : rtA;
    const mat = engine.prepareMat(node);
    engine.applyUniforms(node, mat, ins);
    mat.uniforms.tPrev.value = prev.texture;
    engine.renderQuad(mat, dst);
    return dst.texture;
  },
};
