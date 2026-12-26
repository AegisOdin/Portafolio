/**
 * Connects the liquid to the page. Every frame it reads where things are and hands plain numbers to
 * the scene. Sections, text and labels stay ordinary HTML and CSS, so the page works without WebGL.
 * This file loads with the page: import three.js only dynamically.
 *
 * In the markup:
 *   data-liquid="palette"  area with its own colors (palettes.ts); the CSS paints its flat background
 *   data-dry               text the liquid has to flow around
 *   data-well              empty area where the liquid always wells up
 *   data-diver="..."       empty area for the diver: "stage", "contact" or "lost"
 */
import { pixelRatio } from "../pixel-ratio.ts";
import type { PaletteName, Token } from "./palettes.ts";
import type { Actor, Frame, Panel, Rect } from "./scene.ts";
import { contactActor, lostActor, stageActor } from "./shots.ts";
import { Springs } from "./springs.ts";

/**
 * The canvas lies on the page and the browser scrolls it with the text; each frame it moves to the screen again.
 * This much of a screen to spare above and below covers the scroll in between: a flick of the finger goes further
 * than a wheel. Same in globals.css.
 */
const MARGIN = { fine: 0.1, coarse: 0.25 };
/** Screens above and below where springs open ahead of time. */
const REACH = 0.8;

const STEP = 1 / 60;
const TOKENS: Token[] = ["lime", "ink", "paper", "cobalt", "signal"];

const all = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector));
const box = (el: Element): Rect => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
const media = (query: string) => matchMedia(query).matches;

/** What the hero wipe (clip-path: inset with percentages) leaves visible of an area. */
function unwiped(el: HTMLElement): Rect {
  const r = box(el);
  if (!("wipe" in el.dataset)) return r;
  const cut = (getComputedStyle(el).clipPath.match(/-?[\d.]+(?=%)/g) ?? []).map(Number);
  if (cut.length < 4) return r;
  return { ...r, x: r.x + (r.w * cut[3]) / 100, w: (r.w * (100 - cut[1] - cut[3])) / 100 };
}

