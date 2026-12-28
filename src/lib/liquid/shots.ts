/**
 * Where the diver goes: hero shots, the four layers, the contact section and the 404 page. Pure math
 * over page measures, so the framing can be checked without a browser.
 */
import type { Actor } from "./scene.ts";

/** The sticky stage, in CSS pixels from its own corner. */
export interface View {
  w: number; h: number;
  /** Phones and tablets: copy below the figure instead of beside it. */
  tall: boolean;
  /** Right edge of the text beside the figure and, when `tall`, top of the text below it. */
  left: number; bottom: number;
  /** Top of the sticky view, and first and last pixel of the stage on screen now. */
  top: number; from: number; to: number;
}

const { PI } = Math;
type Look = Pick<Actor, "rx" | "ry" | "rz" | "pose" | "focus" | "layer">;
/** x: fraction of the free width. y and size: fraction of the free height. rz: extra tilt. */
interface Place { x: number; y: number; size: number; tilt?: number }
interface Shot { look: Look; wide: Place; tall: Place }

export const SHOTS: Shot[] = [
  // Full dive, head first
  { look: { pose: "dive", focus: "body", layer: 0, rx: 0.12, ry: 0.55, rz: PI + 0.5 }, wide: { x: 0.36, y: 0.47, size: 0.385 }, tall: { x: 0.46, y: 0.42, size: 0.335, tilt: -0.24 } },
  // The visor, up close
  { look: { pose: "dive", focus: "head", layer: 0, rx: 0.16, ry: 0.55, rz: PI + 0.54 }, wide: { x: 0.54, y: 0.52, size: 1.54 }, tall: { x: 0.62, y: 0.45, size: 0.87, tilt: -0.41 } },
  // Both hands reaching for the camera
  { look: { pose: "reach", focus: "hand", layer: 0, rx: 0.1, ry: -0.41, rz: PI - 0.91 }, wide: { x: 0.21, y: 0.52, size: 1.21 }, tall: { x: 0.2, y: 0.62, size: 0.9, tilt: 0.64 } },
  // Free fall from above, drawn only with section lines
  { look: { pose: "drift", focus: "body", layer: 1, rx: 0.42, ry: 0.4, rz: PI + 0.62 }, wide: { x: 0.42, y: 0.44, size: 0.36 }, tall: { x: 0.4, y: 0.42, size: 0.32 } },
];

const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const smooth = (x: number, from: number, to: number) => { const t = Math.min(1, Math.max(0, (x - from) / (to - from))); return t * t * (3 - 2 * t); };
const REST = { shot: 0, dive: 0, split: 0, active: -1, gap: 0 };

/**
 * Hero and layers share one figure. `scrolled` counts screens since the top; `active` is the layer being read.
 * Beside the text it stays on screen and the scroll itself turns it into the layers: stop, and it stops. On phones the text would cross it, so it
 * leaves with the hero and the layers come in with their section, already apart.
 */
export function stageActor(view: View, shot: number, scrolled: number, active: number): Actor {
  const { w, h, tall, left, bottom, top, from, to } = view, { look, [tall ? "tall" : "wide"]: place } = SHOTS[shot];
  const away = scrolled > (tall ? 0.55 : 0.3), leave = tall ? Number(away) : smooth(scrolled, 0.08, 0.8), split = tall ? Number(away) : smooth(scrolled, 0.45, 0.95);
  const ride = !tall ? 0 : away ? Math.max(0, 1 - scrolled) * h : -scrolled * h;
  const free = tall ? bottom : h, room = tall ? bottom : Math.min(h, w * 0.75), gap = tall ? w * 0.225 : Math.min(w * 0.135, h * 0.27);
  // Leave room for the visor and the outstretched gloves beside the vertical title.
  const scale = Math.min(room * place.size, (w - left) * (look.focus === "hand" ? 1.25 : 1.8));
  const stack = tall ? { x: w * 0.53, y: h * 0.7, scale: Math.min(h * 0.155, gap * 1.75) } : { x: w * 0.74, y: h * 0.545, scale: Math.min(h * 0.3, gap * 1.7) };
  return {
    key: tall && away ? "layers" : "stage", left: 0, top: top + ride, from, to,
    x: mix(mix(left, w, place.x), stack.x, leave), y: mix(free * place.y, stack.y, leave), scale: mix(scale, stack.scale, leave),
    rx: mix(look.rx, 0.2, leave), ry: mix(look.ry, -0.75, leave), rz: mix(look.rz + (place.tilt ?? 0), PI - (tall ? 0.12 : 0.18), leave),
    shot, pose: look.pose, focus: look.focus, dive: leave, layer: away ? 0 : look.layer,
    split, active: split > 0.5 ? active : -1, gap,
  };
}

interface Slot { left: number; top: number; width: number; height: number }

/** Contact: the diver comes back up. `slot` is the empty area under the contact details. */
export function contactActor({ left, top, width, height }: Slot): Actor {
  const scale = Math.min(height * 1.6, width * 1.25);
  return { ...REST, key: "contact", left, top, from: top - height, to: top + height, x: width * 0.52, y: height - scale * 0.35, scale, rx: 0.06, ry: 0.56, rz: -0.12, pose: "surface", focus: "head", layer: 0 };
}

/** 404: adrift, far below everything. */
export function lostActor({ left, top, width, height }: Slot): Actor {
  return { ...REST, key: "lost", left, top, from: top, to: top + height, x: width * 0.47, y: height * 0.5, scale: Math.min(height * 0.36, width * 0.55), rx: 0.42, ry: 0.4, rz: PI + 0.62, pose: "drift", focus: "body", layer: 0 };
}
