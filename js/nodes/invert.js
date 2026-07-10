import { slider } from '../node-kit.js';

export default {
  name: 'INVERT', category: 'fx', order: 10, desc: 'Negative (drive MIX with a square LFO to flicker)', texIns: [{ id: 'in', label: 'IN' }],
  params: [slider('mix', 'MIX', 0, 1, 1, true)],
  frag: /* glsl */`
uniform float u_mix;
void main(){
  vec3 col = texture2D(tex0, vUv).rgb;
  gl_FragColor = vec4(mix(col, 1.0 - col, u_mix), 1.0);
}`,
};
