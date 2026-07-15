import { THREE, slider, toggle, color } from '../node-kit.js';

// Motion detection by frame differencing: lights up only where this frame
// differs from the last. A persistence (trail) accumulator smears the motion
// so fast moves leave comet tails. Feed it CAMERA or VIDEO. No AI/deps.
const VERT = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const COPY = /* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tSrc; void main(){ gl_FragColor = texture2D(tSrc, vUv); }`;

export default {
  name: 'MOTION', category: 'fx', order: 30, desc: 'Highlight moving areas (frame difference + trails)',
  texIns: [{ id: 'in', label: 'IN' }],
  params: [
    slider('thresh', 'SENSITIVITY', 0.005, 0.4, 0.06, true),
    slider('gain', 'GAIN', 0.5, 6, 2, true),
    slider('persist', 'TRAIL', 0, 0.98, 0.85, true),
    color('col', 'COLOR', '#00ffaa'),
    toggle('srccol', 'SOURCE COLOR', false),
  ],
  extraUniforms: { tPrev: null, tAcc: null },
  init() {
    const copyMat = new THREE.ShaderMaterial({ uniforms: { tSrc: { value: null } }, vertexShader: VERT, fragmentShader: COPY });
    return { flip: false, copyMat };
  },
  frag: /* glsl */`
uniform sampler2D tPrev, tAcc;
uniform float u_thresh, u_gain, u_persist, u_srccol;
uniform vec3 u_col;
float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
void main(){
  vec3 cur = texture2D(tex0, vUv).rgb;
  vec3 prev = texture2D(tPrev, vUv).rgb;
  float d = abs(luma(cur) - luma(prev));
  d = smoothstep(u_thresh, u_thresh + 0.06, d) * u_gain;
  float acc = luma(texture2D(tAcc, vUv).rgb) * u_persist;
  float m = clamp(max(d, acc), 0.0, 1.0);
  vec3 col = mix(u_col, cur, u_srccol) * m;
  gl_FragColor = vec4(col, 1.0);
}`,
  render(node, engine, ins) {
    const st = node.state;
    const cur = (ins && ins[0]) || engine.blackTex;
    const prev = engine.ensureRT(node, 'prev');
    const rtA = engine.ensureRT(node, 'a');
    const rtB = engine.ensureRT(node, 'b');
    st.flip = !st.flip;
    const dst = st.flip ? rtA : rtB;
    const acc = st.flip ? rtB : rtA;
    const mat = engine.prepareMat(node);
    engine.applyUniforms(node, mat, ins);
    mat.uniforms.tPrev.value = prev.texture;
    mat.uniforms.tAcc.value = acc.texture;
    engine.renderQuad(mat, dst);
    // stash this frame's input so the next frame can difference against it
    st.copyMat.uniforms.tSrc.value = cur;
    engine.renderQuad(st.copyMat, prev);
    return dst.texture;
  },
  dispose(node) { node.state?.copyMat?.dispose(); },
};
