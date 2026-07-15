import { slider, toggle, color } from '../node-kit.js';

// Blob isolate: threshold the bright regions of an image into glowing "blobs"
// with a soft halo and a traced outline — the blob-tracking look without any
// real tracking. Pair with TRACK to actually follow the biggest blob. No deps.
export default {
  name: 'BLOB', category: 'fx', order: 31, desc: 'Threshold bright regions into glowing blobs + outline',
  texIns: [{ id: 'in', label: 'IN' }],
  params: [
    slider('thresh', 'THRESHOLD', 0, 1, 0.55, true),
    slider('soft', 'SOFTNESS', 0.001, 0.4, 0.08),
    slider('glow', 'GLOW', 0, 3, 1.2, true),
    slider('outline', 'OUTLINE', 0, 3, 1, true),
    slider('bg', 'KEEP SOURCE', 0, 1, 0),
    color('col', 'COLOR', '#22ddff'),
  ],
  frag: /* glsl */`
uniform float u_thresh, u_soft, u_glow, u_outline, u_bg;
uniform vec3 u_col;
float luma(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
float mask(vec2 uv){ return smoothstep(u_thresh - u_soft, u_thresh + u_soft, luma(texture2D(tex0, uv).rgb)); }
void main(){
  vec2 px = 1.0 / res;
  float m = mask(vUv);
  // cheap glow: average the mask over a small neighbourhood
  float g = 0.0;
  for(int i = -2; i <= 2; i++)
    for(int j = -2; j <= 2; j++)
      g += mask(vUv + vec2(float(i), float(j)) * px * 3.0);
  g /= 25.0;
  // outline: gradient magnitude of the mask
  float e = abs(mask(vUv + vec2(px.x, 0.0)) - mask(vUv - vec2(px.x, 0.0)))
          + abs(mask(vUv + vec2(0.0, px.y)) - mask(vUv - vec2(0.0, px.y)));
  vec3 src = texture2D(tex0, vUv).rgb * u_bg;
  vec3 col = src + u_col * (m + g * u_glow + e * u_outline * 4.0);
  gl_FragColor = vec4(min(col, vec3(1.5)), 1.0);
}`,
};
