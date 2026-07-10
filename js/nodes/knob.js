import { slider } from '../node-kit.js';

export default {
  name: 'KNOB', category: 'ctrl', order: 7, desc: 'Manual CV (constant)',
  cvOuts: [{ id: 'out', label: 'OUT' }],
  params: [slider('val', 'VALUE', 0, 1, 0.5)],
  evalCv(node) { return { out: node.params.val }; },
};
