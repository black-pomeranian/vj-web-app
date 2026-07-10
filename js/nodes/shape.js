import { select, color, slider } from '../node-kit.js';

// TouchDesigner Circle / Rectangle TOP: a geometric shape source. Great as a
// mask (feed the MASK / DISPLACE B input) or a spotlight. Aspect-corrected so a
// circle stays round. Animate SIZE with audio for a pulsing dot.
export default {
  name: 'SHAPE', category: 'source', order: 9, desc: 'Circle / square / ring generator (mask-friendly)',
  params: [
    select('type', 'TYPE', ['Circle', 'Square', 'Ring'], 0),
    slider('size', 'SIZE', 0, 1.5, 0.6, true),
    slider('soft', 'SOFT', 0, 0.5, 0.02),
    color('col', 'COLOR', '#ffffff'),
    color('bg', 'BG', '#000000'),
  ],
  frag: /* glsl */`
uniform float u_type, u_size, u_soft;
uniform vec3 u_col, u_bg;
void main(){
  vec2 p = vUv - 0.5;
  p.x *= res.x / res.y;              // keep shapes un-stretched
  float r = u_size * 0.5;
  float m;
  if(u_type < 0.5){                  // circle
    m = smoothstep(r + u_soft, r - u_soft, length(p));
  } else if(u_type < 1.5){           // square
    vec2 q = abs(p);
    m = smoothstep(r + u_soft, r - u_soft, max(q.x, q.y));
  } else {                           // ring (SOFT = thickness)
    m = smoothstep(u_soft + 0.005, 0.0, abs(length(p) - r));
  }
  gl_FragColor = vec4(mix(u_bg, u_col, clamp(m, 0.0, 1.0)), 1.0);
}`,
};
