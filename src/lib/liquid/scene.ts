/**
 * Draws the liquid and the diver behind the page. It knows nothing about the DOM: every frame it gets
 * the visible panels (page areas with their own colors), the text blocks to keep dry and where the
 * diver should be, all in CSS pixels.
 */
import * as THREE from "three";
import { Diver, type Focus } from "./diver.ts";
import { Fluid, OVERSCAN, TALL, type Rect } from "./fluid.ts";
import { PALETTES, PRINTS, isDark, type PaletteName, type Tokens } from "./palettes.ts";
import type { PoseName } from "./poses.ts";
import type { Spring } from "./springs.ts";
import { createSurface } from "./surface.ts";

export type { Rect } from "./fluid.ts";
/** A page area with its own colors. Later panels cover earlier ones. */
export interface Panel extends Rect { palette: PaletteName }

export interface Actor {
  /** A new key is a cut. With the same key, a new `shot` is an eased move; any other change is followed at once. */
  key: string; shot: number;
  /** Corner of the page area the diver lives in. Follows the scroll exactly. */
  left: number; top: number;
  /** Place inside that area and size, in CSS pixels per meter. */
  x: number; y: number; scale: number;
  rx: number; ry: number; rz: number;
  pose: PoseName;
  /** What sits at (x, y). */
  focus: Focus;
  /** From 0, the pose and focus above, to 1, a full dive around the middle of the body. */
  dive: number;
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
  /** CSS pixels the water moved up on screen since the last frame. */
  scroll: number;
  /** Paint the margins of the canvas too. */
  bleed: boolean;
  springs: Spring[];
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
  let width = 1, height = 1, margin = 0, ratio = 1, time = 0;
  /** Time and scroll the simulation still has to catch up with. The pool sits `lag` pixels lower than the screen. */
  let owed = 0, lag = 0;
  const MOVES = ["x", "y", "scale", "rx", "ry", "rz"] as const;
  type Moves = Record<(typeof MOVES)[number], number>;
  const still = (): Moves => ({ x: 0, y: 0, scale: 0, rx: 0, ry: 0, rz: 0 });
  /** Where the diver was asked to be, and what is left of the move from the previous shot. */
  const now = { key: "", shot: 0, fresh: true, split: 0, dive: 0, hurry: 0, asked: still(), left: still(), read: [0, 0, 0, 0], show: [1, 0, 0, 0] };
  const anchor = { asked: new THREE.Vector3(), left: new THREE.Vector3() }, target = new THREE.Vector3(), middle = new THREE.Vector3();

  /** `unit` is the size of a design pixel, so lines and grain keep their weight on 4K. `spare`: canvas above and below the screen. */
  function resize(w: number, h: number, pixelRatio: number, unit = 1, spare = 0) {
    width = Math.max(1, w); height = Math.max(1, h); ratio = pixelRatio; margin = spare;
    renderer.setPixelRatio(ratio);
    renderer.setSize(width, height + 2 * margin, false);
    // One unit is one CSS pixel at z = 0
    const distance = height / 2 / Math.tan(degToRad(FOV / 2));
    camera.position.z = distance; camera.near = distance * 0.1; camera.far = distance * 3;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    fluid.resize(width / height);
    surface.uniforms.uHeight.value = height * ratio;
    surface.uniforms.uUnit.value = diver.shared.uUnit.value = Math.max(1, unit * ratio);
    (diver.shared.uView.value as THREE.Vector2).set(width * ratio, (height + 2 * margin) * ratio);
    surface.uniforms.uMargin.value = diver.shared.uMargin.value = margin / height;
    (surface.uniforms.uInkSize.value as THREE.Vector2).set(fluid.ink.read.width, fluid.ink.read.height);
    (surface.uniforms.uReliefSize.value as THREE.Vector2).set(fluid.relief.read.width, fluid.relief.read.height);
  }

