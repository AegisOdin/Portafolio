/**
 * The liquid itself: a small incompressible fluid solver on the GPU (advection, vorticity, pressure
 * projection) that carries ink. Springs and the diver feed it; text blocks push it away.
 *
 * Lengths are in screen heights from the lower left corner of the screen, so it behaves the same on a
 * phone and on a 4K display. The pool is taller than the screen: what scrolls into view was already moving.
 *
 * Scrolling is not a force here. The pool is a window over water that belongs to the page: it moves in whole
 * cells, so the picture is carried along untouched, and every noise is tied to the page (`ground`).
 */
import * as THREE from "three";
import { NOISE, PASS_VERTEX } from "./glsl.ts";
import { MAX_SPRINGS } from "./springs.ts";

export interface Rect { x: number; y: number; w: number; h: number }
export interface FluidStep {
  dt: number;
  /** Position and speed. */
  pointer: { x: number; y: number; vx: number; vy: number };
  /** Cells the content moves up before this step. */
  shift: number;
  /** 0 to 1 while the scroll moves the diver: old ink dissolves and the contour lines keep up. */
  hurry: number;
  /** Places where ink wells up. `power` goes from 0 to 1. */
  springs: Array<{ x: number; y: number; radius: number; power: number }>;
}

/** Part of a screen that is simulated above and below the visible one. */
export const OVERSCAN = 0.35;
export const TALL = 1 + 2 * OVERSCAN;
const MAX_DRY = 32;

const HEAD = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform vec2 uCell, uSpan; // one cell in uv, size of the pool
  uniform float uDt, uTime, uOrigin;
  vec2 here() { return vUv * uSpan - vec2(0.0, ${OVERSCAN}); }
  /** The same place, counted from a fixed point of the page. */
  vec2 ground() { return here() - vec2(0.0, uOrigin); }
`;
/** Needs NOISE. Strength of the springs at a point, and the push they give the water. */
const SPRINGS = /* glsl */ `
  uniform vec4 uSprings[${MAX_SPRINGS}];
  float spring(vec2 p, out vec2 push) {
    float sum = 0.0;
    push = vec2(0.0);
    vec2 g = ground() * 6.0, wobble = vec2(noise(g + uTime * 0.31), noise(g + 9.7 - uTime * 0.27)) - 0.5;
    for (int i = 0; i < ${MAX_SPRINGS}; i++) {
      vec4 s = uSprings[i];
      if (s.w <= 0.0) continue;
      vec2 d = p - s.xy;
      float a = smoothstep(s.z, s.z * 0.45, length(d + wobble * s.z * 1.1)) * s.w;
      push += a * (vec2(-d.y, d.x) / s.z * (sin(s.z * 900.0) > 0.0 ? 0.38 : -0.38) + vec2(sin(uTime * 0.33 + s.z * 90.0) * 0.26, 0.13));
      sum = max(sum, a);
    }
    return sum;
  }
