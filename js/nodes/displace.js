import { slider } from '../node-kit.js';

export default {
  name: 'DISPLACE', category: 'mix', order: 1, desc: 'Warp A by B (use NOISE for B)',
  texIns: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
  params: [slider('amt', 'AMOUNT', 0, 0.6, 0.15, true)],
  frag: /* glsl */`
uniform float u_amt;
void main(){
  vec2 d = (texture2D(tex1, vUv).rg - 0.5) * u_amt;
  gl_FragColor = texture2D(tex0, vUv + d);
}`,
};
