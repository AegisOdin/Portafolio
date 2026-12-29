/**
 * The pilot-diver. One skinned body, four ways to draw it, one per layer of a system:
 * skin (interface), section lines (API), points (data) and nerves (AI).
 */
import * as THREE from "three";
import * as Region from "./regions.ts";
import { NOISE } from "./glsl.ts";
import { PRINTS } from "./palettes.ts";
import { POOL_UV } from "./surface.ts";
import { POSES, readRest, solvePose, type PoseName } from "./poses.ts";

const LAYERS = ["skin", "lines", "points", "nerves"] as const;
/** Part of the body a shot is centered on. */
export type Focus = "body" | "head" | "hand";
const FOCUS_BONE = { head: "head", hand: "finger3-1_L" };

const SKINNING = /* glsl */ `
  attribute vec4 skinIndex, skinWeight;
  uniform highp sampler2D uBones;
  mat4 bone(float i) { int y = int(i + 0.5); return mat4(texelFetch(uBones, ivec2(0, y), 0), texelFetch(uBones, ivec2(1, y), 0), texelFetch(uBones, ivec2(2, y), 0), texelFetch(uBones, ivec2(3, y), 0)); }
  mat4 skinMatrix() { return bone(skinIndex.x) * skinWeight.x + bone(skinIndex.y) * skinWeight.y + bone(skinIndex.z) * skinWeight.z + bone(skinIndex.w) * skinWeight.w; }
`;

const BODY_VERTEX = /* glsl */ `
  ${SKINNING}
  ${NOISE}
  attribute vec3 _region;
  varying vec2 vPanel;
  uniform float uTime;
  varying vec3 vNormal, vRest, vRestNormal, vView, vBody;
  flat varying int vRegion;
  void main() {
    // The suit is wet: a thin film creeps along it
    vRegion = int(_region.x); vPanel = _region.yz / 255.0;
    vec3 rest = position;
    float film = noise(rest.xy * 13.0 + vec2(rest.z * 9.0, uTime * 0.35)) - 0.5;
    if (vRegion == ${Region.SUIT} || vRegion == ${Region.HOOD}) rest += normal * film * 0.005;
    mat4 m = skinMatrix();
    vec4 body = m * vec4(rest, 1.0), view = modelViewMatrix * body;
    vNormal = normalMatrix * (mat3(m) * normal);
    vRest = position; vRestNormal = normal; vView = view.xyz; vBody = body.xyz;
    gl_Position = projectionMatrix * view;
  }
`;

const COMMON = /* glsl */ `
  precision highp float;
  uniform vec3 cShade, cLight, cSpark, cLine;
  uniform sampler2D uInk;
  uniform vec2 uView;
  uniform float uTime, uUnit, uFade;
  uniform vec2 uSwap; // outline tone over ink (x) and on the page (y)
  ${NOISE}
  ${POOL_UV}
  float grain() { return hash(floor(gl_FragCoord.xy / uUnit) + floor(uTime * 18.0) * 3.7) - 0.5; }
`;