export async function mountLiquid(canvas: HTMLCanvasElement, modelUrl: string) {
  const reduced = media("(prefers-reduced-motion: reduce)"), coarse = media("(pointer: coarse)");
  const [{ createLiquid }, { GLTFLoader }, file] = await Promise.all([
    import("./scene.ts"),
    import("three/addons/loaders/GLTFLoader.js"),
    fetch(modelUrl).then((response) => { if (!response.ok) throw new Error(`Diver model: ${response.status}`); return response.arrayBuffer(); }),
  ]);
  const { scene: model } = await new GLTFLoader().parseAsync(file, "");
  const root = getComputedStyle(document.documentElement);
  const tokens = Object.fromEntries(TOKENS.map((name) => [name, root.getPropertyValue(`--color-${name}`).trim()])) as Record<Token, string>;
  const liquid = createLiquid({ canvas, model, tokens, coarse, reduced });

  // ------------------------------------------------------------ page parts

  const areas = all("[data-liquid]"), texts = all("[data-dry]"), wells = all("[data-well]");
  const game = document.querySelector<HTMLElement>("[data-hotfix]");
  const stage = document.querySelector<HTMLElement>("[data-stage]"), view = document.querySelector<HTMLElement>('[data-diver="stage"]');
  const slides = all("[data-slide]"), layers = all("[data-stage-layer]"), tags = all("[data-stage-tag]");
  const contact = document.querySelector('[data-diver="contact"]'), lost = document.querySelector('[data-diver="lost"]');

  // Only what is on screen, or about to be, gets measured
  const near = new Set<Element>();
  const watch = new IntersectionObserver((entries) => entries.forEach(({ target, isIntersecting }) => { if (isIntersecting) near.add(target); else near.delete(target); }), { rootMargin: "150% 0px" });
  for (const el of [...areas, ...texts, ...wells]) { near.add(el); watch.observe(el); }

  const springs = new Springs(REACH), tall = () => media("(max-width: 899px)");
  const pointer = { x: innerWidth / 2, y: innerHeight / 2, vx: 0, vy: 0 }, aim = { x: pointer.x, y: pointer.y };
  let lastScroll = scrollY, reading = -1;
  /**
   * How far the water has moved up. While the stage holds its view still, so does the water, and the text passes
   * over it. On phones the hero takes the diver along, so the water only stops once the layers are in place.
   */
  function travel() {
    if (!view || !stage) return { y: scrollY, still: false };
    const v = box(view), top = -box(stage).y, first = tall() ? Math.min(top, v.h) : 0;
    return { y: first - v.y, still: Math.abs(v.y) < 0.5 && (!tall() || top > v.h - 0.5) };
  }
  let lastTravel = travel().y, pinned = false;

  /** Size of the screen and spare canvas on each side, in CSS pixels. */
  function measure() {
    const full = canvas.clientHeight, dpr = window.devicePixelRatio || 1, part = coarse ? MARGIN.coarse : MARGIN.fine;
    const margin = Math.round(((full * part) / (1 + 2 * part)) * dpr) / dpr;
    return { w: canvas.clientWidth, h: full - 2 * margin, margin };
  }
  let size = measure();

  function stageDiver(h: number, blocks: Rect[]): Actor | null {
    reading = -1;
    if (!stage || !view || !slides.length) return null;
    const s = box(stage), v = box(view);
    blocks.push(s); // no springs around the figure: it brings its own ink
    if (v.y + v.h < 0 || v.y > h) return null;
    const shot = Number(stage.dataset.shot) || 0, slide = slides[shot];
    const title = box(slide.querySelector(".hero-title")!), copy = box(slide.querySelector(".hero-copy")!);
    reading = layers.findLastIndex((el) => el.getBoundingClientRect().top <= h * 0.55);
    const beside = tall() ? title : copy;
    return stageActor({ w: v.w, h: v.h, tall: tall(), left: beside.x + beside.w, bottom: copy.y - s.y, top: v.y, from: s.y, to: s.y + s.h }, shot, -s.y / v.h, reading);
  }

  function slotDiver(el: Element | null, h: number, blocks: Rect[], pose: typeof contactActor): Actor | null {
    if (!el) return null;
    const { x: left, y: top, w: width, h: height } = box(el);
    if (!height) return null;
    blocks.push({ x: left, y: top, w: width, h: height });
    if (top + height < -0.3 * h || top > 1.3 * h) return null;
    return pose({ left, top, width, height });
  }

  /** Measures the page. Nothing in here writes to the DOM. */
  function read(dt: number): Frame {
    size = measure();
    const { w, h } = size, page = scrollY - lastScroll, now = travel(), scroll = now.y - lastTravel;
    lastScroll = scrollY;
    lastTravel = now.y;
    pinned = now.still;
    const panels = areas.filter((el) => near.has(el)).map((el): Panel => ({ ...unwiped(el), palette: el.dataset.liquid as PaletteName }));
    const inside = (r: Rect, extra: number) => r.y < (1.4 + extra) * h && r.y + r.h > (-0.4 - extra) * h;
    const around = texts.filter((el) => near.has(el) && !el.closest("[data-slide]:not(.is-active, .is-leaving), details:not([open]) > :not(summary)")).map(box).filter((r) => r.w > 0 && r.h > 0 && inside(r, REACH));
    const dry = around.filter((r) => inside(r, 0)), blocks = [...around];
    const actor = stageDiver(h, blocks) ?? slotDiver(contact, h, blocks, contactActor) ?? slotDiver(lost, h, blocks, lostActor);
    const open = wells.filter((el) => near.has(el)).map(box);
    springs.update(reduced ? 1 : dt, page, open, blocks, w, h);
    // The faster the scroll, the more they work: nothing is left to grow in view once it stops
    for (let i = Math.min(90, (Math.abs(page) / h) * 60); i > 1; i--) springs.update(STEP, 0, open, blocks, w, h);

    const limit = 4 * h, speed = (from: number, to: number) => (dt > 0 ? Math.max(-limit, Math.min(limit, (to - from) / dt)) : 0);
    Object.assign(pointer, { vx: speed(pointer.x, aim.x), vy: speed(pointer.y, aim.y), x: aim.x, y: aim.y });
    return { dt, panels, dry, actor, pointer, scroll, springs: pinned ? [] : springs.near(h), bleed: !pinned };
  }

  // -------------------------------------------------------------- labels

  function write({ actor }: Frame) {
    canvas.classList.toggle("is-pinned", pinned);
    canvas.style.transform = `translate3d(0, ${(pinned ? 0 : scrollY) - size.margin}px, 0)`;
    // Not while the layers are still on their way in: the labels belong to the view, which does not move then
    const open = Boolean(actor && actor.split > 0.6 && view && (pinned || box(view).y < 0));
    view?.classList.toggle("is-open", open);
    if (!view || !open) return;
    const v = box(view), half = tags.map((tag) => tag.offsetWidth / 2 + 8);
    liquid.labels().forEach(({ x, y }, i) => {
      const cx = Math.min(v.w - half[i], Math.max(half[i], x - v.x));
      tags[i].style.transform = `translate(${cx.toFixed(1)}px, ${(y - v.y).toFixed(1)}px) translate(-50%, calc(-100% - 0.5rem))`;
      tags[i].classList.toggle("is-active", i === reading);
    });
  }

  // ---------------------------------------------------------------- size

  /** Drops when the graphics card cannot keep up; the liquid is soft, so it hardly shows. */
  let quality = 1;
  function fit() {
    size = measure();
    const { w, h, margin } = size;
    liquid.resize(w, h, pixelRatio(w, h, coarse) * quality, parseFloat(getComputedStyle(document.documentElement).fontSize) / 16, margin);
  }
  const pace = { sum: 0, count: 0, before: 0, settled: false };
  function watchPace(dt: number) {
    if (pace.settled) return;
    pace.sum += dt;
    if (++pace.count < 90) return;
    const mean = pace.sum / pace.count;
    pace.sum = pace.count = 0;
    if (pace.before && mean > pace.before * 0.9) { // fewer pixels did not help: the limit is elsewhere
      quality = Math.min(1, quality / 0.75);
      pace.settled = true;
      fit();
    } else if (mean > 1 / 42 && quality > 0.5) {
      pace.before = mean;
      quality *= 0.75;
      fit();
    } else pace.before = 0;
  }

  // ---------------------------------------------------------------- loop

  let request = 0, last = performance.now(), idle = 0;

  function show(frame: Frame) { liquid.draw(frame); write(frame); }
  function tick(now: number) {
    request = requestAnimationFrame(tick);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (game?.dataset.state === "running" && scrollY === lastScroll) return; // the game gets the whole graphics card
    show(read(dt));
    watchPace(dt);
  }
  /** Reduced motion: the liquid holds still, follows the scroll and settles again when it ends. */
  function still() {
    cancelAnimationFrame(request);
    request = requestAnimationFrame(() => show(read(STEP)));
    clearTimeout(idle);
    idle = window.setTimeout(() => { const frame = read(STEP); liquid.settle(frame, 90); write(frame); }, 200);
  }

  // The first move and every press only place the pointer: a jump is not a stroke. A finger scrolls, so it never stirs
  let placed = false;
  const follow = (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    aim.x = event.clientX; aim.y = event.clientY;
    if (placed && event.type === "pointermove") return;
    pointer.x = aim.x; pointer.y = aim.y;
    placed = true;
  };
  addEventListener("pointermove", follow, { passive: true });
  addEventListener("pointerdown", follow, { passive: true });
  canvas.addEventListener("webglcontextlost", () => { cancelAnimationFrame(request); removeEventListener("scroll", still); canvas.classList.remove("is-ready"); });

  fit();
  await liquid.prepare();
  let first = read(STEP);
  for (let i = 0; i < 100; i++) first = read(STEP); // lets the springs open
  liquid.settle(first, reduced ? 150 : 24);
  write(first);
  canvas.classList.add("is-ready");
  new ResizeObserver(() => { fit(); show(read(0)); if (reduced) still(); }).observe(canvas);
  if (reduced) {
    addEventListener("scroll", still, { passive: true });
    new ResizeObserver(still).observe(document.body); // a job opened, the language changed
    if (stage) new MutationObserver(still).observe(stage, { attributes: true, attributeFilter: ["data-shot"] });
  } else request = requestAnimationFrame(tick);
}
