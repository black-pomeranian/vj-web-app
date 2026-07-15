import { THREE, slider, select, color } from '../node-kit.js';

// Background subtraction: snapshot an empty background plate (the "Capture BG"
// action), then everything that differs from it becomes the foreground — a
// person silhouette / matte you can composite. Feed a fixed CAMERA. No deps.
const VERT = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const COPY = /* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tSrc; void main(){ gl_FragColor = texture2D(tSrc, vUv); }`;

export default {
  name: 'SILHOUETTE', category: 'fx', order: 33, desc: 'Background subtraction → foreground matte (capture the empty BG first)',
  texIns: [{ id: 'in', label: 'IN' }],
  params: [
    { id: 'grab', label: '📸 Capture BG', type: 'action' },
    slider('thresh', 'THRESHOLD', 0.02, 0.8, 0.22, true),
    slider('soft', 'SOFTNESS', 0.001, 0.4, 0.06),
    select('mode', 'MODE', ['SILHOUETTE', 'CUTOUT', 'REPLACE BG'], 0),
    color('col', 'BG COLOR', '#000000'),
  ],
  extraUniforms: { tBg: null },
  init() {
    const copyMat = new THREE.ShaderMaterial({ uniforms: { tSrc: { value: null } }, vertexShader: VERT, fragmentShader: COPY });
    return { copyMat, captured: false, capture: false };
  },
  onAction(node) { node.state.capture = true; },
  frag: /* glsl */`
uniform sampler2D tBg;
uniform float u_thresh, u_soft, u_mode;
uniform vec3 u_col;
void main(){
  vec3 cur = texture2D(tex0, vUv).rgb;
  vec3 bg = texture2D(tBg, vUv).rgb;
  float d = length(cur - bg);
  float m = smoothstep(u_thresh - u_soft, u_thresh + u_soft, d);
  vec3 col;
  if(u_mode < 0.5) col = vec3(m);            // white matte on black
  else if(u_mode < 1.5) col = cur * m;       // cut the foreground out on black
  else col = mix(u_col, cur, m);             // replace the background with a colour
  gl_FragColor = vec4(col, 1.0);
}`,
  render(node, engine, ins) {
    const st = node.state;
    const cur = (ins && ins[0]) || engine.blackTex;
    const bg = engine.ensureRT(node, 'bg');
    if (!st.captured || st.capture) {
      st.copyMat.uniforms.tSrc.value = cur;
      engine.renderQuad(st.copyMat, bg);
      st.captured = true; st.capture = false;
    }
    const mat = engine.prepareMat(node);
    engine.applyUniforms(node, mat, ins);
    mat.uniforms.tBg.value = bg.texture;
    const out = engine.ensureRT(node, 'out');
    engine.renderQuad(mat, out);
    return out.texture;
  },
  dispose(node) { node.state?.copyMat?.dispose(); },
};
