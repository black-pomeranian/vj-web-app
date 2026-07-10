import { slider, clamp01 } from '../node-kit.js';

// TouchDesigner Lag CHOP: smooths a CV signal with independent rise / fall
// times. Tame jittery AUDIO / MIDI CV, or turn a gate into a slew. RISE / FALL
// are 0 = instant, 1 = very slow (~1.5 s).
export default {
  name: 'LAG', category: 'ctrl', order: 10, desc: 'Smooth a CV (separate rise / fall)',
  cvIns: [{ id: 'in', label: 'IN' }],
  cvOuts: [{ id: 'out', label: 'OUT' }],
  params: [
    slider('rise', 'RISE', 0, 1, 0.3),
    slider('fall', 'FALL', 0, 1, 0.3),
  ],
  init() { return { v: 0 }; },
  evalCv(node, ctx, h) {
    const st = node.state;
    const target = h.getIn('in', 0);
    const t = target > st.v ? node.params.rise : node.params.fall;
    const tau = t * t * 1.5; // seconds, eased so the knob feels smooth
    const k = tau < 0.001 ? 1 : 1 - Math.exp(-ctx.dt / tau);
    st.v += (target - st.v) * k;
    return { out: clamp01(st.v) };
  },
};
