import { THREE, slider, toggle } from '../node-kit.js';

// Optical-flow visualiser: a per-pixel Lucas-Kanade estimate of motion between
// this frame and the last, drawn as classic direction-coded colour (hue = flow
// angle, brightness = speed) or monochrome speed. Feed CAMERA / VIDEO. No deps.
const VERT = /* glsl */`varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
const COPY = /* glsl */`precision highp float; varying vec2 vUv; uniform sampler2D tSrc; void main(){ gl_FragColor = texture2D(tSrc, vUv); }`;

export default {
  name: 'FLOW', category: 'fx', order: 32, desc: 'Optical-flow field (direction-coloured motion vectors)',
  texIns: [{ id: 'in', label: 'IN' }],
  params: [
    slider('gain', 'GAIN', 1, 60, 20, true),
    slider('thresh', 'THRESHOLD', 0.002, 0.2, 0.02, true),
    toggle('mono', 'MONO SPEED', false),
  ],
  extraUniforms: { tPrev: null },
  init() {
    const copyMat = new THREE.ShaderMaterial({ uniforms: { tSrc: { value: null } }, vertexShader: VERT, fragmentShader: COPY });
    return { copyMat };
  },
  frag: /* glsl */`
uniform sampler2D tPrev;
uniform float u_gain, u_thresh, u_mono;
float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
vec3 hsv2rgb(vec3 c){
  vec3 p = abs(fract(c.xxx + vec3(0.0, 2.0/3.0, 1.0/3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}
void main(){
  vec2 px = 1.0 / res;
  float c = luma(texture2D(tex0, vUv).rgb);
  float p = luma(texture2D(tPrev, vUv).rgb);
  float It = c - p;
  float Ix = luma(texture2D(tex0, vUv + vec2(px.x, 0.0)).rgb) - luma(texture2D(tex0, vUv - vec2(px.x, 0.0)).rgb);
  float Iy = luma(texture2D(tex0, vUv + vec2(0.0, px.y)).rgb) - luma(texture2D(tex0, vUv - vec2(0.0, px.y)).rgb);
  float denom = Ix * Ix + Iy * Iy + 1e-3;
  vec2 flow = -It * vec2(Ix, Iy) / denom * u_gain;
  float mag = clamp(length(flow), 0.0, 1.0) * step(u_thresh, abs(It));
  float ang = atan(flow.y, flow.x) / 6.2831853 + 0.5;
  vec3 col = mix(hsv2rgb(vec3(ang, 1.0, mag)), vec3(mag), u_mono);
  gl_FragColor = vec4(col, 1.0);
}`,
  render(node, engine, ins) {
    const st = node.state;
    const cur = (ins && ins[0]) || engine.blackTex;
    const prev = engine.ensureRT(node, 'prev');
    const out = engine.ensureRT(node, 'out');
    const mat = engine.prepareMat(node);
    engine.applyUniforms(node, mat, ins);
    mat.uniforms.tPrev.value = prev.texture;
    engine.renderQuad(mat, out);
    st.copyMat.uniforms.tSrc.value = cur;
    engine.renderQuad(st.copyMat, prev);
    return out.texture;
  },
  dispose(node) { node.state?.copyMat?.dispose(); },
};
