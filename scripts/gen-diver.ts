/**
 * Builds src/assets/diver.glb: the skinned pilot-diver used by the liquid background.
 *
 *   node scripts/gen-diver.ts <makehuman-folder> [output.glb]
 *
 * <makehuman-folder> holds, all in one level, these CC0 files from github.com/makehumancommunity/makehuman:
 *   base.obj, default.mhskel, default_weights.mhw and the macrodetails *.target files listed in SHAPE.
 * MakeHuman gives the anatomy. The suit, racing helmet and dive equipment are made here.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SUIT, HOOD, GLASS, GLOVE, FIN_BLADE, WHITE, RUBBER, LIME, SHELL, DIAL, WEBBING } from "../src/lib/liquid/regions.ts";

type Vec = [number, number, number];
const [folder, output = "src/assets/diver.glb"] = process.argv.slice(2);
if (!folder) throw new Error("Usage: node scripts/gen-diver.ts <makehuman-folder> [output.glb]");
const text = (name: string) => readFileSync(join(folder, name), "utf8");

/** Neutral, athletic build: a blend of the stock young shapes. */
const SHAPE: Record<string, number> = {
  "caucasian-male-young": 0.24, "african-male-young": 0.24, "asian-male-young": 0.2, "caucasian-female-young": 0.32,
  "universal-male-young-maxmuscle-averageweight": 0.34, "universal-male-young-averagemuscle-minweight": 0.18,
};

const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec): Vec => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// ------------------------------------------------------------------ source mesh

const points: Vec[] = [];
const faces: number[][] = [];
{
  let group = "";
  for (const line of text("base.obj").split("\n")) {
    if (line.startsWith("v ")) points.push(line.slice(2).trim().split(/\s+/).map((n) => Number(n) * 0.1) as Vec); // dm to m
    else if (line.startsWith("g ")) group = line.slice(2).trim();
    else if (line.startsWith("f ") && group === "body") faces.push(line.slice(2).trim().split(/\s+/).map((v) => parseInt(v) - 1));
  }
}
for (const [name, amount] of Object.entries(SHAPE)) {
  for (const line of text(`${name}.target`).split("\n")) {
    if (!line || line.startsWith("#")) continue;
    const [i, x, y, z] = line.trim().split(/\s+/).map(Number);
    points[i] = add(points[i], [x, y, z], amount * 0.1);
  }
}

// ----------------------------------------------------------------------- bones

const rig = JSON.parse(text("default.mhskel")) as {
  bones: Record<string, { head: string; tail: string; parent: string | null }>;
  joints: Record<string, number[]>;
};
const jointAt = (name: string): Vec => {
  const list = rig.joints[name].map((i) => points[i]);
  return list.reduce<Vec>((sum, p) => add(sum, p, 1 / list.length), [0, 0, 0]);
};
const KEEP = ["root", "spine05", "spine04", "spine03", "spine02", "spine01", "neck01", "head"];
for (const s of ["L", "R"]) {
  KEEP.push(`clavicle.${s}`, `shoulder01.${s}`, `upperarm01.${s}`, `lowerarm01.${s}`, `lowerarm02.${s}`, `wrist.${s}`);
  for (let f = 1; f <= 5; f++) for (let k = 1; k <= 3; k++) KEEP.push(`finger${f}-${k}.${s}`);
  KEEP.push(`upperleg01.${s}`, `lowerleg01.${s}`, `foot.${s}`);
}
interface Bone { name: string; parent: number; at: Vec }
const bones: Bone[] = [];
const boneIndex = new Map<string, number>();
const keptAncestor = (name: string | null): string | null => {
  while (name && !KEEP.includes(name)) name = rig.bones[name].parent;
  return name;
};
for (const name of KEEP) {
  const parent = keptAncestor(rig.bones[name].parent);
  boneIndex.set(name, bones.length);
  bones.push({ name: name.replace(".", "_"), parent: parent ? boneIndex.get(parent)! : -1, at: jointAt(rig.bones[name].head) });
}

const influence: Array<Map<number, number>> = points.map(() => new Map());
for (const [name, list] of Object.entries((JSON.parse(text("default_weights.mhw")) as { weights: Record<string, Array<[number, number]>> }).weights)) {
  const bone = boneIndex.get(keptAncestor(name) ?? "root")!;
  for (const [v, w] of list) influence[v].set(bone, (influence[v].get(bone) ?? 0) + w);
}
const share = (v: number, test: RegExp) => {
  let hit = 0, all = 0;
  for (const [b, w] of influence[v]) { all += w; if (test.test(bones[b].name)) hit += w; }
  return all ? hit / all : 0;
};

// ------------------------------------------------------------------- smooth suit

const ring: Array<Set<number>> = points.map(() => new Set());
for (const f of faces) f.forEach((v, i) => { ring[v].add(f[(i + 1) % f.length]); ring[f[(i + 1) % f.length]].add(v); });
const used = points.map((_, i) => i).filter((i) => ring[i].size > 0);

