import { select, color, slider } from '../node-kit.js';

// TouchDesigner Ramp TOP: a two-colour gradient source. Animate PHASE with an
// LFO for scrolling colour washes, or feed it into DISPLACE / MASK / LUT.
export default {
  name: 'RAMP', category: 'source', order: 8, desc: 'Two-colour gradient (linear / radial), animatable',
  params: [
    select('type', 'TYPE', ['Horizontal', 'Vertical', 'Radial', 'Diagonal'], 0),
    color('c1', 'COLOR A', '#000000'),
    color('c2', 'COLOR B', '#ffffff'),
    slider('repeat', 'REPEAT', 1, 8, 1, false, 1),
    slider('phase', 'PHASE', 0, 1, 0, true),
  ],
  frag: /* glsl */`
uniform float u_type, u_repeat, u_phase;
uniform vec3 u_c1, u_c2;
void main(){
  vec2 p = vUv;
  float t;
  if(u_type < 0.5) t = p.x;
  else if(u_type < 1.5) t = p.y;
  else if(u_type < 2.5) t = length(p - 0.5) * 1.41421;
  else t = (p.x + p.y) * 0.5;
  t = fract(t * max(1.0, u_repeat) + u_phase);
  gl_FragColor = vec4(mix(u_c1, u_c2, t), 1.0);
}`,
};
