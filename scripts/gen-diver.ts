/**
 * Builds src/assets/diver.glb: the skinned freediver used by the liquid background.
 *
 *   node scripts/gen-diver.ts <makehuman-folder> [output.glb]
 *
 * <makehuman-folder> holds, all in one level, these CC0 files from github.com/makehumancommunity/makehuman:
 *   base.obj, default.mhskel, default_weights.mhw and the macrodetails *.target files listed in SHAPE.
 * MakeHuman gives the anatomy; hood, visor, fins, belt and the smooth suit are made here.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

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

/** Regions drive the shading: 0 suit, 1 hood, 2 visor, 3 glove, 4 fin, 5 belt. */
const pos: Vec[] = [], skin: Array<Map<number, number>> = [], region: number[] = [], index: number[] = [];
const emit = (p: Vec, w: Map<number, number>, r: number) => { pos.push(p); skin.push(w); region.push(r); return pos.length - 1; };
const only = (...pairs: Array<[number, number]>) => new Map(pairs);

const toe = new Map(["L", "R"].map((s) => [s, jointAt(rig.bones[`toe2-3.${s}`]?.tail ?? rig.bones[`toe1-2.${s}`].tail)]));
const isToe = (v: number) => {
  const side = points[v][0] > 0 ? "L" : "R", foot = bones[boneIndex.get(`foot.${side}`)!].at;
  return share(v, /foot/) > 0.6 && points[v][2] > foot[2] + 0.075;
};
const remap = new Map<number, number>();
const bodyVertex = (v: number) => {
  let i = remap.get(v);
  if (i === undefined) {
    const r = share(v, /finger|wrist/) > 0.5 ? 3 : 0;
    i = emit(points[v], influence[v], r);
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
function loft(rows: number, cols: number, wrap: boolean, at: (i: number, j: number) => { p: Vec; w: Map<number, number>; r: number }, flip = false) {
  const base = pos.length, n = wrap ? cols : cols + 1;
  for (let i = 0; i <= rows; i++) for (let j = 0; j < n; j++) { const { p, w, r } = at(i / rows, j / cols); emit(p, w, r); }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const a = base + i * n + j, b = base + i * n + ((j + 1) % n), c = a + n, d = b + n;
    if (flip) index.push(a, b, c, b, d, c); else index.push(a, c, b, b, c, d);
  }
}

// Hood
{
  const head = boneIndex.get("head")!, neck = boneIndex.get("neck01")!;
  loft(44, 64, true, (u, v) => {
    const a = v * Math.PI * 2, b = (u - 0.5) * Math.PI * 0.998, p = onHood([Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)]);
    const low = smooth(headJoint[1] + 0.03, headJoint[1] - 0.05, p[1]) * 0.35;
    return { p, w: only([head, 1 - low], [neck, low]), r: 1 };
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
    return { p, w: only([foot, 1 - f1], [fins[0], f1 - f2], [fins[1], f2 - f3], [fins[2], f3]), r: 4 };
  }, true);
}

// Visor: a curved panel that sits just off the hood
{
  const head = boneIndex.get("head")!;
  const cell = (u: number, v: number, lift: number): Vec => {
    const a = (u - 0.5) * 2, b = (v - 0.5) * 2, k = 1 / Math.max(1e-6, (Math.abs(a) ** 4 + Math.abs(b) ** 4) ** 0.25 / Math.max(Math.abs(a), Math.abs(b), 1e-6));
    const yaw = a * k * 1.12, pitch = b * k * (0.36 - 0.05 * a * a) + 0.03;
    const dir: Vec = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)];
    return onHood(dir, lift);
  };
  const lens = (e: number) => mix(-0.004, 0.0125, smooth(0, 0.1, e));
  loft(22, 44, false, (u, v) => { const e = Math.min(u, 1 - u, v, 1 - v) * 2; return { p: cell(v, u, lens(e)), w: only([head, 1]), r: e < 0.13 ? 5 : 2 }; }, true);
}

// Weight belt, measured on the suit itself
{
  const root = boneIndex.get("root")!, spine = boneIndex.get("spine05")!, y0 = bones[spine].at[1] + 0.015;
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
    return { p: [Math.sin(a) * r, y + (u - 0.5) * weight * 0.018, Math.cos(a) * r], w: only([root, 0.5], [spine, 0.5]), r: 5 };
  }, true);
}

// ------------------------------------------------------------------------- GLB

const count = pos.length;
const lo: Vec = [Infinity, Infinity, Infinity], hi: Vec = [-Infinity, -Infinity, -Infinity];
for (const p of pos) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); }
const normals = new Float64Array(count * 3);
for (let i = 0; i < index.length; i += 3) {
  const [a, b, c] = [index[i], index[i + 1], index[i + 2]], n = cross(sub(pos[b], pos[a]), sub(pos[c], pos[a]));
  for (const v of [a, b, c]) for (let k = 0; k < 3; k++) normals[v * 3 + k] += n[k];
}
const position = new Float32Array(pos.flat());
const normal = new Int8Array(count * 4), joints = new Uint8Array(count * 4), weights = new Uint8Array(count * 4), regions = new Uint8Array(count * 4);
for (let v = 0; v < count; v++) {
  norm([normals[v * 3], normals[v * 3 + 1], normals[v * 3 + 2]]).forEach((n, k) => { normal[v * 4 + k] = Math.round(n * 127); });
  regions[v * 4] = region[v];
  const list = [...skin[v]].filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]).slice(0, 4);
  const total = list.reduce((sum, [, w]) => sum + w, 0) || 1;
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
  { bufferView: view(regions, quantized), componentType: 5121, count, type: "SCALAR" },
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
