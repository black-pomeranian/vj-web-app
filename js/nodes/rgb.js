import { slider } from '../node-kit.js';

export default {
  name: 'RGB SHIFT', category: 'fx', order: 4, desc: 'RGB shift (drive ANGLE with an LFO to spin)', texIns: [{ id: 'in', label: 'IN' }],
  params: [
    slider('amt', 'AMOUNT', 0, 1, 0.3, true),
    slider('ang', 'ANGLE', 0, 1, 0, true),
  ],
  frag: /* glsl */`
uniform float u_amt, u_ang;
void main(){
  vec2 off = u_amt * 0.05 * vec2(cos(u_ang * 6.2831853), sin(u_ang * 6.2831853));
  vec3 col;
  col.r = texture2D(tex0, vUv + off).r;
  col.g = texture2D(tex0, vUv).g;
  col.b = texture2D(tex0, vUv - off).b;
  gl_FragColor = vec4(col, 1.0);
}`,
};
