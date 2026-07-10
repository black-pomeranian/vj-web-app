import { slider } from '../node-kit.js';

// Final program output. Always present, cannot be deleted. Excluded from the
// palette (its category 'out' is not listed there).
export default {
  name: 'OUTPUT', category: 'out', order: 0, desc: 'Program output', noDelete: true,
  texIns: [{ id: 'in', label: 'IN' }],
  params: [
    slider('master', 'MASTER', 0, 1, 1, true),
  ],
};
