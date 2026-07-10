import { slider } from '../node-kit.js';

export default {
  name: 'STROBE', category: 'fx', order: 15, desc: 'Strobe (patch RATE with CV to sync to BPM)', texIns: [{ id: 'in', label: 'IN' }],
  params: [
    slider('rate', 'RATE', 0, 20, 8, true),
    slider('duty', 'DUTY', 0.05, 0.95, 0.5),
  ],
  extraUniforms: { u_gate: 1 },
  init() { return { p: 0 }; },
  tick(node, ctx, pv) {
    node.state.p += ctx.dt * pv('rate');
    return { u_gate: node.state.p % 1 < pv('duty') ? 1 : 0 };
  },
  frag: /* glsl */`
uniform float u_gate;
void main(){ gl_FragColor = vec4(texture2D(tex0, vUv).rgb * u_gate, 1.0); }`,
};
