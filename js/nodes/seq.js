import { select, slider, GRID_ROWS } from '../node-kit.js';

// PERFORM: 8-step sequencer on one APC grid row. Pads toggle steps (two-way
// synced with the on-screen cells), the LED playhead runs on the BPM clock.
export default {
  name: 'STEP SEQ', category: 'ctrl', order: 5, desc: '8-step sequencer; punch in on the APC grid, LED playhead runs',
  cvOuts: [{ id: 'gate', label: 'GATE' }, { id: 'env', label: 'ENV' }],
  params: [
    select('row', 'GRID ROW', GRID_ROWS, 0),
    select('div', 'STEP LEN', ['1/4', '1/2', '1', '2', '4'], 1),
    slider('decay', 'DECAY', 0.05, 1, 0.35),
    { id: 'steps', label: 'STEPS', type: 'steps', def: [1, 0, 0, 0, 1, 0, 0, 0] },
  ],
  _pos(node, ctx) {
    const BEATS = [0.25, 0.5, 1, 2, 4];
    const pos = ctx.beats / BEATS[+node.params.div | 0];
    return { step: Math.floor(pos) % 8, ph: pos - Math.floor(pos) };
  },
  evalCv(node, ctx) {
    const base = (+node.params.row | 0) * 8;
    for (const ev of ctx.padEdges || []) {
      if (ev.down && ev.slot >= base && ev.slot < base + 8) {
        const i = ev.slot - base;
        node.params.steps[i] = node.params.steps[i] ? 0 : 1;
        node._uiDirty = true; // node UI cells are refreshed by the main loop
      }
    }
    const { step, ph } = this._pos(node, ctx);
    const on = node.params.steps[step] ? 1 : 0;
    return {
      gate: on && ph < 0.5 ? 1 : 0,
      env: on ? Math.exp(-ph / Math.max(node.params.decay, 0.02)) : 0,
    };
  },
  leds(node, ctx) {
    const base = (+node.params.row | 0) * 8;
    const { step } = this._pos(node, ctx);
    const out = [];
    for (let i = 0; i < 8; i++) {
      const on = !!node.params.steps[i];
      if (i === step) out.push({ slot: base + i, color: on ? 'red' : 'white', bright: true });
      else out.push({ slot: base + i, color: 'yellow', bright: on });
    }
    return out;
  },
};
