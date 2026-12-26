/** Turns the simulated ink into the printed look: flat ink, a glowing edge, contour lines and grain. */
import * as THREE from "three";
import { FOLLOW, OVERSCAN } from "./fluid.ts";
import { BICUBIC, NOISE, PASS_VERTEX } from "./glsl.ts";

/** The simulated pool is taller than the screen: turns screen uv into pool uv. `uDrift` is scroll not simulated yet. */
export const POOL_UV = /* glsl */ `
  uniform float uDrift;
  vec2 pool(vec2 uv, float drift) { return vec2(uv.x, (uv.y + ${OVERSCAN} - drift * ${FOLLOW}) / ${1 + 2 * OVERSCAN}); }
`;

export function createSurface() {
  return new THREE.ShaderMaterial({
    vertexShader: PASS_VERTEX,
    fragmentShader: /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      uniform sampler2D uInk, uRelief, uDry;
      uniform vec2 uInkSize, uReliefSize;
      uniform vec3 cInk, cRim, cLine, cSpark;
      uniform float uHeight, uUnit, uTime, uStrength;
      const float LINES = 4.5; // contour lines per step of relief
      ${NOISE}
      ${BICUBIC}
      ${POOL_UV}
      vec4 over(vec4 below, vec3 color, float a) { return vec4(color * a + below.rgb * (1.0 - a), a + below.a * (1.0 - a)); }
      void main() {
        vec2 uv = pool(vUv, uDrift);
        float grain = hash(floor(gl_FragCoord.xy / uUnit) + floor(uTime * 18.0) * 7.3) - 0.5;
        float wet = 1.0 - texture2D(uDry, pool(vUv, 0.0)).r;
        float ink = bicubic(uInk, uv, uInkSize).r * wet;
        float relief = bicubic(uRelief, uv, uReliefSize).r;

        // Contour lines: evenly spaced steps away from the ink, every fourth one heavier
        float h = -log(max(relief, 0.0005)) * LINES;
        float slope = max(length(vec2(dFdx(h), dFdy(h))), 1e-5);
        float weight = mod(floor(h + 0.5), 4.0) < 0.5 ? 2.1 : 1.05;
        float line = 1.0 - smoothstep(-0.5, 0.5, abs(fract(h - 0.5) - 0.5) / slope - weight * uUnit * 0.5);
        line *= smoothstep(0.003, 0.02, relief) * smoothstep(0.35 / uUnit, 0.12 / uUnit, slope) * smoothstep(0.1, 1.0, wet);

        float level = ink + grain * 0.05;
        float body = smoothstep(0.4, 0.46, level);
        float rim = smoothstep(0.14, 0.42, level) * (1.0 - body);

        // Thick liquid: a hard studio light on the slopes
        vec2 g = vec2(dFdx(ink), dFdy(ink)) * uHeight * 0.075;
        vec3 n = normalize(vec3(-g, 1.0));
        float gloss = smoothstep(0.86, 0.95, dot(n, normalize(vec3(-0.62, 0.62, 0.48)))) + 0.45 * smoothstep(0.9, 0.97, dot(n, normalize(vec3(0.75, -0.25, 0.6))));

        vec4 c = vec4(vec3(step(0.0, grain)) * abs(grain) * 0.09, abs(grain) * 0.09);
        c = over(c, cLine, line);
        c = over(c, cRim, rim * 0.92);
        c = over(c, cInk, body);
        c = over(c, cSpark, clamp(gloss, 0.0, 1.0) * body * (0.86 + grain * 0.28));
        // Behind text the ink fades more than the lines, so words stay easy to read
        gl_FragColor = c * uStrength * (uStrength < 1.0 ? 1.0 - 0.5 * max(body, rim) : 1.0);
      }
    `,
    uniforms: {
      uInk: { value: null }, uRelief: { value: null }, uDry: { value: null },
      uInkSize: { value: new THREE.Vector2(1, 1) }, uReliefSize: { value: new THREE.Vector2(1, 1) },
      cInk: { value: new THREE.Vector3() }, cRim: { value: new THREE.Vector3() }, cLine: { value: new THREE.Vector3() }, cSpark: { value: new THREE.Vector3() },
      uDrift: { value: 0 }, uHeight: { value: 1 }, uUnit: { value: 1 }, uTime: { value: 0 }, uStrength: { value: 1 },
    },
    depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
  });
}
