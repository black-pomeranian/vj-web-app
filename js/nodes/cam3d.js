import { THREE, slider } from '../node-kit.js';

// Orbiting camera fed into the 3D SCENE renderer's CAM inlet. When unpatched the
// SCENE uses its own default camera. Aspect ratio is set by the SCENE renderer.
export default {
  name: '3D CAM', category: '3d', order: 2, objOut: true,
  desc: 'Camera for the 3D SCENE renderer',
  params: [
    slider('fov', 'FOV', 20, 90, 50),
    slider('dist', 'DIST', 1.5, 12, 4, true),
    slider('height', 'HEIGHT', -4, 4, 0.8, true),
    slider('orbit', 'ORBIT', -3, 3, 0.3, true),
  ],
  init() { return { t: Math.random() * 6.28, cam: null }; },
  object3d(node, engine) {
    const st = node.state, ctx = engine.ctx;
    if (!st.cam) st.cam = new THREE.PerspectiveCamera(50, 1, 0.05, 200);
    const cam = st.cam;
    cam.fov = +node.params.fov;
    const dist = engine.pvNode(node, 'dist');
    const h = engine.pvNode(node, 'height');
    st.t += ctx.dt * engine.pvNode(node, 'orbit');
    cam.position.set(Math.sin(st.t) * dist, h, Math.cos(st.t) * dist);
    cam.lookAt(0, 0, 0);
    return cam; // SCENE applies aspect + updateProjectionMatrix
  },
};
