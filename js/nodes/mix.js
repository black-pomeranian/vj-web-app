import { select, slider } from '../node-kit.js';

export default {
  name: 'MIX', category: 'mix', order: 0, desc: 'A/B blend (OVER layers B onto A; drive FADE with an LFO)',
  texIns: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
  params: [
    select('mode', 'MODE', ['MIX', 'ADD', 'MULT', 'SCREEN', 'DIFF', 'OVER'], 0),
    slider('fade', 'FADE', 0, 1, 0.5, true),
  ],
  frag: /* glsl */`
uniform float u_mode, u_fade;
void main(){
  vec3 a = texture2D(tex0, vUv).rgb;
  vec3 b = texture2D(tex1, vUv).rgb;
  float x = u_fade;
  vec3 col;
  if(u_mode < 0.5) col = mix(a, b, x);
  else if(u_mode < 1.5) col = a + b * x;
  else if(u_mode < 2.5) col = a * mix(vec3(1.0), b, x);
  else if(u_mode < 3.5) col = 1.0 - (1.0 - a) * (1.0 - b * x);
  else if(u_mode < 4.5) col = abs(a - b * x);
  else { float k = clamp(max(max(b.r, b.g), b.b) * x, 0.0, 1.0); col = mix(a, b, k); } // OVER: B's brightness = coverage
  gl_FragColor = vec4(col, 1.0);
}`,
};
