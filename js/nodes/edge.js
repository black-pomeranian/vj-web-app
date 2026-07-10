import { slider } from '../node-kit.js';

export default {
  name: 'EDGE', category: 'fx', order: 9, desc: 'Edge detect', texIns: [{ id: 'in', label: 'IN' }],
  params: [slider('mix', 'MIX', 0, 1, 1, true)],
  frag: /* glsl */`
uniform float u_mix;
void main(){
  vec2 e = 1.5 / res;
  float tl = dot(texture2D(tex0, vUv + vec2(-e.x,  e.y)).rgb, vec3(0.333));
  float tc = dot(texture2D(tex0, vUv + vec2( 0.0,  e.y)).rgb, vec3(0.333));
  float tr = dot(texture2D(tex0, vUv + vec2( e.x,  e.y)).rgb, vec3(0.333));
  float ml = dot(texture2D(tex0, vUv + vec2(-e.x,  0.0)).rgb, vec3(0.333));
  float mr = dot(texture2D(tex0, vUv + vec2( e.x,  0.0)).rgb, vec3(0.333));
  float bl = dot(texture2D(tex0, vUv + vec2(-e.x, -e.y)).rgb, vec3(0.333));
  float bc = dot(texture2D(tex0, vUv + vec2( 0.0, -e.y)).rgb, vec3(0.333));
  float br = dot(texture2D(tex0, vUv + vec2( e.x, -e.y)).rgb, vec3(0.333));
  float gx = (tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl);
  float gy = (tl + 2.0 * tc + tr) - (bl + 2.0 * bc + br);
  vec3 src = texture2D(tex0, vUv).rgb;
  vec3 edge = vec3(clamp(length(vec2(gx, gy)) * 2.0, 0.0, 1.0));
  gl_FragColor = vec4(mix(src, edge, u_mix), 1.0);
}`,
};
