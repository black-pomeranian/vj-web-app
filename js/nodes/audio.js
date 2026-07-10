import { slider, clamp01 } from '../node-kit.js';

export default {
  name: 'AUDIO', category: 'ctrl', order: 1, desc: 'Mic analysis (per-band levels + beat)',
  cvOuts: [
    { id: 'bass', label: 'BASS' }, { id: 'mid', label: 'MID' },
    { id: 'treb', label: 'TREB' }, { id: 'level', label: 'LEVEL' },
    { id: 'beat', label: 'BEAT' },
  ],
  params: [slider('gain', 'GAIN', 0, 3, 1.2)],
  evalCv(node, ctx) {
    const a = ctx.audio, g = node.params.gain;
    return {
      bass: clamp01(a.bass * g), mid: clamp01(a.mid * g), treb: clamp01(a.treble * g),
      level: clamp01(a.level * g), beat: clamp01(a.beat),
    };
  },
};
