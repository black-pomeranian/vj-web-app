import { select } from '../node-kit.js';

export default {
  name: 'MIRROR', category: 'fx', order: 2, desc: 'Mirror flip', texIns: [{ id: 'in', label: 'IN' }],
  params: [select('mode', 'MODE', ['L→R', 'R→L', 'T→B', 'QUAD'], 0)],
  frag: /* glsl */`
uniform float u_mode;
void main(){
  vec2 uv = vUv;
  if(u_mode < 0.5){ if(uv.x > 0.5) uv.x = 1.0 - uv.x; }
  else if(u_mode < 1.5){ if(uv.x < 0.5) uv.x = 1.0 - uv.x; }
  else if(u_mode < 2.5){ if(uv.y < 0.5) uv.y = 1.0 - uv.y; }
  else { uv = 0.5 - abs(uv - 0.5); }
  gl_FragColor = texture2D(tex0, uv);
}`,
};