  function pose(actor: Actor, pointer: Frame["pointer"], dt: number) {
    const cut = reduced || now.fresh || actor.key !== now.key;
    const fast = cut ? 1 : 1 - Math.exp(-5 * dt), slow = cut ? 1 : 1 - Math.exp(-3.2 * dt);
    diver.update(time, dt, actor.pose, actor.dive, { x: (pointer.x / width) * 2 - 1, y: 1 - (pointer.y / height) * 2 }, cut, reduced);
    // Only a change of shot is eased. The scroll moves the diver directly, so it never swings behind the page
    const { asked, left } = now, moved = !cut && actor.shot !== now.shot;
    diver.locate(actor.focus, target).lerp(diver.locate("body", middle), actor.dive);
    if (moved) anchor.left.add(anchor.asked).sub(target);
    anchor.left.multiplyScalar(1 - slow);
    anchor.asked.copy(target);
    for (const key of MOVES) {
      if (moved) left[key] += asked[key] - actor[key];
      left[key] *= 1 - (key[0] === "r" ? slow : fast);
      asked[key] = actor[key];
    }
    const at = (key: keyof Moves) => asked[key] + left[key];
    // How fast the scroll is turning the diver. No ink meanwhile, or every stop would leave clouds still on the move
    const turning = cut || !dt ? 0 : Math.min(1, ((Math.abs(actor.dive - now.dive) + Math.abs(actor.split - now.split)) / dt) * 3);
    now.hurry = cut ? 0 : Math.max(turning, now.hurry * Math.exp(-4 * dt));
    now.dive = actor.dive;
    now.split = actor.split;
    now.key = actor.key;
    now.shot = actor.shot;
    now.fresh = false;

    const bob = reduced ? 0 : Math.sin(time * 0.7) * at("scale") * 0.018;
    diver.leak.value = (1 - 0.55 * now.split) * (1 - now.hurry);
    diver.mask.position.copy(anchor.asked).add(anchor.left).negate();
    places.forEach(({ place, turn }, i) => {
      now.read[i] += (Number(actor.active === i) - now.read[i]) * fast;
      now.show[i] += (Number(actor.layer === i) - now.show[i]) * fast;
      const offset = (i - 1.5) * now.split;
      diver.layers[i].position.copy(diver.mask.position);
      place.position.set(actor.left + at("x") + offset * actor.gap - width / 2, height / 2 - actor.top - at("y") + bob, 0);
      place.scale.setScalar(at("scale"));
      turn.rotation.set(at("rx"), at("ry") + offset * 0.16, at("rz"), "ZXY");
      const visible = Math.max(now.show[i], smoothstep(now.split, 0.04 + i * 0.04, 0.4));
      diver.fades[i].value = visible * (actor.active < 0 || i === 0 ? 1 : 0.42 + 0.58 * now.read[i]);
      place.visible = diver.fades[i].value > 0.01;
    });
  }

  /** From a height on screen, in CSS pixels, to a height in the pool. */
  const depth = (y: number) => 1 - (y + lag) / height;

