/**
 * Three.js stage for HOTFIX. Reads game state, never mutates it.
 *
 * Overhead shot of a painted production floor: allies are cobalt and white,
 * faults are black and orange. Simulation (x, y) maps to world (x, z), y is up.
 * Everything numerous is instanced, so a frame stays at a few dozen draw calls.
 */
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { firewallRadius, forkLayout, type Enemy, type Game, type Tone } from "./engine.ts";

export interface Palette { floor: string; heat: string; paper: string; ink: string; ally: string; foe: string }

export function readPalette(root: HTMLElement): Palette {
  const css = getComputedStyle(root);
  const read = (name: string, fallback: string) => css.getPropertyValue(name).trim() || fallback;
  return {
    floor: read("--color-lime", "#c8ff1f"),
    heat: read("--color-signal", "#ff5a1f"),
    paper: read("--color-paper", "#eef1ea"),
    ink: read("--color-ink", "#0b0c0a"),
    ally: read("--color-cobalt", "#1f35ff"),
    foe: read("--color-signal", "#ff5a1f"),
  };
}

const FOV = 30;
const PITCH = THREE.MathUtils.degToRad(61); // camera elevation over the floor
const TILE = 768; // world units covered by one floor texture
const FLOOR = 4200;
const MAX_BOSSES = 3;
const MAX_DECALS = 48;

const flat = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g);
const merge = (...parts: THREE.BufferGeometry[]) => mergeGeometries(parts.map(flat));

/** Growable-looking view over a fixed InstancedMesh: begin, add…, end. */
class Batch {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private capacity: number;

  constructor(scene: THREE.Scene, geometry: THREE.BufferGeometry, material: THREE.Material, capacity: number, shadow = true) {
    this.capacity = capacity;
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3).fill(1), 3);
    this.mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    this.mesh.count = 0;
    scene.add(this.mesh);
  }
  begin() { this.n = 0; }
  add(matrix: THREE.Matrix4, color: THREE.Color) {
    if (this.n >= this.capacity) return;
    this.mesh.setMatrixAt(this.n, matrix);
    this.mesh.setColorAt(this.n, color);
    this.n++;
  }
  end() {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

// ------------------------------------------------------------------ models

/** null: an empty set. A ring crossed by a bar. */
function nilGeometry() {
  const bar = new THREE.CapsuleGeometry(1.5, 21, 4, 8);
  bar.rotateZ(-Math.PI / 4);
  return merge(new THREE.TorusGeometry(7.4, 2.3, 10, 22), bar);
}

/** timeout: an hourglass that has run out. */
function timeoutGeometry() {
  const top = new THREE.ConeGeometry(7, 9.5, 4);
  top.rotateX(Math.PI);
  top.translate(0, 4.4, 0);
  const bottom = new THREE.ConeGeometry(7, 9.5, 4);
  bottom.translate(0, -4.4, 0);
  const lid = new THREE.CylinderGeometry(7.6, 7.6, 1.8, 4);
  lid.translate(0, 9.6, 0);
  const base = lid.clone();
  base.translate(0, -19.2, 0);
  return merge(top, bottom, lid, base);
}

/** deadlock: two links that hold each other. */
function deadlockGeometry() {
  const a = new THREE.TorusGeometry(9, 3.4, 10, 24);
  a.scale(1.25, 0.85, 1);
  a.translate(-6.5, 0, 0);
  const b = new THREE.TorusGeometry(9, 3.4, 10, 24);
  b.scale(1.25, 0.85, 1);
  b.rotateX(Math.PI / 2);
  b.translate(6.5, 0, 0);
  return merge(a, b);
}

/** regression: a double chevron that always points back at you. */
function regressionGeometry() {
  const chevron = (offset: number, size: number) => {
    const s = new THREE.Shape();
    s.moveTo(0, 13 * size);
    s.lineTo(12 * size, -3 * size);
    s.lineTo(12 * size, -11 * size);
    s.lineTo(0, 4 * size);
    s.lineTo(-12 * size, -11 * size);
    s.lineTo(-12 * size, -3 * size);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 6 * size, bevelEnabled: true, bevelSize: 0.9, bevelThickness: 0.9, bevelSegments: 2 });
    g.rotateX(Math.PI / 2); // lie down, tip towards +z
    g.translate(0, 3 * size, offset);
    return g;
  };
  return merge(chevron(5, 1), chevron(-8, 0.78));
}

