// Factory patches (serialized graph format — see editor.js deserializeGraph).
// Node ids are local to each preset; params omitted fall back to defaults.
//
// GEN pattern indices reference the order in sources.js. 3D scenes are built
// from MESH → 3D SCENE (with optional CAMERA / LIGHT) nodes.

export const PRESETS = [
  {
    name: 'KALEIDO FLOW',
    desc: 'GLSL → kaleido → RGB shift. An LFO drives the kaleido, bass drives RGB.',
    data: {
      outId: 100,
      nodes: [
        { id: 1, type: 'gen', x: 40, y: 60, params: { pat: 6, speed: 0.8 } },
        { id: 2, type: 'lfo', x: 40, y: 430, params: { shape: 0, rate: 0.22, amt: 0.7, offs: 0.15 } },
        { id: 3, type: 'kaleido', x: 330, y: 60, inputs: { in: { n: 1, p: 'out' }, p_seg: { n: 2, p: 'out' } } },
        { id: 4, type: 'audio', x: 330, y: 430, params: { gain: 1.5 } },
        { id: 5, type: 'rgb', x: 620, y: 60, inputs: { in: { n: 3, p: 'out' }, p_amt: { n: 4, p: 'bass' } } },
        { id: 6, type: 'lut', x: 910, y: 60, params: { mix: 0.8 }, inputs: { in: { n: 5, p: 'out' } } },
        { id: 100, type: 'out', x: 1200, y: 100, inputs: { in: { n: 6, p: 'out' } } },
      ],
    },
  },
  {
    name: 'A/B AUTO MIX',
    desc: 'Auto-crossfade a GLSL and a 3D scene with an LFO; hue rotates too.',
    data: {
      outId: 100,
      nodes: [
        { id: 1, type: 'gen', x: 40, y: 40, params: { pat: 1 } },
        { id: 8, type: 'mesh3d', x: 40, y: 330, params: { shape: 4 }, inputs: { p_spin: { n: 5, p: 'bass' } } },
        { id: 5, type: 'audio', x: 40, y: 640, params: { gain: 1.5 } },
        { id: 2, type: 'three', x: 320, y: 360, inputs: { obj: { n: 8, p: 'out' } } },
        { id: 3, type: 'mix', x: 340, y: 120, params: { mode: 0 }, inputs: { a: { n: 1, p: 'out' }, b: { n: 2, p: 'out' }, p_fade: { n: 4, p: 'out' } } },
        { id: 4, type: 'lfo', x: 620, y: 560, params: { shape: 1, rate: 0.15, sync: true } },
        { id: 6, type: 'lfo', x: 620, y: 360, params: { shape: 2, rate: 0.1 } },
        { id: 7, type: 'hsv', x: 640, y: 120, inputs: { in: { n: 3, p: 'out' }, p_hue: { n: 6, p: 'out' } } },
        { id: 100, type: 'out', x: 940, y: 160, inputs: { in: { n: 7, p: 'out' } } },
      ],
    },
  },
  {
    name: 'FEEDBACK TUNNEL',
    desc: '3D shards into an infinite feedback tunnel; BEAT kicks the zoom.',
    data: {
      outId: 100,
      nodes: [
        { id: 8, type: 'mesh3d', x: 40, y: 60, params: { shape: 4, spin: 1.5 } },
        { id: 1, type: 'three', x: 300, y: 60, inputs: { obj: { n: 8, p: 'out' } } },
        { id: 2, type: 'lfo', x: 40, y: 420, params: { shape: 0, rate: 0.18, amt: 0.6, offs: 0.2 } },
        { id: 3, type: 'xform', x: 560, y: 60, params: { zoom: 1.1 }, inputs: { in: { n: 1, p: 'out' }, p_rot: { n: 2, p: 'out' } } },
        { id: 4, type: 'beat', x: 560, y: 500, params: { div: 2 } },
        { id: 5, type: 'trails', x: 840, y: 60, params: { amt: 0.93, fzoom: 0.985, frot: 0.012 }, inputs: { in: { n: 3, p: 'out' }, p_amt: { n: 4, p: 'pulse' } } },
        { id: 6, type: 'vignette', x: 1120, y: 60, inputs: { in: { n: 5, p: 'out' } } },
        { id: 100, type: 'out', x: 1400, y: 100, inputs: { in: { n: 6, p: 'out' } } },
      ],
    },
  },
  {
    name: 'NOISE DISPLACE',
    desc: 'Warp the source with noise; S&H makes it jump randomly.',
    data: {
      outId: 100,
      nodes: [
        { id: 1, type: 'gen', x: 40, y: 40, params: { pat: 23 } },
        { id: 2, type: 'noise', x: 40, y: 360, params: { scale: 2.5, speed: 0.4 } },
        { id: 3, type: 'sh', x: 40, y: 680, params: { rate: 0.35, glide: 0.6 } },
        { id: 4, type: 'displace', x: 350, y: 120, params: { amt: 0.2 }, inputs: { a: { n: 1, p: 'out' }, b: { n: 2, p: 'out' }, p_amt: { n: 3, p: 'out' } } },
        { id: 5, type: 'audio', x: 350, y: 480, params: { gain: 1.4 } },
        { id: 6, type: 'glitch', x: 640, y: 120, inputs: { in: { n: 4, p: 'out' }, p_amt: { n: 5, p: 'treb' } } },
        { id: 100, type: 'out', x: 930, y: 160, inputs: { in: { n: 6, p: 'out' } } },
      ],
    },
  },
  {
    name: 'LIVE PERFORM',
    desc: 'Play it on the APC mini: top row = sequencer, bottom row = pads, F1 looped by MOTION REC.',
    data: {
      outId: 100,
      nodes: [
        { id: 1, type: 'gen', x: 40, y: 40, params: { pat: 5 } },
        { id: 2, type: 'seq', x: 40, y: 360, params: { row: 0, div: 1 } },
        { id: 3, type: 'pixel', x: 330, y: 40, inputs: { in: { n: 1, p: 'out' }, p_amt: { n: 2, p: 'env' } } },
        { id: 4, type: 'pads', x: 330, y: 360, params: { row: 7, rel: 0.5 } },
        { id: 5, type: 'invert', x: 620, y: 40, inputs: { in: { n: 3, p: 'out' }, p_mix: { n: 4, p: 'p1' } } },
        { id: 6, type: 'rgb', x: 620, y: 330, inputs: { in: { n: 5, p: 'out' }, p_amt: { n: 4, p: 'p2' } } },
        { id: 7, type: 'midi', x: 910, y: 430 },
        { id: 8, type: 'mrec', x: 1140, y: 460, inputs: { in: { n: 7, p: 'f1' } } },
        { id: 9, type: 'hsv', x: 910, y: 40, inputs: { in: { n: 6, p: 'out' }, p_hue: { n: 8, p: 'out' } } },
        { id: 100, type: 'out', x: 1200, y: 80, inputs: { in: { n: 9, p: 'out' } } },
      ],
    },
  },
];

// minimal patch for the "New" button: one source wired to OUT
export const EMPTY_PATCH = {
  outId: 100,
  nodes: [
    { id: 1, type: 'gen', x: 120, y: 120 },
    { id: 100, type: 'out', x: 480, y: 160, inputs: { in: { n: 1, p: 'out' } } },
  ],
};