const SKIN_FRAGMENT = /* glsl */ `
  ${COMMON}
  uniform vec3 cShell, cField, cTrim, cVisor, cGear;
  uniform vec3 uSkull; // center of the helmet in the rest pose
  uniform int uPrint;
  varying vec2 vPanel;
  varying vec3 vNormal, vRest, vRestNormal, vView, vBody;
  flat varying int vRegion;
  float box(vec2 p, vec2 c, vec2 s, float soft) { vec2 d = abs(p - c) - s; return 1.0 - smoothstep(0.0, soft, max(d.x, d.y)); }
  /** 1 where d is positive, with an edge one pixel wide at any size. */
  float cover(float d) { float aa = max(0.7 * fwidth(d), 1e-4); return smoothstep(-aa, aa, d); }
  float stripe(float d, float radius) { return cover(radius - abs(d)); }
  float either(float a, float b) { return a + b - 2.0 * a * b; }

  /** Helmet print: field in x, thin lines in y. p is in millimeters from the center: side, up, front. */
  vec2 livery(vec3 p) {
    vec2 ink;
    float turn = atan(p.x, p.z); // around the shell, from the nose
    if (uPrint == ${PRINTS.indexOf("split")}) {
      // The N and the O of the logo: a slanted cut across the face and a disc that trade colors where they meet
      float cut = dot(p, vec3(-0.82, 0.5, -0.15)) + 48.0, disc = 40.0 - length(p - vec3(-20.0, -86.0, 146.0));
      ink = vec2(either(cover(cut), cover(disc)), stripe(cut + 14.0, 3.5) * cover(-disc - 7.0));
    } else if (uPrint == ${PRINTS.indexOf("rings")}) {
      // Waves leave the ears, spaced and weighted like the contour lines of the water
      float d = length(vec3(abs(p.x), p.yz) - vec3(112.0, 16.0, 3.0)) - 52.0, n = floor(d / 17.0 + 0.5);
      float heavy = mod(n, 4.0) < 0.5 ? 6.0 : 2.0;
      ink = vec2(stripe(d - n * 17.0, heavy) * cover(d + 8.0), 0.0);
    } else if (uPrint == ${PRINTS.indexOf("petals")}) {
      // A flower opens from the crown, and its ripples grow thinner towards the chin
      float d = atan(length(p.xz), p.y + 20.0) * 130.0 * (1.0 + 0.17 * cos(turn * 5.0)) - 62.0, n = floor(d / 30.0 + 0.5);
      ink = vec2(max(cover(-d), stripe(d - n * 30.0, 10.5 - 2.0 * n) * step(0.5, n)), stripe(d - 15.0, 2.0));
    } else if (uPrint == ${PRINTS.indexOf("pixels")}) {
      // Pixels: crowded at the chin, a few strays at the crown
      vec2 id = floor(vec2(turn * 121.0 + 420.0, p.y + 140.0) / 20.0);
      float solid = 0.66 - 0.055 * id.y, pick = hash(id + 11.0);
      ink = vec2(step(pick, solid), step(solid, pick) * step(pick, solid + 0.09));
    } else {
      // Depth marks: heavy at the bottom, gone at the crown
      float level = (p.y + 131.0) / 22.0, weight = mix(0.44, 0.04, clamp(floor(level) / 11.0, 0.0, 1.0));
      ink = vec2(cover((weight - abs(fract(level) - 0.5)) * 22.0), 0.0);
    }
    return ink;
  }

  void main() {
    vec3 n = normalize(vNormal), v = normalize(-vView);
    // Ripples of the film running over the suit
    vec2 q = vRest.xy * 26.0 + vec2(vRest.z * 17.0, uTime * 0.5);
    float e = 0.35, r0 = noise(q);
    vec3 ripple = vec3(noise(q + vec2(e, 0.0)) - r0, noise(q + vec2(0.0, e)) - r0, 0.0) / e;
    float soft = vRegion == ${Region.SUIT} ? 1.0 : 0.04;
    n = normalize(n + ripple * 0.2 * soft);

    vec3 l = normalize(vec3(-0.55, 0.72, 0.46)), r = reflect(-v, n);
    float facing = clamp(dot(n, v), 0.0, 1.0), fresnel = pow(1.0 - facing, 4.0);
    float key = clamp(dot(n, l), 0.0, 1.0), kick = clamp(dot(n, normalize(vec3(0.9, -0.15, -0.25))), 0.0, 1.0);
    // Studio: one large softbox, a strip and the glow from below
    float studio = box(r.xy, vec2(-0.5, 0.52), vec2(0.2, 0.26), 0.14) + 0.75 * box(r.xy, vec2(0.7, 0.05), vec2(0.045, 0.6), 0.09);

    // Seams run where the suit turns from front to back
    float seam = 1.0 - smoothstep(0.012, 0.05, abs(vRestNormal.z - 0.05));
    float tone = 0.62 * pow(key, 1.7) + 0.5 * kick * kick + studio * (0.35 + 0.9 * fresnel);
    float spark = studio * 0.95 + 0.35 * fresnel * key;
    if (vRegion == ${Region.SUIT}) tone -= seam * 0.5;

    // Ink that runs over the body swallows the light
    float ink = texture2D(uInk, pool(gl_FragCoord.xy / uView)).r;
    tone *= 1.0 - 0.45 * smoothstep(0.35, 1.0, ink) * soft;

    // The outline is dark on the page and catches light over the ink, so the silhouette never gets lost
    float over = smoothstep(0.2, 0.55, ink) * uSwap.x + uSwap.y;
    float g = grain(), edge = smoothstep(0.7, 0.86, 1.0 - facing + g * 0.12);

    // Printed like the liquid: flat colors, and shadows made of grain instead of greys
    float sheen = smoothstep(0.78, 1.02, spark + g * 0.08);
    float day = 0.16 + 0.84 * smoothstep(-0.02, 0.34, key + 0.44 * kick + 0.16 * facing + g * 0.42);
    vec3 shell = mix(cShade, cShell, day), field = mix(cShade, cField, day), trim = mix(cShade, cTrim, day), gear = mix(cShade, cGear, day);
    vec3 rubber = mix(cShade, cGear, 0.04 + 0.1 * smoothstep(0.35, 0.8, key + g * 0.3) + 0.5 * smoothstep(0.9, 1.3, spark + g * 0.2));
    vec3 color = mix(cShade, cLight, smoothstep(0.34, 0.6, tone + g * 0.34));
    color = mix(color, cSpark, sheen);

    if (vRegion == ${Region.SUIT}) {
      float wave = sin(vPanel.x * 6.283185), panel = abs(vPanel.y - 0.5);
      float width = max(0.0, wave) * 0.159 + max(0.0, -wave) * 0.124;
      float tape = 1.0 - smoothstep(width - 0.01, width + 0.01, panel);
      color = mix(color, trim, tape * smoothstep(0.006, 0.024, width));
    } else if (vRegion == ${Region.HOOD} || vRegion == ${Region.RUBBER}) {
      color = rubber;
    } else if (vRegion == ${Region.GLASS}) {
      // A mirror: the dark room between two studio lights. It slides as the head turns
      vec2 d = abs(vPanel - 0.5);
      float room = r.x + 0.34 * r.y + 0.03 * sin(r.y * 9.0 + uTime * 0.4);
      color = mix(cVisor, cShade, cover(0.27 - abs(room - 0.42)));
      color = mix(color, cSpark, cover(0.035 - abs(room - 0.52)));
      // The brow carries the paint of the shell, between the side mounts
      float mount = cover(d.x - 0.047 * (vPanel.y - 0.5) - 0.355), border = cover(d.y - 0.475);
      color = mix(color, shell, cover(vPanel.y - 0.745));
      color = mix(color, rubber, max(max(mount, border), stripe(vPanel.y - 0.735, 0.012)));
    } else if (vRegion == ${Region.GLOVE}) {
      float pad = abs(fract((vPanel.x - 0.2) * 3.6) - 0.5);
      float face = dot(vRestNormal, vec3(sign(vRest.x), 1.0, 0.0) * 0.707);
      color = mix(rubber, gear, smoothstep(0.0, 0.35, face) * (1.0 - smoothstep(0.31, 0.44, pad)) * smoothstep(0.1, 0.65, vPanel.y));
      color = mix(color, trim, smoothstep(0.88, 0.94, vPanel.x) * smoothstep(0.65, 0.9, vPanel.y));
      vec3 palm = vec3(abs(vRest.x), vRest.yz) - vec3(0.468, 0.22, 0.194);
      float along = dot(palm, vec3(0.43, -0.48, 0.76));
      float grip = along - 0.44 * abs(dot(palm, vec3(0.52, -0.55, -0.65)));
      float padLine = 1.0 - smoothstep(0.003, 0.004, abs(abs(grip - 0.052) - 0.008));
      color = mix(color, gear, padLine * (1.0 - smoothstep(0.0, 0.25, vPanel.y)));
    } else if (vRegion == ${Region.FIN_BLADE}) {
      float rail = abs(2.0 * vPanel.y - 1.0);
      vec3 blade = mix(gear, rubber, max(cover(rail - 0.87), stripe(rail, 0.2)));
      blade = mix(blade, trim, stripe(rail, 0.08));
      color = mix(color, blade, cover(vPanel.x - 0.13 * rail - 0.335));
    } else if (vRegion == ${Region.GEAR}) {
      color = gear;
    } else if (vRegion == ${Region.TRIM}) {
      color = trim;
    } else if (vRegion == ${Region.SHELL}) {
      vec2 print = livery((vRest - uSkull) * 1000.0);
      color = mix(mix(shell, field, print.x), trim, print.y);
      // Lacquer: the softbox shows on the crown, never under the chin
      color = mix(color, cSpark, smoothstep(0.82, 0.92, spark + g * 0.1) * smoothstep(0.1, 0.25, vRestNormal.y));

      // Two cooling slots below the visor and the rubber lip. h follows the raised lower rim
      float s = vPanel.y * 380.0, h = vPanel.x * 280.0 - 140.0;
      vec2 slot = vec2(s - 38.0, h + 48.0);
      float vent = length(max(abs(slot) - vec2(15.0, 2.5 - 0.09 * slot.x), 0.0));
      color = mix(color, cShade, cover(2.6 - vent));
      color = mix(color, rubber, cover(-119.0 - h));
    } else if (vRegion == ${Region.DIAL}) {
      // Depth gauge, with ticks on the outer bezel and a high-visibility needle
      vec2 p = 2.0 * vPanel - 1.0;
      float rad = length(p), a = atan(p.y, p.x + 0.00001);
      float ticks = step(0.78, rad) * step(rad, 0.98) * step(0.66, fract(a * 3.82));
      color = mix(cShade, gear, ticks);
      color = mix(color, cVisor, step(0.48, rad) * step(rad, 0.68) * smoothstep(-1.6, -1.5, a));
      float needle = box(vec2(p.x + 0.58 * p.y, p.y), vec2(0.0, 0.26), vec2(0.05, 0.36), 0.02);
      color = mix(color, trim, max(needle, 1.0 - smoothstep(0.13, 0.16, rad)));
    } else if (vRegion == ${Region.WEBBING}) {
      color = mix(gear, rubber, cover(abs(vPanel.x - 0.5) - 0.42));
    }
    color = mix(color, mix(cShade, cLight, over), edge * 0.88);
    gl_FragColor = vec4(color, 1.0);
    if (uFade < 1.0 && noise(vBody.xy * 14.0 + vBody.z * 9.0) + g * 0.2 > uFade * 1.25) discard;
  }
`;

