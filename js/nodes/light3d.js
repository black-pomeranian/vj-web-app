import { THREE, select, color, slider } from '../node-kit.js';

// Light fed into the 3D SCENE renderer's LIGHT inlet. When unpatched the SCENE
// uses default ambient + directional lighting.
const TYPES = ['Directional', 'Point', 'Ambient'];

export default {
  name: '3D LIGHT', category: '3d', order: 3, objOut: true,
  desc: 'Light for the 3D SCENE renderer',
  params: [
    select('ltype', 'TYPE', TYPES, 0),
    color('col', 'COLOR', '#ffffff'),
    slider('intensity', 'INTENSITY', 0, 5, 1.6, true),
    slider('ang', 'ANGLE', 0, 6.283, 0.9, true),
    slider('elev', 'ELEV', -4, 6, 2.5),
  ],
  init() { return { ltype: -1, light: null }; },
  object3d(node, engine) {
    const st = node.state;
    const ti = +node.params.ltype | 0;
    if (ti !== st.ltype) {
      if (st.light && st.light.parent) st.light.parent.remove(st.light);
      st.light = ti === 1 ? new THREE.PointLight()
        : ti === 2 ? new THREE.AmbientLight()
        : new THREE.DirectionalLight();
      st.ltype = ti;
    }
    const L = st.light;
    L.color.set(node.params.col);
    L.intensity = engine.pvNode(node, 'intensity');
    if (ti !== 2) { // ambient has no position; place directional/point on an arc
      const a = engine.pvNode(node, 'ang');
      L.position.set(Math.cos(a) * 4, +node.params.elev, Math.sin(a) * 4);
    }
    return L;
  },
};
