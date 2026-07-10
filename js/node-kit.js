// Shared toolkit for node definition files (js/nodes/*.js).
//
// A node file default-exports one definition object. Its `id` is taken from the
// filename (gen.js -> 'gen'), so filenames must be unique. Register it just by
// dropping the file into js/nodes/ — the loader (nodes.js) discovers it via the
// server's /api/nodes listing on reload.
//
// Definition fields (all optional unless noted):
//   name      (req) short display title on the node header
//   category  (req) 'source' | 'fx' | 'mix' | 'ctrl' | 'out'
//   order     palette sort order within the category (default 999 -> appended last)
//   desc      tooltip
//   texIns    [{id,label}]  texture input ports (thick cables)
//   cvIns     [{id,label}]  CV input ports (thin cables)
//   cvOuts    [{id,label}]  CV output ports — presence makes this a 'ctrl'/CV node
//   params    [param]       UI controls (see helpers below)
//   frag      GLSL fragment body for the generic texture path (FRAG_COMMON prepended
//             by the engine; uniforms tex0/tex1/res/time + u_<paramId> are provided)
//   extraUniforms {name: initial}          extra uniforms beyond params
//   init(node, engine) -> state            lazy per-instance state
//   tick(node, ctx, pv) -> {uniform:value} per-frame CPU-side uniform updates
//   extraTex(node, engine) -> {uniform:tex} CPU-generated textures (e.g. LUT ramp)
//   render(node, engine, ins) -> texture   custom render (GEN / 3D / video / feedback)
//   evalCv(node, ctx, h) -> {outId:value}  CV evaluation (h = {pv, getIn})
//   leds(node, ctx) -> [{slot,color,bright,pulse}]  APC pad LED feedback (PERFORM)
//   onFile / onAction                      file-drop / action-button handlers
//   dispose(node)                          free GPU / media resources
//   noDelete  true keeps the node un-deletable (OUTPUT)
//
// A param marked `cv:true` also gets an input port 'p_<id>' that, when patched,
// overrides the slider with the incoming CV mapped into [min,max].
export * as THREE from '../lib/three.module.js';
export { SHADER_HEADER, SHADER_VERTEX, SHADERS, THREE_SCENES } from './sources.js';

export const slider = (id, label, min, max, def, cv = false, step = 0.001) =>
  ({ id, label, type: 'slider', min, max, def, cv, step });
export const select = (id, label, options, def = 0) => ({ id, label, type: 'select', options, def });
export const color = (id, label, def) => ({ id, label, type: 'color', def });
export const toggle = (id, label, def = false) => ({ id, label, type: 'toggle', def });

// Background color + alpha for source nodes that have a distinct backdrop
// (TEXT, 3D SCENE). Spread into a node's `params`. The engine has no real alpha
// channel, so backdrop nodes premultiply the colour over black: BG ALPHA 1 shows
// the full colour, 0 fades it to black — which reads as "transparent" when the
// layer is composited additively (MIX ADD / SCREEN). Param ids: 'bg', 'bga'.
export const bgParams = (defColor = '#000000', defAlpha = 1) => [
  color('bg', 'BG', defColor),
  slider('bga', 'BG ALPHA', 0, 1, defAlpha),
];

export const clamp01 = (v) => Math.max(0, Math.min(1, v));
export const fract = (v) => v - Math.floor(v);

// fonts offered by the TEXT node
export const TEXT_FONTS = [
  { name: 'Sans', stack: '"Segoe UI", "Yu Gothic UI", "Meiryo", sans-serif' },
  { name: 'Serif', stack: '"Yu Mincho", "MS Mincho", serif' },
  { name: 'Impact', stack: 'Impact, "Arial Black", "Yu Gothic UI", sans-serif' },
  { name: 'Mono', stack: 'Consolas, "Courier New", monospace' },
  { name: 'Script', stack: '"Segoe Script", "Comic Sans MS", cursive' },
];

// shared labels for the PERFORM nodes that claim an APC grid row
export const GRID_ROWS = ['1 (top)', '2', '3', '4', '5', '6', '7', '8 (bottom)'];