const LINES_FRAGMENT = /* glsl */ `
  ${COMMON}
  uniform vec3 cVisor;
  varying vec3 vNormal, vRest, vRestNormal, vView, vBody;
  flat varying int vRegion;
  void main() {
    // The visor stays solid: it gives the figure a face
    if (vRegion == ${Region.GLASS} && gl_FrontFacing) { gl_FragColor = vec4(cVisor, uFade); return; }
    // Horizontal sections through the body, like the levels on a map
    float h = (vBody.y + vBody.z * 0.22) * 46.0 - uTime * 0.6, d = abs(fract(h) - 0.5) / max(fwidth(h), 1e-4);
    float cut = 1.0 - smoothstep(0.55 * uUnit - 0.5, 0.55 * uUnit + 0.7, 0.5 / max(fwidth(h), 1e-4) - d);
    float edge = pow(1.0 - abs(dot(normalize(vNormal), normalize(-vView))), 3.0);
    float a = max(cut, smoothstep(0.55, 0.8, edge + grain() * 0.2)) * (gl_FrontFacing ? 1.0 : 0.35) * uFade;
    if (a < 0.04) discard;
    gl_FragColor = vec4(vRegion == ${Region.FIN_BLADE} ? cSpark : cLine, a);
  }
`;

const GHOST_FRAGMENT = /* glsl */ `
  ${COMMON}
  varying vec3 vNormal, vRest, vRestNormal, vView, vBody;
  flat varying int vRegion;
  void main() {
    float edge = pow(1.0 - clamp(dot(normalize(vNormal), normalize(-vView)), 0.0, 1.0), 2.2);
    float a = smoothstep(0.1, 0.9, edge + grain() * 0.22) * 0.8 * uFade;
    if (a < 0.03) discard;
    gl_FragColor = vec4(cSpark, a);
  }
`;