function relax(rounds: number, strength: (v: number) => number) {
  for (let r = 0; r < rounds * 2; r++) {
    const k = r % 2 ? -0.52 : 0.5; // Taubin: every second pass gives back the lost volume
    const next = new Map<number, Vec>();
    for (const v of used) {
      const s = strength(v);
      if (s <= 0) continue;
      let mean: Vec = [0, 0, 0];
      for (const n of ring[v]) mean = add(mean, points[n], 1 / ring[v].size);
      next.set(v, add(points[v], sub(mean, points[v]), k * s));
    }
    next.forEach((p, v) => { points[v] = p; });
  }
}
relax(3, (v) => (share(v, /finger|wrist/) > 0.2 ? 0 : 1));

/** Vertex normals scaled by the area around each vertex. */
function areaNormals() {
  const n = new Map<number, Vec>(used.map((v) => [v, [0, 0, 0]]));
  for (const f of faces) {
    const c = cross(sub(points[f[2]], points[f[0]]), sub(points[f[3] ?? f[0]], points[f[1]]));
    for (const v of f) n.set(v, add(n.get(v)!, c, 0.5));
  }
  return n;
}
// Neoprene bridges the small forms of the torso: slide each point along its normal to the local average surface
const shoulderY = bones[boneIndex.get("clavicle.L")!].at[1], hipY = bones[boneIndex.get("root")!].at[1];
const torso = used.filter((v) => share(v, /spine|root|upperleg|clavicle|shoulder|upperarm/) > 0.5 && points[v][1] > hipY - 0.3);
const onTorso = new Set(torso);
const bridge = (v: number) => {
  if (!onTorso.has(v)) return 0;
  const [, y, z] = points[v];
  return smooth(-0.03, 0.03, z) * smooth(hipY - 0.2, hipY - 0.1, y) * smooth(shoulderY + 0.03, shoulderY - 0.05, y) * smooth(0.45, 0.2, share(v, /upperarm|shoulder/));
};
for (const radius of [0.03, 0.03, 0.022]) {
  const n = areaNormals(), next = new Map<number, Vec>();
  for (const v of torso) {
    const k = bridge(v);
    if (k <= 0) continue;
    const up = norm(n.get(v)!);
    let shift = 0, all = 0;
    for (const q of torso) {
      const d = sub(points[q], points[v]), l = dot(d, d);
      if (l > radius * radius * 7) continue;
      const m = n.get(q)!, w = Math.exp(-l / (radius * radius)) * Math.hypot(...m) * Math.max(0, dot(norm(m), up));
      shift += dot(d, up) * w; all += w;
    }
    next.set(v, add(points[v], up, (shift / all) * k));
  }
  next.forEach((p, v) => { points[v] = p; });
}
relax(24, bridge); // evens out the dense spots left by the source mesh
{
  // Suit thickness
  const n = areaNormals();
  for (const v of used) points[v] = add(points[v], norm(n.get(v)!), 0.004 * (1 - share(v, /finger|wrist|head/)) + 0.005 * bridge(v));
}

// ------------------------------------------------------------------------- hood

const headJoint = bones[boneIndex.get("head")!].at;
const headVerts = used.filter((v) => share(v, /^head$/) > 0.35);
const top = Math.max(...headVerts.map((v) => points[v][1]));
const back = Math.min(...headVerts.map((v) => points[v][2]));
const skull: Vec = [0, top - 0.108, back + 0.104];
const ellipsoid = (p: Vec, c: Vec, r: Vec) => { const q = sub(p, c).map((n, i) => Math.abs(n / r[i]) ** 2.3), l = (q[0] + q[1] + q[2]) ** (1 / 2.3); return (l - 1) * Math.min(...r); };
const smin = (a: number, b: number, k: number) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };
const hood = (p: Vec) => smin(
  ellipsoid(p, skull, [0.079, 0.106, 0.104]),
  ellipsoid(p, add(skull, [0, -0.064, 0.03]), [0.056, 0.056, 0.066]), 0.07);
const middle = add(skull, [0, -0.02, 0.01]);
function onHood(dir: Vec, lift = 0): Vec {
  let t = 0.05;
  for (let i = 0; i < 80; i++) t -= (hood(add(middle, dir, t)) - lift) * 0.8;
  return add(middle, dir, t);
}
// The head itself goes away; the top of the neck tucks inside the hood
for (const v of used) {
  const k = smooth(0.12, 0.45, share(v, /^head$/));
  if (k <= 0) continue;
  const dir = norm(sub(points[v], middle)), inside = onHood(dir, -0.012);
  if (dot(sub(points[v], inside), dir) > 0) points[v] = [0, 1, 2].map((i) => mix(points[v][i], inside[i], k)) as Vec;
}

