import { select, toggle } from '../node-kit.js';

// PERFORM: records an incoming CV over a BPM-locked window and loops it back
// (fader-move looper). One captured loop auto-switches from REC to playback.
export default {
  name: 'MOTION REC', category: 'ctrl', order: 6, desc: 'Record CV motion and loop it in sync (fader-move looper)',
  cvIns: [{ id: 'in', label: 'IN' }],
  cvOuts: [{ id: 'out', label: 'OUT' }],
  params: [
    select('len', 'LENGTH', ['1', '2', '4', '8', '16'], 2),
    toggle('rec', '● REC', false),
  ],
  init() { return { buf: null, has: false, recStart: null, wIdx: 0 }; },
  evalCv(node, ctx, h) {
    const lenBeats = [1, 2, 4, 8, 16][+node.params.len | 0];
    const st = node.state;
    const N = lenBeats * 64;
    if (!st.buf || st.buf.length !== N) { st.buf = new Float32Array(N); st.has = false; st.recStart = null; }
    const input = h.getIn('in', 0);
    const idx = Math.min(N - 1, Math.floor(((ctx.beats % lenBeats) / lenBeats) * N));
    if (node.params.rec) {
      if (st.recStart === null) { st.recStart = ctx.beats; st.wIdx = idx; }
      // fill every slot since the last write so fast playback finds no gaps
      let i = st.wIdx;
      st.buf[i] = input;
      let guard = N;
      while (i !== idx && guard-- > 0) { i = (i + 1) % N; st.buf[i] = input; }
      st.wIdx = idx;
      if (ctx.beats - st.recStart >= lenBeats) {
        node.params.rec = false; // one full loop captured -> auto play
        st.has = true;
        st.recStart = null;
        node._uiDirty = true;
      }
      return { out: input };
    }
    st.recStart = null;
    return { out: st.has ? st.buf[idx] : input };
  },
};
