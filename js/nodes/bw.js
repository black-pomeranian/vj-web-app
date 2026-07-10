import { slider } from '../node-kit.js';

export default {
  name: 'B&W', category: 'fx', order: 11, desc: 'Monochrome', texIns: [{ id: 'in', label: 'IN' }],
  params: [slider('mix', 'MIX', 0, 1, 1, true)],
  frag: /* glsl */`
uniform float u_mix;
void main(){
  vec3 col = texture2D(tex0, vUv).rgb;
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  gl_FragColor = vec4(mix(col, vec3(l), u_mix), 1.0);
}`,
};
