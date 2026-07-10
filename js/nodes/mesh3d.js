import { THREE, select, color, slider } from '../node-kit.js';

// A 3D object fed into the 3D SCENE renderer through its MESH inlet. Either a
// built-in primitive (SHAPE) or a Wavefront .OBJ file loaded via the MODEL
// button / drag-and-drop. Chainable: plug another MESH into CHAIN to stack
// several objects into one scene.
const SHAPES = ['Box', 'Sphere', 'Torus', 'Cone', 'Knot', 'Icosa'];
function makeGeo(i) {
  switch (i) {
    case 1: return new THREE.SphereGeometry(0.85, 32, 24);
    case 2: return new THREE.TorusGeometry(0.6, 0.25, 24, 48);
    case 3: return new THREE.ConeGeometry(0.75, 1.4, 32);
    case 4: return new THREE.TorusKnotGeometry(0.55, 0.2, 120, 16);
    case 5: return new THREE.IcosahedronGeometry(0.95, 0);
    default: return new THREE.BoxGeometry(1.15, 1.15, 1.15);
  }
}

// Minimal self-contained Wavefront OBJ parser (no external loader needed).
// Handles v / vn / f with v, v/vt, v//vn, v/vt/vn refs (incl. negative indices)
// and polygon faces (fan-triangulated). Result is centered and scaled to ~2u.
const objIdx = (s, len) => { const i = parseInt(s, 10); return i > 0 ? i - 1 : len + i; };
function parseOBJ(text) {
  const vs = [], vns = [], pos = [], nor = [];
  for (const line of text.split('\n')) {
    const t = line.trim();
    if (!t || t[0] === '#') continue;
    const p = t.split(/\s+/);
    if (p[0] === 'v') vs.push([+p[1], +p[2], +p[3]]);
    else if (p[0] === 'vn') vns.push([+p[1], +p[2], +p[3]]);
    else if (p[0] === 'f') {
      const fv = p.slice(1).map((ref) => {
        const [vi, , ni] = ref.split('/');
        return { v: objIdx(vi, vs.length), n: ni ? objIdx(ni, vns.length) : -1 };
      });
      for (let i = 1; i < fv.length - 1; i++) {
        for (const c of [fv[0], fv[i], fv[i + 1]]) {
          const v = vs[c.v] || [0, 0, 0];
          pos.push(v[0], v[1], v[2]);
          if (c.n >= 0 && vns[c.n]) { const n = vns[c.n]; nor.push(n[0], n[1], n[2]); }
        }
      }
    }
  }
  if (pos.length < 9) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  if (nor.length === pos.length) geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  else geo.computeVertexNormals();
  geo.computeBoundingBox();
  const c = new THREE.Vector3(), s = new THREE.Vector3();
  geo.boundingBox.getCenter(c);
  geo.boundingBox.getSize(s);
  geo.translate(-c.x, -c.y, -c.z);
  const k = 2 / (Math.max(s.x, s.y, s.z) || 1);
  geo.scale(k, k, k);
  return geo;
}

export default {
  name: '3D MESH', category: '3d', order: 1, objOut: true,
  desc: '3D object (built-in shape or .OBJ file) for the 3D SCENE renderer',
  objIns: [{ id: 'in', label: 'CHAIN' }],
  params: [
    select('shape', 'SHAPE', SHAPES, 0),
    { id: 'model', label: '📁 OBJ file', type: 'file', accept: '.obj' },
    color('col', 'COLOR', '#dcdce4'),
    slider('metal', 'METAL', 0, 1, 0.35),
    slider('rough', 'ROUGH', 0, 1, 0.4),
    slider('scale', 'SCALE', 0.2, 2.5, 1, true),
    slider('spin', 'SPIN', -3, 3, 0.6, true),
  ],
  init() { return { t: Math.random() * 10, shape: 0, useFile: false, fileGeo: null, fileVer: 0, geoKey: '' }; },
  object3d(node, engine, ins) {
    const st = node.state, ctx = engine.ctx;
    if (!st.group) {
      st.group = new THREE.Group();
      st.mesh = new THREE.Mesh(makeGeo(0), new THREE.MeshStandardMaterial());
      st.group.add(st.mesh);
      st.geoKey = 'S0';
    }
    // picking a SHAPE leaves the loaded file; loading a file (onFile) sets useFile
    const shp = +node.params.shape | 0;
    if (shp !== st.shape) { st.shape = shp; st.useFile = false; }
    const useFile = st.useFile && st.fileGeo;
    const key = useFile ? 'F' + st.fileVer : 'S' + shp;
    if (key !== st.geoKey) {
      if (st.mesh.geometry && st.mesh.geometry !== st.fileGeo) st.mesh.geometry.dispose();
      st.mesh.geometry = useFile ? st.fileGeo : makeGeo(shp);
      st.geoKey = key;
    }
    const m = st.mesh.material;
    m.color.set(node.params.col);
    m.metalness = +node.params.metal;
    m.roughness = +node.params.rough;
    st.mesh.scale.setScalar(engine.pvNode(node, 'scale'));
    // spin the mesh itself so chained siblings stay independent
    st.t += ctx.dt * engine.pvNode(node, 'spin');
    st.mesh.rotation.set(st.t * 0.6, st.t, st.t * 0.3);
    // include an upstream MESH as an independent sibling of this one
    const up = (ins && ins[0]) || null;
    if (st.chained && st.chained !== up) st.group.remove(st.chained);
    if (up && up.parent !== st.group) st.group.add(up);
    st.chained = up;
    return st.group;
  },
  onFile(node, file) {
    const st = node.state;
    node.params.model = file.name.slice(0, 22); // reflect in the UI immediately
    file.text().then((text) => {
      let geo = null;
      try { geo = parseOBJ(text); } catch (e) { console.warn('[3D MESH] OBJ parse failed:', e); }
      if (!geo) { node.params.model = '⚠ ' + file.name.slice(0, 18); return; }
      // free a previously loaded file geo that isn't currently mounted (the swap
      // in object3d disposes it when it is the mounted geometry)
      if (st.fileGeo && st.fileGeo !== (st.mesh && st.mesh.geometry)) st.fileGeo.dispose();
      st.fileGeo = geo;
      st.fileVer++;
      st.useFile = true;
      st.geoKey = ''; // force the swap on the next frame
    }).catch((e) => console.warn('[3D MESH] file read failed:', e));
  },
  dispose(node) {
    const st = node.state;
    if (!st || !st.mesh) return;
    if (st.mesh.geometry) st.mesh.geometry.dispose();
    if (st.fileGeo && st.fileGeo !== st.mesh.geometry) st.fileGeo.dispose();
    st.mesh.material.dispose();
  },
};
