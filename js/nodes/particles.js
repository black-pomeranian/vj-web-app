import { THREE, select, slider, color } from '../node-kit.js';

// GPU particle field with a controllable emission source and forces. Motion is
// evaluated analytically in the vertex shader against each particle's looping
// lifetime `age` (no per-frame CPU work, no simulation state): position =
// emit(source) + (velocity·burst·age + ½·gravity·age²)·drag, then swirl and
// turbulence. Rendered additively onto black — layer with MIX ADD / OVER.
//
//   SOURCE  Point / Sphere / Box / Ring / Image (samples the IMG input texture,
//           particles take the image's colour and vanish on dark pixels)
//   FORCES  BURST (initial speed), GRAVITY (Y), SWIRL (spin), TURB (flow noise),
//           DRAG (damping)
const COUNTS = [2000, 8000, 20000, 50000];

const VERT = /* glsl */`
uniform float uTime, uSize, uSpread, uBurst, uGravity, uSwirl, uTurb, uDrag,
              uReact, uBass, uSource, uAspect;
uniform vec3 uColor;
uniform sampler2D uSrc;
varying float vLife;
varying vec3 vColor;

float rnd(vec3 s){ return fract(sin(dot(s, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
vec3 flow(vec3 p){ return vec3(sin(p.y*3.0 + uTime), sin(p.z*3.0 + uTime*1.3), sin(p.x*3.0 + uTime*0.7)); }

void emit(vec3 s, out vec3 pos, out vec3 vel, out vec3 col){
  col = uColor;
  if(uSource < 0.5){                    // Point — outward in a random direction
    pos = vec3(0.0);
    vel = normalize(vec3(rnd(s), rnd(s + 1.7), rnd(s + 3.3)) - 0.5 + 0.0001);
  } else if(uSource < 1.5){             // Sphere volume, radial velocity
    vec3 d = normalize(s - 0.5 + 0.0001);
    pos = d * uSpread * pow(rnd(s + 5.0), 0.3333);
    vel = d;
  } else if(uSource < 2.5){             // Box volume, rising
    pos = (s - 0.5) * uSpread * 2.0;
    vel = vec3(0.0, 1.0, 0.0);
  } else if(uSource < 3.5){             // Ring, outward + up
    float a = s.x * 6.2831;
    pos = vec3(cos(a), 0.0, sin(a)) * uSpread;
    vel = vec3(cos(a), 0.3, sin(a));
  } else {                              // Image — position on a plane, colour from pixel
    vec2 uv = s.xy;
    vec4 t = texture2D(uSrc, uv);
    pos = vec3((uv - 0.5) * uSpread * 2.0, 0.0);
    pos.x *= uAspect;
    vel = vec3(0.0, 0.25, 0.0);
    col = t.rgb * step(0.06, dot(t.rgb, vec3(0.333))); // dark pixels emit nothing
  }
}

void main(){
  vec3 s = position;                         // per-particle seed in 0..1
  float age = fract(uTime * 0.15 + rnd(s + 9.1));
  vLife = age;
  vec3 pos, vel, col;
  emit(s, pos, vel, col);
  vColor = col;
  float burst = uBurst * (1.0 + uBass * uReact);
  vec3 g = vec3(0.0, uGravity, 0.0);
  float damp = exp(-uDrag * age * 3.0);
  pos += (vel * burst * age + 0.5 * g * age * age) * damp;
  float ang = uSwirl * age * 6.2831;         // swirl around Y
  float ca = cos(ang), sa = sin(ang);
  pos.xz = mat2(ca, -sa, sa, ca) * pos.xz;
  pos += flow(pos * 0.8) * uTurb * age;      // turbulence
  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  gl_Position = projectionMatrix * mv;
  float ps = uSize * (1.0 + uBass * uReact * 1.5);
  gl_PointSize = clamp(ps * 220.0 / max(0.05, -mv.z), 1.0, 64.0);
}`;

const FRAG = /* glsl */`
varying float vLife;
varying vec3 vColor;
void main(){
  vec2 d = gl_PointCoord - 0.5;
  float r = length(d);
  if(r > 0.5) discard;
  float a = smoothstep(0.5, 0.0, r);                               // soft round dot
  float fade = smoothstep(0.0, 0.12, vLife) * smoothstep(1.0, 0.8, vLife);
  gl_FragColor = vec4(vColor * fade, a * fade);
}`;

