import { slider } from '../node-kit.js';

export default {
  name: 'XFORM', category: 'fx', order: 0, desc: 'Zoom / rotate / move', texIns: [{ id: 'in', label: 'IN' }],
  params: [
    slider('zoom', 'ZOOM', 0.2, 3, 1, true),
    slider('rot', 'ROT', -3.1416, 3.1416, 0, true),
    slider('x', 'POS X', -1, 1, 0, true),
    slider('y', 'POS Y', -1, 1, 0, true),
  ],
  frag: /* glsl */`
uniform float u_zoom, u_rot, u_x, u_y;
void main(){
  float aspect = res.x / res.y;
  vec2 uv = vUv - 0.5;
  uv.x *= aspect;
  float c = cos(-u_rot), s = sin(-u_rot);
  uv = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c);
  uv /= max(u_zoom, 0.02);
  uv.x /= aspect;
  gl_FragColor = texture2D(tex0, uv + 0.5 - vec2(u_x, u_y));
}`,
};
