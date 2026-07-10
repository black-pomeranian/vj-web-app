import { slider, toggle } from '../node-kit.js';

export default {
  name: 'MASK', category: 'mix', order: 2, desc: 'Cut out A by B luminance',
  texIns: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
  params: [
    slider('th', 'THRESH', 0, 1, 0.5, true),
    slider('soft', 'SOFT', 0, 0.5, 0.1),
    toggle('inv', 'INVERT', false),
  ],
  frag: /* glsl */`
uniform float u_th, u_soft, u_inv;
void main(){
  float l = dot(texture2D(tex1, vUv).rgb, vec3(0.333));
  float m = smoothstep(u_th - u_soft - 0.001, u_th + u_soft, l);
  if(u_inv > 0.5) m = 1.0 - m;
  gl_FragColor = vec4(texture2D(tex0, vUv).rgb * m, 1.0);
}`,
};