const POINT_VERTEX = /* glsl */ `
  ${SKINNING}
  attribute float aSeed;
  uniform float uUnit, uTime, uSize;
  varying float vTone, vSeed;
  void main() {
    mat4 m = skinMatrix();
    vec3 n = normalize(normalMatrix * (mat3(m) * normal));
    vec4 view = modelViewMatrix * (m * vec4(position + normal * 0.012 * pow(0.5 + 0.5 * sin(uTime * 1.3 + aSeed * 40.0), 6.0), 1.0));
    float facing = dot(n, normalize(-view.xyz));
    vTone = facing > 0.0 ? 1.0 : 0.3;
    vSeed = aSeed;
    gl_Position = projectionMatrix * view;
    gl_PointSize = uUnit * uSize * (aSeed > 0.93 ? 2.6 : 1.0) * (0.85 + 0.5 * pow(1.0 - abs(facing), 2.0));
  }
`;
const POINT_FRAGMENT = /* glsl */ `
  ${COMMON}
  varying float vTone, vSeed;
  void main() { gl_FragColor = vec4(vSeed > 0.93 ? cLight : cSpark, vTone * uFade); }
`;

const NERVE_VERTEX = /* glsl */ `
  ${SKINNING}
  attribute float aAlong;
  varying float vAlong;
  varying vec3 vNormal;
  void main() {
    mat4 m = skinMatrix();
    vAlong = aAlong;
    vNormal = normalMatrix * (mat3(m) * normal);
    gl_Position = projectionMatrix * modelViewMatrix * m * vec4(position, 1.0);
  }
`;
const NERVE_FRAGMENT = /* glsl */ `
  ${COMMON}
  varying float vAlong;
  varying vec3 vNormal;
  void main() {
    // Signals leave the head and run to the hands and fins
    float pulse = smoothstep(0.86, 1.0, fract(vAlong * 1.4 - uTime * 0.45));
    vec3 color = mix(cLight, cSpark, max(pulse, vAlong < -0.5 ? smoothstep(0.35, 0.75, normalize(vNormal).y + grain() * 0.4) : 0.0));
    gl_FragColor = vec4(color, uFade);
  }
`;

