/**
 * Draws the liquid and the diver behind the page. It knows nothing about the DOM: every frame it gets
 * the visible panels (page areas with their own colors), the text blocks to keep dry and where the
 * diver should be, all in CSS pixels.
 */
import * as THREE from "three";
import { Diver, type Focus } from "./diver.ts";
import { Fluid, OVERSCAN, type Rect } from "./fluid.ts";
import { PALETTES, isDark, type PaletteName, type Tokens } from "./palettes.ts";
import type { PoseName } from "./poses.ts";
import type { Spring } from "./springs.ts";
import { createSurface } from "./surface.ts";

export type { Rect } from "./fluid.ts";
/** A page area with its own colors. Later panels cover earlier ones. */
export interface Panel extends Rect { palette: PaletteName }

export interface Actor {
  /** Appearances with the same key ease into each other; a new key is a cut. */
  key: string;
  /** Corner of the page area the diver lives in. Follows the scroll exactly. */
  left: number; top: number;
  /** Place inside that area and size, in CSS pixels per meter. Eased when the shot changes. */
  x: number; y: number; scale: number;
  rx: number; ry: number; rz: number;
  pose: PoseName;
  /** What sits at (x, y). */
  focus: Focus;
  /** Layer that is visible while the body is in one piece: 0 skin, 1 sections, 2 points, 3 nerves. */
  layer: number;
  /** 0 one body, 1 one copy per layer. `active` is the layer being read, or -1. */
  split: number; active: number;
  /** Distance between copies. */
  gap: number;
  /** First and last pixel row the diver may use, so it never leaves its part of the page. */
  from: number; to: number;
}

export interface Frame {
  dt: number;
  panels: Panel[];
  dry: Rect[];
  actor: Actor | null;
  /** Position in CSS pixels and speed in CSS pixels per second. */
  pointer: { x: number; y: number; vx: number; vy: number };
  /** CSS pixels the page moved up since the last frame. */
  scroll: number;
  springs: Spring[];
  /** Opacity of the liquid, 0 to 1. The diver is always solid. */
  strength: number;
}

export interface LiquidOptions {
  canvas: HTMLCanvasElement;
  context?: WebGL2RenderingContext;
  model: THREE.Object3D;
  tokens: Tokens;
  coarse: boolean;
  reduced: boolean;
}

const FOV = 32;
const STEP = 1 / 60;
/** Water kept away from text, in screen heights. */
const DRY_MARGIN = 0.055;
const { clamp, smoothstep, degToRad } = THREE.MathUtils;

