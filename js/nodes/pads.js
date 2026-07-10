import { select, slider, GRID_ROWS } from '../node-kit.js';

// PERFORM: claims one APC grid row. Pads become keys emitting envelope CVs,
// with LED feedback. See leds() consumed by main.js syncPadLeds().
export default {
  name: 'PADS', category: 'ctrl', order: 4, desc: 'Turn one APC pad row into keys; hits emit envelope CVs (8ch)',
  cvOuts: Array.from({ length: 8 }, (_, i) => ({ id: 'p' + (i + 1), label: 'P' + (i + 1) })),
  params: [
    select('row', 'GRID ROW', GRID_ROWS, 7),
    select('mode', 'MODE', ['MOMENT', 'TOGGLE'], 0),
    slider('atk', 'ATTACK', 0, 2, 0.05),
    slider('rel', 'RELEASE', 0, 3, 0.4),
  ],
  init() { return { envs: new Float32Array(8), toggles: new Uint8Array(8) }; },
  evalCv(node, ctx) {
    const st = node.state;
    const base = (+node.params.row | 0) * 8;
    const toggleMode = (+node.params.mode | 0) === 1;
    for (const ev of ctx.padEdges || []) {
      if (ev.down && toggleMode && ev.slot >= base && ev.slot < base + 8) {
        st.toggles[ev.slot - base] ^= 1;
      }
    }
    const held = ctx.padHeld;
    const atk = Math.max(node.params.atk, 0.005);
    const rel = Math.max(node.params.rel, 0.005);
    const outs = {};
    for (let i = 0; i < 8; i++) {
      const on = toggleMode ? st.toggles[i] : (held ? held[base + i] : 0);
      if (on) st.envs[i] = node.params.atk <= 0.005 ? 1 : Math.min(1, st.envs[i] + ctx.dt / atk);
      else st.envs[i] = node.params.rel <= 0.005 ? 0 : Math.max(0, st.envs[i] - ctx.dt / rel);
      outs['p' + (i + 1)] = st.envs[i];
    }
    return outs;
  },
  leds(node) {
    const st = node.state;
    const base = (+node.params.row | 0) * 8;
    const out = [];
    for (let i = 0; i < 8; i++) {
      out.push({ slot: base + i, color: 'red', bright: st.envs[i] > 0.05 });
    }
    return out;
  },
};
