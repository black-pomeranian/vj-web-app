import { color, slider } from '../node-kit.js';

export default {
  name: 'COLOR', category: 'source', order: 5, desc: 'Solid color (drive BRIGHT with an LFO for a strobe light)',
  params: [
    color('col', 'COLOR', '#e0342b'),
    slider('bright', 'BRIGHT', 0, 1, 1, true),
  ],
  frag: /* glsl */`
uniform vec3 u_col; uniform float u_bright;
void main(){ gl_FragColor = vec4(u_col * u_bright, 1.0); }`,
};