// ------------------------------------------------------------------ output mesh

/** _REGION packs the material and two local print coordinates into the existing four-byte stride. */
type UV = [number, number];
const pos: Vec[] = [], skin: Array<Map<number, number>> = [], regions: number[] = [], index: number[] = [];
const emit = (p: Vec, w: Map<number, number>, r: number, [u, v]: UV = [0, 0]) => {
  pos.push(p); skin.push(w); regions.push(r, Math.round(clamp(u) * 255), Math.round(clamp(v) * 255), 0);
  return pos.length - 1;
};
const only = (...pairs: Array<[number, number]>) => new Map(pairs);

const toe = new Map(["L", "R"].map((s) => [s, jointAt(rig.bones[`toe2-3.${s}`]?.tail ?? rig.bones[`toe1-2.${s}`].tail)]));
const isToe = (v: number) => {
  const side = points[v][0] > 0 ? "L" : "R", foot = bones[boneIndex.get(`foot.${side}`)!].at;
  return share(v, /foot/) > 0.6 && points[v][2] > foot[2] + 0.075;
};
// Longitudinal suit panels and articulated glove pads follow the resting bones, so the print bends with them.
function suitPrint(v: number): UV {
  const point = points[v], side = point[0] > 0 ? "L" : "R", s = side === "L" ? 1 : -1;
  const joint = (name: string) => bones[boneIndex.get(`${name}.${side}`)!].at;
  const finger = [...influence[v]].find(([b, w]) => w > 0.1 && bones[b].name.startsWith("finger"));
  if (finger) {
    const name = bones[finger[0]].name.slice(0, 7), start = joint(`${name}-1`), axis = sub(joint(`${name}-3`), start);
    return [0.2 + 0.55 * dot(sub(point, start), axis) / dot(axis, axis), share(v, /finger/)];
  }
  if (share(v, /wrist/) > 0.5) return [0, 0];
  const arm = share(v, /upperarm|lowerarm/) > 0.25;
  if (!arm && share(v, /upperleg|lowerleg/) < 0.35) return [0, 0];
  const upper = joint(arm ? "upperarm01" : "upperleg01"), hinge = joint(arm ? "lowerarm01" : "lowerleg01");
  const lower = joint(arm ? "wrist" : "foot"), second = point[1] < hinge[1];
  const blend = smooth(hinge[1] + 0.05, hinge[1] - 0.05, point[1]);
  const a = norm(sub(hinge, upper)), b = norm(sub(lower, hinge));
  const axis = norm(add(a, sub(b, a), blend)), offset = sub(point, hinge);
  const radial = norm(add(offset, axis, -dot(offset, axis))), outside = norm([s, -s * axis[0] / axis[1], 0]);
  const t = 0.5 + 0.5 * dot(offset, axis) / Math.hypot(...sub(second ? lower : upper, hinge));
  const stripe = norm(add(outside, cross(axis, outside), s * (0.45 + 0.34 * Math.sin(t * 8))));
  return [dot(radial, stripe) > 0 ? t : 0, 0.5 + 0.5 * dot(radial, cross(axis, stripe)) * s];
}

const remap = new Map<number, number>();
const bodyVertex = (v: number) => {
  let i = remap.get(v);
  if (i === undefined) {
    const r = share(v, /finger|wrist/) > 0.5 ? GLOVE : SUIT;
    i = emit(points[v], influence[v], r, suitPrint(v));
    remap.set(v, i);
  }
  return i;
};
for (const f of faces) {
  if (f.every(isToe) || f.every((v) => share(v, /^head$/) > 0.62)) continue;
  const q = f.map(bodyVertex);
  for (let i = 1; i + 1 < q.length; i++) index.push(q[0], q[i], q[i + 1]);
}

/** Grid of rows x columns; closes around when `wrap` is set. */
function loft(rows: number, cols: number, wrap: boolean, at: (i: number, j: number) => { p: Vec; w: Map<number, number>; r: number; uv?: UV }, flip = false) {
  const base = pos.length, n = wrap ? cols : cols + 1;
  for (let i = 0; i <= rows; i++) for (let j = 0; j < n; j++) { const { p, w, r, uv } = at(i / rows, j / cols); emit(p, w, r, uv); }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = base + i * n + j, b = base + i * n + ((j + 1) % n), c = a + n, d = b + n;
    if (flip) index.push(a, b, c, b, d, c); else index.push(a, c, b, b, c, d);
  }
}

// Hood
{
  const head = boneIndex.get("head")!, neck = boneIndex.get("neck01")!;
  loft(20, 32, true, (u, v) => {
    const a = v * Math.PI * 2, b = (u - 0.5) * Math.PI * 0.998, p = onHood([Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)]);
    const low = smooth(headJoint[1] + 0.03, headJoint[1] - 0.05, p[1]) * 0.35;
    return { p, w: only([head, 1 - low], [neck, low]), r: HOOD };
  }, true);
}

