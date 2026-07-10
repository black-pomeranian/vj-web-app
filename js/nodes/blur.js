import { slider } from '../node-kit.js';

export default {
  name: 'BLUR', category: 'fx', order: 6, desc: 'Blur', texIns: [{ id: 'in', label: 'IN' }],
  params: [slider('amt', 'AMOUNT', 0, 1, 0.5, true)],
  frag: /* glsl */`
uniform float u_amt;
void main(){
  vec2 rad = (1.0 + u_amt * u_amt * 30.0) / res;
  vec3 acc = texture2D(tex0, vUv).rgb;
  for(int i = 0; i < 6; i++){
    float an = 1.0471976 * float(i);
    vec2 o = vec2(cos(an), sin(an));
    acc += texture2D(tex0, vUv + o * rad).rgb;
    acc += texture2D(tex0, vUv - o * rad * 0.5).rgb;
  }
  gl_FragColor = vec4(acc / 13.0, 1.0);
}`,
};
