import { slider } from '../node-kit.js';

export default {
  name: 'S&H', category: 'ctrl', order: 9, desc: 'Random sample & hold',
  cvOuts: [{ id: 'out', label: 'OUT' }],
  params: [
    slider('rate', 'RATE', 0, 1, 0.4, true),
    slider('glide', 'GLIDE', 0, 1, 0),
  ],
  init() { return { phase: 0, cur: Math.random(), tgt: Math.random() }; },
  evalCv(node, ctx, h) {
    const st = node.state;
    const hz = 0.1 * Math.pow(300, h.pv('rate')); // 0.1 .. 30 Hz
    st.phase += ctx.dt * hz;
    if (st.phase >= 1) { st.phase %= 1; st.tgt = Math.random(); }
    const glide = node.params.glide;
    const k = glide < 0.01 ? 1 : 1 - Math.exp(-ctx.dt * (2 + 30 * (1 - glide)));
    st.cur += (st.tgt - st.cur) * k;
    return { out: st.cur };
  },
};
