// ============================================================================
// How to add your own node
// ----------------------------------------------------------------------------
// Copy this file, save it in js/nodes/ under a new name, and reload the browser
// — your node appears in the palette. No other file needs editing.
//
//   1. Duplicate this file and rename it, e.g. js/nodes/solarize.js
//      (the filename is the node id — it must be unique).
//   2. Edit the definition below (name / category / params / frag …).
//   3. Reload the browser — it shows up in the MODULES palette.
//
// Files whose name starts with "_" are NOT auto-loaded (this template is one).
// See js/node-kit.js for the full list of fields and helpers.
//
// This is a video-effect example (solarize). It takes one video input via
// texIns and processes it in the GLSL `frag`. u_amt maps to the 'amt' param;
// cv:true means it can also be driven by an LFO or other CV.
// ============================================================================
import { slider } from '../node-kit.js';

export default {
  name: 'SOLARIZE', category: 'fx', order: 100,
  desc: 'Example: solarize (this file is a template — copy it to use)',
  texIns: [{ id: 'in', label: 'IN' }],
  params: [slider('amt', 'AMOUNT', 0, 1, 0.5, true)],
  frag: /* glsl */`
uniform float u_amt;
void main(){
  vec3 col = texture2D(tex0, vUv).rgb;
  // invert the bright areas for a metallic false-color look
  vec3 sol = abs(1.0 - 2.0 * col);
  gl_FragColor = vec4(mix(col, sol, u_amt), 1.0);
}`,
};
