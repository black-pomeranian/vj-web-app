import { select, slider, clamp01 } from '../node-kit.js';

export default {
  name: 'MATH', category: 'ctrl', order: 8, desc: 'CV math (combine / invert / gate)',
  cvIns: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }],
  cvOuts: [{ id: 'out', label: 'OUT' }],
  params: [
    select('op', 'OP', ['A+B', 'A−B', 'A×B', 'MIN', 'MAX', 'AVG', '1−A', 'A>B'], 0),
    slider('scale', 'SCALE', 0, 2, 1),
    slider('offs', 'OFFSET', -1, 1, 0),
  ],
  evalCv(node, ctx, h) {
    const a = h.getIn('a', 0), b = h.getIn('b', 0);
    let v;
    switch (+node.params.op | 0) {
      case 1: v = a - b; break;
      case 2: v = a * b; break;
      case 3: v = Math.min(a, b); break;
      case 4: v = Math.max(a, b); break;
      case 5: v = (a + b) / 2; break;
      case 6: v = 1 - a; break;
      case 7: v = a > b ? 1 : 0; break;
      default: v = a + b;
    }
    return { out: clamp01(v * node.params.scale + node.params.offs) };
  },
};
