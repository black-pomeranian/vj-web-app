import { select, fract } from '../node-kit.js';

export default {
  name: 'BEAT', category: 'ctrl', order: 2, desc: 'BPM clock (set by TAP; no mic needed)',
  cvOuts: [
    { id: 'pulse', label: 'PULSE' }, { id: 'saw', label: 'SAW' }, { id: 'sqr', label: 'SQR' },
  ],
  params: [select('div', 'DIV', ['1/4', '1/2', '1', '2', '4'], 2)],
  evalCv(node, ctx) {
    const BEATS = [0.25, 0.5, 1, 2, 4];
    const ph = ctx.beats / BEATS[+node.params.div | 0];
    const p = fract(ph);
    return { pulse: Math.exp(-6 * p), saw: 1 - p, sqr: p < 0.5 ? 1 : 0 };
  },
};
