import { THREE, bgParams } from '../node-kit.js';

// 3D SCENE renderer. Composes the 3D building-block nodes — MESH (object),
// CAMERA and LIGHT — into a THREE scene and renders it to a texture. Each inlet
// is optional: unpatched, the object falls back to a spinning placeholder and
// the camera / lights fall back to sensible defaults, so a freshly placed node
// previews immediately.
export default {
  name: '3D SCENE', category: '3d', order: 0,
  desc: 'Renders MESH + CAMERA + LIGHT nodes into an image',
  objIns: [
    { id: 'obj', label: 'MESH' },
    { id: 'cam', label: 'CAM' },
    { id: 'light', label: 'LIGHT' },
  ],
  params: [...bgParams('#0a0a12', 1)],
  init() {
    const scene = new THREE.Scene();

    const defCam = new THREE.PerspectiveCamera(50, 1, 0.05, 200);
    defCam.position.set(0, 0.8, 4);
    defCam.lookAt(0, 0, 0);

    const amb = new THREE.AmbientLight(0xffffff, 0.55);
    const dir = new THREE.DirectionalLight(0xffffff, 1.5);
    dir.position.set(3, 4, 5);

    const ph = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.95, 0),
      new THREE.MeshStandardMaterial({ color: 0x9aa0b0, metalness: 0.3, roughness: 0.45, wireframe: true }),
    );

    return { scene, defCam, defLights: [amb, dir], ph, phT: 0, added: [], bg: new THREE.Color() };
  },
  render(node, engine) {
    const st = node.state, ctx = engine.ctx, scene = st.scene;
    // backdrop premultiplied over black: BG at BG ALPHA (0 = black / transparent for MIX ADD)
    const bgA = Math.max(0, Math.min(1, +node.params.bga));
    scene.background = st.bg.set(node.params.bg).multiplyScalar(bgA);

    // drop last frame's dynamic content before re-gathering the inputs
    for (const c of st.added) scene.remove(c);
    st.added.length = 0;

    // object — or a spinning placeholder until a MESH is patched
    const obj = engine.objInput(node, 'obj');
    if (obj) { scene.add(obj); st.added.push(obj); }
    else {
      st.phT += ctx.dt;
      st.ph.rotation.set(st.phT * 0.5, st.phT * 0.7, 0);
      scene.add(st.ph); st.added.push(st.ph);
    }

    // light(s) — or default ambient + directional
    const light = engine.objInput(node, 'light');
    if (light) { scene.add(light); st.added.push(light); }
    else for (const l of st.defLights) { scene.add(l); st.added.push(l); }

    // camera — or the default; the SCENE owns the aspect ratio
    const cin = engine.objInput(node, 'cam');
    const cam = (cin && cin.isCamera) ? cin : st.defCam;
    cam.aspect = engine.width / engine.height;
    cam.updateProjectionMatrix();

    const rt = engine.ensureRT(node, 'main', engine.quality3d);
    engine.renderScene(scene, cam, rt);
    return rt.texture;
  },
  dispose(node) {
    const st = node.state;
    if (st && st.ph) { st.ph.geometry.dispose(); st.ph.material.dispose(); }
  },
};
