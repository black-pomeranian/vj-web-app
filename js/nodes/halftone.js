// nodefile: halftone.js
import { slider, select, toggle, color } from '../node-kit.js';

export default {
  name: 'HALFTONE', category: 'fx', desc: 'Halftone (dot-screen) the image',
  texIns: [{ id: 'in', label: 'IN' }],
  params: [
    slider('size', 'DOT SIZE', 2, 40, 10, true),
    slider('angle', 'ANGLE', 0, 180, 15, true),
    slider('gamma', 'CONTRAST', 0.2, 3.0, 1.0, true),
    toggle('color', 'COLOR MODE', false),
    color('ink', 'INK COLOR', '#000000'),
    color('paper', 'PAPER COLOR', '#ffffff'),
  ],
  frag: `
uniform float u_size, u_angle, u_gamma, u_color;
uniform vec3 u_ink, u_paper;

float dotShape(vec2 uv, float freq, float ang, float lum){
  float a = ang * 3.14159265 / 180.0;
  mat2 rot = mat2(cos(a), -sin(a), sin(a), cos(a));
  vec2 p = rot * (uv * res);
  vec2 cell = fract(p / freq) - 0.5;
  float dist = length(cell);
  float radius = sqrt(clamp(1.0 - lum, 0.0, 1.0)) * 0.5;
  return smoothstep(radius, radius - 0.1, dist);
}

void main(){
  vec3 src = texture2D(tex0, vUv).rgb;

  if (u_color > 0.5) {
    // CMY-ish halftone with per-channel angle offsets
    float r = dotShape(vUv, u_size, u_angle + 15.0, pow(src.r, 1.0/u_gamma));
    float g = dotShape(vUv, u_size, u_angle + 45.0, pow(src.g, 1.0/u_gamma));
    float b = dotShape(vUv, u_size, u_angle + 75.0, pow(src.b, 1.0/u_gamma));
    vec3 col = vec3(r, g, b);
    gl_FragColor = vec4(col, 1.0);
  } else {
    float lum = dot(src, vec3(0.299, 0.587, 0.114));
    lum = pow(clamp(lum, 0.0, 1.0), 1.0/u_gamma);
    float d = dotShape(vUv, u_size, u_angle, lum);
    vec3 col = mix(u_paper, u_ink, d);
    gl_FragColor = vec4(col, 1.0);
  }
}`,
};