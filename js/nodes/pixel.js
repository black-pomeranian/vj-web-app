import { slider } from '../node-kit.js';

export default {
  name: 'PIXELATE', category: 'fx', order: 5, desc: 'Mosaic / pixelate', texIns: [{ id: 'in', label: 'IN' }],
  params: [slider('amt', 'AMOUNT', 0, 1, 0.4, true)],
  frag: /* glsl */`
uniform float u_amt;
void main(){
  float px = mix(240.0, 8.0, u_amt);
  vec2 g = vec2(px, px * res.y / res.x);
  vec2 uv = (floor(vUv * g) + 0.5) / g;
  gl_FragColor = texture2D(tex0, uv);
}`,
};