function healGeometry() {
  return merge(new RoundedBoxGeometry(16, 5, 5.6, 2, 1.2), new RoundedBoxGeometry(5.6, 5, 16, 2, 1.2));
}

/** Production floor. White is tinted by the material, black marks stay black. */
function paintFloor(canvas: HTMLCanvasElement) {
  const size = 1024;
  canvas.width = canvas.height = size * 2; // painted at double density, so it stays sharp on 4K
  const c = canvas.getContext("2d")!;
  c.scale(2, 2);
  const display = `"Archivo", "Arial Black", sans-serif`;
  const mono = `"Martian Mono", ui-monospace, monospace`;
  c.fillStyle = "#fff";
  c.fillRect(0, 0, size, size);

  // Worn patches, so the paint reads as a surface
  for (let i = 0; i < 26; i++) {
    c.fillStyle = `rgb(0 0 0 / ${0.015 + (i % 4) * 0.008})`;
    c.fillRect((i * 173) % size, (i * 311) % size, 60 + ((i * 47) % 190), 30 + ((i * 29) % 120));
  }

  c.strokeStyle = "rgb(0 0 0 / 0.5)";
  c.lineWidth = 2;
  c.beginPath();
  for (let i = 0; i <= 4; i++) {
    c.moveTo(i * 256, 0); c.lineTo(i * 256, size);
    c.moveTo(0, i * 256); c.lineTo(size, i * 256);
  }
  c.stroke();

  c.fillStyle = "#000";
  c.textBaseline = "alphabetic";
  c.font = `900 300px ${display}`;
  c.fillText("PROD", 22, 486, 730);
  c.font = `900 150px ${display}`;
  c.fillText("03:00", 540, 940, 440);

  c.font = `500 19px ${mono}`;
  ["NO TOCAR", "SI FUNCIONA", "NO SE MUEVE"].forEach((line, i) => c.fillText(line, 28, 560 + i * 28));
  c.fillText("TURNO / NOCHE", 544, 790);
  c.fillText("MOR 19.70N 101.19W", 28, 1000);

  // Hazard band
  c.save();
  c.beginPath();
  c.rect(768, 256, 256, 64);
  c.clip();
  for (let x = 700; x < 1100; x += 44) {
    c.beginPath();
    c.moveTo(x, 320); c.lineTo(x + 22, 320); c.lineTo(x + 86, 256); c.lineTo(x + 64, 256);
    c.fill();
  }
  c.restore();

  // Registration marks on every other joint
  c.lineWidth = 5;
  c.strokeStyle = "#000";
  for (const [x, y] of [[256, 768], [768, 512], [512, 100], [128, 128]]) {
    c.beginPath();
    c.moveTo(x - 15, y); c.lineTo(x + 15, y);
    c.moveTo(x, y - 15); c.lineTo(x, y + 15);
    c.stroke();
  }
}

// ------------------------------------------------------------------- stage

export interface DrawOptions { now: number; reduced: boolean }

export class Stage {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(FOV, 1, 20, 6000);
  // Sun and fill add up to exactly 1 on the floor, so lit paint matches the palette and shade sits near 30%.
  private sun = new THREE.DirectionalLight(0xffffff, 3.96);
  private fill = new THREE.AmbientLight(0xffffff, 0.94);
  private environment: THREE.Texture;
  private floorCanvas = document.createElement("canvas");
  private floorTexture: THREE.CanvasTexture;
  private floor: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshLambertMaterial>;
  private batches: Record<"nil" | "timeout" | "deadlock" | "regression" | "shot" | "orb" | "gem" | "chest" | "heal" | "chip" | "segment", Batch>;
  private player = new THREE.Group();
  private bosses: THREE.Group[] = [];
  private lanes: THREE.Mesh[] = [];
  private decals: Array<THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>> = [];
  private decalCount = 0;
  private field: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private fieldEdge: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private dummy = new THREE.Object3D();
  private flash = new THREE.Color(3, 3, 3);
  private c: Record<keyof Palette, THREE.Color>;
  private floorColor = new THREE.Color();
  private heading = 0;
  private distance = 1000;
  private shadowRadius = 500;

