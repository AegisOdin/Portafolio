/** Shared shader pieces. Colors are handled in display space, like CSS, so the page tokens stay exact. */
export const PASS_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const NOISE = /* glsl */ `
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
`;

/** Smooth magnification: a small simulation texture has to hold up on a 4K screen. */
export const BICUBIC = /* glsl */ `
  vec4 bicubic(sampler2D map, vec2 uv, vec2 size) {
    vec2 p = uv * size - 0.5, f = fract(p);
    p = floor(p) + 0.5;
    vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
    vec2 w3 = f * f * f / 6.0, w2 = 1.0 - w0 - w1 - w3;
    vec2 g0 = w0 + w1, g1 = w2 + w3;
    vec2 a = (p - 1.0 + w1 / g0) / size, b = (p + 1.0 + w3 / g1) / size;
    return g0.y * (g0.x * texture2D(map, a) + g1.x * texture2D(map, vec2(b.x, a.y)))
      + g1.y * (g0.x * texture2D(map, vec2(a.x, b.y)) + g1.x * texture2D(map, b));
  }
`;