// Long fins: the foot pocket grows into a flexible blade with a stiff rail on each edge
const FIN = 0.66;
for (const s of ["L", "R"] as const) {
  const foot = boneIndex.get(`foot.${s}`)!, ankle = bones[foot].at, tip = toe.get(s)!;
  const sole = used.filter((v) => (points[v][0] > 0 ? "L" : "R") === s && share(v, /foot/) > 0.5 && points[v][1] < ankle[1] + 0.004);
  const heel: Vec = [ankle[0], Math.min(...sole.map((v) => points[v][1])), Math.min(...sole.map((v) => points[v][2]))];
  const flat = norm([tip[0] - heel[0], 0, tip[2] - heel[2]]), side = norm(cross([0, 1, 0], flat));
  const length = Math.hypot(tip[0] - heel[0], tip[2] - heel[2]) + 0.012;
  /** Outline of the foot across the pocket: bottom, top, left, right. */
  const section = (d: number) => {
    const near = sole.filter((v) => Math.abs(dot(sub(points[v], heel), flat) - d) < 0.016).map((v) => sub(points[v], heel));
    if (!near.length) return null;
    const y = near.map((p) => p[1]), x = near.map((p) => dot(p, side));
    return [Math.min(...y), Math.max(...y), Math.min(...x), Math.max(...x)];
  };
  const steps = Array.from({ length: 25 }, (_, i) => section((i / 24) * length));
  const profile = (d: number, k: number) => {
    let sum = 0, all = 0;
    steps.forEach((c, i) => { if (!c) return; const w = Math.exp(-(((d - (i / 24) * length) / 0.022) ** 2)); sum += c[k] * w; all += w; });
    return sum / Math.max(all, 1e-9);
  };
  const drop = (d: number) => 0.016 - Math.max(0, d - length * 0.8) * 0.36; // blades are angled down from the sole
  const along = (d: number): Vec => add(add(heel, flat, d), [0, 1, 0], drop(d));
  const fins: number[] = [];
  let parent = foot;
  for (const [k, d] of [length * 0.92, length + FIN * 0.34, length + FIN * 0.67].entries()) {
    fins.push(bones.length);
    bones.push({ name: `fin${k + 1}_${s}`, parent, at: along(d) });
    parent = fins[k];
  }
  const full = length + FIN;
  loft(46, 30, true, (u, v) => {
    const d = mix(-0.01, full, u), blade = smooth(length * 0.62, length * 1.16, d), a = v * Math.PI * 2;
    const at = clamp(d, 0.012, length * 0.9);
    const half = mix((profile(at, 3) - profile(at, 2)) / 2 + 0.007, mix(0.06, 0.104, smooth(length, full, d)), blade);
    const low = mix(profile(at, 0) - 0.009, drop(d) - 0.0085, blade), high = mix(Math.min(profile(at, 1), ankle[1] - heel[1]) + 0.007, drop(d) + 0.0085, blade);
    const thick = ((high - low) / 2) * mix(1, 0.45, smooth(length, full, d));
    const close = smooth(-0.01, 0.03, d) ** 0.5 * (1 - smooth(full - 0.02, full, d) * 0.9);
    const cx = Math.cos(a), cy = Math.sin(a), k = mix(2.4, 7, blade); // superellipse: round pocket, flat blade
    const sx = Math.sign(cx) * Math.abs(cx) ** (2 / k), sy = Math.sign(cy) * Math.abs(cy) ** (2 / k);
    const rail = 1 + blade * 1.5 * smooth(0.8, 0.97, Math.abs(sx));
    const notch = -0.05 * (1 - Math.abs(sx)) ** 1.4 * smooth(full - 0.16, full, d); // swallow tail
    let p = add(add(heel, flat, d + notch), [0, 1, 0], (low + high) / 2 + sy * thick * rail * close);
    p = add(p, side, ((profile(at, 2) + profile(at, 3)) / 2) * (1 - blade) + sx * half * mix(0.45, 1, close));
    const f1 = smooth(length * 0.72, length + FIN * 0.17, d), f2 = smooth(length + FIN * 0.17, length + FIN * 0.5, d), f3 = smooth(length + FIN * 0.5, length + FIN * 0.84, d);
    return { p, w: only([foot, 1 - f1], [fins[0], f1 - f2], [fins[1], f2 - f3], [fins[2], f3]), r: FIN_BLADE, uv: [u, (sx + 1) / 2] };
  }, true);
}

// --------------------------------------------------------------- racing helmet

// Hardware dimensions are in millimeters. Keep every rigid part on its mounting bone.
const mm = (x: number, y: number, z: number): Vec => [x / 1000, y / 1000, z / 1000];
const chest = boneIndex.get("spine01")!;
const helmet = only([boneIndex.get("head")!, 1]), vest = only([chest, 1]);
const forward: Vec = [0, 0, 1], vertical: Vec = [0, 1, 0];
const signedPow = (x: number, power: number) => Math.sign(x) * Math.abs(x) ** power;