export function createLiquid({ canvas, context, model, tokens, coarse, reduced }: LiquidOptions) {
  const renderer = new THREE.WebGLRenderer({ canvas, context, alpha: true, antialias: true, powerPreference: "high-performance" });
  renderer.setClearColor(0x000000, 0);
  renderer.autoClear = false;
  const fluid = new Fluid(renderer, coarse), diver = new Diver(model, coarse), surface = createSurface();
  const rgb = Object.fromEntries(Object.entries(tokens).map(([name, css]) => {
    const c = new THREE.Color(css).getRGB({ r: 0, g: 0, b: 0 } as THREE.RGB, THREE.SRGBColorSpace);
    return [name, new THREE.Vector3(c.r, c.g, c.b)];
  })) as Record<keyof Tokens, THREE.Vector3>;

  const triangle = new THREE.BufferGeometry();
  triangle.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  triangle.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const sheet = new THREE.Mesh(triangle, surface);
  sheet.frustumCulled = false;
  const sheetScene = new THREE.Scene().add(sheet), flat = new THREE.Camera();
  const bodyScene = new THREE.Scene(), maskScene = new THREE.Scene();
  // Outer group: place and size on the page. Inner group: turn around the focus.
  const places = diver.layers.map((layer) => {
    const turn = new THREE.Group().add(layer), place = new THREE.Group().add(turn);
    bodyScene.add(place);
    return { place, turn };
  });
  const maskTurn = new THREE.Group().add(diver.mask), maskPlace = new THREE.Group().add(maskTurn);
  maskScene.add(maskPlace);

  const camera = new THREE.PerspectiveCamera(FOV, 1, 1, 10);
  let width = 1, height = 1, ratio = 1, time = 0;
  /** Time and scroll the simulation still has to catch up with. */
  let owed = 0, drift = 0;
  /** Eased copies of what the page asks for. */
  const now = { key: "", fresh: true, x: 0, y: 0, scale: 1, rx: 0, ry: 0, rz: 0, split: 0, read: [0, 0, 0, 0], show: [1, 0, 0, 0] };
  const anchor = new THREE.Vector3(), target = new THREE.Vector3();

  /** `unit` is the size of a design pixel, so lines and grain keep their weight on 4K. */
  function resize(w: number, h: number, pixelRatio: number, unit = 1) {
    width = Math.max(1, w); height = Math.max(1, h); ratio = pixelRatio;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height, false);
    // One unit is one CSS pixel at z = 0
    const distance = height / 2 / Math.tan(degToRad(FOV / 2));
    camera.position.z = distance; camera.near = distance * 0.1; camera.far = distance * 3;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    fluid.resize(width / height);
    surface.uniforms.uHeight.value = height * ratio;
    surface.uniforms.uUnit.value = diver.shared.uUnit.value = Math.max(1, unit * ratio);
    (diver.shared.uView.value as THREE.Vector2).set(width * ratio, height * ratio);
    (surface.uniforms.uInkSize.value as THREE.Vector2).set(fluid.ink.read.width, fluid.ink.read.height);
    (surface.uniforms.uReliefSize.value as THREE.Vector2).set(fluid.relief.read.width, fluid.relief.read.height);
  }

  function pose(actor: Actor, pointer: Frame["pointer"], dt: number) {
    const cut = reduced || now.fresh || actor.key !== now.key;
    const fast = cut ? 1 : 1 - Math.exp(-5 * dt), slow = cut ? 1 : 1 - Math.exp(-3.2 * dt);
    diver.update(time, dt, actor.pose, { x: (pointer.x / width) * 2 - 1, y: 1 - (pointer.y / height) * 2 }, cut, reduced);
    for (const key of ["x", "y", "scale", "split"] as const) now[key] += (actor[key] - now[key]) * fast;
    for (const axis of ["rx", "ry", "rz"] as const) now[axis] += (actor[axis] - now[axis]) * slow;
    anchor.lerp(diver.locate(actor.focus, target), slow);
    now.key = actor.key;
    now.fresh = false;

    const bob = reduced ? 0 : Math.sin(time * 0.7) * now.scale * 0.018;
    diver.leak.value = 1 - 0.55 * now.split;
    diver.mask.position.copy(anchor).negate();
    places.forEach(({ place, turn }, i) => {
      now.read[i] += (Number(actor.active === i) - now.read[i]) * fast;
      now.show[i] += (Number(actor.layer === i) - now.show[i]) * fast;
      const offset = (i - 1.5) * now.split;
      diver.layers[i].position.copy(diver.mask.position);
      place.position.set(actor.left + now.x + offset * actor.gap - width / 2, height / 2 - actor.top - now.y + bob, 0);
      place.scale.setScalar(now.scale * (1 + now.read[i] * 0.09 * now.split));
      turn.rotation.set(now.rx, now.ry + offset * 0.16, now.rz, "ZXY");
      const visible = Math.max(now.show[i], smoothstep(now.split, 0.04 + i * 0.04, 0.4));
      diver.fades[i].value = visible * (actor.active < 0 || i === 0 ? 1 : 0.42 + 0.58 * now.read[i]);
      place.visible = diver.fades[i].value > 0.01;
    });
  }

  /** `speed` is how fast the page scrolls, in screen heights per second. */
  function simulate(frame: Frame, speed: number) {
    const { body } = fluid;
    body.scissorTest = false;
    renderer.setRenderTarget(body);
    renderer.clear();
    if (frame.actor) {
      // Only the part of the diver that can be seen touches the water. The pool is taller than the screen.
      const row = (y: number) => Math.round(clamp((1 - y / height + OVERSCAN) / (1 + 2 * OVERSCAN), 0, 1) * body.height), low = row(frame.actor.to);
      body.scissor.set(0, low, body.width, Math.max(0, row(frame.actor.from) - low));
      body.scissorTest = true;
      renderer.setRenderTarget(body);
      camera.setViewOffset(width, height, 0, -OVERSCAN * height, width, height * (1 + 2 * OVERSCAN));
      // Every copy of the body displaces it
      for (const { place, turn } of places.slice(0, now.split > 0.1 ? 4 : 1)) {
        maskPlace.position.copy(place.position); maskPlace.scale.copy(place.scale); maskTurn.rotation.copy(turn.rotation);
        renderer.render(maskScene, camera);
      }
      camera.clearViewOffset();
    }
    const { x, y, vx, vy } = frame.pointer;
    fluid.step({
      dt: STEP,
      pointer: { x: x / height, y: 1 - y / height, vx: vx / height, vy: -vy / height },
      scroll: speed,
      springs: frame.springs.map((s) => ({ x: s.x / height, y: 1 - s.y / height, radius: s.radius / height, power: s.power })),
    });
  }

  function paint({ panels, actor, strength }: Frame) {
    const u = surface.uniforms, s = diver.shared, snap = (v: number) => Math.round(v * ratio) / ratio;
    u.uInk.value = s.uInk.value = fluid.ink.read.texture;
    u.uRelief.value = fluid.relief.read.texture;
    u.uDry.value = fluid.dry.texture;
    u.uTime.value = time;
    u.uStrength.value = strength;
    // Scroll that was not simulated yet moves the picture instead, so the liquid never trembles
    u.uDrift.value = s.uDrift.value = drift / height;
    renderer.setRenderTarget(null);
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissorTest(true);
    for (const panel of panels) {
      const left = snap(clamp(panel.x, 0, width)), right = snap(clamp(panel.x + panel.w, 0, width));
      const top = snap(clamp(panel.y, 0, height)), bottom = snap(clamp(panel.y + panel.h, 0, height));
      if (right - left < 1 || bottom - top < 1) continue;
      const colors = PALETTES[panel.palette];
      u.cInk.value = rgb[colors.ink]; u.cRim.value = s.cRim.value = rgb[colors.rim]; u.cLine.value = s.cLine.value = rgb[colors.line];
      u.cSpark.value = s.cSpark.value = rgb[colors.spark]; s.cShade.value = rgb[colors.shade]; s.cLight.value = rgb[colors.light];
      const dark = isDark(colors.base);
      (s.uSwap.value as THREE.Vector2).set(isDark(colors.ink) === dark ? 0 : dark ? -1 : 1, Number(dark));
      renderer.setScissor(left, height - bottom, right - left, bottom - top);
      renderer.clear();
      renderer.render(sheetScene, flat);
      const from = Math.max(top, snap(actor?.from ?? Infinity)), to = Math.min(bottom, snap(actor?.to ?? 0));
      if (to - from < 1) continue;
      renderer.setScissor(left, height - to, right - left, to - from);
      renderer.render(bodyScene, camera);
    }
    renderer.setScissorTest(false);
  }

  function update(frame: Frame, dt: number) {
    time += dt;
    if (frame.actor) pose(frame.actor, frame.pointer, dt);
    else now.fresh = true;
    fluid.setDry(frame.dry.map((r) => ({ x: r.x / height, y: 1 - (r.y + r.h) / height, w: r.w / height, h: r.h / height })), DRY_MARGIN);
  }

  const tip = new THREE.Vector3();
  return {
    resize,
    /** Compiles the shaders in the background, so the page does not freeze on the first frame. Call it after `resize`. */
    async prepare() {
      const jobs = [fluid.prepare(), renderer.compileAsync(sheetScene, flat), renderer.compileAsync(bodyScene, camera)];
      renderer.setRenderTarget(fluid.body);
      jobs.push(renderer.compileAsync(maskScene, camera));
      renderer.setRenderTarget(null);
      await Promise.all(jobs);
    },
    /** Highest fin tip of each copy, in CSS pixels: its label goes there. */
    labels: () => places.map(({ turn }, i) => {
      turn.updateWorldMatrix(true, true);
      const [a, b] = (["L", "R"] as const).map((side) => {
        diver.layers[i].localToWorld(diver.finTip(side, tip)).project(camera);
        return { x: ((tip.x + 1) * width) / 2, y: ((1 - tip.y) * height) / 2 };
      });
      return a.y < b.y ? a : b;
    }),
    /** Runs the liquid ahead without showing it. */
    settle(frame: Frame, steps: number) {
      for (let i = 0; i < steps; i++) { update(frame, STEP); simulate(frame, 0); }
      drift = 0;
      paint(frame);
    },
    draw(frame: Frame) {
      update(frame, reduced ? 0 : frame.dt);
      // Fixed steps: the liquid moves the same at 60 and at 144 Hz
      owed = Math.min(owed + frame.dt, STEP * 2.5);
      drift += frame.scroll;
      const steps = Math.floor(owed / STEP + 1e-6);
      if (steps) {
        const speed = drift / height / (steps * STEP);
        for (let i = 0; i < steps; i++) simulate(frame, speed);
        owed = Math.max(0, owed - steps * STEP);
        drift = 0;
      }
      paint(frame);
    },
    dispose() {
      fluid.dispose(); diver.dispose(); surface.dispose(); triangle.dispose(); renderer.dispose();
    },
  };
}

export type Liquid = ReturnType<typeof createLiquid>;
