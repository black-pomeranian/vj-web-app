// Graph evaluation engine.
//
// Every frame the graph is pulled from the OUT node:
//   CV nodes are evaluated recursively (JS numbers, memoized per frame),
//   texture nodes render into their own render target in dependency order.
// Cycles are prevented at connect time by the editor; a visiting-set guard
// returns black/0 if one slips through.
import * as THREE from '../lib/three.module.js';
import { NODE_TYPES } from './nodes.js';

const QUAD_VERT = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

// prepended to every generic node fragment shader
const FRAG_COMMON = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform vec2 res;
uniform float time;
uniform sampler2D tex0, tex1;
float nhash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float nnoise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(nhash(i), nhash(i + vec2(1,0)), f.x),
             mix(nhash(i + vec2(0,1)), nhash(i + vec2(1,1)), f.x), f.y);
}
float nfbm(vec2 p){
  float v = 0.0, a = 0.5;
  for(int i = 0; i < 5; i++){ v += a * nnoise(p); p *= 2.03; a *= 0.5; }
  return v;
}
`;

const FINAL_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tSrc;
uniform float uGain;
void main(){ gl_FragColor = vec4(texture2D(tSrc, vUv).rgb * uGain, 1.0); }`;

// y-flipped copy so readRenderTargetPixels comes out top-row-first
const PREVIEW_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tSrc;
void main(){ gl_FragColor = vec4(texture2D(tSrc, vec2(vUv.x, 1.0 - vUv.y)).rgb, 1.0); }`;

const VIDEO_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tVid;
uniform vec2 uScale;
void main(){
  vec2 uv = (vUv - 0.5) * uScale + 0.5;
  gl_FragColor = texture2D(tVid, uv);
}`;

const THUMB_W = 96, THUMB_H = 54;

function makeRT(w, h) {
  const rt = new THREE.WebGLRenderTarget(w, h, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
  });
  rt.texture.wrapS = rt.texture.wrapT = THREE.MirroredRepeatWrapping;
  return rt;
}