/** Turn a profile of [depth, radius] pairs around an axis. The front cap carries the face print. */
function lathe(at: Vec, axis: Vec, profile: [number, number][], w: Map<number, number>, r: number, sides = 24) {
  const z = norm(axis), x = norm(cross(Math.abs(z[1]) > 0.95 ? forward : vertical, z)), y = cross(z, x);
  const base = pos.length, last = profile.length - 1, size = profile[last][1];
  loft(last, sides, true, (u, v) => {
    const [d, radius] = profile[Math.round(u * last)], a = v * Math.PI * 2, dx = radius * Math.cos(a), dy = radius * Math.sin(a);
    const p = add(add(add(at, z, d / 1000), x, dx / 1000), y, dy / 1000);
    return { p, w, r, uv: [0.5 + dx / (2 * size), 0.5 + dy / (2 * size)] };
  }, true);
  for (const row of [0, last]) {
    const center = emit(add(at, z, profile[row][0] / 1000), w, r, [0.5, 0.5]), start = base + row * sides;
    for (let j = 0; j < sides; j++) {
      const a = start + j, b = start + (j + 1) % sides;
      index.push(center, row ? a : b, row ? b : a);
    }
  }
}

/** Flattened, rounded cross section for webbing, its keepers and the release tabs. */
function strap(path: Vec[], across: Vec, width: number, thickness: number, w: Map<number, number> | ((p: Vec) => Map<number, number>), r: number) {
  const last = path.length - 1;
  loft(last + 2, 12, true, (u, v) => {
    const i = clamp(Math.round(u * (last + 2)) - 1, 0, last), center = path[i];
    const along = norm(sub(path[Math.min(last, i + 1)], path[Math.max(0, i - 1)]));
    const normal = norm(cross(along, across)), side = cross(normal, along);
    const scale = (u === 0 || u === 1) ? 0.0001 : 0.0005, a = 2 * Math.PI * v;
    const x = signedPow(Math.cos(a), 0.28), y = signedPow(Math.sin(a), 0.28);
    const p = add(add(center, side, width * x * scale), normal, thickness * y * scale);
    return { p, w: typeof w === "function" ? w(center) : w, r, uv: [(x + 1) / 2, i / last] };
  }, true);
}

const onHead = (x: number, y: number, z: number) => add(skull, mm(x, y, z));
// From the underside of the chin bar to the crown, in mm: height, half width, front and rear depth.
const shell = [
  [-131, 33, 40, 44], [-131, 93, 129, 101], [-130, 100, 143, 113], [-128, 102, 146, 115],
  [-123, 103, 147, 116], [-120, 104, 147, 117], [-116, 104, 148, 118], [-106, 105, 151, 121],
  [-88, 107, 154, 127], [-69, 109, 156, 132], [-54, 111, 154, 135], [-43, 112, 151, 137],
  [-38, 112, 146, 138], [-31, 113, 140, 139], [-12, 114, 136, 141], [14, 114, 135, 143],
  [36, 112, 133, 144], [47, 110, 129, 144], [56, 107, 124, 142], [63, 104, 120, 138],
  [72, 100, 115, 127], [82, 94, 106, 113], [92, 87, 96, 102], [104, 77, 82, 89],
  [115, 65, 68, 75], [124, 51, 52, 59], [130, 37, 36, 44], [134, 20, 19, 24], [135, 0.1, 0.1, 0.1],
];
loft(shell.length - 1, 80, true, (u, v) => {
  const [h, width, front, rear] = shell[Math.round(u * (shell.length - 1))], a = v * Math.PI * 2;
  const c = Math.cos(a), jaw = 1 - smooth(-128, -17, h);
  const x = width * Math.sin(a) * (1 + 0.16 * jaw * Math.max(0, c) ** 2);
  const y = h + 24 * (1 - c) * jaw, z = c * (c > 0 ? front : rear);
  // Print coordinates follow the raised skirt and mirror the graphics across the centerline.
  return { p: onHead(x, y, z), w: helmet, r: SHELL, uv: [(h + 140) / 280, 2 * Math.min(v, 1 - v)] };
}, true);

// A thin gasket seats the shield against the shell, sweeping up to the side pivots.
const shield = (a: number, y: number, lift = 0) => onHead(
  (119 + lift - 0.002 * y * y) * Math.sin(a), y, (154 + lift - 0.0035 * (y + 14) ** 2) * Math.cos(a),
);
for (const glass of [false, true]) {
  loft(16, 56, false, (u, v) => {
    const x = v * 2 - 1, t = u * 2 - 1, end = x ** 6;
    const a = x * (glass ? 1.72 : 1.76) * (1 - 0.048 * t ** 6);
    const y = mix(-39 + 34 * end, 39 - 5 * x * x, u) + (glass ? 0 : 4 * t);
    const edge = Math.max(Math.abs(t), Math.abs(x));
    const p = shield(a, y, glass ? -2 * smooth(0.93, 1, edge) : -3 - 20 * smooth(0.94, 1, edge));
    return { p, w: helmet, r: glass ? GLASS : RUBBER, uv: [v, u] };
  }, true);
}

