// Rendering pipeline:
//   deck A source -> rtA ┐
//                        ├ mix (crossfade) -> rtMix -> FX pass (+feedback) -> rtOut -> canvas
//   deck B source -> rtB ┘
import * as THREE from '../lib/three.module.js';
import { SHADER_HEADER, SHADER_VERTEX, SHADERS, THREE_SCENES } from './sources.js';

const QUAD_VERT = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const MIX_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tA, tB;
uniform float xfade;
uniform float mode; // 0 mix, 1 add, 2 multiply, 3 screen, 4 difference
void main(){
  vec3 a = texture2D(tA, vUv).rgb;
  vec3 b = texture2D(tB, vUv).rgb;
  vec3 col;
  if(mode < 0.5){
    col = mix(a, b, xfade);
  } else if(mode < 1.5){
    col = a + b * xfade;
  } else if(mode < 2.5){
    col = a * mix(vec3(1.0), b, xfade); // fade toward multiply's neutral (white)
  } else if(mode < 3.5){
    col = 1.0 - (1.0 - a) * (1.0 - b * xfade);
  } else {
    col = abs(a - b * xfade);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const FX_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tSrc, tPrev, tText, tLut;
uniform vec2 res;
uniform float time, master, blackout, zoom;
uniform float amtRgb, amtKaleido, amtPixel, strobePhase, lutMix;
uniform float amtBlur, amtGlitch, amtShake, amtPosterize, amtVignette;
uniform float enInvert, enMirror, enKaleido, enRgb, enPixel, enStrobe, enBw, enFeedback, enText, enLut;
uniform float enBlur, enGlitch, enShake, enPosterize, enVignette, enEdge;

float fxhash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

vec2 kaleido(vec2 uv, float n){
  float aspect = res.x / res.y;
  vec2 p = uv - 0.5;
  p.x *= aspect;
  float a = atan(p.y, p.x);
  float r = length(p);
  float seg = 6.28318530 / n;
  a = abs(mod(a, seg) - seg * 0.5);
  p = r * vec2(cos(a), sin(a));
  p.x /= aspect;
  return p + 0.5;
}

void main(){
  vec2 uv = vUv;
  uv = (uv - 0.5) / max(zoom, 0.05) + 0.5;
  if(enShake > 0.5){
    float st = floor(time * 24.0);
    uv += (vec2(fxhash(vec2(st, 1.0)), fxhash(vec2(st, 7.0))) - 0.5) * amtShake * 0.09;
  }
  if(enGlitch > 0.5){
    float seg = floor(uv.y * 20.0);
    float gt = floor(time * 14.0);
    float h = fxhash(vec2(seg, gt));
    if(h > 1.0 - amtGlitch * 0.45) uv.x += (fxhash(vec2(seg, gt + 3.0)) - 0.5) * amtGlitch * 0.4;
  }
  if(enMirror > 0.5) uv.x = uv.x > 0.5 ? 1.0 - uv.x : uv.x;
  if(enKaleido > 0.5) uv = kaleido(uv, floor(2.0 + amtKaleido * 10.0));
  if(enPixel > 0.5){
    float px = mix(220.0, 14.0, amtPixel);
    vec2 g = vec2(px, px * res.y / res.x);
    uv = (floor(uv * g) + 0.5) / g;
  }
  vec3 col;
  if(enRgb > 0.5){
    float an = time * 1.7;
    vec2 off = amtRgb * 0.035 * vec2(cos(an), sin(an) * 0.4);
    col.r = texture2D(tSrc, uv + off).r;
    col.g = texture2D(tSrc, uv).g;
    col.b = texture2D(tSrc, uv - off).b;
  } else {
    col = texture2D(tSrc, uv).rgb;
  }
  if(enBlur > 0.5){
    // 13-tap two-ring disc blur
    vec2 rad = (1.0 + amtBlur * amtBlur * 30.0) / res;
    vec3 acc = col;
    for(int i = 0; i < 6; i++){
      float an = 1.0471976 * float(i);
      vec2 o = vec2(cos(an), sin(an));
      acc += texture2D(tSrc, uv + o * rad).rgb;
      acc += texture2D(tSrc, uv - o * rad * 0.5).rgb;
    }
    col = acc / 13.0;
  }
  if(enEdge > 0.5){
    // sobel edge detect -> white lines on black
    vec2 e = 1.5 / res;
    float tl = dot(texture2D(tSrc, uv + vec2(-e.x,  e.y)).rgb, vec3(0.333));
    float tc = dot(texture2D(tSrc, uv + vec2( 0.0,  e.y)).rgb, vec3(0.333));
    float tr = dot(texture2D(tSrc, uv + vec2( e.x,  e.y)).rgb, vec3(0.333));
    float ml = dot(texture2D(tSrc, uv + vec2(-e.x,  0.0)).rgb, vec3(0.333));
    float mr = dot(texture2D(tSrc, uv + vec2( e.x,  0.0)).rgb, vec3(0.333));
    float bl = dot(texture2D(tSrc, uv + vec2(-e.x, -e.y)).rgb, vec3(0.333));
    float bc = dot(texture2D(tSrc, uv + vec2( 0.0, -e.y)).rgb, vec3(0.333));
    float br = dot(texture2D(tSrc, uv + vec2( e.x, -e.y)).rgb, vec3(0.333));
    float gx = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl);
    float gy = (tl + 2.0 * tc + tr) - (bl + 2.0 * bc + br);
    col = vec3(clamp(length(vec2(gx, gy)) * 2.0, 0.0, 1.0));
  }
  if(enLut > 0.5){
    // gradient-map color grade: luminance indexes the LUT gradient
    float lum = dot(col, vec3(0.299, 0.587, 0.114));
    vec3 graded = texture2D(tLut, vec2(clamp(lum, 0.005, 0.995), 0.5)).rgb;
    col = mix(col, graded, lutMix);
  }
  if(enBw > 0.5) col = vec3(dot(col, vec3(0.299, 0.587, 0.114)));
  if(enInvert > 0.5) col = 1.0 - col;
  if(enPosterize > 0.5){
    float lv = mix(10.0, 2.0, amtPosterize);
    col = floor(col * lv + 0.5) / lv;
  }
  if(enText > 0.5){
    // overlay keeps chosen color (after B&W/invert), but strobe/trails still apply
    vec4 txt = texture2D(tText, vUv);
    col = mix(col, txt.rgb, txt.a);
  }
  if(enStrobe > 0.5) col *= step(0.5, fract(strobePhase));
  if(enFeedback > 0.5){
    vec2 fuv = (vUv - 0.5) * 0.988 + 0.5;
    vec3 pv = texture2D(tPrev, fuv).rgb;
    col = max(col, pv * 0.90);
  }
  if(enVignette > 0.5){
    vec2 q = (vUv - 0.5) * vec2(res.x / res.y, 1.0);
    col *= smoothstep(1.6, mix(1.4, 0.3, amtVignette), length(q));
  }
  col *= master * (1.0 - blackout);
  gl_FragColor = vec4(col, 1.0);
}`;

const COPY_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tSrc;
void main(){ gl_FragColor = texture2D(tSrc, vUv); }`;

const VIDEO_FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform sampler2D tVid;
uniform vec2 uScale;
void main(){
  vec2 uv = (vUv - 0.5) * uScale + 0.5;
  gl_FragColor = texture2D(tVid, uv);
}`;

function makeRT(w, h) {
  const rt = new THREE.WebGLRenderTarget(w, h, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: true,
  });
  rt.texture.wrapS = rt.texture.wrapT = THREE.MirroredRepeatWrapping;
  return rt;
}

export class Mixer {
  constructor(canvas, width, height, audio) {
    this.audio = audio;
    this.width = width; this.height = height;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: false });
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.renderer.setSize(width, height, false);
    this.renderer.setClearColor(0x000000, 1);

    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quadGeo = new THREE.PlaneGeometry(2, 2);

    // data textures fed from the audio analyser
    this.fftTex = new THREE.DataTexture(audio.fftData, 64, 1, THREE.RedFormat, THREE.UnsignedByteType);
    this.waveTex = new THREE.DataTexture(audio.waveData, 256, 1, THREE.RedFormat, THREE.UnsignedByteType);
    this.fftTex.magFilter = this.waveTex.magFilter = THREE.LinearFilter;

    // shared audio/animation uniforms for generative shaders
    this.shaderUniforms = {
      iTime: { value: 0 },
      iResolution: { value: new THREE.Vector2(width, height) },
      uBass: { value: 0 }, uMid: { value: 0 }, uTreble: { value: 0 },
      uLevel: { value: 0 }, uBeat: { value: 0 },
      uSpeed: { value: 1 }, uReact: { value: 1 },
      uFFT: { value: this.fftTex }, uWave: { value: this.waveTex },
    };

    // one fullscreen-quad scene reused for every shader source
    this.shaderScene = new THREE.Scene();
    this.shaderMesh = new THREE.Mesh(this.quadGeo, null);
    this.shaderScene.add(this.shaderMesh);
    this.shaderMaterials = SHADERS.map((s) => new THREE.ShaderMaterial({
      uniforms: this.shaderUniforms,
      vertexShader: SHADER_VERTEX,
      fragmentShader: SHADER_HEADER + s.frag,
    }));

    // three.js scenes (instantiated once)
    this.threeScenes = THREE_SCENES.map((d) => d.make());

    // video quad
    this.videoMat = new THREE.ShaderMaterial({
      uniforms: { tVid: { value: null }, uScale: { value: new THREE.Vector2(1, 1) } },
      vertexShader: QUAD_VERT, fragmentShader: VIDEO_FRAG,
    });
    this.videoScene = new THREE.Scene();
    this.videoScene.add(new THREE.Mesh(this.quadGeo, this.videoMat));

    // mix pass
    this.mixMat = new THREE.ShaderMaterial({
      uniforms: { tA: { value: null }, tB: { value: null }, xfade: { value: 0.5 }, mode: { value: 0 } },
      vertexShader: QUAD_VERT, fragmentShader: MIX_FRAG,
    });
    this.mixScene = new THREE.Scene();
    this.mixScene.add(new THREE.Mesh(this.quadGeo, this.mixMat));

    // text overlay canvas (drawn from main.js, sampled in the FX pass)
    this.textCanvas = document.createElement('canvas');
    this.textCanvas.width = 1920;
    this.textCanvas.height = 1080;
    this.textTex = new THREE.CanvasTexture(this.textCanvas);
    this.textTex.minFilter = THREE.LinearFilter;
    this.textTex.magFilter = THREE.LinearFilter;

    // LUT gradient canvas (drawn from main.js, indexed by luminance in the FX pass)
    this.lutCanvas = document.createElement('canvas');
    this.lutCanvas.width = 256;
    this.lutCanvas.height = 4;
    this.lutTex = new THREE.CanvasTexture(this.lutCanvas);
    this.lutTex.minFilter = THREE.LinearFilter;
    this.lutTex.magFilter = THREE.LinearFilter;
    this.lutTex.wrapS = THREE.ClampToEdgeWrapping;

    // fx pass
    this.fxMat = new THREE.ShaderMaterial({
      uniforms: {
        tSrc: { value: null }, tPrev: { value: null }, tText: { value: this.textTex }, tLut: { value: this.lutTex },
        lutMix: { value: 1 },
        res: { value: new THREE.Vector2(width, height) },
        time: { value: 0 }, master: { value: 1 }, blackout: { value: 0 }, zoom: { value: 1 },
        amtRgb: { value: 0.3 }, amtKaleido: { value: 0.5 }, amtPixel: { value: 0.4 }, strobePhase: { value: 0 },
        amtBlur: { value: 0.5 }, amtGlitch: { value: 0.5 }, amtShake: { value: 0.5 },
        amtPosterize: { value: 0.5 }, amtVignette: { value: 0.6 },
        enInvert: { value: 0 }, enMirror: { value: 0 }, enKaleido: { value: 0 }, enRgb: { value: 0 },
        enPixel: { value: 0 }, enStrobe: { value: 0 }, enBw: { value: 0 }, enFeedback: { value: 0 },
        enText: { value: 0 }, enLut: { value: 0 },
        enBlur: { value: 0 }, enGlitch: { value: 0 }, enShake: { value: 0 },
        enPosterize: { value: 0 }, enVignette: { value: 0 }, enEdge: { value: 0 },
      },
      vertexShader: QUAD_VERT, fragmentShader: FX_FRAG,
    });
    this.fxScene = new THREE.Scene();
    this.fxScene.add(new THREE.Mesh(this.quadGeo, this.fxMat));

    // copy pass (rtOut -> canvas)
    this.copyMat = new THREE.ShaderMaterial({
      uniforms: { tSrc: { value: null } },
      vertexShader: QUAD_VERT, fragmentShader: COPY_FRAG,
    });
    this.copyScene = new THREE.Scene();
    this.copyScene.add(new THREE.Mesh(this.quadGeo, this.copyMat));

    this._createTargets(width, height);
  }

  _createTargets(w, h) {
    for (const k of ['rtA', 'rtB', 'rtMix', 'rtOut0', 'rtOut1']) {
      if (this[k]) this[k].dispose();
      this[k] = makeRT(w, h);
    }
    this._ping = 0;
  }

  setSize(w, h) {
    this.width = w; this.height = h;
    this.renderer.setSize(w, h, false);
    this._createTargets(w, h);
    this.shaderUniforms.iResolution.value.set(w, h);
    this.fxMat.uniforms.res.value.set(w, h);
  }

  // slot: {type:'shader'|'three'|'video', index?, video?, videoTex?} or null
  _renderDeck(slot, rt, t, dt, audioScaled, speed) {
    this.renderer.setRenderTarget(rt);
    if (!slot) {
      this.renderer.setClearColor(0x000000, 1);
      this.renderer.clear();
      this.renderer.setRenderTarget(null);
      return;
    }
    if (slot.type === 'shader') {
      this.shaderMesh.material = this.shaderMaterials[slot.index];
      this.renderer.render(this.shaderScene, this.quadCam);
    } else if (slot.type === 'three') {
      const s = this.threeScenes[slot.index];
      if (!s._updatedThisFrame) {
        s.update(t, dt, audioScaled, speed);
        s._updatedThisFrame = true;
      }
      this.renderer.render(s.scene, s.camera);
    } else if (slot.type === 'video' && slot.videoTex) {
      const v = slot.video;
      // cover-fit crop
      const va = (v.videoWidth || 16) / (v.videoHeight || 9);
      const ta = this.width / this.height;
      const sc = this.videoMat.uniforms.uScale.value;
      if (va > ta) sc.set(ta / va, 1); else sc.set(1, va / ta);
      this.videoMat.uniforms.tVid.value = slot.videoTex;
      this.renderer.render(this.videoScene, this.quadCam);
    }
    this.renderer.setRenderTarget(null);
  }

  render(state, t, dt) {
    const a = this.audio;
    const react = state.react;
    // audio values pre-scaled by reactivity for three.js scenes
    const audioScaled = {
      bass: a.bass * react, mid: a.mid * react, treble: a.treble * react,
      level: a.level * react, beat: a.beat * Math.min(react, 1.5),
    };

    // update shared shader uniforms
    const u = this.shaderUniforms;
    u.iTime.value = t;
    u.uBass.value = a.bass; u.uMid.value = a.mid; u.uTreble.value = a.treble;
    u.uLevel.value = a.level; u.uBeat.value = a.beat;
    u.uSpeed.value = state.speed; u.uReact.value = react;
    this.fftTex.needsUpdate = true;
    this.waveTex.needsUpdate = true;

    for (const s of this.threeScenes) s._updatedThisFrame = false;

    // deck renders
    this._renderDeck(state.deckSource.A, this.rtA, t, dt, audioScaled, state.speed);
    this._renderDeck(state.deckSource.B, this.rtB, t, dt, audioScaled, state.speed);

    // mix
    this.mixMat.uniforms.tA.value = this.rtA.texture;
    this.mixMat.uniforms.tB.value = this.rtB.texture;
    this.mixMat.uniforms.xfade.value = state.xfade;
    this.mixMat.uniforms.mode.value = state.blendMode || 0;
    this.renderer.setRenderTarget(this.rtMix);
    this.renderer.render(this.mixScene, this.quadCam);

    // fx (+feedback ping-pong)
    const outRT = this._ping === 0 ? this.rtOut0 : this.rtOut1;
    const prevRT = this._ping === 0 ? this.rtOut1 : this.rtOut0;
    const f = this.fxMat.uniforms;
    f.tSrc.value = this.rtMix.texture;
    f.tPrev.value = prevRT.texture;
    f.time.value = t;
    f.master.value = state.master;
    f.blackout.value = state.blackout ? 1 : 0;
    f.zoom.value = state.zoom;
    f.amtRgb.value = state.amtRgb;
    f.amtKaleido.value = state.amtKaleido;
    f.amtPixel.value = state.amtPixel;
    f.strobePhase.value = state.strobePhase !== undefined ? state.strobePhase : t * (2 + 16 * state.strobeSpeed);
    f.enInvert.value = state.fx.invert ? 1 : 0;
    f.enMirror.value = state.fx.mirror ? 1 : 0;
    f.enKaleido.value = state.fx.kaleido ? 1 : 0;
    f.enRgb.value = state.fx.rgb ? 1 : 0;
    f.enPixel.value = state.fx.pixel ? 1 : 0;
    f.enStrobe.value = state.fx.strobe ? 1 : 0;
    f.enBw.value = state.fx.bw ? 1 : 0;
    f.enFeedback.value = state.fx.feedback ? 1 : 0;
    f.enBlur.value = state.fx.blur ? 1 : 0;
    f.enGlitch.value = state.fx.glitch ? 1 : 0;
    f.enShake.value = state.fx.shake ? 1 : 0;
    f.enPosterize.value = state.fx.posterize ? 1 : 0;
    f.enVignette.value = state.fx.vignette ? 1 : 0;
    f.enEdge.value = state.fx.edge ? 1 : 0;
    f.amtBlur.value = state.amtBlur;
    f.amtGlitch.value = state.amtGlitch;
    f.amtShake.value = state.amtShake;
    f.amtPosterize.value = state.amtPosterize;
    f.amtVignette.value = state.amtVignette;
    f.enText.value = state.textOn ? 1 : 0;
    f.enLut.value = state.lutOn ? 1 : 0;
    f.lutMix.value = state.lutMix !== undefined ? state.lutMix : 1;
    this.renderer.setRenderTarget(outRT);
    this.renderer.render(this.fxScene, this.quadCam);
    this._ping = 1 - this._ping;

    // blit to canvas
    this.copyMat.uniforms.tSrc.value = outRT.texture;
    this.renderer.setRenderTarget(null);
    this.renderer.render(this.copyScene, this.quadCam);
  }

  makeVideoTexture(video) {
    const tex = new THREE.VideoTexture(video);
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    return tex;
  }
}
