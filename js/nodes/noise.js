import { slider } from '../node-kit.js';

export default {
  name: 'NOISE', category: 'source', order: 4, desc: 'FBM noise (great as a DISPLACE source)',
  params: [
    slider('scale', 'SCALE', 0.5, 12, 3, true),
    slider('speed', 'SPEED', 0, 3, 0.5),
    slider('warp', 'WARP', 0, 3, 1, true),
  ],
  extraUniforms: { u_t: 0 },
  init() { return { t: Math.random() * 50 }; },
  tick(node, ctx, pv) {
    node.state.t += ctx.dt * pv('speed');
    return { u_t: node.state.t };
  },
  frag: /* glsl */`
uniform float u_scale, u_warp, u_t;
void main(){
  vec2 p = (vUv - 0.5) * vec2(res.x / res.y, 1.0);
  float n = nfbm(p * u_scale + u_t + u_warp * nfbm(p * u_scale * 0.5 - u_t * 0.7));
  gl_FragColor = vec4(vec3(n), 1.0);
}`,
};
