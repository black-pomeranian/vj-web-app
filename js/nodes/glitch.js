import { slider } from '../node-kit.js';

export default {
  name: 'GLITCH', category: 'fx', order: 7, desc: 'Glitch', texIns: [{ id: 'in', label: 'IN' }],
  params: [
    slider('amt', 'AMOUNT', 0, 1, 0.5, true),
    slider('speed', 'SPEED', 0, 3, 1),
  ],
  extraUniforms: { u_t: 0 },
  init() { return { t: 0 }; },
  tick(node, ctx, pv) {
    node.state.t += ctx.dt * pv('speed');
    return { u_t: node.state.t };
  },
  frag: /* glsl */`
uniform float u_amt, u_t;
void main(){
  vec2 uv = vUv;
  float seg = floor(uv.y * 24.0);
  float gt = floor(u_t * 16.0);
  float h = nhash(vec2(seg, gt));
  if(h > 1.0 - u_amt * 0.5) uv.x += (nhash(vec2(seg, gt + 3.0)) - 0.5) * u_amt * 0.5;
  vec3 col = texture2D(tex0, uv).rgb;
  if(nhash(vec2(seg + 7.0, gt)) > 1.0 - u_amt * 0.35) col = col.gbr;
  gl_FragColor = vec4(col, 1.0);
}`,
};
