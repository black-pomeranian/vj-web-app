import { THREE, SHADER_HEADER, SHADER_VERTEX, SHADERS, slider, select } from '../node-kit.js';

export default {
  name: 'GEN', category: 'source', order: 0, desc: 'GLSL generator (24 patterns)',
  params: [
    select('pat', 'PATTERN', SHADERS.map((s) => s.name), 0),
    slider('speed', 'SPEED', 0, 3, 1, true),
    slider('react', 'REACT', 0, 2, 1, true),
  ],
  init(node, engine) {
    return {
      t: Math.random() * 90, mats: {},
      uni: {
        iTime: { value: 0 }, iResolution: { value: new THREE.Vector2(1, 1) },
        uBass: { value: 0 }, uMid: { value: 0 }, uTreble: { value: 0 },
        uLevel: { value: 0 }, uBeat: { value: 0 },
        uSpeed: { value: 1 }, uReact: { value: 1 },
        uFFT: { value: engine.fftTex }, uWave: { value: engine.waveTex },
      },
    };
  },
  render(node, engine) {
    const st = node.state, ctx = engine.ctx, a = ctx.audio;
    st.t += ctx.dt * engine.pvNode(node, 'speed');
    const idx = (+node.params.pat | 0) % SHADERS.length;
    let mat = st.mats[idx];
    if (!mat) {
      mat = new THREE.ShaderMaterial({
        uniforms: st.uni, vertexShader: SHADER_VERTEX,
        fragmentShader: SHADER_HEADER + SHADERS[idx].frag,
      });
      st.mats[idx] = mat;
    }
    const u = st.uni;
    u.iTime.value = st.t;
    u.iResolution.value.set(engine.width, engine.height);
    u.uBass.value = a.bass; u.uMid.value = a.mid; u.uTreble.value = a.treble;
    u.uLevel.value = a.level; u.uBeat.value = a.beat;
    u.uReact.value = engine.pvNode(node, 'react');
    u.uSpeed.value = 1; // speed is applied via accumulated st.t
    const rt = engine.ensureRT(node, 'main');
    engine.renderQuad(mat, rt);
    return rt.texture;
  },
  dispose(node) {
    if (node.state) for (const k in node.state.mats) node.state.mats[k].dispose();
  },
};