  constructor(canvas: HTMLCanvasElement, palette: Palette, options: { coarse: boolean }) {
    const color = (value: string) => new THREE.Color(value);
    this.c = {
      floor: color(palette.floor), heat: color(palette.heat), paper: color(palette.paper),
      ink: color(palette.ink), ally: color(palette.ally), foe: color(palette.foe),
    };

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !options.coarse, powerPreference: "high-performance" });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping; // keep the floor paint exactly on palette

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    this.environment = pmrem.fromScene(room, 0.03).texture;
    room.dispose();
    pmrem.dispose();

    const shadowSize = options.coarse ? 1024 : 2048;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 1.2;
    this.scene.add(this.sun, this.sun.target, this.fill);

    paintFloor(this.floorCanvas);
    this.floorTexture = new THREE.CanvasTexture(this.floorCanvas);
    this.floorTexture.colorSpace = THREE.SRGBColorSpace;
    this.floorTexture.wrapS = this.floorTexture.wrapT = THREE.RepeatWrapping;
    this.floorTexture.repeat.setScalar(FLOOR / TILE);
    this.floorTexture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.floor = new THREE.Mesh(
      new THREE.PlaneGeometry(FLOOR, FLOOR),
      new THREE.MeshLambertMaterial({ map: this.floorTexture }),
    );
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);

    const gloss = () => new THREE.MeshStandardMaterial({ roughness: 0.24, metalness: 0 });
    const unlit = () => new THREE.MeshBasicMaterial();
    this.batches = {
      nil: new Batch(this.scene, nilGeometry(), gloss(), 320),
      timeout: new Batch(this.scene, timeoutGeometry(), gloss(), 320),
      deadlock: new Batch(this.scene, deadlockGeometry(), gloss(), 320),
      regression: new Batch(this.scene, regressionGeometry(), gloss(), 40),
      shot: new Batch(this.scene, new THREE.CapsuleGeometry(2.6, 9, 4, 8).rotateX(Math.PI / 2), gloss(), 160),
      orb: new Batch(this.scene, new THREE.SphereGeometry(7, 20, 14), gloss(), 8),
      gem: new Batch(this.scene, new RoundedBoxGeometry(6, 6, 6, 2, 1.2), gloss(), 340),
      chest: new Batch(this.scene, new RoundedBoxGeometry(18, 13, 18, 3, 2.6), gloss(), 16),
      heal: new Batch(this.scene, healGeometry(), gloss(), 16),
      chip: new Batch(this.scene, new THREE.BoxGeometry(4, 4, 4), gloss(), 430, false),
      segment: new Batch(this.scene, new THREE.BoxGeometry(1, 1, 1), unlit(), 160, false),
    };

    this.buildPlayer();
    for (let i = 0; i < MAX_BOSSES; i++) this.buildBoss();

    const ring = new THREE.RingGeometry(0.93, 1, 56).rotateX(-Math.PI / 2);
    const translucent = (value: THREE.Color, opacity: number) =>
      new THREE.MeshBasicMaterial({ color: value, transparent: true, opacity, depthWrite: false });
    for (let i = 0; i < MAX_DECALS; i++) {
      const decal = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>(ring, translucent(this.c.ally, 1));
      decal.visible = false;
      this.decals.push(decal);
      this.scene.add(decal);
    }
    this.field = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>(new THREE.CircleGeometry(1, 56).rotateX(-Math.PI / 2), translucent(this.c.ally, 0.2));
    this.fieldEdge = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>(ring, translucent(this.c.ally, 0.95));
    this.scene.add(this.field, this.fieldEdge);

    // Reflections only on the glossy pieces; on the floor they would wash out the paint.
    this.scene.traverse((node) => {
      if (!(node instanceof THREE.Mesh) || !(node.material instanceof THREE.MeshStandardMaterial)) return;
      node.material.envMap = this.environment;
      node.material.envMapIntensity = 0.45;
    });
  }

  /** Service unit: a low white puck with cobalt pods and a single black lens. */
  private buildPlayer() {
    const shell = new THREE.MeshPhysicalMaterial({ color: this.c.paper, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08 });
    const pod = new THREE.MeshPhysicalMaterial({ color: this.c.ally, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.08 });
    const dark = new THREE.MeshPhysicalMaterial({ color: this.c.ink, roughness: 0.12, clearcoat: 1 });
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      this.player.add(mesh);
      return mesh;
    };
    add(new RoundedBoxGeometry(20, 10, 26, 4, 4.5), shell, 0, 0, 0);
    add(new RoundedBoxGeometry(7, 8, 20, 3, 3), pod, -13, -1, -1);
    add(new RoundedBoxGeometry(7, 8, 20, 3, 3), pod, 13, -1, -1);
    add(new THREE.CylinderGeometry(6, 6.6, 5, 24), dark, 0, 6, 4);
    add(new RoundedBoxGeometry(10, 4, 6, 2, 1.4), pod, 0, 6, -8);
    add(new THREE.CylinderGeometry(0.7, 0.7, 14, 8), dark, 6, 11, -9);
    this.scene.add(this.player);
  }

  /** Monolith: legacy nobody dares to touch. Five slabs that no longer line up. */
  private buildBoss() {
    const group = new THREE.Group();
    const slab = new THREE.MeshPhysicalMaterial({ color: this.c.ink, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.1 });
    const seam = new THREE.MeshBasicMaterial({ color: this.c.foe });
    for (let i = 0; i < 5; i++) {
      const block = new THREE.Mesh(new RoundedBoxGeometry(58 - i * 3, 17, 44 - i * 2, 3, 3), slab);
      block.position.set(((i * 37) % 9) - 4, 11 + i * 20, ((i * 53) % 7) - 3);
      block.rotation.y = ((i * 29) % 11) * 0.03 - 0.15;
      block.castShadow = true;
      group.add(block);
      if (i === 4) continue;
      const light = new THREE.Mesh(new THREE.BoxGeometry(46 - i * 3, 3, 34 - i * 2), seam);
      light.position.set(0, 21 + i * 20, 0);
      group.add(light);
    }
    group.visible = false;
    this.bosses.push(group);
    this.scene.add(group);

    const lane = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5),
      new THREE.MeshBasicMaterial({ color: this.c.foe, transparent: true, opacity: 0.55, depthWrite: false }),
    );
    lane.visible = false;
    this.lanes.push(lane);
    this.scene.add(lane);
  }

  /** Repaints the floor once the web fonts are available. */
  refreshFloor() {
    paintFloor(this.floorCanvas);
    this.floorTexture.needsUpdate = true;
  }

  /** Returns the visible world size so the simulation can spawn just off-screen. */
  resize(cssW: number, cssH: number, dpr: number) {
    const w = Math.max(1, cssW), h = Math.max(1, cssH);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(w, h, false);
    const zoom = Math.min(3.4, Math.max(0.62, Math.min(w, h) / 460));
    this.distance = h / zoom / 2 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    this.camera.aspect = w / h;
    this.camera.near = this.distance * 0.2;
    this.camera.far = this.distance * 4;
    this.camera.updateProjectionMatrix();
    this.aim(0, 0);

    const point = (x: number, y: number) => {
      const ray = new THREE.Vector3(x, y, 0.5).unproject(this.camera).sub(this.camera.position);
      const t = -this.camera.position.y / ray.y;
      return { x: this.camera.position.x + ray.x * t, z: this.camera.position.z + ray.z * t };
    };
    const side = point(1, 0), far = point(1, 1), near = point(0, -1);
    let viewW = side.x * 2, viewH = near.z - far.z;
    // The tilted view sees further away than close by; spawns must clear the far corner.
    const corner = Math.hypot(far.x, far.z);
    const grow = Math.max(1, (corner - 10) / (Math.hypot(viewW, viewH) / 2));
    viewW *= grow;
    viewH *= grow;

    this.shadowRadius = corner * 1.05;
    const s = this.sun.shadow.camera;
    s.left = s.bottom = -this.shadowRadius;
    s.right = s.top = this.shadowRadius;
    s.near = 10;
    s.far = this.shadowRadius * 4;
    s.updateProjectionMatrix();
    return { viewW, viewH };
  }

  private aim(x: number, z: number) {
    this.camera.position.set(x, Math.sin(PITCH) * this.distance, z + Math.cos(PITCH) * this.distance);
    this.camera.lookAt(x, 0, z);
    this.camera.updateMatrixWorld();
  }

  private tone(tone: Tone) {
    return tone === "accent" ? this.c.ink : tone === "ink" ? this.c.paper : tone === "magenta" ? this.c.ally : this.c.foe;
  }

  private put(batch: Batch, color: THREE.Color, x: number, y: number, z: number, scale = 1, rx = 0, ry = 0, rz = 0) {
    const d = this.dummy;
    d.position.set(x, y, z);
    d.rotation.set(rx, ry, rz);
    d.scale.setScalar(scale);
    d.updateMatrix();
    batch.add(d.matrix, color);
  }

  private segment(x1: number, z1: number, x2: number, z2: number, width: number, y: number, color: THREE.Color) {
    const d = this.dummy;
    d.position.set((x1 + x2) / 2, y, (z1 + z2) / 2);
    d.rotation.set(0, Math.atan2(x2 - x1, z2 - z1), 0);
    d.scale.set(Math.max(0.01, width), Math.max(0.01, width * 0.5), Math.hypot(x2 - x1, z2 - z1));
    d.updateMatrix();
    this.batches.segment.add(d.matrix, color);
  }

  private decal(x: number, z: number, radius: number, opacity: number, color: THREE.Color, y = 1) {
    const mesh = this.decals[this.decalCount];
    if (!mesh) return;
    this.decalCount++;
    mesh.visible = true;
    mesh.position.set(x, y, z);
    mesh.scale.setScalar(Math.max(0.01, radius));
    mesh.material.color.copy(color);
    mesh.material.opacity = opacity;
  }

  draw(game: Game, { now, reduced }: DrawOptions) {
    const { batches: b, c } = this;
    const p = game.player;
    const t = reduced ? 0 : now / 1000;
    const shake = reduced ? 0 : game.shake;
    const camX = p.x + (Math.random() - 0.5) * shake, camZ = p.y + (Math.random() - 0.5) * shake;
    this.aim(camX, camZ);

    // Floor slides under the camera; paint turns orange as the night gets worse.
    const repeat = FLOOR / TILE;
    this.floor.position.set(camX, 0, camZ);
    this.floorTexture.offset.set((camX / TILE - repeat / 2) % 1, (-camZ / TILE - repeat / 2) % 1);
    const late = THREE.MathUtils.smoothstep(game.time, 470, 490);
    const mid = THREE.MathUtils.smoothstep(game.time, 295, 310);
    this.floorColor.copy(c.floor).lerp(c.paper, mid).lerp(c.heat, late);
    this.floor.material.color.copy(this.floorColor);

    // Low sun, long shadows. Snapped to shadow texels to avoid shimmer.
    const texel = (this.shadowRadius * 2) / this.sun.shadow.mapSize.x;
    const lx = Math.round(camX / texel) * texel, lz = Math.round(camZ / texel) * texel;
    const r = this.shadowRadius;
    this.sun.target.position.set(lx, 0, lz);
    this.sun.position.set(lx - r * 1.15, r * 0.85, lz - r * 0.55);
    this.sun.target.updateMatrixWorld();

    for (const batch of Object.values(b)) batch.begin();
    this.decalCount = 0;

    // Pickups
    for (const gem of game.gems) {
      const tier = gem.value < 3 ? 0 : gem.value < 10 ? 1 : 2;
      this.put(b.gem, tier ? c.ally : c.paper, gem.x, 6 + Math.sin(t * 3 + gem.x) * 1.5, gem.y, 1 + tier * 0.35, 0.6, t * 1.6 + gem.y, 0.6);
    }
    for (const item of game.pickups) {
      const y = 13 + Math.sin(item.t * 4) * 3;
      if (item.kind === "chest") this.put(b.chest, c.ally, item.x, y, item.y, 1, 0, t * 1.4, 0);
      else this.put(b.heal, c.paper, item.x, y, item.y, 1, 0.5, t * 1.4, 0);
      this.decal(item.x, item.y, 17, 0.8, item.kind === "chest" ? c.ally : c.paper);
    }

    // Faults
    let bosses = 0;
    for (const e of game.enemies) {
      if (e.kind === "monolith") { this.drawBoss(e, bosses++, t); continue; }
      const hit = e.flash > 0;
      const bob = Math.sin(t * 4 + e.variant) * 1.6;
      const face = Math.atan2(p.x - e.x, p.y - e.y);
      if (e.kind === "nil") this.put(b.nil, hit ? this.flash : c.ink, e.x, 11 + bob, e.y, 1, -0.75, 0, t * 0.8 + e.variant);
      else if (e.kind === "timeout") this.put(b.timeout, hit ? this.flash : c.foe, e.x, 13 + bob, e.y, 0.85, 0.5, t * 2 + e.variant, 0.25);
      else if (e.kind === "deadlock") this.put(b.deadlock, hit ? this.flash : c.ink, e.x, 15 + bob * 0.5, e.y, 1, -0.5, t * 0.5 + e.variant, 0.2);
      else {
        this.put(b.regression, hit ? this.flash : c.foe, e.x, 15 + bob, e.y, 1.15, 0, face, 0);
        if (e.hp < e.maxHp) this.segment(e.x - 15, e.y - 22, e.x - 15 + 30 * Math.max(0, e.hp / e.maxHp), e.y - 22, 3, 22, c.ink);
      }
    }
    for (let i = bosses; i < MAX_BOSSES; i++) this.bosses[i].visible = this.lanes[i].visible = false;

    // Afterimages: scuffs left on the floor
    for (const ghost of game.ghosts) {
      this.decal(ghost.x, ghost.y, ghost.kind === "monolith" ? 34 : 13, 0.6 * (1 - ghost.t / ghost.life), ghost.kind === "monolith" ? c.foe : c.ink);
    }

    // Service unit
    const target = Math.atan2(p.fx, p.fy);
    const turn = Math.atan2(Math.sin(target - this.heading), Math.cos(target - this.heading));
    this.heading += turn * (reduced ? 1 : 0.22);
    const blink = p.iframes > 0 && game.time > 1.3 && Math.floor(now / 70) % 2 === 0;
    this.player.visible = reduced || !blink;
    this.player.position.set(p.x, 13 + Math.sin(t * 3) * 1.2, p.y);
    this.player.rotation.set(p.moving ? 0.12 : 0, this.heading, -turn * 0.35, "YXZ");
    this.decal(p.x, p.y, 20, 0.9, c.ally, 0.8);

    // Always-on weapons
    const fork = game.weapons.find((w) => w.id === "fork");
    if (fork) {
      const { count, radius } = forkLayout(fork.level);
      for (let i = 0; i < count; i++) {
        const a = game.orbit + (i / count) * Math.PI * 2;
        this.put(b.orb, c.ally, p.x + Math.cos(a) * radius, 13, p.y + Math.sin(a) * radius);
      }
    }
    const firewall = game.weapons.find((w) => w.id === "firewall");
    this.field.visible = this.fieldEdge.visible = !!firewall;
    if (firewall) {
      const radius = firewallRadius(firewall.level);
      this.field.position.set(p.x, 0.6, p.y);
      this.fieldEdge.position.set(p.x, 0.9, p.y);
      this.field.scale.setScalar(radius);
      this.fieldEdge.scale.setScalar(radius);
    }

    // Shots, beams, bolts
    for (const s of game.shots) this.put(b.shot, c.ally, s.x, 13, s.y, 1, 0, Math.atan2(s.vx, s.vy), 0);
    for (const beam of game.beams) {
      const fade = 1 - beam.t / beam.life;
      this.segment(beam.x1, beam.y1, beam.x2, beam.y2, beam.width * fade, 12, c.ally);
      this.segment(beam.x1, beam.y1, beam.x2, beam.y2, beam.width * fade * 0.35, 18, c.paper);
    }
    for (const bolt of game.bolts) {
      const width = 5 * (1 - bolt.t / bolt.life);
      for (let i = 0; i + 3 < bolt.points.length; i += 2) {
        const [x1, y1, x2, y2] = bolt.points.slice(i, i + 4);
        const j = reduced ? 0 : (Math.random() - 0.5) * 22;
        const mx = (x1 + x2) / 2 + j, my = (y1 + y2) / 2 - j;
        this.segment(x1, y1, mx, my, width, 16, c.ally);
        this.segment(mx, my, x2, y2, width, 16, c.ally);
      }
    }
    for (const blast of game.blasts) {
      if (!blast.exploded) {
        this.decal(blast.x, blast.y, blast.radius, 0.9, c.ally, 1.2);
        this.decal(blast.x, blast.y, blast.radius * Math.max(0, blast.fuse / 0.55), 0.9, c.paper, 1.4);
      } else {
        const k = blast.t / blast.life;
        this.decal(blast.x, blast.y, blast.radius * (0.7 + k * 0.5), 1 - k, c.ally, 2);
        this.decal(blast.x, blast.y, blast.radius * (0.3 + k * 0.6), 1 - k, c.paper, 3);
      }
    }
    for (const ring of game.rings) {
      const k = ring.t / ring.life;
      this.decal(ring.x, ring.y, ring.from + (ring.to - ring.from) * k, (1 - k) * 0.8, ring.tone === "danger" ? c.foe : c.ally, 1.6);
    }

    // Debris hops off the floor
    for (const pt of game.particles) {
      const k = pt.t / pt.life;
      this.put(b.chip, this.tone(pt.tone), pt.x, 3 + Math.sin(k * Math.PI) * 24, pt.y, (1 - k) * (pt.variant ? 1.2 : 0.8), k * 7, k * 5, 0);
    }

    for (const batch of Object.values(b)) batch.end();
    for (let i = this.decalCount; i < MAX_DECALS; i++) this.decals[i].visible = false;
    this.renderer.render(this.scene, this.camera);
  }

  private drawBoss(e: Enemy, index: number, t: number) {
    const group = this.bosses[index];
    const lane = this.lanes[index];
    if (!group) return;
    group.visible = true;
    const rage = e.phase === 1 ? Math.sin(t * 60) * 2.5 : 0;
    group.position.set(e.x + rage, 0, e.y);
    group.rotation.set(0, Math.sin(t * 0.7) * 0.25, 0);
    group.scale.setScalar(e.flash > 0 ? 1.05 : 1);
    if (e.phase === 2) { group.rotation.x = e.dy * 0.35; group.rotation.z = -e.dx * 0.35; }
    lane.visible = e.phase === 1;
    if (lane.visible) {
      lane.position.set(e.x, 1.1, e.y);
      lane.rotation.y = Math.atan2(e.dx, e.dy);
      lane.scale.set(e.radius * 2, 1, 330 * 0.6);
    }
  }

  dispose() {
    this.scene.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      node.geometry.dispose();
      for (const material of Array.isArray(node.material) ? node.material : [node.material]) material.dispose();
    });
    this.floorTexture.dispose();
    this.environment.dispose();
    this.renderer.dispose();
  }
}