/** Red: ink this part leaks. Green: silhouette. */
const MASK_FRAGMENT = /* glsl */ `
  precision highp float;
  uniform float uLeak;
  flat varying int vRegion;
  void main() { gl_FragColor = vec4((vRegion == ${Region.GLOVE} || vRegion == ${Region.FIN_BLADE} ? 1.0 : 0.12) * uLeak, 1.0, 0.0, 1.0); }
`;

function seeded(seed: number) {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Center of the helmet, found from its highest and foremost points (see `shell` in gen-diver.ts). */
function skullCenter(geometry: THREE.BufferGeometry) {
  const p = geometry.getAttribute("position"), region = geometry.getAttribute("_region");
  let top = -Infinity, front = -Infinity;
  for (let i = 0; i < p.count; i++) if (region.getX(i) === Region.SHELL) { top = Math.max(top, p.getY(i)); front = Math.max(front, p.getZ(i)); }
  return new THREE.Vector3(0, top - 0.135, front - 0.156);
}

/** Even cloud of points over the surface; each keeps the bones of the nearest corner. */
function samplePoints(source: THREE.BufferGeometry, count: number) {
  const index = source.index!, p = source.getAttribute("position"), n = source.getAttribute("normal"), si = source.getAttribute("skinIndex"), sw = source.getAttribute("skinWeight");
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), sums = new Float32Array(index.count / 3), random = seeded(7);
  let total = 0;
  for (let t = 0; t < sums.length; t++) {
    a.fromBufferAttribute(p, index.getX(t * 3)); b.fromBufferAttribute(p, index.getX(t * 3 + 1)).sub(a); c.fromBufferAttribute(p, index.getX(t * 3 + 2)).sub(a);
    sums[t] = total += b.cross(c).length();
  }
  const out = { position: new Float32Array(count * 3), normal: new Float32Array(count * 3), skinIndex: new Float32Array(count * 4), skinWeight: new Float32Array(count * 4), aSeed: new Float32Array(count) };
  for (let i = 0; i < count; i++) {
    const pick = random() * total;
    let lo = 0, hi = sums.length - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (sums[mid] < pick) lo = mid + 1; else hi = mid; }
    let u = random(), v = random();
    if (u + v > 1) { u = 1 - u; v = 1 - v; }
    const corner = [0, 1, 2].map((k) => index.getX(lo * 3 + k)), weight = [1 - u - v, u, v], near = corner[weight.indexOf(Math.max(...weight))];
    for (let k = 0; k < 3; k++) out.position[i * 3 + k] = corner.reduce((sum, vertex, j) => sum + p.getComponent(vertex, k) * weight[j], 0);
    for (let k = 0; k < 3; k++) out.normal[i * 3 + k] = n.getComponent(near, k);
    for (let k = 0; k < 4; k++) { out.skinIndex[i * 4 + k] = si.getComponent(near, k); out.skinWeight[i * 4 + k] = sw.getComponent(near, k); }
    out.aSeed[i] = random();
  }
  const g = new THREE.BufferGeometry();
  for (const [name, data] of Object.entries(out)) g.setAttribute(name, new THREE.BufferAttribute(data, data.length / count));
  return g;
}