export default {
  name: 'PARTICLES', category: 'source', order: 7,
  desc: 'GPU particles — emission shape or image + gravity/swirl/turbulence/drag (audio-reactive)',
  texIns: [{ id: 'src', label: 'IMG' }],
  params: [
    select('count', 'COUNT', ['2K', '8K', '20K', '50K'], 1),
    select('source', 'SOURCE', ['Point', 'Sphere', 'Box', 'Ring', 'Image'], 1),
    slider('size', 'SIZE', 0.3, 8, 2, true),
    slider('speed', 'SPEED', 0, 3, 1, true),
    slider('spread', 'SPREAD', 0.2, 3, 1.2, true),
    slider('burst', 'BURST', 0, 3, 0.8, true),
    slider('gravity', 'GRAVITY', -3, 3, -0.5, true),
    slider('swirl', 'SWIRL', -2, 2, 0.3, true),
    slider('turb', 'TURB', 0, 1.5, 0.25, true),
    slider('drag', 'DRAG', 0, 2, 0.4, true),
    slider('react', 'REACT', 0, 2, 1, true),
    color('col', 'COLOR', '#7fd4ff'),
  ],
  init() {
    const scene = new THREE.Scene();
    const cam = new THREE.PerspectiveCamera(55, 1, 0.05, 100);
    cam.position.set(0, 0, 3.2);
    cam.lookAt(0, 0, 0);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 }, uSize: { value: 2 }, uSpread: { value: 1.2 },
        uBurst: { value: 0.8 }, uGravity: { value: -0.5 }, uSwirl: { value: 0.3 },
        uTurb: { value: 0.25 }, uDrag: { value: 0.4 }, uReact: { value: 1 },
        uBass: { value: 0 }, uSource: { value: 1 }, uAspect: { value: 1 },
        uColor: { value: new THREE.Color('#7fd4ff') }, uSrc: { value: null },
      },
      vertexShader: VERT, fragmentShader: FRAG,
      blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    });
    return { scene, cam, material, points: null, count: -1, t: Math.random() * 50 };
  },
  render(node, engine, ins) {
    const st = node.state, ctx = engine.ctx, a = ctx.audio;
    const count = COUNTS[+node.params.count | 0] || COUNTS[1];
    if (count !== st.count) {
      if (st.points) { st.scene.remove(st.points); st.points.geometry.dispose(); }
      const arr = new Float32Array(count * 3);
      for (let i = 0; i < arr.length; i++) arr[i] = Math.random();
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
      st.points = new THREE.Points(geo, st.material);
      st.points.frustumCulled = false; // positions are computed in the shader
      st.scene.add(st.points);
      st.count = count;
    }
    const u = st.material.uniforms;
    st.t += ctx.dt * engine.pvNode(node, 'speed');
    u.uTime.value = st.t;
    u.uSize.value = engine.pvNode(node, 'size');
    u.uSpread.value = engine.pvNode(node, 'spread');
    u.uBurst.value = engine.pvNode(node, 'burst');
    u.uGravity.value = engine.pvNode(node, 'gravity');
    u.uSwirl.value = engine.pvNode(node, 'swirl');
    u.uTurb.value = engine.pvNode(node, 'turb');
    u.uDrag.value = engine.pvNode(node, 'drag');
    u.uReact.value = engine.pvNode(node, 'react');
    u.uSource.value = +node.params.source | 0;
    u.uAspect.value = engine.width / engine.height;
    u.uBass.value = a ? a.bass : 0;
    u.uColor.value.set(node.params.col);
    u.uSrc.value = (ins && ins[0]) || engine.blackTex;
    st.cam.aspect = engine.width / engine.height;
    st.cam.updateProjectionMatrix();
    const rt = engine.ensureRT(node, 'main', engine.quality3d);
    engine.renderScene(st.scene, st.cam, rt);
    return rt.texture;
  },
  dispose(node) {
    const st = node.state;
    if (!st) return;
    if (st.points) st.points.geometry.dispose();
    if (st.material) st.material.dispose();
  },
};
