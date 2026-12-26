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
  const header = document.querySelector(".site-header"), game = document.querySelector<HTMLElement>("[data-hotfix]");
  const stage = document.querySelector<HTMLElement>("[data-stage]"), view = document.querySelector<HTMLElement>('[data-diver="stage"]');
  const slides = all("[data-slide]"), layers = all("[data-stage-layer]"), tags = all("[data-stage-tag]");
  const contact = document.querySelector('[data-diver="contact"]'), lost = document.querySelector('[data-diver="lost"]');

  // Only what is on screen, or about to be, gets measured
  const near = new Set<Element>();
  const watch = new IntersectionObserver((entries) => entries.forEach(({ target, isIntersecting }) => { if (isIntersecting) near.add(target); else near.delete(target); }), { rootMargin: "60% 0px" });
  for (const el of [...areas, ...texts, ...wells]) { near.add(el); watch.observe(el); }

  const springs = new Springs();
  const pointer = { x: innerWidth / 2, y: innerHeight / 2, vx: 0, vy: 0 }, aim = { x: pointer.x, y: pointer.y };
  let lastScroll = scrollY, reading = -1;

  function stageDiver(h: number, blocks: Rect[]): Actor | null {
    reading = -1;
    if (!stage || !view || !slides.length) return null;
    const v = box(view), s = box(stage);
    if (v.y + v.h < 0 || v.y > h) return null;
    blocks.push(s); // no springs around the figure: it brings its own ink
    const shot = Number(stage.dataset.shot) || 0, slide = slides[shot];
    const title = box(slide.querySelector(".hero-title")!), copy = box(slide.querySelector(".hero-copy")!);
    reading = layers.findLastIndex((el) => el.getBoundingClientRect().top <= h * 0.55);
    const tall = media("(max-width: 899px)"), beside = tall ? title : copy;
    return stageActor({ w: v.w, h: v.h, tall, left: beside.x + beside.w, bottom: copy.y - s.y, top: v.y, from: s.y, to: s.y + s.h }, shot, -s.y / v.h, reading);
  }

  function slotDiver(el: Element | null, h: number, blocks: Rect[], pose: typeof contactActor): Actor | null {
    if (!el) return null;
    const { x: left, y: top, w: width, h: height } = box(el);
    if (top + height < -0.3 * h || top > 1.3 * h) return null;
    blocks.push({ x: left, y: top, w: width, h: height });
    return pose({ left, top, width, height });
  }

  /** Measures the page. Nothing in here writes to the DOM. */
  function read(dt: number): Frame {
    const w = canvas.clientWidth, h = canvas.clientHeight, scroll = scrollY - lastScroll;
    lastScroll = scrollY;
    const panels = areas.filter((el) => near.has(el)).map((el): Panel => ({ ...unwiped(el), palette: el.dataset.liquid as PaletteName }));
    const dry = texts.filter((el) => near.has(el) && !el.closest("[data-slide]:not(.is-active, .is-leaving), details:not([open]) > :not(summary)")).map(box).filter((r) => r.w > 0 && r.h > 0 && r.y < 1.4 * h && r.y + r.h > -0.4 * h);
    const blocks = header ? [...dry, box(header)] : [...dry];
    const actor = stageDiver(h, blocks) ?? slotDiver(contact, h, blocks, contactActor) ?? slotDiver(lost, h, blocks, lostActor);
    springs.update(dt, scroll, wells.filter((el) => near.has(el)).map(box), blocks, w, h);

    const limit = 4 * h, speed = (from: number, to: number) => (dt > 0 ? Math.max(-limit, Math.min(limit, (to - from) / dt)) : 0);
    Object.assign(pointer, { vx: speed(pointer.x, aim.x), vy: speed(pointer.y, aim.y), x: aim.x, y: aim.y });
    return { dt, panels, dry, actor, pointer, scroll, springs: springs.list };
  }

  // -------------------------------------------------------------- labels

  function write({ actor }: Frame) {
    const open = Boolean(actor && actor.split > 0.6);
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
    const w = canvas.clientWidth, h = canvas.clientHeight;
    liquid.resize(w, h, pixelRatio(w, h, coarse) * quality, parseFloat(getComputedStyle(document.documentElement).fontSize) / 16);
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
  const STEP = 1 / 60;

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

  // The first move and every tap only place the pointer: a jump is not a stroke
  const place = (event: PointerEvent) => { aim.x = pointer.x = event.clientX; aim.y = pointer.y = event.clientY; };
  addEventListener("pointermove", place, { passive: true, once: true });
  addEventListener("pointerdown", place, { passive: true });
  addEventListener("pointermove", (event) => { aim.x = event.clientX; aim.y = event.clientY; }, { passive: true });
  canvas.addEventListener("webglcontextlost", () => { cancelAnimationFrame(request); removeEventListener("scroll", still); canvas.classList.remove("is-ready"); });

  fit();
  await liquid.prepare();
  let first = read(STEP);
  for (let i = 0; i < 40; i++) first = read(STEP); // lets the springs open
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
