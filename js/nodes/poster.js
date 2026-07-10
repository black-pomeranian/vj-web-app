import { slider } from '../node-kit.js';

export default {
  name: 'POSTERIZE', category: 'fx', order: 8, desc: 'Posterize', texIns: [{ id: 'in', label: 'IN' }],
  params: [slider('amt', 'AMOUNT', 0, 1, 0.5, true)],
  frag: /* glsl */`
uniform float u_amt;
void main(){
  vec3 col = texture2D(tex0, vUv).rgb;
  float lv = mix(12.0, 2.0, u_amt);
  gl_FragColor = vec4(floor(col * lv + 0.5) / lv, 1.0);
}`,
};
