/**
 * Springs: places where ink wells up. One opens in every well the page offers; the rest look for room
 * between the text blocks. They keep their place on the page and open before they can be seen, so scrolling
 * finds the liquid already there. All in CSS pixels.
 */
import type { Rect } from "./fluid.ts";

/** Springs the simulation can take at once. */
export const MAX_SPRINGS = 8;

export interface Spring { x: number; y: number; radius: number; power: number }

/** Distance to the nearest block; negative inside one. */
export function clearance(x: number, y: number, blocks: Rect[]) {
  let room = Infinity;
  for (const b of blocks) {
    const dx = Math.max(b.x - x, x - b.x - b.w), dy = Math.max(b.y - y, y - b.y - b.h);
    room = Math.min(room, dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy));
  }
  return room;
}

export class Springs {
  list: Spring[] = [];
  private tick = 0;
  /** Screens looked after beyond the simulated pool, above and below. */
  private reach: number;
  private most: number;

  constructor(reach: number) { this.reach = reach; this.most = Math.round((6 * (1.7 + 2 * reach)) / 1.7); }

  /** The ones that touch the pool now. */
  near(h: number) {
    const far = (s: Spring) => Math.abs(s.y - h / 2);
    return this.list.filter((s) => far(s) < 0.95 * h + s.radius).sort((a, b) => far(a) - far(b)).slice(0, MAX_SPRINGS);
  }

  /** `scroll` is how many pixels the page moved up since the last frame. */
  update(dt: number, scroll: number, wells: Rect[], blocks: Rect[], w: number, h: number) {
    const ease = 1 - Math.exp(-3.5 * dt), hidden = (s: Spring) => s.y < -s.radius * 1.5 || s.y > h + s.radius * 1.5;
    const lives = (s: Spring) => s.y > (-0.3 - this.reach) * h && s.y < (1.4 + this.reach) * h && clearance(s.x, s.y, blocks) > s.radius;
    for (const s of this.list) {
      s.y -= scroll;
      s.power += (Number(lives(s)) - s.power) * (hidden(s) ? 1 : ease);
    }
    this.list = this.list.filter((s) => s.power > 0.03 || lives(s));
    if (this.tick++ % 6) return;
    for (const { x, y, w: width, h: height } of wells) {
      const s = { x: x + width / 2, y: y + height / 2, radius: Math.min(0.12 * h, 0.3 * Math.min(width, height)), power: 0 };
      if (s.radius > 0.03 * h && lives(s) && this.alone(s.x, s.y, 0.3 * h)) this.list.unshift(s);
    }
    if (this.list.length > this.most) this.list = this.list.sort((a, b) => Math.abs(a.y - h / 2) - Math.abs(b.y - h / 2)).slice(0, this.most);
    if (this.list.length < this.most) this.dig(blocks, w, h);
  }

  private alone(x: number, y: number, distance: number) { return this.list.every((s) => Math.hypot(s.x - x, s.y - y) > distance); }

  /** Opens a spring in the roomiest spot, including the part of the page about to appear. */
  private dig(blocks: Rect[], w: number, h: number) {
    let best: Spring | null = null, most = 0.09 * h;
    const extra = Math.ceil(this.reach / 0.095);
    for (let i = 0; i <= 14; i++) for (let j = -extra; j <= 13 + extra; j++) {
      const x = (i / 14) * w, y = (0.08 + j * 0.095) * h;
      if (!this.alone(x, y, 0.7 * h)) continue;
      // Near the side edges a spring may bleed off the page
      const room = Math.min(clearance(x, y, blocks), Math.min(x, w - x) + 0.16 * h, 0.3 * h) + 0.012 * h * Math.sin(i * 12.9 + j * 4.1);
      if (room > most) { most = room; best = { x, y, radius: Math.min(0.1 * h, room * 0.45) * (0.72 + 0.28 * Math.sin(i * 7.3 + j * 3.7)), power: 0 }; }
    }
    if (best) this.list.push(best);
  }
}
