import { slider } from '../node-kit.js';

export default {
  name: 'VIGNETTE', category: 'fx', order: 14, desc: 'Vignette', texIns: [{ id: 'in', label: 'IN' }],
  params: [slider('amt', 'AMOUNT', 0, 1, 0.6, true)],
  frag: /* glsl */`
uniform float u_amt;
void main(){
  vec3 col = texture2D(tex0, vUv).rgb;
  vec2 q = (vUv - 0.5) * vec2(res.x / res.y, 1.0);
  col *= smoothstep(1.6, mix(1.4, 0.3, u_amt), length(q));
  gl_FragColor = vec4(col, 1.0);
}`,
};
