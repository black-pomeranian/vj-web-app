import { select, slider, toggle, clamp01, fract } from '../node-kit.js';

export default {
  name: 'LFO', category: 'ctrl', order: 0, desc: 'Low-frequency oscillator (SYNC locks to BPM)',
  cvOuts: [{ id: 'out', label: 'OUT' }],
  params: [
    select('shape', 'SHAPE', ['SIN', 'TRI', 'SAW', 'SQR', 'RND'], 0),
    slider('rate', 'RATE', 0, 1, 0.35, true),
    toggle('sync', 'BPM SYNC', false),
    slider('amt', 'AMOUNT', 0, 1, 1),
    slider('offs', 'OFFSET', 0, 1, 0),
  ],
  init() { return { phase: Math.random() }; },
  evalCv(node, ctx, h) {
    const st = node.state;
    const rate01 = h.pv('rate');
    let phase;
    if (node.params.sync) {
      const BEATS_PER_CYCLE = [8, 4, 2, 1, 0.5];
      phase = ctx.beats / BEATS_PER_CYCLE[Math.min(4, Math.floor(rate01 * 5))];
    } else {
      const hz = 0.05 * Math.pow(400, rate01); // 0.05 .. 20 Hz
      st.phase += ctx.dt * hz;
      phase = st.phase;
    }
    const p = fract(phase);
    let w;
    switch (+node.params.shape | 0) {
      case 1: w = 1 - Math.abs(p * 2 - 1); break;
      case 2: w = 1 - p; break;
      case 3: w = p < 0.5 ? 1 : 0; break;
      case 4: w = fract(Math.sin((Math.floor(phase) + 1) * 12.9898) * 43758.5453); break;
      default: w = 0.5 - 0.5 * Math.cos(p * Math.PI * 2);
    }
    return { out: clamp01(node.params.offs + node.params.amt * w) };
  },
};
