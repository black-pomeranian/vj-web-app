import { slider, toggle } from '../node-kit.js';

// Performance router: takes an unbounded number of video inputs (the node grows
// a new inlet each time you patch the last one) and outputs the one chosen by
// INDEX. Only the selected input is evaluated in the output chain, so idle
// branches cost nothing there. Patch a CV into INDEX (MIDI note, knob, LFO, SEQ)
// to switch sources live: the CV spreads 0..1 evenly across the connected inputs.
export default {
  name: 'SWITCH', category: 'mix', order: 5,
  desc: 'Route one of many video inputs to the output by INDEX (CV/MIDI switchable; inputs grow as you patch)',
  variadicTex: { id: 'in', label: 'IN' },
  params: [
    slider('idx', 'INDEX', 0, 15, 0, true, 1),
    toggle('wrap', 'WRAP', true),
  ],
  render(node, engine) {
    // compact list of connected inputs in port-index order
    const conns = [];
    for (const key in node.inputs) {
      const m = /^in(\d+)$/.exec(key);
      if (m && node.inputs[key]) conns.push([+m[1], key]);
    }
    if (!conns.length) return engine.blackTex;
    conns.sort((a, b) => a[0] - b[0]);
    const n = conns.length;

    let i;
    const cvRef = node.inputs.p_idx;
    if (cvRef) {
      // CV drives selection: spread 0..1 across all connected inputs
      const cv = Math.max(0, Math.min(1, engine.getCv(cvRef)));
      i = Math.min(n - 1, Math.floor(cv * n));
    } else {
      i = Math.floor(+node.params.idx);
      i = node.params.wrap ? ((i % n) + n) % n : Math.max(0, Math.min(n - 1, i));
    }

    const ref = node.inputs[conns[i][1]];
    const src = engine.graph.nodes.get(ref.n);
    return src ? engine.evalTex(src) : engine.blackTex;
  },
};
