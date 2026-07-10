import { slider } from '../node-kit.js';

export default {
  name: 'COLOR ADJ', category: 'fx', order: 12, desc: 'Hue / saturation / brightness / contrast', texIns: [{ id: 'in', label: 'IN' }],
  params: [
    slider('hue', 'HUE', 0, 1, 0, true),
    slider('sat', 'SAT', 0, 2, 1, true),
    slider('bright', 'BRIGHT', 0, 2, 1, true),
    slider('cont', 'CONTRAST', 0, 2, 1),
  ],
  frag: /* glsl */`
uniform float u_hue, u_sat, u_bright, u_cont;
void main(){
  vec3 col = texture2D(tex0, vUv).rgb;
  float a = u_hue * 6.2831853;
  vec3 k = vec3(0.57735);
  col = col * cos(a) + cross(k, col) * sin(a) + k * dot(k, col) * (1.0 - cos(a));
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, u_sat);
  col = (col - 0.5) * u_cont + 0.5;
  col = clamp(col * u_bright, 0.0, 1.5);
  gl_FragColor = vec4(col, 1.0);
}`,
};
