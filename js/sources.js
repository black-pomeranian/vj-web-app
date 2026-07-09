// Generative sources: GLSL fullscreen shaders + Three.js scenes.
// All receive audio uniforms: uBass/uMid/uTreble/uLevel/uBeat (0..1),
// uReact (reactivity gain), uSpeed, plus uFFT / uWave data textures.
import * as THREE from '../lib/three.module.js';

export const SHADER_HEADER = /* glsl */`
precision highp float;
varying vec2 vUv;
uniform float iTime;
uniform vec2  iResolution;
uniform float uBass, uMid, uTreble, uLevel, uBeat, uSpeed, uReact;
uniform sampler2D uFFT;
uniform sampler2D uWave;

float hash21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise2(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1,0)), f.x),
             mix(hash21(i + vec2(0,1)), hash21(i + vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for(int i = 0; i < 5; i++){ v += a * noise2(p); p *= 2.03; a *= 0.5; }
  return v;
}
vec3 pal(float t){ return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67))); }
`;

export const SHADER_VERTEX = /* glsl */`
varying vec2 vUv;
void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const SHADERS = [
  {
    name: 'PLASMA',
    frag: /* glsl */`
void main(){
  vec2 p = (vUv - 0.5) * vec2(iResolution.x / iResolution.y, 1.0);
  float t = iTime * uSpeed;
  float b = uBass * uReact;
  float v = sin(p.x * 6.0 + t)
          + sin(p.y * 6.0 + t * 1.3)
          + sin((p.x + p.y) * 6.0 + t * 0.7)
          + sin(length(p) * 12.0 - t * 2.0 + b * 8.0);
  v *= 0.25;
  vec3 col = pal(v + t * 0.03);
  col *= 0.6 + 0.8 * b + 0.4 * uBeat;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    name: 'TUNNEL',
    frag: /* glsl */`
void main(){
  vec2 p = (vUv - 0.5) * vec2(iResolution.x / iResolution.y, 1.0);
  float a = atan(p.y, p.x);
  float r = length(p) + 1e-4;
  float t = iTime * uSpeed;
  float b = uBass * uReact;
  float z = 0.3 / r + t * 1.5;
  float stripes = sin(z * 6.28318) * (0.6 + 0.4 * sin(a * 8.0 + t));
  float glow = smoothstep(-0.2, 0.9, stripes);
  vec3 col = mix(vec3(0.04, 0.0, 0.15), vec3(0.1, 0.9, 1.0), glow);
  col += vec3(1.0, 0.25, 0.6) * uBeat * smoothstep(0.5, 0.0, r);
  col *= smoothstep(0.0, 0.12, r);
  col *= 0.7 + b * 1.5;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    name: 'RINGS',
    frag: /* glsl */`
void main(){
  vec2 p = (vUv - 0.5) * vec2(iResolution.x / iResolution.y, 1.0);
  float r = length(p);
  float t = iTime * uSpeed;
  float b = uBass * uReact;
  float ring = fract(r * 5.0 - t * 1.2);
  float d = abs(ring - 0.5);
  float w = 0.08 + b * 0.25;
  float line = smoothstep(w, 0.0, d);
  float idx = floor(r * 5.0 - t * 1.2);
  vec3 col = line * pal(idx * 0.13 + t * 0.05);
  col += pal(t * 0.1) * uBeat * smoothstep(0.25, 0.0, r);
  col *= 0.7 + uLevel * uReact;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    name: 'SPECTRUM',
    frag: /* glsl */`
void main(){
  vec2 uv = vUv;
  float bands = 32.0;
  float i = floor(uv.x * bands);
  float f = texture2D(uFFT, vec2((i + 0.5) / bands, 0.5)).r;
  f = pow(f, 1.3) * (0.4 + 0.6 * uReact);
  float d = abs(uv.y - 0.5);
  float gap = step(0.06, fract(uv.x * bands)) * step(fract(uv.x * bands), 0.94);
  float bar = step(d, f * 0.5) * gap;
  vec3 col = bar * mix(vec3(0.0, 1.0, 0.8), vec3(1.0, 0.1, 0.5), d * 2.0 + 0.2 * sin(iTime * uSpeed));
  col += bar * uBeat * 0.6;
  col += (1.0 - bar) * smoothstep(0.02, 0.0, abs(d - f * 0.5)) * gap * vec3(1.0);
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    name: 'WAVEFORM',
    frag: /* glsl */`
void main(){
  vec2 uv = vUv;
  float w = texture2D(uWave, vec2(uv.x, 0.5)).r * 2.0 - 1.0;
  float amp = 0.08 + 0.35 * uReact;
  float y = 0.5 + w * amp;
  float d = abs(uv.y - y);
  float line = smoothstep(0.015, 0.0, d) + 0.35 * smoothstep(0.12, 0.0, d);
  vec3 col = line * mix(vec3(0.1, 1.0, 0.6), vec3(1.0, 0.2, 0.9), uBeat);
  // faint grid
  vec2 g = abs(fract(uv * vec2(16.0, 9.0)) - 0.5);
  col += smoothstep(0.03, 0.0, min(g.x, g.y)) * vec3(0.05, 0.1, 0.12);
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    name: 'STARFIELD',
    frag: /* glsl */`
void main(){
  vec2 p = (vUv - 0.5) * vec2(iResolution.x / iResolution.y, 1.0);
  float t = iTime * uSpeed * (1.0 + uBass * uReact * 2.5);
  vec3 col = vec3(0.0);
  for(int i = 0; i < 4; i++){
    float fi = float(i);
    float z = fract(t * 0.12 + fi * 0.25);
    float scale = mix(10.0, 0.5, z);
    float fade = z * smoothstep(1.0, 0.8, z);
    vec2 g = p * scale + fi * 17.0;
    vec2 id = floor(g);
    vec2 gv = fract(g) - 0.5;
    float h = hash21(id);
    vec2 off = (vec2(hash21(id + 3.1), hash21(id + 7.7)) - 0.5) * 0.8;
    float d = length(gv - off);
    float star = smoothstep(0.08, 0.0, d) * step(0.7, h);
    col += star * fade * mix(vec3(0.5, 0.7, 1.0), vec3(1.0), h);
  }
  col *= 1.0 + uBeat * 1.5;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    name: 'KALEIDO FLOW',
    frag: /* glsl */`
void main(){
  vec2 p = (vUv - 0.5) * vec2(iResolution.x / iResolution.y, 1.0);
  float t = iTime * uSpeed * 0.4;
  float seg = 6.28318 / 6.0;
  float a = atan(p.y, p.x);
  float r = length(p);
  a = abs(mod(a, seg) - seg * 0.5);
  p = r * vec2(cos(a), sin(a));
  float m = uMid * uReact;
  float n = fbm(p * 3.0 + vec2(t, -t * 0.7) + fbm(p * 5.0 - t) * (1.0 + m * 2.0));
  vec3 col = pal(n + t * 0.15 + uBass * uReact * 0.3);
  col *= smoothstep(1.2, 0.2, r);
  col *= 0.5 + n + uBeat * 0.5;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  // ============ MONO COLLECTION ============
  // Monochrome / solid / fashion-runway aesthetic. No psychedelia.
  {
    name: 'MONO STRIPE',
    frag: /* glsl */`
void main(){
  vec2 p = (vUv - 0.5) * vec2(iResolution.x / iResolution.y, 1.0);
  float t = iTime * uSpeed;
  float ang = t * 0.4;
  float x = p.x * cos(ang) - p.y * sin(ang);
  float freq = 4.0 + 2.0 * sin(t * 0.5);
  float duty = clamp(0.5 + 0.3 * sin(t * 0.7) + uBass * uReact * 0.3, 0.1, 0.9);
  float f = fract(x * freq - t * 1.2);
  float aa = fwidth(f) * 1.5;
  float s = smoothstep(duty + aa, duty - aa, f);
  // gradient inside the stripe + soft ambient ramp in the dark
  float bright = mix(0.5, 1.0, smoothstep(duty, 0.0, f));
  float bg = 0.08 + 0.12 * smoothstep(duty, 1.0, f);
  float v = mix(bg, bright, s) * (0.8 + 0.35 * vUv.y);
  gl_FragColor = vec4(vec3(v), 1.0);
}`,
  },
  {
    name: 'RUNWAY',
    frag: /* glsl */`
void main(){
  vec2 p = (vUv - 0.5) * vec2(iResolution.x / iResolution.y, 1.0);
  float t = iTime * uSpeed;
  p.x += sin(t * 0.9) * 0.15;
  vec3 col = vec3(0.0);
  // perspective catwalk floor
  float horizon = 0.15;
  if(p.y < horizon){
    float z = horizon - p.y + 1e-4;
    float depth = 0.22 / z;
    float xw = p.x * depth;
    // runway strip
    float strip = smoothstep(0.62, 0.58, abs(xw));
    float fog = smoothstep(0.0, 0.5, z);
    col += strip * fog * vec3(0.85);
    // cross seams moving toward viewer
    float seam = smoothstep(0.06, 0.0, abs(fract(depth * 0.6 + t * 3.5) - 0.5)) * strip;
    col -= seam * fog * 0.5;
    // edge lights: dashes blinking on the beat
    float edge = smoothstep(0.045, 0.0, abs(abs(xw) - 0.7));
    float dash = step(0.5, fract(depth * 1.2 + t * 3.5));
    col += edge * dash * fog * (0.6 + uBeat * 1.2);
  } else {
    // back light gate: vertical bars above the horizon
    float bar = smoothstep(0.025, 0.015, abs(fract(p.x * 3.0 + 0.5) - 0.5) - 0.02);
    float fade = smoothstep(0.75, horizon, p.y);
    col += bar * fade * (0.25 + uBass * uReact * 0.6);
    col += smoothstep(0.1, 0.0, p.y - horizon) * 0.3;
  }
  // central haze gradient
  col += vec3(0.09) * smoothstep(0.9, 0.0, abs(p.y)) * smoothstep(1.2, 0.0, abs(p.x));
  col = clamp(col, 0.0, 1.0);
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    name: 'BLINDS',
    frag: /* glsl */`
void main(){
  vec2 uv = vUv;
  float t = iTime * uSpeed;
  float n = 9.0;
  float f = fract(uv.y * n);
  // each slat opens with a slight cascade delay
  float idx = floor(uv.y * n);
  float open = clamp(0.1 + 0.85 * (0.5 + 0.5 * sin(t * 2.4 - idx * 0.6)) + uBass * uReact * 0.35, 0.0, 0.97);
  float aa = fwidth(f) * 1.5;
  float slat = smoothstep(open + aa, open - aa, abs(f - 0.5) * 2.0);
  // gradient across each slat + dim ambient in the gap
  float v = (1.0 - slat) * mix(0.5, 1.0, f) + slat * (0.06 + 0.08 * uv.y);
  gl_FragColor = vec4(vec3(v), 1.0);
}`,
  },
  {
    name: 'BARCODE',
    frag: /* glsl */`
void main(){
  vec2 uv = vUv;
  float t = iTime * uSpeed;
  // re-randomize on a musical grid, faster when the beat hits
  float seed = floor(t * 5.0) + floor(uBeat * 3.0) * 7.0;
  float n = 64.0;
  float id = floor(uv.x * n);
  float h = hash21(vec2(id, seed));
  float bar = step(0.5 + 0.2 * sin(t * 0.2), h);
  // vertical crop band for elegance
  float band = step(abs(uv.y - 0.5), 0.18 + 0.14 * sin(t * 1.3) + uBass * uReact * 0.25);
  // per-bar luminance + horizontal ramp + faint bg
  float lum = mix(0.4, 1.0, hash21(vec2(id, seed + 41.0)));
  float v = bar * band * lum * (0.75 + 0.4 * uv.x) + (1.0 - bar * band) * 0.06;
  gl_FragColor = vec4(vec3(v), 1.0);
}`,
  },
  {
    name: 'CHECKER FLIP',
    frag: /* glsl */`
void main(){
  vec2 p = (vUv - 0.5) * vec2(iResolution.x / iResolution.y, 1.0);
  float t = iTime * uSpeed;
  float ra = t * 0.35;
  p = vec2(p.x * cos(ra) - p.y * sin(ra), p.x * sin(ra) + p.y * cos(ra));
  float n = 6.0;
  vec2 g = floor((p + 0.5) * n);
  vec2 cf = fract((p + 0.5) * n);
  float c = mod(g.x + g.y, 2.0);
  // inversion wave sweeping diagonally
  float wave = step(0.0, sin((g.x + g.y) * 0.7 - t * 5.0 - uBass * uReact * 4.0));
  float v = abs(c - wave);
  // diagonal gradient inside each cell
  v = v * mix(0.5, 1.0, (cf.x + cf.y) * 0.5) + (1.0 - v) * 0.07;
  gl_FragColor = vec4(vec3(v), 1.0);
}`,
  },
  {
    name: 'HALFTONE',
    frag: /* glsl */`
void main(){
  vec2 p = (vUv - 0.5) * vec2(iResolution.x / iResolution.y, 1.0);
  float t = iTime * uSpeed;
  p += vec2(t * 0.35, -t * 0.22);
  float n = 26.0;
  vec2 g = fract(p * n) - 0.5;
  vec2 id = floor(p * n);
  // dot size follows a diagonal gradient wave + bass
  float wave = 0.5 + 0.5 * sin((id.x + id.y) * 0.28 - t * 4.0);
  float r = wave * (0.28 + uBass * uReact * 0.22);
  float d = length(g);
  float aa = fwidth(d) * 1.5;
  float dot_ = smoothstep(r + aa, r - aa, d);
  // shaded dots + soft ambient ramp
  float v = dot_ * mix(1.0, 0.45, d / max(r, 1e-3)) + (1.0 - dot_) * (0.05 + 0.1 * vUv.y);
  gl_FragColor = vec4(vec3(v), 1.0);
}`,
  },
  {
    name: 'FRAME LOOP',
    frag: /* glsl */`
void main(){
  vec2 p = (vUv - 0.5) * vec2(iResolution.x / iResolution.y, 1.0);
  float t = iTime * uSpeed;
  float ra = sin(t * 0.7) * 0.6;
  p = vec2(p.x * cos(ra) - p.y * sin(ra), p.x * sin(ra) + p.y * cos(ra));
  // rectangular distance (Chebyshev, aspect-kept)
  float d = max(abs(p.x) / 1.35, abs(p.y)) + 1e-4;
  float f = fract(log(d) * 1.6 - t * 1.4);
  float w = 0.06 + uBass * uReact * 0.1;
  float aa = fwidth(f) * 1.5;
  float line = smoothstep(w + aa, w - aa, abs(f - 0.5));
  // fade very center and outside
  line *= smoothstep(0.015, 0.06, d);
  // brighter toward the outside + center glow
  float v = line * mix(0.45, 1.0, smoothstep(0.0, 0.9, d)) + 0.12 * smoothstep(0.6, 0.0, d);
  gl_FragColor = vec4(vec3(v), 1.0);
}`,
  },
  {
    name: 'ARC SWEEP',
    frag: /* glsl */`
void main(){
  vec2 p = (vUv - 0.5) * vec2(iResolution.x / iResolution.y, 1.0);
  float t = iTime * uSpeed;
  float a = atan(p.y, p.x);
  float r = length(p);
  vec3 col = vec3(0.0);
  // thin concentric circles
  float ring = smoothstep(0.02, 0.0, abs(fract(r * 4.0 + 0.5) - 0.5) - 0.02);
  col += ring * 0.22 * smoothstep(1.0, 0.2, r);
  // rotating sweep with trailing fade
  float sweep = fract(a / 6.28318 - t * 0.9);
  col += pow(1.0 - sweep, 6.0) * smoothstep(0.95, 0.9, r) * step(r, 0.9) * (0.5 + uMid * uReact * 0.8);
  // beat flash: thin expanding circle
  float pr = fract(t * 1.4);
  col += smoothstep(0.012, 0.0, abs(r - pr)) * (1.0 - pr) * (0.3 + uBeat * 1.4);
  // radial ambient gradient
  col += vec3(0.08) * smoothstep(1.0, 0.0, r);
  col = clamp(col, 0.0, 1.0);
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    name: 'GRID FLASH',
    frag: /* glsl */`
void main(){
  vec2 uv = vUv;
  float t = iTime * uSpeed;
  vec2 n = vec2(8.0, 5.0);
  vec2 id = floor(uv * n);
  vec2 g = fract(uv * n);
  float seed = floor(t * 6.0);
  float h = hash21(id + seed * 13.7);
  float on = step(0.82 - uBass * uReact * 0.25 - uBeat * 0.2, h);
  // solid cell with hairline gap
  float gap = step(0.03, g.x) * step(g.x, 0.97) * step(0.04, g.y) * step(g.y, 0.96);
  // thin grid lines always visible
  float lines = (1.0 - gap) * 0.18;
  // per-cell luminance + inner gradient + faint bg
  float lum = mix(0.45, 1.0, hash21(id + seed * 3.3 + 11.0));
  float v = on * gap * lum * mix(0.7, 1.0, g.y) + lines + 0.05;
  gl_FragColor = vec4(vec3(v), 1.0);
}`,
  },
  {
    name: 'DIAG WIPE',
    frag: /* glsl */`
void main(){
  vec2 p = (vUv - 0.5) * vec2(iResolution.x / iResolution.y, 1.0);
  float t = iTime * uSpeed;
  float x = (p.x + p.y) * 0.7071;
  // two giant blocks wiping across, period ~4s
  float f = fract(x * 0.55 - t * 0.7);
  float aa = fwidth(f) * 1.5;
  float s = smoothstep(0.5 + aa, 0.5 - aa, f);
  // gradient across the bright block
  float bright = mix(1.0, 0.5, clamp(f * 2.0, 0.0, 1.0));
  // hairline counter-stripes in the dark half
  float hair = step(0.92, fract(x * 9.0 + t * 1.5)) * (1.0 - s) * 0.4;
  float v = s * bright + (1.0 - s) * (0.06 + 0.08 * vUv.y) + hair;
  gl_FragColor = vec4(vec3(v), 1.0);
}`,
  },
  {
    name: 'ORB PULSE',
    frag: /* glsl */`
void main(){
  vec2 p = (vUv - 0.5) * vec2(iResolution.x / iResolution.y, 1.0);
  float t = iTime * uSpeed;
  // off-center composition, drifting very slowly
  vec2 c = vec2(0.45 * sin(t * 0.9), 0.22 * cos(t * 0.6));
  float r = length(p - c);
  float R = 0.16 + 0.08 * sin(t * 1.7) + uBass * uReact * 0.22;
  float aa = fwidth(r) * 1.5;
  float disk = smoothstep(R + aa, R - aa, r);
  // thin ring expanding on the beat
  float ring = smoothstep(0.008, 0.0, abs(r - (R + 0.08 + fract(t * 2.0) * 0.5))) * (1.0 - fract(t * 2.0)) * (0.3 + uBeat);
  // horizontal rule through the orb
  float rule = smoothstep(0.0035, 0.0, abs(p.y - c.y)) * 0.5;
  // sphere-like shading + ambient glow around the orb
  disk *= mix(1.0, 0.45, clamp(r / max(R, 1e-3), 0.0, 1.0));
  float glow = 0.15 * smoothstep(0.9, 0.0, r);
  float v = clamp(disk + ring + rule + glow, 0.0, 1.0);
  gl_FragColor = vec4(vec3(v), 1.0);
}`,
  },
  {
    name: 'SCAN BAR',
    frag: /* glsl */`
void main(){
  vec2 uv = vUv;
  float t = iTime * uSpeed;
  vec3 col = vec3(0.0);
  // hairline horizontal rules
  float f = abs(fract(uv.y * 36.0) - 0.5);
  col += smoothstep(0.06, 0.0, f) * 0.14;
  // thick bar scanning down
  float y = 1.0 - fract(t * 1.2);
  float h = 0.05 + uBass * uReact * 0.09;
  float bar = smoothstep(h, h * 0.85, abs(uv.y - y));
  col = mix(col, vec3(1.0), bar);
  // gradient trail around the bar + vertical ambient ramp
  col += vec3(0.4) * exp(-7.0 * abs(uv.y - y));
  col += vec3(0.03 + 0.1 * uv.y);
  // second thin bar counter-scanning
  float y2 = fract(t * 0.7);
  col += smoothstep(0.004, 0.0, abs(uv.y - y2)) * 0.8;
  col = clamp(col, 0.0, 1.0);
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    name: 'CROSS',
    frag: /* glsl */`
void main(){
  vec2 p = (vUv - 0.5) * vec2(iResolution.x / iResolution.y, 1.0);
  float t = iTime * uSpeed;
  float ang = t * 0.8 + uBeat * 0.4;
  vec2 q = vec2(p.x * cos(ang) - p.y * sin(ang), p.x * sin(ang) + p.y * cos(ang));
  float w = 0.05 + uBass * uReact * 0.06;
  float aa = fwidth(q.x) * 1.5;
  float cross_ = max(smoothstep(w + aa, w - aa, abs(q.x)), smoothstep(w + aa, w - aa, abs(q.y)));
  // outline square rotating opposite
  vec2 r = vec2(p.x * cos(-ang * 0.7) - p.y * sin(-ang * 0.7), p.x * sin(-ang * 0.7) + p.y * cos(-ang * 0.7));
  float box = max(abs(r.x), abs(r.y));
  float frame = smoothstep(0.006, 0.0, abs(box - 0.34 - 0.1 * sin(t * 1.5) - uBeat * 0.08));
  // shade arms toward the tips + soft center glow
  cross_ *= mix(1.0, 0.45, clamp(length(q) / 1.1, 0.0, 1.0));
  float glow = 0.1 * smoothstep(1.0, 0.0, length(p));
  float v = clamp(cross_ + frame * 0.7 + glow, 0.0, 1.0);
  gl_FragColor = vec4(vec3(v), 1.0);
}`,
  },
  {
    name: 'MOIRE',
    frag: /* glsl */`
void main(){
  vec2 p = (vUv - 0.5) * vec2(iResolution.x / iResolution.y, 1.0);
  float t = iTime * uSpeed;
  vec2 off = vec2(0.25 * sin(t * 0.8), 0.15 * cos(t * 0.6));
  float r1 = length(p - off);
  float r2 = length(p + off);
  float k = 42.0 + uMid * uReact * 14.0;
  float m = sin(r1 * k - t * 3.0) * sin(r2 * k + t * 2.2);
  float v = smoothstep(-0.45, 0.6, m);
  // vignette to keep edges clean
  v *= smoothstep(1.05, 0.55, length(p));
  gl_FragColor = vec4(vec3(v), 1.0);
}`,
  },
  {
    name: 'SPOTLIGHT',
    frag: /* glsl */`
void main(){
  vec2 p = (vUv - 0.5) * vec2(iResolution.x / iResolution.y, 1.0);
  float t = iTime * uSpeed;
  vec3 col = vec3(0.0);
  // three beams hanging from the top, swinging out of phase
  for(int i = 0; i < 3; i++){
    float fi = float(i);
    vec2 src = vec2((fi - 1.0) * 0.55, 0.62);
    float swing = sin(t * (1.6 + fi * 0.35) + fi * 2.1) * 1.1;
    vec2 dir = normalize(vec2(swing, -1.0));
    vec2 v = p - src;
    float along = dot(v, dir);
    float aside = abs(dot(v, vec2(-dir.y, dir.x)));
    float coneW = 0.03 + along * 0.14;
    float beam = smoothstep(coneW, coneW * 0.4, aside) * step(0.0, along);
    beam *= smoothstep(1.6, 0.15, along);
    col += beam * (0.32 + uBass * uReact * 0.35 + uBeat * 0.2);
  }
  // floor line + bounce-light gradient
  col += smoothstep(0.004, 0.0, abs(p.y + 0.42)) * 0.5;
  col += vec3(0.12) * smoothstep(0.4, -0.42, p.y);
  col = clamp(col, 0.0, 1.0);
  gl_FragColor = vec4(col, 1.0);
}`,
  },
  {
    name: 'CONTOUR',
    frag: /* glsl */`
void main(){
  vec2 p = (vUv - 0.5) * vec2(iResolution.x / iResolution.y, 1.0);
  float t = iTime * uSpeed;
  // slow flowing height field -> topographic contour lines
  float h = fbm(p * 1.6 + vec2(t * 0.35, -t * 0.25));
  h += uBass * uReact * 0.25 * sin(length(p) * 4.0 - t * 3.0);
  float levels = 14.0;
  float f = abs(fract(h * levels) - 0.5) * 2.0;
  float aa = fwidth(h * levels) * 2.0;
  float line = 1.0 - smoothstep(0.02, 0.12 + aa, f);
  // height-shaded terrain under the lines
  float v = line * mix(0.5, 1.0, h) + h * h * 0.25;
  gl_FragColor = vec4(vec3(v), 1.0);
}`,
  },
  {
    name: 'NEON GRID',
    frag: /* glsl */`
void main(){
  vec2 p = (vUv - 0.5) * vec2(iResolution.x / iResolution.y, 1.0);
  float t = iTime * uSpeed;
  float b = uBass * uReact;
  vec3 col = vec3(0.02, 0.0, 0.06);
  float horizon = 0.02;
  if(p.y < horizon){
    float z = horizon - p.y;
    float depth = 0.18 / z;
    vec2 g = vec2(p.x * depth * 1.6, depth + t * 2.0);
    vec2 gr = abs(fract(g) - 0.5);
    float line = smoothstep(0.08 + b * 0.05, 0.0, min(gr.x, gr.y));
    line *= smoothstep(0.0, 0.35, z);
    col += line * vec3(1.0, 0.15, 0.9) * (0.7 + b * 1.2);
  } else {
    // sun
    vec2 sp = vec2(p.x, (p.y - 0.24) * 1.15);
    float d = length(sp);
    float sun = smoothstep(0.21 + b * 0.06, 0.19 + b * 0.06, d);
    sun *= step(0.35, fract(p.y * 26.0 - t * 1.5) + smoothstep(0.24, 0.05, p.y));
    col += sun * mix(vec3(1.0, 0.15, 0.55), vec3(1.0, 0.75, 0.1), clamp((p.y - 0.05) * 4.0, 0.0, 1.0));
    // stars
    vec2 id = floor(p * 40.0);
    float h = hash21(id);
    col += step(0.985, h) * (0.5 + 0.5 * sin(t * 3.0 + h * 40.0)) * vec3(0.6);
    // horizon glow
    col += smoothstep(0.12, 0.0, p.y - horizon) * vec3(0.5, 0.05, 0.4) * (0.5 + b);
  }
  col += vec3(1.0, 0.3, 0.8) * uBeat * 0.15;
  gl_FragColor = vec4(col, 1.0);
}`,
  },
];

// ============ Three.js scenes ============
// Each: { scene, camera, update(t, dt, audio, speed) }
// audio = { bass, mid, treble, level, beat } already scaled by react where noted.

function makeWireCluster() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
  camera.position.z = 5;
  const group = new THREE.Group();
  const outer = new THREE.Mesh(
    new THREE.IcosahedronGeometry(1.7, 1),
    new THREE.MeshBasicMaterial({ color: 0x00ffcc, wireframe: true })
  );
  const inner = new THREE.Mesh(
    new THREE.IcosahedronGeometry(0.9, 0),
    new THREE.MeshBasicMaterial({ color: 0xff2288, wireframe: true })
  );
  const ring = new THREE.Group();
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.22),
      new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true })
    );
    const a = (i / 8) * Math.PI * 2;
    m.position.set(Math.cos(a) * 3, Math.sin(a) * 3, 0);
    ring.add(m);
  }
  group.add(outer, inner, ring);
  scene.add(group);
  return {
    scene, camera,
    update(t, dt, a, speed) {
      group.rotation.y += dt * 0.5 * speed;
      group.rotation.x += dt * 0.2 * speed;
      inner.rotation.z -= dt * 1.4 * speed;
      ring.rotation.z += dt * 0.8 * speed;
      const s = 1 + a.bass * 0.6 + a.beat * 0.15;
      group.scale.setScalar(s);
      outer.material.color.setHSL((t * 0.04) % 1, 1, 0.5 + a.beat * 0.3);
      inner.material.color.setHSL((t * 0.04 + 0.5) % 1, 1, 0.55);
    },
  };
}

function makeParticles() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(65, 16 / 9, 0.1, 100);
  camera.position.z = 6;
  const N = 5000;
  const pos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    // spherical shell distribution
    const r = 2.2 + Math.random() * 2.5;
    const th = Math.random() * Math.PI * 2;
    const ph = Math.acos(2 * Math.random() - 1);
    pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    pos[i * 3 + 1] = r * Math.sin(ph) * Math.sin(th);
    pos[i * 3 + 2] = r * Math.cos(ph);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: 0x88ccff, size: 0.045, sizeAttenuation: true });
  const points = new THREE.Points(geo, mat);
  scene.add(points);
  return {
    scene, camera,
    update(t, dt, a, speed) {
      points.rotation.y += dt * 0.25 * speed;
      points.rotation.x = Math.sin(t * 0.1 * speed) * 0.4;
      mat.size = 0.035 + a.bass * 0.12 + a.beat * 0.03;
      mat.color.setHSL((t * 0.03) % 1, 0.7, 0.6 + a.treble * 0.4);
      const s = 1 + a.beat * 0.1;
      points.scale.setScalar(s);
    },
  };
}

function makeTerrain() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 100);
  camera.position.set(0, 2.4, 4.5);
  camera.lookAt(0, 0, -4);
  const uniforms = {
    time: { value: 0 },
    amp: { value: 1.2 },
    hue: { value: 0 },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    wireframe: true,
    vertexShader: /* glsl */`
      uniform float time, amp;
      varying float vH;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p){
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1,0)), f.x),
                   mix(h21(i + vec2(0,1)), h21(i + vec2(1,1)), f.x), f.y);
      }
      void main(){
        vec3 p = position;
        float n = n2(vec2(p.x * 0.35, p.y * 0.35 + time));
        n += 0.5 * n2(vec2(p.x * 0.8, p.y * 0.8 + time * 1.7));
        // keep a flat valley in the center
        float valley = smoothstep(0.6, 3.0, abs(p.x));
        p.z += n * amp * (0.15 + valley);
        vH = p.z / max(amp, 0.001);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */`
      uniform float hue;
      varying float vH;
      vec3 pal(float t){ return 0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67))); }
      void main(){
        vec3 col = mix(vec3(0.1, 0.05, 0.3), pal(hue + vH * 0.3), clamp(vH * 1.3 + 0.25, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(24, 24, 110, 110), mat);
  mesh.rotation.x = -Math.PI / 2;
  scene.add(mesh);
  return {
    scene, camera,
    update(t, dt, a, speed) {
      uniforms.time.value += dt * speed * 1.4;
      uniforms.amp.value = 1.0 + a.bass * 3.0 + a.beat * 0.5;
      uniforms.hue.value = t * 0.02;
    },
  };
}

function makeTorusKnot() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
  camera.position.z = 5;
  const knot = new THREE.Mesh(
    new THREE.TorusKnotGeometry(1.4, 0.42, 220, 32),
    new THREE.MeshNormalMaterial()
  );
  const wire = new THREE.Mesh(
    new THREE.TorusKnotGeometry(1.4, 0.46, 110, 16),
    new THREE.MeshBasicMaterial({ color: 0xffffff, wireframe: true, transparent: true, opacity: 0.12 })
  );
  scene.add(knot, wire);
  return {
    scene, camera,
    update(t, dt, a, speed) {
      const rot = dt * (0.4 + a.mid * 1.5) * speed;
      knot.rotation.x += rot; knot.rotation.y += rot * 0.7;
      wire.rotation.copy(knot.rotation);
      const s = 1 + a.bass * 0.45 + a.beat * 0.12;
      knot.scale.setScalar(s); wire.scale.setScalar(s);
      wire.material.opacity = 0.08 + a.treble * 0.5;
    },
  };
}

// ============ MONO COLLECTION (three.js) ============
// Monochrome / solid / fashion-runway aesthetic.

function makeMonoScene(fov = 60) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(fov, 16 / 9, 0.1, 100);
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(2, 3, 4);
  scene.add(key, new THREE.AmbientLight(0xffffff, 0.55));
  return { scene, camera };
}
const monoLambert = (props = {}) => new THREE.MeshLambertMaterial({ color: 0xffffff, ...props });
const monoLine = (opacity = 1) =>
  new THREE.LineBasicMaterial({ color: 0xffffff, transparent: opacity < 1, opacity });

function circleGeo(r, n = 96) {
  const pts = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0));
  }
  return new THREE.BufferGeometry().setFromPoints(pts);
}
function rectGeo(w, h) {
  return new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(-w / 2, -h / 2, 0), new THREE.Vector3(w / 2, -h / 2, 0),
    new THREE.Vector3(w / 2, h / 2, 0), new THREE.Vector3(-w / 2, h / 2, 0),
  ]);
}

function makeRingTunnel() {
  const { scene, camera } = makeMonoScene(70);
  camera.position.z = 2;
  const geo = new THREE.TorusGeometry(1.8, 0.03, 8, 72);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const rings = [];
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.position.z = -i * 2;
    scene.add(m); rings.push(m);
  }
  return {
    scene, camera,
    update(t, dt, a, speed) {
      for (const r of rings) {
        r.position.z += dt * speed * (8 + a.bass * 14);
        if (r.position.z > 2) r.position.z -= 28;
        r.scale.setScalar(1 + a.beat * 0.3);
        r.rotation.z = t * 0.9 * speed + r.position.z * 0.3;
      }
      camera.rotation.z = Math.sin(t * 0.7 * speed) * 0.35;
      camera.position.x = Math.sin(t * 1.3 * speed) * 0.5;
    },
  };
}

function makeEqCity() {
  const { scene, camera } = makeMonoScene(60);
  camera.position.set(0, 5.5, 9);
  camera.lookAt(0, 0, 0);
  const N = 12;
  const group = new THREE.Group();
  const geo = new THREE.BoxGeometry(0.5, 1, 0.5);
  const mat = monoLambert();
  const bars = [];
  for (let ix = 0; ix < N; ix++) for (let iz = 0; iz < N; iz++) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set((ix - N / 2 + 0.5) * 0.8, 0, (iz - N / 2 + 0.5) * 0.8);
    group.add(m); bars.push(m);
  }
  scene.add(group);
  return {
    scene, camera,
    update(t, dt, a, speed) {
      group.rotation.y += dt * 0.6 * speed;
      camera.position.y = 5.5 + Math.sin(t * 0.8 * speed) * 2.0;
      camera.lookAt(0, 0, 0);
      for (const m of bars) {
        const d = Math.hypot(m.position.x, m.position.z);
        const h = 0.3 + Math.max(0, Math.sin(t * 4.5 * speed - d * 1.3)) * (1.5 + a.bass * 4.0) + a.beat * 0.8;
        m.scale.y = h;
        m.position.y = h / 2;
      }
    },
  };
}

function makeOrbits() {
  const { scene, camera } = makeMonoScene(60);
  camera.position.z = 6.5;
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.65, 32, 24), monoLambert());
  scene.add(core);
  const orbits = [];
  const moonGeo = new THREE.SphereGeometry(0.14, 16, 12);
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    const r = 1.5 + i * 0.8;
    g.add(new THREE.LineLoop(circleGeo(r), monoLine(0.85)));
    const moon = new THREE.Mesh(moonGeo, monoLambert());
    moon.position.x = r;
    g.add(moon);
    g.rotation.x = 0.9 + i * 0.45;
    g.rotation.y = i * 1.1;
    scene.add(g); orbits.push(g);
  }
  return {
    scene, camera,
    update(t, dt, a, speed) {
      orbits.forEach((g, i) => {
        g.rotation.z += dt * speed * (1.5 + i * 0.8 + a.mid * 3.0);
        g.rotation.x = 0.9 + i * 0.45 + Math.sin(t * (0.7 + i * 0.2) * speed) * 0.5;
      });
      core.scale.setScalar(1 + a.bass * 0.9 + a.beat * 0.3);
    },
  };
}

function makeLissajous() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 100);
  camera.position.z = 5;
  const N = 900;
  const pts = [];
  for (let i = 0; i < N; i++) {
    const u = (i / (N - 1)) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.sin(u * 3 + Math.PI / 2) * 2.3, Math.sin(u * 4) * 1.3, Math.sin(u * 5) * 1.2));
  }
  const mat = monoLine(0.9);
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), mat);
  scene.add(line);
  return {
    scene, camera,
    update(t, dt, a, speed) {
      line.rotation.y += dt * 1.8 * speed;
      line.rotation.x = Math.sin(t * 0.9 * speed) * 1.1;
      line.rotation.z += dt * 0.5 * speed;
      line.scale.setScalar(1 + a.bass * 0.6 + a.beat * 0.25);
      mat.opacity = 0.85 + a.treble * 0.15;
    },
  };
}

function makeCubeWave() {
  const { scene, camera } = makeMonoScene(55);
  camera.position.z = 8;
  const N = 10;
  const geo = new THREE.BoxGeometry(0.5, 0.5, 0.5);
  const mat = monoLambert();
  const cubes = [];
  for (let ix = 0; ix < N; ix++) for (let iy = 0; iy < N; iy++) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set((ix - N / 2 + 0.5) * 0.85, (iy - N / 2 + 0.5) * 0.85 * 0.62, 0);
    scene.add(m); cubes.push(m);
  }
  return {
    scene, camera,
    update(t, dt, a, speed) {
      for (const m of cubes) {
        const d = Math.hypot(m.position.x, m.position.y);
        const ph = t * 4.0 * speed - d * 1.4;
        m.rotation.x = ph * 0.5;
        m.rotation.y = ph * 0.3;
        m.scale.setScalar(Math.max(0.1, 0.7 + 0.45 * Math.sin(ph) + a.bass * 0.6 + a.beat * 0.3));
      }
      camera.rotation.z = Math.sin(t * 0.5 * speed) * 0.25;
      camera.position.z = 8 - a.bass * 2.0;
    },
  };
}

function makePendulums() {
  const { scene, camera } = makeMonoScene(55);
  camera.position.z = 6;
  const pends = [];
  const barGeo = new THREE.BoxGeometry(0.06, 3.4, 0.06);
  const bobGeo = new THREE.SphereGeometry(0.22, 20, 16);
  const mat = monoLambert();
  for (let i = 0; i < 7; i++) {
    const g = new THREE.Group();
    g.position.set((i - 3) * 0.9, 2.3, 0);
    const bar = new THREE.Mesh(barGeo, mat);
    bar.position.y = -1.7;
    const bob = new THREE.Mesh(bobGeo, mat);
    bob.position.y = -3.5;
    g.add(bar, bob);
    scene.add(g); pends.push(g);
  }
  return {
    scene, camera,
    update(t, dt, a, speed) {
      pends.forEach((g, i) => {
        g.rotation.z = Math.sin(t * 3.2 * speed + i * 0.55) * (0.7 + a.bass * 0.6);
      });
      camera.position.z = 6 + Math.sin(t * 0.6 * speed) * 1.5;
    },
  };
}

function makeSpiralStair() {
  const { scene, camera } = makeMonoScene(55);
  camera.position.set(0, 0.5, 6.5);
  camera.lookAt(0, 0, 0);
  const group = new THREE.Group();
  const geo = new THREE.BoxGeometry(1.5, 0.08, 0.55);
  const mat = monoLambert();
  const steps = [];
  const N = 26;
  for (let i = 0; i < N; i++) {
    const g = new THREE.Group();
    g.rotation.y = i * 0.42;
    g.position.y = -2.4 + (i / (N - 1)) * 4.8;
    const m = new THREE.Mesh(geo, mat);
    m.position.x = 1.15;
    g.add(m);
    group.add(g); steps.push(g);
  }
  scene.add(group);
  return {
    scene, camera,
    update(t, dt, a, speed) {
      group.rotation.y += dt * (2.0 + a.mid * 3.0) * speed;
      group.rotation.x = Math.sin(t * 0.8 * speed) * 0.35;
      group.scale.setScalar(1 + a.bass * 0.3 + a.beat * 0.15);
    },
  };
}

function makeBlades() {
  const { scene, camera } = makeMonoScene(55);
  camera.position.z = 5;
  const group = new THREE.Group();
  const geo = new THREE.BoxGeometry(0.16, 3.8, 0.03);
  const mat = monoLambert();
  for (let i = 0; i < 8; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.rotation.z = (i / 8) * Math.PI;
    group.add(m);
  }
  const ring = new THREE.LineLoop(circleGeo(2.05), monoLine(0.9));
  scene.add(group, ring);
  return {
    scene, camera,
    update(t, dt, a, speed) {
      group.rotation.z += dt * (2.5 + a.mid * 5.0) * speed;
      group.scale.y = 1 + a.bass * 0.5;
      group.scale.x = 1 + a.beat * 0.3;
      ring.scale.setScalar(1 + a.beat * 0.25);
    },
  };
}

function makeColumnHall() {
  const { scene, camera } = makeMonoScene(65);
  camera.position.set(0, 0.4, 2);
  const geo = new THREE.CylinderGeometry(0.22, 0.22, 6, 20);
  const mat = monoLambert();
  const cols = [];
  for (let i = 0; i < 8; i++) for (const side of [-1, 1]) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(side * 2.1, 0, -i * 3);
    scene.add(m); cols.push(m);
  }
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(6, 60),
    new THREE.MeshLambertMaterial({ color: 0xdddddd })
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, -3, -20);
  scene.add(floor);
  return {
    scene, camera,
    update(t, dt, a, speed) {
      for (const m of cols) {
        m.position.z += dt * speed * (7 + a.bass * 12);
        if (m.position.z > 3) m.position.z -= 24;
      }
      camera.position.x = Math.sin(t * 1.1 * speed) * 1.1;
      camera.position.y = 0.4 + Math.sin(t * 0.9 * speed) * 0.6;
      camera.rotation.z = Math.sin(t * 0.7 * speed) * 0.15;
    },
  };
}

function makeMonolith() {
  const { scene, camera } = makeMonoScene(50);
  const box = new THREE.Mesh(new THREE.BoxGeometry(1, 2.4, 0.3), monoLambert());
  box.position.y = 0.7;
  const grid = new THREE.GridHelper(20, 40, 0xffffff, 0x999999);
  grid.position.y = -0.55;
  scene.add(box, grid);
  return {
    scene, camera,
    update(t, dt, a, speed) {
      box.rotation.y += dt * (1.5 + a.mid * 3.0) * speed;
      box.rotation.x = Math.sin(t * 0.9 * speed) * 0.3;
      box.scale.setScalar(1 + a.bass * 0.4 + a.beat * 0.2);
      const ang = t * 0.55 * speed;
      camera.position.set(Math.sin(ang) * 5, 1.6 + Math.sin(t * 0.8 * speed) * 1.2, Math.cos(ang) * 5);
      camera.lookAt(0, 0.6, 0);
    },
  };
}

function makeHelix() {
  const { scene, camera } = makeMonoScene(55);
  camera.position.z = 6;
  const group = new THREE.Group();
  const geo = new THREE.SphereGeometry(0.09, 12, 10);
  const mat = monoLambert();
  const N = 42;
  for (let s = 0; s < 2; s++) for (let i = 0; i < N; i++) {
    const m = new THREE.Mesh(geo, mat);
    const a = (i / N) * Math.PI * 5 + s * Math.PI;
    m.position.set(Math.cos(a), -2.5 + (i / (N - 1)) * 5, Math.sin(a));
    group.add(m);
  }
  scene.add(group);
  return {
    scene, camera,
    update(t, dt, a, speed) {
      group.rotation.y += dt * (2.5 + a.mid * 4.0) * speed;
      group.rotation.z = Math.sin(t * 0.7 * speed) * 0.35;
      const r = 1 + a.bass * 1.0;
      group.scale.set(r, 1 + a.beat * 0.2, r);
    },
  };
}

function makeFrameStack() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 100);
  camera.position.z = 5;
  const frames = [];
  for (let i = 0; i < 10; i++) {
    const s = 0.4 + i * 0.34;
    const f = new THREE.LineLoop(rectGeo(s * 1.5, s), monoLine(1 - i * 0.03));
    scene.add(f); frames.push(f);
  }
  return {
    scene, camera,
    update(t, dt, a, speed) {
      frames.forEach((f, i) => {
        const dir = i % 2 ? 1 : -1;
        f.rotation.z += dt * dir * (0.6 + i * 0.18 + a.mid * 2.0) * speed;
        f.scale.setScalar(1 + 0.15 * Math.sin(t * 2.0 * speed - i * 0.5) + a.bass * 0.4 * (i / 10) + a.beat * 0.15);
      });
    },
  };
}

function makeMoon() {
  const { scene, camera } = makeMonoScene(50);
  camera.position.z = 6;
  const moon = new THREE.Mesh(new THREE.SphereGeometry(1.35, 48, 32), monoLambert());
  const ringMat = monoLine(0.7);
  const ring1 = new THREE.LineLoop(circleGeo(2.2, 128), ringMat);
  const ring2 = new THREE.LineLoop(circleGeo(2.55, 128), monoLine(0.75));
  ring1.rotation.x = ring2.rotation.x = 1.25;
  scene.add(moon, ring1, ring2);
  return {
    scene, camera,
    update(t, dt, a, speed) {
      moon.rotation.y += dt * 0.6 * speed;
      moon.position.x = Math.sin(t * 0.9 * speed) * 1.3;
      moon.position.y = Math.cos(t * 0.7 * speed) * 0.6;
      ring1.position.copy(moon.position);
      ring2.position.copy(moon.position);
      moon.scale.setScalar(1 + a.bass * 0.35 + a.beat * 0.12);
      ring1.rotation.z += dt * 1.2 * speed;
      ring2.rotation.z -= dt * 0.9 * speed;
      ring1.rotation.x = 1.25 + Math.sin(t * 0.5 * speed) * 0.4;
      ringMat.opacity = 0.8 + a.treble * 0.2;
    },
  };
}

function makeShards() {
  const { scene, camera } = makeMonoScene(55);
  camera.position.z = 6;
  const group = new THREE.Group();
  const geo = new THREE.TetrahedronGeometry(0.4);
  const mat = monoLambert();
  const shards = [];
  for (let i = 0; i < 22; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set((Math.random() - 0.5) * 7, (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 3);
    m.rotation.set(Math.random() * 6, Math.random() * 6, 0);
    m.userData.w = 0.3 + Math.random() * 0.8;
    group.add(m); shards.push(m);
  }
  scene.add(group);
  return {
    scene, camera,
    update(t, dt, a, speed) {
      group.rotation.y += dt * 0.7 * speed;
      group.rotation.x = Math.sin(t * 0.5 * speed) * 0.4;
      for (const m of shards) {
        m.rotation.x += dt * m.userData.w * 3.0 * speed;
        m.rotation.y += dt * m.userData.w * 2.0 * speed;
        m.scale.setScalar(1 + a.bass * 0.9 + a.beat * 0.4);
      }
    },
  };
}

function makeChain() {
  const { scene, camera } = makeMonoScene(55);
  camera.position.z = 6;
  const group = new THREE.Group();
  const geo = new THREE.TorusGeometry(0.55, 0.14, 14, 40);
  const mat = monoLambert();
  const links = [];
  for (let i = 0; i < 7; i++) {
    const m = new THREE.Mesh(geo, mat);
    m.position.x = (i - 3) * 0.95;
    m.rotation.y = (i % 2) * Math.PI / 2;
    group.add(m); links.push(m);
  }
  scene.add(group);
  return {
    scene, camera,
    update(t, dt, a, speed) {
      group.rotation.x += dt * (1.5 + a.mid * 3.0) * speed;
      group.rotation.z = Math.sin(t * 1.1 * speed) * 0.6;
      group.rotation.y = Math.sin(t * 0.7 * speed) * 0.5;
      links.forEach((m, i) => { m.rotation.x += dt * (i % 2 ? 1 : -1) * 3.0 * speed; });
      group.scale.setScalar(1 + a.bass * 0.4 + a.beat * 0.15);
    },
  };
}

function makeTileWall() {
  const { scene, camera } = makeMonoScene(50);
  camera.position.z = 7;
  const NX = 9, NY = 5;
  const geo = new THREE.PlaneGeometry(0.85, 0.85);
  const mat = monoLambert({ side: THREE.DoubleSide });
  const tiles = [];
  for (let ix = 0; ix < NX; ix++) for (let iy = 0; iy < NY; iy++) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set((ix - NX / 2 + 0.5) * 1.0, (iy - NY / 2 + 0.5) * 1.0, 0);
    scene.add(m); tiles.push(m);
  }
  return {
    scene, camera,
    update(t, dt, a, speed) {
      for (const m of tiles) {
        const ph = t * 4.0 * speed - (m.position.x + m.position.y) * 0.7;
        m.rotation.y = ph;
        m.rotation.x = Math.sin(ph * 0.5) * 0.5;
        m.scale.setScalar(0.85 + a.bass * 0.4 + a.beat * 0.2);
      }
      camera.position.x = Math.sin(t * 0.6 * speed) * 1.8;
      camera.lookAt(0, 0, 0);
    },
  };
}

function makeSpiro() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(55, 16 / 9, 0.1, 100);
  camera.position.z = 5;
  const N = 1600;
  const pos = new Float32Array(N * 3);
  const R = 1.7, r = 0.55, d = 0.85;
  for (let i = 0; i < N; i++) {
    const u = (i / N) * Math.PI * 22;
    pos[i * 3] = (R - r) * Math.cos(u) + d * Math.cos(((R - r) / r) * u);
    pos[i * 3 + 1] = (R - r) * Math.sin(u) - d * Math.sin(((R - r) / r) * u);
    pos[i * 3 + 2] = Math.sin(u * 0.5) * 0.3;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.035, sizeAttenuation: true });
  const points = new THREE.Points(geo, mat);
  scene.add(points);
  return {
    scene, camera,
    update(t, dt, a, speed) {
      points.rotation.z += dt * (1.2 + a.mid * 3.0) * speed;
      points.rotation.y = Math.sin(t * 0.8 * speed) * 1.2;
      points.rotation.x = Math.cos(t * 0.6 * speed) * 0.5;
      points.scale.setScalar(1 + a.bass * 0.7 + a.beat * 0.25);
      mat.size = 0.03 + a.treble * 0.05;
    },
  };
}

function makeGates() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(70, 16 / 9, 0.1, 100);
  camera.position.z = 2;
  const mat = monoLine();
  const gates = [];
  for (let i = 0; i < 12; i++) {
    const g = new THREE.LineLoop(rectGeo(3.6, 2.1), mat);
    g.position.z = -i * 2.2;
    scene.add(g); gates.push(g);
  }
  return {
    scene, camera,
    update(t, dt, a, speed) {
      for (const g of gates) {
        g.position.z += dt * speed * (8 + a.bass * 14);
        if (g.position.z > 2) g.position.z -= 26.4;
        g.rotation.z = Math.sin(t * 0.9 * speed + g.position.z * 0.25) * 0.5;
        g.scale.setScalar(1 + a.beat * 0.25);
      }
      camera.rotation.z = Math.sin(t * 0.5 * speed) * 0.3;
    },
  };
}

function makePointWave() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 100);
  camera.position.set(0, 3.2, 6);
  camera.lookAt(0, 0, -1);
  const NX = 70, NZ = 36;
  const count = NX * NZ;
  const pos = new Float32Array(count * 3);
  let k = 0;
  for (let ix = 0; ix < NX; ix++) for (let iz = 0; iz < NZ; iz++) {
    pos[k * 3] = (ix / (NX - 1) - 0.5) * 14;
    pos[k * 3 + 1] = 0;
    pos[k * 3 + 2] = (iz / (NZ - 1) - 0.5) * 9 - 1;
    k++;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ color: 0xffffff, size: 0.05, sizeAttenuation: true });
  scene.add(new THREE.Points(geo, mat));
  let T = 0;
  return {
    scene, camera,
    update(t, dt, a, speed) {
      T += dt * speed * 4.0;
      const amp = 1.0 + a.bass * 3.0 + a.beat * 0.6;
      const arr = geo.attributes.position.array;
      for (let i = 0; i < count; i++) {
        const x = arr[i * 3], z = arr[i * 3 + 2];
        arr[i * 3 + 1] = Math.sin(x * 0.7 + T) * Math.cos(z * 0.9 + T * 0.8) * amp;
      }
      geo.attributes.position.needsUpdate = true;
      camera.position.x = Math.sin(t * 0.5 * speed) * 2.5;
      camera.position.y = 3.2 + Math.sin(t * 0.35 * speed) * 1.2;
      camera.lookAt(0, 0, -1);
      mat.size = 0.045 + a.treble * 0.04;
    },
  };
}

function makeSphereGrid() {
  const { scene, camera } = makeMonoScene(50);
  camera.position.z = 7;
  const NX = 7, NY = 4;
  const geo = new THREE.SphereGeometry(0.32, 24, 18);
  const mat = monoLambert();
  const balls = [];
  for (let ix = 0; ix < NX; ix++) for (let iy = 0; iy < NY; iy++) {
    const m = new THREE.Mesh(geo, mat);
    m.position.set((ix - NX / 2 + 0.5) * 1.3, (iy - NY / 2 + 0.5) * 1.3, 0);
    scene.add(m); balls.push(m);
  }
  return {
    scene, camera,
    update(t, dt, a, speed) {
      for (const m of balls) {
        const ph = t * 5.0 * speed - (m.position.x + m.position.y) * 0.8;
        m.scale.setScalar(Math.max(0.1, 0.55 + 0.5 * Math.sin(ph) + a.bass * 0.8 + a.beat * 0.3));
        m.position.z = Math.sin(ph * 0.5) * 0.8;
      }
    },
  };
}

export const THREE_SCENES = [
  { name: 'WIRE CLUSTER', make: makeWireCluster },
  { name: 'PARTICLES', make: makeParticles },
  { name: 'TERRAIN', make: makeTerrain },
  { name: 'TORUS KNOT', make: makeTorusKnot },
  { name: 'RING TUNNEL', make: makeRingTunnel },
  { name: 'EQ CITY', make: makeEqCity },
  { name: 'ORBITS', make: makeOrbits },
  { name: 'LISSAJOUS', make: makeLissajous },
  { name: 'CUBE WAVE', make: makeCubeWave },
  { name: 'PENDULUM', make: makePendulums },
  { name: 'SPIRAL STAIR', make: makeSpiralStair },
  { name: 'BLADES', make: makeBlades },
  { name: 'COLUMN HALL', make: makeColumnHall },
  { name: 'MONOLITH', make: makeMonolith },
  { name: 'HELIX', make: makeHelix },
  { name: 'FRAME STACK', make: makeFrameStack },
  { name: 'MOON', make: makeMoon },
  { name: 'SHARDS', make: makeShards },
  { name: 'CHAIN', make: makeChain },
  { name: 'TILE WALL', make: makeTileWall },
  { name: 'SPIRO', make: makeSpiro },
  { name: 'GATES', make: makeGates },
  { name: 'POINT WAVE', make: makePointWave },
  { name: 'SPHERE GRID', make: makeSphereGrid },
];
