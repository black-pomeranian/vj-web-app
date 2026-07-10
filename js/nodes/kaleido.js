import { slider } from '../node-kit.js';

export default {
  name: 'KALEIDO', category: 'fx', order: 1, desc: 'Kaleidoscope', texIns: [{ id: 'in', label: 'IN' }],
  params: [
    slider('seg', 'SEG', 2, 12, 6, true, 1),
    slider('rot', 'ROT', -3.1416, 3.1416, 0, true),
  ],
  frag: /* glsl */`
uniform float u_seg, u_rot;
void main(){
  float aspect = res.x / res.y;
  vec2 p = (vUv - 0.5) * vec2(aspect, 1.0);
  float a = atan(p.y, p.x) + u_rot;
  float r = length(p);
  float seg = 6.2831853 / max(floor(u_seg + 0.5), 1.0);
  a = abs(mod(a, seg) - seg * 0.5);
  p = r * vec2(cos(a), sin(a));
  p.x /= aspect;
  gl_FragColor = texture2D(tex0, p + 0.5);
}`,
};