`;

const PASSES = {
  copy: /* glsl */ `
    uniform sampler2D uMap;
    void main() { gl_FragColor = texture2D(uMap, vUv); }
  `,
  /** Carries everything along with the page. Water that enters already has the halo its springs will give it. */
  shift: /* glsl */ `
    uniform sampler2D uMap;
    uniform vec4 uSprings[${MAX_SPRINGS}];
    uniform float uShift, uHalo;
    void main() {
      float y = vUv.y - uShift;
      if (y > 0.0 && y < 1.0) { gl_FragColor = texture2D(uMap, vec2(vUv.x, y)); return; }
      float halo = 0.0;
      for (int i = 0; i < ${MAX_SPRINGS}; i++) {
        vec4 s = uSprings[i];
        if (s.w <= 0.0) continue;
        float d = max(0.0, length(here() - s.xy) - s.z * 0.75);
        halo += s.w * sqrt(s.z / (s.z + d)) * exp(-9.3 * d); // where spreading and fading balance out
      }
      gl_FragColor = vec4(min(halo, 1.0) * uHalo, 0.0, 0.0, 1.0);
    }
  `,
  /** Where text sits: 1 on it, fading out around it. */
  dry: /* glsl */ `
    uniform vec4 uRects[${MAX_DRY}];
    uniform int uCount;
    uniform float uMargin;
    void main() {
      vec2 p = here();
      float d = 10.0;
      for (int i = 0; i < ${MAX_DRY}; i++) {
        if (i >= uCount) break;
        vec2 q = abs(p - uRects[i].xy) - uRects[i].zw;
        d = min(d, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0));
      }
      gl_FragColor = vec4(1.0 - smoothstep(uMargin * 0.22, uMargin * 1.6, d), 0.0, 0.0, 1.0);
    }
  `,
  curl: /* glsl */ `
    uniform sampler2D uVelocity;
    void main() {
      float l = texture2D(uVelocity, vUv - vec2(uCell.x, 0.0)).y, r = texture2D(uVelocity, vUv + vec2(uCell.x, 0.0)).y;
      float b = texture2D(uVelocity, vUv - vec2(0.0, uCell.y)).x, t = texture2D(uVelocity, vUv + vec2(0.0, uCell.y)).x;
      gl_FragColor = vec4(0.5 * (r - l - t + b), 0.0, 0.0, 1.0);
    }
  `,
  velocity: /* glsl */ `
    uniform sampler2D uVelocity, uCurl, uDry, uBody;
    uniform vec4 uPointer; // position, speed
    ${NOISE}
    ${SPRINGS}
    float field(vec2 p) { return noise(p + uTime * 0.06) + 0.5 * noise(p * 2.03 - uTime * 0.09); }
    void main() {
      vec2 p = here(), g = ground();
      vec2 v = texture2D(uVelocity, vUv - texture2D(uVelocity, vUv).xy / uSpan * uDt).xy;

      // Keep the small swirls alive
      float c = texture2D(uCurl, vUv).x;
      vec2 n = vec2(abs(texture2D(uCurl, vUv + vec2(0.0, uCell.y)).x) - abs(texture2D(uCurl, vUv - vec2(0.0, uCell.y)).x),
                    abs(texture2D(uCurl, vUv - vec2(uCell.x, 0.0)).x) - abs(texture2D(uCurl, vUv + vec2(uCell.x, 0.0)).x));
      v += n / (length(n) + 1e-4) * c * 4.5 * uDt;

      // A slow current that never stops
      float e = 0.05;
      vec2 q = g * 1.9;
      v += vec2(field(q + vec2(0.0, e)) - field(q - vec2(0.0, e)), field(q - vec2(e, 0.0)) - field(q + vec2(e, 0.0))) / (2.0 * e) * 0.04 * uDt;

      // The diver's wake rises, springs swirl
      vec2 push;
      spring(p, push);
      v += push * uDt + vec2(noise(g * 9.0 + uTime * 0.5) - 0.5, 0.95) * texture2D(uBody, vUv).r * uDt;

      vec2 d = p - uPointer.xy;
      v += uPointer.zw * exp(-dot(d, d) * 160.0) * min(1.0, uDt * 14.0);

      // Text holds the water still
      v *= 1.0 - texture2D(uDry, vUv).r * min(1.0, uDt * 20.0);
      gl_FragColor = vec4(v * exp(-0.8 * uDt), 0.0, 1.0);
    }
  `,
  divergence: /* glsl */ `
    uniform sampler2D uVelocity;
    void main() {
      vec2 l = texture2D(uVelocity, vUv - vec2(uCell.x, 0.0)).xy, r = texture2D(uVelocity, vUv + vec2(uCell.x, 0.0)).xy;
      vec2 b = texture2D(uVelocity, vUv - vec2(0.0, uCell.y)).xy, t = texture2D(uVelocity, vUv + vec2(0.0, uCell.y)).xy;
      gl_FragColor = vec4(0.5 * (r.x - l.x + t.y - b.y), 0.0, 0.0, 1.0);
    }
  `,
  pressure: /* glsl */ `
    uniform sampler2D uPressure, uDivergence;
    void main() {
      float l = texture2D(uPressure, vUv - vec2(uCell.x, 0.0)).x, r = texture2D(uPressure, vUv + vec2(uCell.x, 0.0)).x;
      float b = texture2D(uPressure, vUv - vec2(0.0, uCell.y)).x, t = texture2D(uPressure, vUv + vec2(0.0, uCell.y)).x;
      gl_FragColor = vec4((l + r + b + t - texture2D(uDivergence, vUv).x) * 0.25, 0.0, 0.0, 1.0);
    }
  `,
  project: /* glsl */ `
    uniform sampler2D uVelocity, uPressure;
    void main() {
      float l = texture2D(uPressure, vUv - vec2(uCell.x, 0.0)).x, r = texture2D(uPressure, vUv + vec2(uCell.x, 0.0)).x;
      float b = texture2D(uPressure, vUv - vec2(0.0, uCell.y)).x, t = texture2D(uPressure, vUv + vec2(0.0, uCell.y)).x;
      gl_FragColor = vec4(texture2D(uVelocity, vUv).xy - 0.5 * vec2(r - l, t - b), 0.0, 1.0);
    }
  `,
  ink: /* glsl */ `
    uniform sampler2D uInk, uVelocity, uDry, uBody;
    uniform vec4 uPointer;
    uniform float uHurry;
    ${NOISE}
    ${SPRINGS}
    void main() {
      vec2 p = here(), g = ground(), from = vUv - texture2D(uVelocity, vUv).xy / uSpan * uDt;
      float inside = step(0.0, from.y) * step(from.y, 1.0);
      float ink = max(0.0, texture2D(uInk, from).r * exp(-(0.42 + 3.0 * uHurry) * uDt) - 0.035 * uDt) * inside;
      float dry = texture2D(uDry, vUv).r;

      // Ink leaks from the diver in strands, mostly from hands and fins
      float leak = texture2D(uBody, vUv).r, strands = 0.65 * noise(g * 11.0 + vec2(uTime * 0.13, uTime * 0.31)) + 0.35 * noise(g * 23.0 - uTime * 0.2);
      ink = max(ink, smoothstep(0.34, 0.66, strands * 0.8 + leak * 0.3 - 0.1) * leak * 1.1);

      vec2 push, d = p - uPointer.xy;
      ink = max(ink, spring(p, push) * 1.05 * (1.0 - dry));
      ink += exp(-dot(d, d) * 900.0) * min(length(uPointer.zw), 1.5) * uDt * 2.2 * (1.0 - dry);

      // Text hides the ink at once but takes a moment to push it out, so scrolling does not wipe the pool
      ink *= 1.0 - dry * min(1.0, uDt * 1.6);
      gl_FragColor = vec4(min(ink, 1.25), 0.0, 0.0, 1.0);
    }
  `,
  /** A soft, wide halo of the ink. Its level curves are the contour lines. */
  relief: /* glsl */ `
    uniform sampler2D uRelief, uInk, uVelocity, uBody;
    uniform float uMove;
    void main() {
      vec2 at = vUv - texture2D(uVelocity, vUv).xy / uSpan * uDt * 0.7 * uMove, o = uCell * 2.5;
      float sum = texture2D(uRelief, at).r * 0.2;
      sum += (texture2D(uRelief, at + vec2(o.x, 0.0)).r + texture2D(uRelief, at - vec2(o.x, 0.0)).r + texture2D(uRelief, at + vec2(0.0, o.y)).r + texture2D(uRelief, at - vec2(0.0, o.y)).r) * 0.125;
      sum += (texture2D(uRelief, at + o).r + texture2D(uRelief, at - o).r + texture2D(uRelief, at + vec2(o.x, -o.y)).r + texture2D(uRelief, at + vec2(-o.x, o.y)).r) * 0.075;
      float source = max(smoothstep(0.1, 0.7, texture2D(uInk, vUv).r), texture2D(uBody, vUv).g);
      gl_FragColor = vec4(mix(sum * exp(-0.4 * uDt), 1.0, source * min(1.0, uDt * 6.0)), 0.0, 0.0, 1.0);
    }
  `,
};
type PassName = keyof typeof PASSES;

interface Pair { read: THREE.WebGLRenderTarget; write: THREE.WebGLRenderTarget }

const blank = (type: string) => (type === "vec2" ? new THREE.Vector2() : type === "vec4" ? new THREE.Vector4() : type === "sampler2D" ? null : 0);

export class Fluid {
  private renderer: THREE.WebGLRenderer;
  private quad: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private stage = new THREE.Scene();
  private camera = new THREE.Camera();
  private passes: Record<PassName, THREE.ShaderMaterial>;
  /** Grid rows per screen height, and pressure iterations. */
  private quality: { flow: number; ink: number; rounds: number };
  private time = 0;
  private origin = 0;
  private aspect = 1;
  private rects = Array.from({ length: MAX_DRY }, () => new THREE.Vector4());
  private springs = Array.from({ length: MAX_SPRINGS }, () => new THREE.Vector4());
  private pointer = new THREE.Vector4();

  private velocity!: Pair;
  private pressure!: Pair;
  private curl!: THREE.WebGLRenderTarget;
  private divergence!: THREE.WebGLRenderTarget;
  ink!: Pair;
  relief!: Pair;
  dry!: THREE.WebGLRenderTarget;
  /** The diver, painted by the scene before each step. Red: how much ink each part leaks. Green: silhouette. */
  body!: THREE.WebGLRenderTarget;

  constructor(renderer: THREE.WebGLRenderer, coarse: boolean) {
    this.renderer = renderer;
    this.quality = coarse ? { flow: 90, ink: 270, rounds: 10 } : { flow: 150, ink: 450, rounds: 18 }; // both a whole number of rows in the pool, one a multiple of the other
    const triangle = new THREE.BufferGeometry();
    triangle.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    triangle.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.passes = Object.fromEntries(Object.entries(PASSES).map(([name, body]) => {
      const fragmentShader = HEAD + body;
      const declared = Array.from(fragmentShader.matchAll(/uniform\s+(\w+)\s+([^;]+);/g)).flatMap(([, type, names]) => names.split(",").map((n) => [n.trim().replace(/\[.*/, ""), { value: blank(type) }]));
      return [name, new THREE.ShaderMaterial({ vertexShader: PASS_VERTEX, fragmentShader, uniforms: Object.fromEntries(declared), depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false })];
    })) as Record<PassName, THREE.ShaderMaterial>;
    this.passes.dry.uniforms.uRects.value = this.rects;
    this.quad = new THREE.Mesh(triangle, this.passes.dry);
    this.quad.frustumCulled = false;
    this.stage.add(this.quad);
  }

  /** Compiles every pass ahead of time. */
  prepare() {
    const scene = new THREE.Scene();
    for (const material of Object.values(this.passes)) scene.add(new THREE.Mesh(this.quad.geometry, material));
    this.renderer.setRenderTarget(this.curl);
    const ready = this.renderer.compileAsync(scene, this.camera);
    this.renderer.setRenderTarget(null);
    return ready;
  }

  private target(rows: number, format: THREE.PixelFormat, options: THREE.RenderTargetOptions = {}) {
    return new THREE.WebGLRenderTarget(Math.max(8, Math.round(rows * this.aspect)), Math.round(rows * TALL), {
      type: THREE.HalfFloatType, format, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...options,
    });
  }

  /** Height of a cell of the coarsest grid. The water moves with the page in steps of this size. */
  get cell() { return TALL / this.velocity.read.height; }

  resize(aspect: number) {
    if (this.body && Math.abs(aspect - this.aspect) < 0.02) return;
    const old = this.targets(), kept = this.body ? [this.velocity.read, this.ink.read, this.relief.read] : [];
    this.aspect = aspect;
    const { flow, ink } = this.quality, one = THREE.RedFormat;
    const pair = (rows: number, format: THREE.PixelFormat): Pair => ({ read: this.target(rows, format), write: this.target(rows, format) });
    this.velocity = pair(flow, THREE.RGFormat);
    this.pressure = pair(flow, one);
    this.ink = pair(ink, one);
    this.relief = pair(flow, one);
    this.curl = this.target(flow, one);
    this.divergence = this.target(flow, one);
    this.dry = this.target(ink / 2, one);
    this.body = this.target(ink, THREE.RGFormat, { type: THREE.UnsignedByteType, depthBuffer: true });
    for (const t of this.targets()) { this.renderer.setRenderTarget(t); this.renderer.clear(); }
    // Stretch what was there into the new shape instead of starting over
    [this.velocity, this.ink, this.relief].forEach((next, i) => { if (kept[i]) this.run("copy", next.read, { uMap: kept[i].texture }); });
    this.renderer.setRenderTarget(null);
    old.forEach((t) => t.dispose());
  }

  private targets(): THREE.WebGLRenderTarget[] {
    if (!this.body) return [];
    return [this.velocity, this.pressure, this.ink, this.relief].flatMap((p) => [p.read, p.write]).concat(this.curl, this.divergence, this.dry, this.body);
  }

  private run(name: PassName, target: THREE.WebGLRenderTarget, values: Record<string, unknown> = {}) {
    const { uniforms } = (this.quad.material = this.passes[name]);
    uniforms.uTime.value = this.time;
    uniforms.uOrigin.value = this.origin;
    (uniforms.uSpan.value as THREE.Vector2).set(this.aspect, TALL);
    (uniforms.uCell.value as THREE.Vector2).set(1 / target.width, 1 / target.height);
    for (const [key, value] of Object.entries(values)) uniforms[key].value = value;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.stage, this.camera);
  }
  private advance(name: PassName, pair: Pair, values: Record<string, unknown>) {
    this.run(name, pair.write, values);
    [pair.read, pair.write] = [pair.write, pair.read];
  }

  /** Marks the text blocks. */
  setDry(rects: Rect[], margin: number) {
    const count = Math.min(rects.length, MAX_DRY);
    for (let i = 0; i < count; i++) { const r = rects[i]; this.rects[i].set(r.x + r.w / 2, r.y + r.h / 2, r.w / 2, r.h / 2); }
    this.run("dry", this.dry, { uCount: count, uMargin: margin });
    this.renderer.setRenderTarget(null);
  }

  step({ dt: uDt, pointer, shift, hurry: uHurry, springs }: FluidStep) {
    this.time += uDt;
    this.springs.forEach((v, i) => { const s = springs[i]; if (s) v.set(s.x, s.y, s.radius, s.power); else v.set(0, 0, 0, 0); });
    const uPointer = this.pointer.set(pointer.x, pointer.y, pointer.vx, pointer.vy), uSprings = this.springs;
    const uDry = this.dry.texture, uBody = this.body.texture;
    if (shift) {
      this.origin += shift * this.cell;
      const uShift = shift / this.velocity.read.height;
      for (const pair of [this.velocity, this.pressure, this.ink, this.relief]) this.advance("shift", pair, { uMap: pair.read.texture, uShift, uSprings, uHalo: Number(pair === this.relief) });
    }
    this.run("curl", this.curl, { uVelocity: this.velocity.read.texture });
    this.advance("velocity", this.velocity, { uDt, uVelocity: this.velocity.read.texture, uCurl: this.curl.texture, uDry, uBody, uSprings, uPointer });
    this.run("divergence", this.divergence, { uVelocity: this.velocity.read.texture });
    for (let i = 0; i < this.quality.rounds; i++) this.advance("pressure", this.pressure, { uPressure: this.pressure.read.texture, uDivergence: this.divergence.texture });
    this.advance("project", this.velocity, { uVelocity: this.velocity.read.texture, uPressure: this.pressure.read.texture });
    const uVelocity = this.velocity.read.texture;
    this.advance("ink", this.ink, { uDt, uHurry, uInk: this.ink.read.texture, uVelocity, uDry, uBody, uSprings, uPointer });
    // At least twice, moving only once: the lines spread faster than the ink
    for (let i = 0; i < 2 + Math.round(8 * uHurry); i++) this.advance("relief", this.relief, { uDt, uMove: Number(i === 0), uRelief: this.relief.read.texture, uInk: this.ink.read.texture, uVelocity, uBody });
    this.renderer.setRenderTarget(null);
  }

  dispose() {
    this.targets().forEach((t) => t.dispose());
    Object.values(this.passes).forEach((m) => m.dispose());
    this.quad.geometry.dispose();
  }
}
