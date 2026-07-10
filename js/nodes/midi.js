export default {
  name: 'MIDI CV', category: 'ctrl', order: 3, desc: 'APC mini faders 1-9',
  cvOuts: Array.from({ length: 9 }, (_, i) => ({ id: 'f' + (i + 1), label: 'F' + (i + 1) })),
  params: [],
  evalCv(node, ctx) {
    const o = {};
    for (let i = 0; i < 9; i++) o['f' + (i + 1)] = ctx.midi[i] || 0;
    return o;
  },
};
