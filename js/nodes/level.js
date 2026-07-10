import { slider } from '../node-kit.js';

// TouchDesigner Level TOP: brightness / contrast / gamma / opacity / invert.
// Fills the tonal gap between HSV (hue/sat/val) and B&W. OPACITY fades to black,
// so it doubles as a layer fader for MIX ADD / OVER.
export default {
  name: 'LEVEL', category: 'fx', order: 12, desc: 'Brightness / contrast / gamma / opacity / invert',
  texIns: [{ id: 'in', label: 'IN' }],
  params: [
    slider('bright', 'BRIGHT', -0.5, 0.5, 0, true),
    slider('contrast', 'CONTRAST', 0, 3, 1, true),
    slider('gamma', 'GAMMA', 0.2, 3, 1, true),
    slider('opacity', 'OPACITY', 0, 1, 1, true),
    slider('invert', 'INVERT', 0, 1, 0, true),
  ],
  frag: /* glsl */`
uniform float u_bright, u_contrast, u_gamma, u_opacity, u_invert;
void main(){
  vec3 c = texture2D(tex0, vUv).rgb;
  c = (c - 0.5) * u_contrast + 0.5 + u_bright;   // contrast around mid grey + brightness
  c = clamp(c, 0.0, 1.0);
  c = pow(c, vec3(1.0 / max(0.01, u_gamma)));     // gamma
  c = mix(c, 1.0 - c, u_invert);                  // invert (crossfadeable)
  c *= u_opacity;                                  // fade to black
  gl_FragColor = vec4(c, 1.0);
}`,
};
