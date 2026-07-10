import { slider, toggle } from '../node-kit.js';

export default {
  name: 'TILE', category: 'fx', order: 3, desc: 'Tile / repeat', texIns: [{ id: 'in', label: 'IN' }],
  params: [
    slider('rep', 'REPEAT', 1, 8, 2, true, 1),
    toggle('mir', 'MIRROR', true),
  ],
  frag: /* glsl */`
uniform float u_rep, u_mir;
void main(){
  vec2 uv = vUv * floor(u_rep + 0.5);
  if(u_mir > 0.5) uv = abs(mod(uv, 2.0) - 1.0);
  else uv = fract(uv);
  gl_FragColor = texture2D(tex0, uv);
}`,
};