for (const s of [-1, 1]) {
  // Visor pivots, tear-off posts and a lower latch just under the edge of the shield.
  const pivot = shield(s * 1.55, 16), side: Vec = [s, 0, 0];
  lathe(pivot, side, [[-7, 14], [2, 14], [4, 12]], helmet, RUBBER);
  lathe(pivot, side, [[3, 9], [5, 9], [6, 8]], helmet, WHITE);
  lathe(pivot, side, [[5, 4], [6.5, 4]], helmet, RUBBER, 6);
  const stud = shield(1.35 * s, -6), out: Vec = [s, 0, 0.23];
  lathe(stud, out, [[-4, 7], [2, 7], [3, 5]], helmet, RUBBER, 16);
  lathe(stud, out, [[2, 3], [5, 3], [6, 4]], helmet, WHITE, 16);
  const latch = shield(s * 1.06, -36), axis: Vec = [s, -0.05, 0.49];
  strap([shield(s * 1.1, -38, 0), shield(s * 1.2, -32, 1)], vertical, 15, 7, helmet, WHITE);
  lathe(latch, axis, [[-8, 12], [1, 13], [4, 11]], helmet, RUBBER);
  lathe(latch, axis, [[3, 9], [6, 9], [7, 7]], helmet, LIME);
  // Rear tether anchors.
  const anchor = onHead(95 * s, -56, -65), normal: Vec = [s, -0.15, -0.5];
  lathe(anchor, normal, [[-6, 12], [3, 12], [5, 10]], helmet, RUBBER, 16);
  lathe(anchor, normal, [[4, 6], [7, 6], [8, 9], [11, 9]], helmet, WHITE, 16);
  lathe(anchor, normal, [[10, 3], [11.5, 3]], helmet, RUBBER, 6);
}

// ---------------------------------------------------------- air supply and harness

const across: Vec = [1, 0, 0], waist = boneIndex.get("spine05")!, middleBack = boneIndex.get("spine02")!;
const belt = only([boneIndex.get("root")!, 0.5], [waist, 0.5]);
const harness = ([x, y, z]: Vec) => {
  if (y > 0.51) {
    const side = x > 0 ? "L" : "R", lift = smooth(0.51, 0.58, y) * smooth(-0.09, -0.03, z);
    return only([chest, 1 - 0.46 * lift], [boneIndex.get(`clavicle.${side}`)!, 0.3 * lift], [boneIndex.get(`upperarm01.${side}`)!, 0.16 * lift]);
  }
  const high = smooth(0.31, 0.45, y), low = smooth(0.29, 0.1, y);
  return only([chest, high], [middleBack, 1 - high - low], [waist, low]);
};
for (const s of [-1, 1]) {
  const side = (x: number, y: number, z: number) => mm(s * x, y, z);
  // The upper loop goes over the shoulder and carries a compact cylinder.
  const tank = side(71, 361, -136);
  lathe(tank, vertical, [[-187, 39], [-179, 54], [-163, 61], [154, 61], [175, 56], [190, 43], [198, 24]], vest, WHITE);
  lathe(tank, vertical, [[-191, 47], [-185, 58], [-175, 62], [-156, 62]], vest, RUBBER);
  for (const y of [-104, 99]) lathe(tank, vertical, [[y - 16, 63], [y + 16, 63]], vest, RUBBER);
  lathe(tank, vertical, [[196, 26], [209, 26], [214, 17], [237, 17]], vest, RUBBER, 16);
  lathe(tank, vertical, [[213, 19], [219, 19]], vest, LIME, 16);

  strap([side(73, 88, 113), side(86, 160, 135), side(110, 265, 115), side(115, 344, 124),
    side(99, 410, 149), side(89, 475, 145), side(94, 530, 115), side(96, 569, 76), side(97, 593, 51),
    side(98, 609, 26), side(98, 617, 0), side(97, 611, -30), side(96, 596, -54), side(95, 568, -71), side(82, 510, -99)],
    across, 40, 16, harness, WEBBING);
  // Shoulder sliders and waist keepers
  strap([side(93, 519, 125), side(96, 546, 101)], across, 52, 24, harness, RUBBER);
  strap([side(95, 534, 128), side(96, 545, 118)], across, 38, 10, harness, WHITE);
  strap([side(76, 73, 132), side(76, 117, 132)], across, 46, 19, belt, RUBBER);
  strap([side(76, 82, 143), side(76, 108, 143)], across, 31, 7, belt, WHITE);
}
lathe(mm(0, 587, -136), across, [[-73, 9], [73, 9]], vest, RUBBER, 12);
strap([mm(0, 218, -85), mm(0, 509, -85)], across, 182, 32, vest, RUBBER);
strap([mm(-99, 470, 144), mm(-60, 470, 154), mm(0, 470, 157), mm(60, 470, 154), mm(99, 470, 144)], vertical, 35, 14, vest, WHITE);
function buckle(y: number, z: number, w: Map<number, number>) {
  strap([mm(-42, y, z), mm(42, y, z)], vertical, 51, 19, w, RUBBER);
  for (const s of [-1, 1]) strap([mm(21 * s, y, z + 9), mm(34 * s, y, z + 9)], vertical, 49, 11, w, WHITE);
  strap([mm(-22, y, z + 13), mm(22, y, z + 13)], vertical, 26, 11, w, LIME);
  strap([mm(-5, y, z + 19), mm(5, y, z + 19)], vertical, 20, 4, w, RUBBER);
}
buckle(470, 162, vest);
buckle(94, 141, belt);