  /** `shift`: cells the water moves up first. */
  function simulate(frame: Frame, shift: number) {
    const { body } = fluid;
    body.scissorTest = false;
    renderer.setRenderTarget(body);
    renderer.clear();
    if (frame.actor) {
      // Only the part of the diver that can be seen touches the water. The pool is taller than the screen.
      const row = (y: number) => Math.round(clamp((depth(y) + OVERSCAN) / TALL, 0, 1) * body.height), low = row(frame.actor.to);
      body.scissor.set(0, low, body.width, Math.max(0, row(frame.actor.from) - low));
      body.scissorTest = true;
      renderer.setRenderTarget(body);
      camera.setViewOffset(width, height, 0, -OVERSCAN * height - lag, width, height * TALL);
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
      pointer: { x: x / height, y: depth(y), vx: vx / height, vy: -vy / height },
      shift,
      hurry: frame.actor ? now.hurry : 0,
      springs: frame.springs.map((s) => ({ x: s.x / height, y: depth(s.y), radius: s.radius / height, power: s.power })),
    });
  }

  function paint({ panels, actor, bleed }: Frame) {
    const u = surface.uniforms, s = diver.shared, snap = (v: number) => Math.round(v * ratio) / ratio;
    u.uInk.value = s.uInk.value = fluid.ink.read.texture;
    u.uRelief.value = fluid.relief.read.texture;
    u.uDry.value = fluid.dry.texture;
    u.uTime.value = time;
    // Scroll the pool has not made yet moves the picture instead, so the liquid never trembles
    u.uDrift.value = s.uDrift.value = lag / height;
    const first = bleed ? -margin : 0, last = bleed ? height + margin : height, floor = height + margin;
    camera.setViewOffset(width, height, 0, -margin, width, height + 2 * margin);
    renderer.setRenderTarget(null);
    renderer.setScissorTest(false);
    renderer.clear();
    renderer.setScissorTest(true);
    for (const panel of panels) {
      const left = snap(clamp(panel.x, 0, width)), right = snap(clamp(panel.x + panel.w, 0, width));
      const top = snap(clamp(panel.y, first, last)), bottom = snap(clamp(panel.y + panel.h, first, last));
      if (right - left < 1 || bottom - top < 1) continue;
      const colors = PALETTES[panel.palette];
      u.cInk.value = rgb[colors.ink]; u.cRim.value = rgb[colors.rim]; u.cLine.value = s.cLine.value = rgb[colors.line];
      u.cSpark.value = s.cSpark.value = rgb[colors.spark]; s.cShade.value = rgb[colors.shade]; s.cLight.value = rgb[colors.light];
      const { kit } = colors;
      s.cShell.value = rgb[kit.shell]; s.cField.value = rgb[kit.field]; s.cTrim.value = rgb[kit.trim]; s.cVisor.value = rgb[kit.visor]; s.cGear.value = rgb[kit.gear];
      s.uPrint.value = PRINTS.indexOf(kit.print);
      const dark = isDark(colors.base);
      (s.uSwap.value as THREE.Vector2).set(isDark(colors.ink) === dark ? 0 : dark ? -1 : 1, Number(dark));
      renderer.setScissor(left, floor - bottom, right - left, bottom - top);
      renderer.clear();
      renderer.render(sheetScene, flat);
      const from = Math.max(top, snap(actor?.from ?? Infinity)), to = Math.min(bottom, snap(actor?.to ?? 0));
      if (to - from < 1) continue;
      renderer.setScissor(left, floor - to, right - left, to - from);
      renderer.render(bodyScene, camera);
    }
    renderer.setScissorTest(false);
    camera.clearViewOffset();
  }

  function update(frame: Frame, dt: number) {
    time += dt;
    if (frame.actor) pose(frame.actor, frame.pointer, dt);
    else now.fresh = true;
  }

  /** Runs the simulation, moving the pool with the page by whole cells. What does not fill one stays in `lag`. */
  function advance(frame: Frame, steps: number) {
    const cell = fluid.cell * height, cells = steps ? Math.round(lag / cell) : 0;
    lag -= cells * cell;
    fluid.setDry(frame.dry.map((r) => ({ x: r.x / height, y: depth(r.y + r.h), w: r.w / height, h: r.h / height })), DRY_MARGIN);
    for (let i = 0; i < steps; i++) simulate(frame, i ? 0 : cells);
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
      lag += frame.scroll;
      for (let i = 0; i < steps; i++) { update(frame, STEP); advance(frame, 1); }
      paint(frame);
    },
    draw(frame: Frame) {
      update(frame, reduced ? 0 : frame.dt);
      // Fixed steps: the liquid moves the same at 60 and at 144 Hz
      owed = Math.min(owed + frame.dt, STEP * 2.5);
      lag += frame.scroll;
      const steps = Math.floor(owed / STEP + 1e-6);
      advance(frame, steps);
      owed = Math.max(0, owed - steps * STEP);
      paint(frame);
    },
    dispose() {
      fluid.dispose(); diver.dispose(); surface.dispose(); triangle.dispose(); renderer.dispose();
    },
  };
}

export type Liquid = ReturnType<typeof createLiquid>;