export class Engine {
  constructor(canvas, width, height, audio) {
    this.width = width;
    this.height = height;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: false });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setSize(width, height, false);
    this.renderer.setClearColor(0x000000, 1);

    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadGeo = new THREE.PlaneGeometry(2, 2);
    this.quadScene = new THREE.Scene();
    this.quadMesh = new THREE.Mesh(this.quadGeo, null);
    this.quadScene.add(this.quadMesh);

    this.blackTex = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    this.blackTex.needsUpdate = true;

    // audio analyser data textures shared by all GEN nodes
    this.fftTex = new THREE.DataTexture(audio.fftData, 64, 1, THREE.RedFormat, THREE.UnsignedByteType);
    this.waveTex = new THREE.DataTexture(audio.waveData, 256, 1, THREE.RedFormat, THREE.UnsignedByteType);
    this.fftTex.magFilter = this.waveTex.magFilter = THREE.LinearFilter;

    this.finalMat = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: this.blackTex }, uGain: { value: 1 } },
      vertexShader: QUAD_VERT, fragmentShader: FINAL_FRAG,
    });
    this.previewMat = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: this.blackTex } },
      vertexShader: QUAD_VERT, fragmentShader: PREVIEW_FRAG,
    });
    this.videoMat = new THREE.ShaderMaterial({
      uniforms: { tVid: { value: null }, uScale: { value: new THREE.Vector2(1, 1) } },
      vertexShader: QUAD_VERT, fragmentShader: VIDEO_FRAG,
    });

    // node thumbnail readback (round-robin, one node per frame)
    this.previewRT = makeRT(THUMB_W, THUMB_H);
    this.previewImg = new ImageData(THUMB_W, THUMB_H);
    this.previewBuf = new Uint8Array(this.previewImg.data.buffer);
    this._thumbIdx = 0;

    this._rtGen = 0;
    this.quality3d = 1; // render scale for 3D nodes (SCENE / PARTICLES); set from settings
    this.ctx = { t: 0, dt: 0, audio, beats: 0, bpm: 120, midi: [] };
  }

  setSize(w, h) {
    this.width = w; this.height = h;
    this.renderer.setSize(w, h, false);
    this._rtGen++; // node RTs are lazily recreated at the new size
  }

  // ---------------------------------------------------------- node helpers
  ensureState(node) {
    if (node.state) return;
    const type = NODE_TYPES[node.type];
    node.state = type.init ? type.init(node, this) : {};
  }

  // scale < 1 renders the node cheaper (upscaled on sample); scale > 1 supersamples.
  // 3D nodes pass engine.quality3d here; other nodes use the default full size.
  ensureRT(node, key, scale = 1) {
    if (!node._rts) node._rts = {};
    const w = Math.max(1, Math.round(this.width * scale));
    const h = Math.max(1, Math.round(this.height * scale));
    let rt = node._rts[key];
    if (rt && rt._gen === this._rtGen && rt.width === w && rt.height === h) return rt;
    if (rt) rt.dispose();
    rt = makeRT(w, h);
    rt._gen = this._rtGen;
    node._rts[key] = rt;
    return rt;
  }

  prepareMat(node) {
    if (node._mat) return node._mat;
    const type = NODE_TYPES[node.type];
    const uniforms = {
      res: { value: new THREE.Vector2(1, 1) },
      time: { value: 0 },
      tex0: { value: this.blackTex },
      tex1: { value: this.blackTex },
    };
    for (const p of type.params) {
      if (p.type === 'slider' || p.type === 'select') uniforms['u_' + p.id] = { value: +p.def || 0 };
      else if (p.type === 'toggle') uniforms['u_' + p.id] = { value: p.def ? 1 : 0 };
      else if (p.type === 'color') uniforms['u_' + p.id] = { value: new THREE.Color(p.def) };
    }
    if (type.extraUniforms) {
      for (const [k, v] of Object.entries(type.extraUniforms)) uniforms[k] = { value: v };
    }
    node._mat = new THREE.ShaderMaterial({
      uniforms, vertexShader: QUAD_VERT, fragmentShader: FRAG_COMMON + type.frag,
    });
    return node._mat;
  }

  applyUniforms(node, mat, ins) {
    const type = NODE_TYPES[node.type];
    const u = mat.uniforms;
    u.res.value.set(this.width, this.height);
    u.time.value = this.ctx.t;
    u.tex0.value = (ins && ins[0]) || this.blackTex;
    u.tex1.value = (ins && ins[1]) || this.blackTex;
    for (const p of type.params) {
      const uu = u['u_' + p.id];
      if (!uu) continue;
      if (p.type === 'slider') uu.value = this.pvNode(node, p.id);
      else if (p.type === 'select') uu.value = +node.params[p.id] || 0;
      else if (p.type === 'toggle') uu.value = node.params[p.id] ? 1 : 0;
      else if (p.type === 'color') uu.value.set(node.params[p.id]);
    }
    if (type.tick) {
      const extra = type.tick(node, this.ctx, (pid) => this.pvNode(node, pid));
      for (const k in extra) if (u[k]) u[k].value = extra[k];
    }
    if (type.extraTex) {
      const extra = type.extraTex(node, this);
      for (const k in extra) if (u[k]) u[k].value = extra[k];
    }
  }

  renderQuad(mat, rt) {
    this.quadMesh.material = mat;
    this.renderer.setRenderTarget(rt);
    this.renderer.render(this.quadScene, this.quadCam);
  }

  renderScene(scene, camera, rt) {
    this.renderer.setRenderTarget(rt);
    this.renderer.render(scene, camera);
  }

  // cover-fit blit for VIDEO / CAMERA nodes
  renderVideoFit(node, video, tex) {
    const va = (video.videoWidth || 16) / (video.videoHeight || 9);
    const ta = this.width / this.height;
    const sc = this.videoMat.uniforms.uScale.value;
    if (va > ta) sc.set(ta / va, 1); else sc.set(1, va / ta);
    this.videoMat.uniforms.tVid.value = tex;
    const rt = this.ensureRT(node, 'main');
    this.renderQuad(this.videoMat, rt);
    return rt.texture;
  }

  // ---------------------------------------------------------- CV evaluation
  // param value: CV input (mapped to the param's range) wins over the slider
  pvNode(node, paramId) {
    const def = NODE_TYPES[node.type].paramsById[paramId];
    const ref = node.inputs['p_' + paramId];
    if (ref && def.cv) {
      const c = Math.max(0, Math.min(1, this.getCv(ref)));
      return def.min + (def.max - def.min) * c;
    }
    return +node.params[paramId];
  }

  getCv(ref) {
    const key = ref.n + ':' + ref.p;
    if (this._cvCache.has(key)) return this._cvCache.get(key);
    const node = this.graph.nodes.get(ref.n);
    if (!node) return 0;
    const type = NODE_TYPES[node.type];
    if (!type || !type.evalCv || this._cvVisiting.has(node.id)) return 0;
    if (node.active === false) { node._cvOuts = null; return 0; } // bypassed CV outputs nothing
    this._cvVisiting.add(node.id);
    this.ensureState(node);
    const outs = type.evalCv(node, this.ctx, {
      pv: (pid) => this.pvNode(node, pid),
      getIn: (pid, def) => (node.inputs[pid] ? this.getCv(node.inputs[pid]) : def),
    });
    this._cvVisiting.delete(node.id);
    for (const k in outs) this._cvCache.set(node.id + ':' + k, outs[k]);
    node._cvOuts = outs; // for the editor's port value LEDs
    return this._cvCache.get(key) || 0;
  }

  // resolve a node input port to its upstream texture (null if unpatched)
  texInput(node, portId) {
    const ref = node.inputs[portId];
    if (!ref) return null;
    const src = this.graph.nodes.get(ref.n);
    return src ? this.evalTex(src) : null;
  }

  // ---------------------------------------------------------- texture evaluation
  evalTex(node) {
    if (this._texCache.has(node.id)) return this._texCache.get(node.id);
    if (this._texVisiting.has(node.id)) return this.blackTex;
    this._texVisiting.add(node.id);
    const type = NODE_TYPES[node.type];
    if (!type) { this._texVisiting.delete(node.id); return this.blackTex; }

    // bypass when inactive: FX / MIX pass their first input through, every other
    // (image-producing) node goes black — i.e. stops rendering.
    if (node.active === false) {
      let tex = this.blackTex;
      if ((type.category === 'fx' || type.category === 'mix') && type.texIns.length) {
        tex = this.texInput(node, type.texIns[0].id) || this.blackTex;
      } else if (type.variadicTex) {
        // pass the lowest-indexed connected input through
        let best = Infinity, key = null;
        const pre = type.variadicTex.id;
        for (const k in node.inputs) {
          if (!k.startsWith(pre) || !node.inputs[k]) continue;
          const i = Number(k.slice(pre.length));
          if (Number.isInteger(i) && i < best) { best = i; key = k; }
        }
        if (key) tex = this.texInput(node, key) || this.blackTex;
      }
      this._texVisiting.delete(node.id);
      this._texCache.set(node.id, tex);
      this._rendered.push({ node, tex });
      return tex;
    }

    this.ensureState(node);
    const ins = type.texIns.map((port) => {
      const ref = node.inputs[port.id];
      if (!ref) return null;
      const src = this.graph.nodes.get(ref.n);
      return src ? this.evalTex(src) : null;
    });
    let tex;
    if (type.render) {
      tex = type.render(node, this, ins);
    } else {
      const mat = this.prepareMat(node);
      this.applyUniforms(node, mat, ins);
      const rt = this.ensureRT(node, 'main');
      this.renderQuad(mat, rt);
      tex = rt.texture;
    }
    this._texVisiting.delete(node.id);
    this._texCache.set(node.id, tex);
    this._rendered.push({ node, tex });
    return tex;
  }

  // ---------------------------------------------------------- 3D object evaluation
  // Pull a THREE.Object3D (mesh / camera / light) from a building-block node,
  // resolving its own object inputs first. Memoized per frame; cycle-guarded.
  evalObj(node) {
    if (this._objCache.has(node.id)) return this._objCache.get(node.id);
    if (this._objVisiting.has(node.id)) return null;
    this._objVisiting.add(node.id);
    const type = NODE_TYPES[node.type];
    let obj = null;
    if (type && type.object3d) {
      this.ensureState(node);
      const ins = (type.objIns || []).map((port) => {
        const ref = node.inputs[port.id];
        if (!ref) return null;
        const src = this.graph.nodes.get(ref.n);
        return src ? this.evalObj(src) : null;
      });
      obj = type.object3d(node, this, ins);
    }
    this._objVisiting.delete(node.id);
    this._objCache.set(node.id, obj);
    return obj;
  }

  // resolve a node input port to its upstream 3D object (used by the SCENE node)
  objInput(node, port) {
    const ref = node.inputs[port];
    if (!ref) return null;
    const src = this.graph.nodes.get(ref.n);
    return src ? this.evalObj(src) : null;
  }

  // ---------------------------------------------------------- frame
  render(graph, ctx) {
    this.graph = graph;
    this.ctx = ctx;
    this._cvCache = this._cvCache || new Map();
    this._texCache = this._texCache || new Map();
    this._objCache = this._objCache || new Map();
    this._cvCache.clear();
    this._texCache.clear();
    this._objCache.clear();
    this._cvVisiting = new Set();
    this._texVisiting = new Set();
    this._objVisiting = new Set();
    this._rendered = [];
    this.fftTex.needsUpdate = true;
    this.waveTex.needsUpdate = true;

    // evaluate every CV node so unpatched modules still animate their LEDs
    const outNode = graph.nodes.get(graph.outId);
    let tex = this.blackTex;
    if (outNode) {
      const ref = outNode.inputs.in;
      if (ref) {
        const src = graph.nodes.get(ref.n);
        if (src) tex = this.evalTex(src);
      }
    }
    // evaluate every node even if unpatched: CV nodes so their LEDs animate,
    // texture nodes so their thumbnail shows the moment they're placed (the OUT
    // node has no shader of its own and is driven above; 3D-building-block nodes
    // are pulled on demand by the SCENE node, not rendered standalone).
    for (const node of graph.nodes.values()) {
      const type = NODE_TYPES[node.type];
      if (!type) continue;
      if (type.evalCv) this.getCv({ n: node.id, p: type.cvOuts[0].id });
      else if (type.kind === 'tex' && node.id !== graph.outId) this.evalTex(node);
    }

    const master = outNode ? this.pvNode(outNode, 'master') : 1;
    this.finalMat.uniforms.tSrc.value = tex;
    this.finalMat.uniforms.uGain.value = master;
    this.renderQuad(this.finalMat, null);

    this._updateThumb();
  }

  // one node thumbnail per frame (GPU -> canvas readback is throttled this way)
  _updateThumb() {
    const list = this._rendered.filter((r) => r.node._thumbCtx);
    if (!list.length) return;
    this._thumbIdx = (this._thumbIdx + 1) % list.length;
    const { node, tex } = list[this._thumbIdx];
    this.previewMat.uniforms.tSrc.value = tex;
    this.renderQuad(this.previewMat, this.previewRT);
    this.renderer.setRenderTarget(null);
    this.renderer.readRenderTargetPixels(this.previewRT, 0, 0, THUMB_W, THUMB_H, this.previewBuf);
    node._thumbCtx.putImageData(this.previewImg, 0, 0);
  }

  disposeNode(node) {
    const type = NODE_TYPES[node.type];
    if (type.dispose) type.dispose(node);
    if (node._rts) for (const k in node._rts) node._rts[k].dispose();
    if (node._mat) node._mat.dispose();
    node._rts = null;
    node._mat = null;
    node._thumbCtx = null;
  }
}