// Sealed cuffs and boot collars. The reaching hand carries the depth gauge.
for (const side of ["L", "R"]) {
  const shin = boneIndex.get(`lowerleg01.${side}`)!, foot = bones[boneIndex.get(`foot.${side}`)!].at;
  const ankle = add(foot, mm(side === "L" ? 7 : -7, 0, 5)), down = sub(foot, bones[shin].at), boot = only([shin, 1]);
  lathe(ankle, down, [[-69, 33], [-62, 42], [-18, 45], [-11, 40]], boot, RUBBER, 18);
  lathe(ankle, down, [[-55, 44], [-28, 46]], boot, WHITE, 18);
  lathe(ankle, down, [[-25, 46], [-19, 46]], boot, LIME, 18);

  const forearm = boneIndex.get(`lowerarm02.${side}`)!, wrist = bones[boneIndex.get(`wrist.${side}`)!].at;
  const axis = norm(sub(wrist, bones[forearm].at)), cuff = only([forearm, 1]);
  lathe(wrist, axis, [[-74, 30], [-68, 37], [-9, 33], [5, 32], [13, 24]], cuff, RUBBER);
  lathe(wrist, axis, [[-62, 36], [-60, 38], [-20, 35], [-18, 33]], cuff, WHITE);
  lathe(wrist, axis, [[-13, 35], [-7, 34]], cuff, LIME);
  if (side === "L") {
    const up = norm(cross(axis, forward)), mount = add(add(wrist, axis, -0.041), up, 0.033);
    lathe(mount, up, [[-12, 31], [1, 34], [9, 33], [12, 30]], cuff, RUBBER);
    lathe(mount, up, [[10, 30], [15, 30], [17, 28]], cuff, LIME);
    lathe(mount, up, [[17, 26], [18, 25]], cuff, DIAL, 32);
  }
}

// Weight belt, measured on the suit itself
{
  const y0 = bones[waist].at[1] + 0.015;
  const near = used.filter((v) => Math.abs(points[v][1] - y0) < 0.03 && share(v, /spine|root|upperleg/) > 0.8);
  const reach = (a: number, y: number) => {
    let best = 0, total = 0;
    for (const v of near) {
      const [x, py, z] = points[v], d = Math.atan2(Math.sin(Math.atan2(x, z) - a), Math.cos(Math.atan2(x, z) - a));
      const w = Math.exp(-(d * d) / 0.012 - (py - y) ** 2 / 0.0002);
      best += Math.hypot(x, z) * w; total += w;
    }
    return best / total;
  };
  loft(8, 72, true, (u, v) => {
    const a = v * Math.PI * 2, y = y0 + (u - 0.5) * 0.04, edge = Math.min(u, 1 - u) * 2;
    const weight = [2.2, 3, -3, -2.2].some((c) => Math.abs(Math.atan2(Math.sin(a - c), Math.cos(a - c))) < 0.24) ? 1 : 0;
    const r = reach(a, y) + mix(-0.004, 0.006 + weight * 0.014, smooth(0, 0.35, edge));
    return { p: [Math.sin(a) * r, y + (u - 0.5) * weight * 0.018, Math.cos(a) * r], w: belt, r: WHITE };
  }, true);
}

// ------------------------------------------------------------------------- GLB