/** Thin filaments along the skeleton plus the core in the head. */
function growNerves(names: string[], at: Map<string, THREE.Vector3>) {
  const random = seeded(21), id = (name: string) => names.indexOf(name);
  const spine = ["head", "neck01", "spine01", "spine02", "spine03", "spine04", "spine05", "root"];
  const paths: Array<{ bones: string[]; spread: number; count: number }> = [{ bones: spine, spread: 0.05, count: 14 }];
  for (const s of ["L", "R"]) {
    for (let f = 1; f <= 5; f++) paths.push({ bones: ["head", "neck01", "spine01", `clavicle_${s}`, `shoulder01_${s}`, `upperarm01_${s}`, `lowerarm01_${s}`, `lowerarm02_${s}`, `wrist_${s}`, `finger${f}-1_${s}`, `finger${f}-2_${s}`, `finger${f}-3_${s}`], spread: 0.024, count: 3 });
    paths.push({ bones: [...spine, `upperleg01_${s}`, `lowerleg01_${s}`, `foot_${s}`, `fin1_${s}`, `fin2_${s}`, `fin3_${s}`], spread: 0.04, count: 10 });
  }
  const position: number[] = [], normal: number[] = [], skinIndex: number[] = [], skinWeight: number[] = [], along: number[] = [], index: number[] = [];
  const side = new THREE.Vector3(), up = new THREE.Vector3(), dir = new THREE.Vector3(), p = new THREE.Vector3(), n = new THREE.Vector3();
  const SIDES = 5, STEP = 7;
  for (const path of paths) for (let c = 0; c < path.count; c++) {
    const phase = random() * 6.28, turn = 1.5 + random() * 3, radius = 0.0014 + random() * 0.0022;
    const knots = path.bones.map((name) => at.get(name)!), rows = (knots.length - 1) * STEP;
    const curve = new THREE.CatmullRomCurve3(knots.map((k) => k.clone())), base = position.length / 3;
    for (let i = 0; i <= rows; i++) {
      const t = i / rows, k = Math.min(knots.length - 2, Math.floor(i / STEP)), f = i / STEP - k;
      curve.getPoint(t, p); dir.copy(curve.getTangent(t));
      side.set(0, 0, 1).cross(dir).normalize(); up.copy(dir).cross(side);
      const wide = path.spread * Math.sin(Math.min(1, t * 3) * 1.57) * (0.35 + 0.65 * Math.abs(Math.sin(t * 9 + phase))) * (1 - 0.75 * t), a = phase + t * turn * 6.28;
      p.addScaledVector(side, Math.cos(a) * wide).addScaledVector(up, Math.sin(a) * wide);
      for (let j = 0; j < SIDES; j++) {
        const b = (j / SIDES) * 6.283;
        n.copy(side).multiplyScalar(Math.cos(b)).addScaledVector(up, Math.sin(b));
        position.push(p.x + n.x * radius, p.y + n.y * radius, p.z + n.z * radius); normal.push(n.x, n.y, n.z);
        // Joints bend smoothly: share each step between the bone before and after
        skinIndex.push(id(path.bones[k]), id(path.bones[k + 1]), 0, 0); const w = f * f * (3 - 2 * f) * 0.5 + (f > 0.5 ? (f - 0.5) : 0); skinWeight.push(1 - w, w, 0, 0);
        along.push(t);
        if (i < rows) { const q = base + i * SIDES + j, r = base + i * SIDES + ((j + 1) % SIDES); index.push(q, r, q + SIDES, r, r + SIDES, q + SIDES); }
      }
    }
  }
  // Core
  const core = new THREE.IcosahedronGeometry(1, 5), head = at.get("head")!, start = position.length / 3, cp = core.getAttribute("position");
  for (let i = 0; i < cp.count; i++) {
    n.fromBufferAttribute(cp, i).normalize();
    const fold = 1 + 0.07 * Math.sin(n.x * 11 + Math.sin(n.y * 9) * 2) * Math.cos(n.z * 10);
    position.push(head.x + n.x * 0.06 * fold, head.y + 0.085 + n.y * 0.07 * fold, head.z + 0.012 + n.z * 0.08 * fold);
    normal.push(n.x, n.y, n.z); skinIndex.push(id("head"), 0, 0, 0); skinWeight.push(1, 0, 0, 0); along.push(-1); index.push(start + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(position, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute("skinIndex", new THREE.Float32BufferAttribute(skinIndex, 4)); g.setAttribute("skinWeight", new THREE.Float32BufferAttribute(skinWeight, 4));
  g.setAttribute("aAlong", new THREE.Float32BufferAttribute(along, 1)); g.setIndex(index);
  return g;
}

export class Diver {
  /** One group per layer; the scene places them. */
  layers: THREE.Group[] = LAYERS.map(() => new THREE.Group());
  mask: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Shared by every material of the body. */
  shared: Record<string, THREE.IUniform>;
  fades: THREE.IUniform<number>[] = LAYERS.map(() => ({ value: 1 }));
  /** How much ink the body lets go, 0 to 1. */
  leak: THREE.IUniform<number> = { value: 1 };
  private bones: THREE.Bone[];
  private matrices: THREE.DataTexture;
  private inverses: THREE.Matrix4[];
  private poses: Record<PoseName, THREE.Quaternion[]>;
  private root: THREE.Object3D;
  private turn = new THREE.Quaternion();
  private euler = new THREE.Euler();
  private matrix = new THREE.Matrix4();
  private resources: Array<{ dispose(): void }> = [];

  constructor(model: THREE.Object3D, coarse: boolean) {
    model.updateMatrixWorld(true);
    let source: THREE.SkinnedMesh | undefined;
    model.traverse((node) => { if (node instanceof THREE.SkinnedMesh) source = node; });
    if (!source) throw new Error("The diver model has no skinned mesh");
    this.bones = source.skeleton.bones;
    this.root = this.bones[0].parent ?? model;
    const rest = readRest(this.bones), geometry = source.geometry;
    this.inverses = source.skeleton.boneInverses;
    this.poses = Object.fromEntries(Object.entries(POSES).map(([name, pose]) => [name, solvePose(this.bones, rest, pose)])) as Record<PoseName, THREE.Quaternion[]>;
    this.poses.dive.forEach((q, i) => this.bones[i].quaternion.copy(q));

    this.matrices = new THREE.DataTexture(new Float32Array(this.bones.length * 16), 4, this.bones.length, THREE.RGBAFormat, THREE.FloatType);
    this.shared = {
      uBones: { value: this.matrices }, uTime: { value: 0 }, uUnit: { value: 1 }, uView: { value: new THREE.Vector2(1, 1) }, uInk: { value: null }, uSwap: { value: new THREE.Vector2(1, 0) }, uDrift: { value: 0 }, uMargin: { value: 0 },
      cShade: { value: new THREE.Vector3() }, cLight: { value: new THREE.Vector3() }, cSpark: { value: new THREE.Vector3() }, cLine: { value: new THREE.Vector3() },
      cShell: { value: new THREE.Vector3() }, cField: { value: new THREE.Vector3() }, cTrim: { value: new THREE.Vector3() }, cVisor: { value: new THREE.Vector3() }, cGear: { value: new THREE.Vector3() },
      uPrint: { value: 0 }, uSkull: { value: skullCenter(geometry) },
    };
    const material = (layer: number, vertexShader: string, fragmentShader: string, extra: THREE.ShaderMaterialParameters = {}) => {
      const m = new THREE.ShaderMaterial({ vertexShader, fragmentShader, toneMapped: false, ...extra });
      m.uniforms = { ...this.shared, uFade: this.fades[layer] ?? { value: 1 }, uLeak: this.leak, uSize: { value: 1.4 } };
      this.resources.push(m);
      return m;
    };
    const points = samplePoints(geometry, coarse ? 12000 : 30000), nerves = growNerves(this.bones.map((b) => b.name), rest.at);
    this.resources.push(geometry, points, nerves, this.matrices);
    const see = { transparent: true, depthWrite: true };
    this.layers[0].add(new THREE.Mesh(geometry, material(0, BODY_VERTEX, SKIN_FRAGMENT)));
    this.layers[1].add(new THREE.Mesh(geometry, material(1, BODY_VERTEX, LINES_FRAGMENT, { ...see, side: THREE.DoubleSide })));
    this.layers[2].add(new THREE.Points(points, material(2, POINT_VERTEX, POINT_FRAGMENT, { ...see, depthWrite: false })));
    this.layers[3].add(new THREE.Mesh(nerves, material(3, NERVE_VERTEX, NERVE_FRAGMENT, see)), new THREE.Mesh(geometry, material(3, BODY_VERTEX, GHOST_FRAGMENT, { ...see, depthWrite: false })));
    this.layers[3].children[1].renderOrder = 1;
    this.mask = new THREE.Mesh(geometry, material(-1, BODY_VERTEX, MASK_FRAGMENT));
    for (const node of [...this.layers.flatMap((g) => g.children), this.mask]) node.frustumCulled = false;
  }

  /** Eases the body towards a pose (or cuts to it), turns it into the dive by `dive`, and adds the swimming motion on top unless `still`. */
  update(time: number, dt: number, pose: PoseName, dive: number, look: { x: number; y: number }, cut = false, still = false) {
    const follow = cut ? 1 : 1 - Math.exp(-2.6 * dt), target = this.poses[pose];
    const sway = (name: string, x: number, y = 0, z = 0) => {
      const bone = this.current.get(name);
      if (bone) bone.quaternion.multiply(this.turn.setFromEuler(this.euler.set(x, y, z)));
    };
    this.bones.forEach((bone, i) => { this.base[i] ??= target[i].clone(); this.base[i].slerp(target[i], follow); bone.quaternion.copy(this.base[i]).slerp(this.poses.dive[i], dive); });
    if (!this.current.size) this.bones.forEach((bone) => this.current.set(bone.name, bone));
    const wave = (speed: number, phase: number) => (still ? 0 : Math.sin(time * speed - phase));
    for (const [s, side] of [["L", 0], ["R", Math.PI]] as const) {
      sway(`upperleg01_${s}`, 0.1 * wave(1.5, side));
      sway(`lowerleg01_${s}`, 0.1 * wave(1.5, side + 0.7) + 0.05);
      sway(`foot_${s}`, 0.1 * wave(1.5, side + 1.2));
      sway(`fin1_${s}`, 0.12 * wave(1.5, side + 1.6)); sway(`fin2_${s}`, 0.16 * wave(1.5, side + 2.1)); sway(`fin3_${s}`, 0.2 * wave(1.5, side + 2.6));
      sway(`upperarm01_${s}`, 0.05 * wave(0.8, side), 0, 0.05 * wave(0.7, side + 1));
      sway(`lowerarm01_${s}`, 0.06 * wave(0.9, side + 0.8));
      sway(`wrist_${s}`, 0.09 * wave(1, side + 1.4), 0, 0.05 * wave(0.8, side));
    }
    sway("spine03", 0.03 * wave(1.5, 0.4), 0, 0.02 * wave(0.7, 0));
    sway("neck01", look.y * 0.16, look.x * 0.3);
    sway("head", look.y * 0.22, look.x * 0.42);
    this.root.updateMatrixWorld(true);
    const data = this.matrices.image.data as Float32Array;
    this.bones.forEach((bone, i) => this.matrix.multiplyMatrices(bone.matrixWorld, this.inverses[i]).toArray(data, i * 16));
    this.matrices.needsUpdate = true;
    this.shared.uTime.value = time;
  }
  /** Where a part of the body is right now, in the diver's own space. */
  locate(focus: Focus, out: THREE.Vector3) {
    if (focus === "body") return out.set(0, -0.3, 0);
    this.current.get(FOCUS_BONE[focus])!.getWorldPosition(out);
    return focus === "head" ? out.add(this.lift.set(0, 0.04, 0)) : out;
  }
  /** Tip of a fin, past its last bone. */
  finTip(side: "L" | "R", out: THREE.Vector3) {
    this.current.get(`fin3_${side}`)!.getWorldPosition(out);
    return out.multiplyScalar(2).sub(this.current.get(`fin2_${side}`)!.getWorldPosition(this.lift));
  }
  private lift = new THREE.Vector3();
  private base: THREE.Quaternion[] = [];
  private current = new Map<string, THREE.Bone>();

  dispose() { this.resources.forEach((r) => r.dispose()); }
}
