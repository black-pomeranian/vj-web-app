import { color, slider } from '../node-kit.js';

// TouchDesigner Chroma Key: knock out pixels near KEY colour (green-screen style).
// Keyed areas are driven to black so the result layers cleanly through MIX
// OVER / ADD. THRESHOLD sets the match range, SOFT the edge feather.
export default {
  name: 'CHROMAKEY', category: 'fx', order: 22, desc: 'Key out a colour (green screen) → transparent black for MIX OVER',
  texIns: [{ id: 'in', label: 'IN' }],
  params: [
    color('key', 'KEY', '#00ff00'),
    slider('thresh', 'THRESHOLD', 0, 1, 0.35, true),
    slider('soft', 'SOFT', 0, 0.6, 0.12),
  ],
  frag: /* glsl */`
uniform vec3 u_key;
uniform float u_thresh, u_soft;
void main(){
  vec3 c = texture2D(tex0, vUv).rgb;
  float d = distance(c, u_key);
  float a = smoothstep(u_thresh, u_thresh + u_soft + 0.001, d); // 0 near key colour
  gl_FragColor = vec4(c * a, 1.0);                              // premultiplied: keyed -> black
}`,
};