const count = pos.length;
if (regions.length !== count * 4 || !regions.every(Number.isInteger) || !pos.every((p) => p.every(Number.isFinite))) {
  throw new Error("Invalid diver position or material coordinates");
}
const lo: Vec = [Infinity, Infinity, Infinity], hi: Vec = [-Infinity, -Infinity, -Infinity];
for (const p of pos) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); }
const normals = new Float64Array(count * 3);
for (let i = 0; i < index.length; i += 3) {
  const [a, b, c] = [index[i], index[i + 1], index[i + 2]], n = cross(sub(pos[b], pos[a]), sub(pos[c], pos[a]));
  for (const v of [a, b, c]) for (let k = 0; k < 3; k++) normals[v * 3 + k] += n[k];
}
const position = new Float32Array(pos.flat());
const normal = new Int8Array(count * 4), joints = new Uint8Array(count * 4), weights = new Uint8Array(count * 4);
for (let v = 0; v < count; v++) {
  norm([normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]]).forEach((n, k) => { normal[v * 4 + k] = Math.round(n * 127); });
  const list = [...skin[v]].filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const total = list.reduce((sum, [, w]) => sum + w, 0);
  if (!total || list.some(([b]) => !bones[b])) throw new Error(`Missing skin weights at vertex ${v}`);
  let left = 255;
  list.forEach(([b, w], k) => { const q = Math.min(left, Math.round((w / total) * 255)); joints[v * 4 + k] = b; weights[v * 4 + k] = q; left -= q; });
  weights[v * 4] += left;
}
const world = bones.map((b) => b.at);
const inverse = new Float32Array(bones.length * 16);
world.forEach((p, i) => inverse.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -p[0], -p[1], -p[2], 1], i * 16));

const parts: Buffer[] = [];
const views: object[] = [];
let offset = 0;
const view = (data: ArrayBufferView, extra: object = {}) => {
  const b = Buffer.from(data.buffer, data.byteOffset, data.byteLength), pad = (4 - (b.length % 4)) % 4;
  parts.push(b, Buffer.alloc(pad));
  views.push({ buffer: 0, byteOffset: offset, byteLength: b.length, ...extra });
  offset += b.length + pad;
  return views.length - 1;
};
const vertexData = { target: 34962 };
const quantized = { ...vertexData, byteStride: 4 };
if (count > 65535) throw new Error("Too many vertices for 16-bit indices");
const accessors = [
  { bufferView: view(position, vertexData), componentType: 5126, count, type: "VEC3", min: lo.map(Math.fround), max: hi.map(Math.fround) },
  { bufferView: view(normal, quantized), componentType: 5120, normalized: true, count, type: "VEC3" },
  { bufferView: view(joints, quantized), componentType: 5121, count, type: "VEC4" },
  { bufferView: view(weights, quantized), componentType: 5121, normalized: true, count, type: "VEC4" },
  { bufferView: view(new Uint8Array(regions), quantized), componentType: 5121, count, type: "VEC3" },
  { bufferView: view(new Uint16Array(index), { target: 34963 }), componentType: 5123, count: index.length, type: "SCALAR" },
  { bufferView: view(inverse), componentType: 5126, count: bones.length, type: "MAT4" },
];
const json = {
  asset: { version: "2.0", generator: "scripts/gen-diver.ts", copyright: "Anatomy: MakeHuman base mesh, CC0 1.0" },
  extensionsUsed: ["KHR_mesh_quantization"], extensionsRequired: ["KHR_mesh_quantization"],
  scene: 0,
  scenes: [{ nodes: [0, 1] }],
  nodes: [
    { name: "diver", mesh: 0, skin: 0 },
    ...bones.map((b, i) => {
      const from = b.parent < 0 ? [0, 0, 0] as Vec : world[b.parent];
      const children = bones.flatMap((c, k) => (c.parent === i ? [k + 1] : []));
      return { name: b.name, translation: sub(b.at, from), ...(children.length && { children }) };
    }),
  ],
  skins: [{ joints: bones.map((_, i) => i + 1), inverseBindMatrices: 6, skeleton: 1 }],
  meshes: [{ name: "diver", primitives: [{ attributes: { POSITION: 0, NORMAL: 1, JOINTS_0: 2, WEIGHTS_0: 3, _REGION: 4 }, indices: 5 }] }],
  accessors, bufferViews: views, buffers: [{ byteLength: offset }],
};
let head = Buffer.from(JSON.stringify(json));
head = Buffer.concat([head, Buffer.alloc((4 - (head.length % 4)) % 4, 32)]);
const body = Buffer.concat(parts), out = Buffer.alloc(28 + head.length + body.length);
out.writeUInt32LE(0x46546c67, 0); out.writeUInt32LE(2, 4); out.writeUInt32LE(out.length, 8);
out.writeUInt32LE(head.length, 12); out.writeUInt32LE(0x4e4f534a, 16); head.copy(out, 20);
out.writeUInt32LE(body.length, 20 + head.length); out.writeUInt32LE(0x004e4942, 24 + head.length); body.copy(out, 28 + head.length);
writeFileSync(output, out);
console.log(`${output}: ${count} vertices, ${index.length / 3} triangles, ${bones.length} bones, ${(out.length / 1024).toFixed(0)} KB, height ${(hi[1] - lo[1]).toFixed(2)} m, head at ${headJoint.map((n) => n.toFixed(3))}`);
