/**
 * Poses are written as directions, not angles: each entry says where a limb points in the diver's own
 * space (x: their left, y: head, z: front). Fingers take a curl from 0 (straight) to 1 (fist).
 */
import { Matrix4, Quaternion, Vector3, type Bone } from "three";

type Dir = [number, number, number];
export interface Pose {
  /** Bone name to direction. A bone without an entry follows its parent. */
  aim: Record<string, Dir>;
  /** Turn around the limb itself, in radians. */
  twist?: Record<string, number>;
  curl: [left: number, right: number];
}

/** Child that marks where each aimed bone ends. */
const END: Record<string, string> = {
  spine05: "spine03", spine03: "spine01", spine01: "neck01", neck01: "head",
};
for (const s of ["L", "R"]) Object.assign(END, {
  [`clavicle_${s}`]: `shoulder01_${s}`, [`upperarm01_${s}`]: `lowerarm01_${s}`, [`lowerarm01_${s}`]: `wrist_${s}`, [`wrist_${s}`]: `finger3-1_${s}`,
  [`upperleg01_${s}`]: `lowerleg01_${s}`, [`lowerleg01_${s}`]: `foot_${s}`, [`foot_${s}`]: `fin1_${s}`,
  [`fin1_${s}`]: `fin2_${s}`, [`fin2_${s}`]: `fin3_${s}`,
});

/** Rest positions and directions, read once from the bind pose. */
export function readRest(bones: Bone[]) {
  const at = new Map<string, Vector3>(), world = new Matrix4();
  for (const bone of bones) at.set(bone.name, new Vector3().setFromMatrixPosition(bone.matrixWorld.clone().premultiply(world)));
  const dir = new Map<string, Vector3>();
  for (const [name, end] of Object.entries(END)) dir.set(name, at.get(end)!.clone().sub(at.get(name)!).normalize());
  // The pelvis aims up. Its first child sits in front of it, which would roll the belt into the torso.
  dir.set("root", new Vector3(0, 1, 0));
  dir.set("head", new Vector3(0, 1, 0));
  for (const s of ["L", "R"]) dir.set(`fin3_${s}`, dir.get(`fin2_${s}`)!);
  return { at, dir };
}

/** Local rotation of every bone for a pose. Bones must come parents first. */
export function solvePose(bones: Bone[], rest: ReturnType<typeof readRest>, pose: Pose): Quaternion[] {
  const world = new Map<string, Quaternion>(), swing = new Quaternion(), roll = new Quaternion();
  const from = new Vector3(), to = new Vector3(), axis = new Vector3();
  return bones.map((bone) => {
    const parent = world.get(bone.parent?.name ?? "") ?? new Quaternion();
    const q = parent.clone(), dir = rest.dir.get(bone.name), aim = pose.aim[bone.name];
    if (dir && aim) {
      from.copy(dir).applyQuaternion(parent);
      q.premultiply(swing.setFromUnitVectors(from, to.set(...aim).normalize()));
    }
    const twist = pose.twist?.[bone.name];
    if (dir && twist) q.premultiply(roll.setFromAxisAngle(axis.copy(dir).applyQuaternion(q).normalize(), twist));
    const finger = /^finger(\d)-(\d)_([LR])$/.exec(bone.name);
    if (finger) {
      const left = finger[3] === "L", curl = pose.curl[left ? 0 : 1], thumb = finger[1] === "1";
      // Index to pinky is the flexion axis on the left hand. Mirror it on the right.
      const base = rest.at.get(`finger3-1_${finger[3]}`)!, tip = rest.at.get(`finger3-3_${finger[3]}`)!;
      const width = rest.at.get(`finger5-1_${finger[3]}`)!.clone().sub(rest.at.get(`finger2-1_${finger[3]}`)!);
      const along = tip.clone().sub(base).normalize();
      axis.copy(width).addScaledVector(along, -width.dot(along)).normalize().multiplyScalar(left ? 1 : -1).applyQuaternion(parent);
      const relaxed = 0.05 * (Number(finger[1]) - 2);
      q.premultiply(roll.setFromAxisAngle(axis, (thumb ? 0.35 : 1.35) * curl + relaxed * curl));
    }
    world.set(bone.name, q);
    return parent.clone().invert().multiply(q);
  });
}

export const POSES = {
  /** Head first, one arm leading, the other trailing along the hip, a soft kick in the legs. */
  dive: {
    aim: {
      root: [0, 1, 0.02], spine05: [0.02, 1, -0.06], spine03: [0.04, 1, -0.12], spine01: [0.05, 1, -0.04], neck01: [0.02, 1, 0.22], head: [0, 1, -0.12],
      clavicle_L: [1, 0.41, -0.15], upperarm01_L: [0.36, 1, 0.22], lowerarm01_L: [-0.19, 1, 0.3], wrist_L: [-0.1, 1, 0.12],
      clavicle_R: [-1, 0.02, -0.12], upperarm01_R: [-0.5, -0.85, -0.38], lowerarm01_R: [-0.18, -1, 0.16], wrist_R: [-0.07, -1, 0.18],
      upperleg01_L: [0.14, -1, 0.62], lowerleg01_L: [0.08, -1, -0.62], foot_L: [0.08, -1, -0.16], fin1_L: [0.06, -1, -0.5], fin2_L: [0.05, -1, -0.8], fin3_L: [0.04, -0.7, -1],
      upperleg01_R: [-0.14, -1, -0.26], lowerleg01_R: [-0.1, -1, -0.3], foot_R: [-0.08, -1, 0.2], fin1_R: [-0.07, -1, 0.12], fin2_R: [-0.06, -1, -0.04], fin3_R: [-0.05, -1, -0.26],
    },
    twist: { lowerarm01_R: -0.56 },
    curl: [0.16, 0.16],
  },
  /** Free fall seen from above: limbs open, the back arched. */
  drift: {
    aim: {
      root: [0, 1, 0], spine05: [0, 1, -0.1], spine03: [0, 1, -0.2], spine01: [0, 1, -0.26], neck01: [0, 1, -0.3], head: [0.05, 1, -0.42],
      clavicle_L: [1, 0.2, -0.2], upperarm01_L: [1, 0.42, -0.4], lowerarm01_L: [0.62, 1, -0.2], wrist_L: [0.4, 1, 0.1],
      clavicle_R: [-1, 0.14, -0.2], upperarm01_R: [-1, 0.1, -0.44], lowerarm01_R: [-0.84, 0.72, -0.1], wrist_R: [-0.8, 0.6, 0.2],
      upperleg01_L: [0.42, -1, 0.08], lowerleg01_L: [0.3, -1, -0.8], foot_L: [0.3, -1, -0.4], fin1_L: [0.3, -1, -0.62], fin2_L: [0.3, -0.9, -0.9], fin3_L: [0.3, -0.7, -1.1],
      upperleg01_R: [-0.34, -1, -0.12], lowerleg01_R: [-0.4, -1, -0.5], foot_R: [-0.4, -1, -0.1], fin1_R: [-0.4, -1, -0.24], fin2_R: [-0.42, -1, -0.44], fin3_R: [-0.44, -0.9, -0.7],
    },
    curl: [0.3, 0.3],
  },
  /** Both hands reaching out. */
  reach: {
    aim: {
      root: [0, 1, 0.1], spine05: [0, 1, 0], spine03: [0.02, 1, -0.1], spine01: [0.05, 1, -0.06], neck01: [0, 1, 0.3], head: [0, 1, 0.02],
      clavicle_L: [1, 0.38, -0.08], upperarm01_L: [0.48, 0.9, 0.55], lowerarm01_L: [0.11, 0.91, 0.61], wrist_L: [-0.05, 0.9, 0.14],
      clavicle_R: [-1, 0.2, 0.1], upperarm01_R: [-0.4, 0.35, 0.8], lowerarm01_R: [0.32, 0.75, 0.75], wrist_R: [0.24, 0.9, 0.35],
      upperleg01_L: [0.12, -1, 0.1], lowerleg01_L: [0.08, -1, -0.55], foot_L: [0.06, -1, -0.15], fin1_L: [0.06, -1, -0.4], fin2_L: [0.05, -1, -0.62], fin3_L: [0.04, -0.9, -0.9],
      upperleg01_R: [-0.1, -1, 0.5], lowerleg01_R: [-0.08, -1, -0.35], foot_R: [-0.06, -1, 0.1], fin1_R: [-0.06, -1, -0.12], fin2_R: [-0.05, -1, -0.32], fin3_R: [-0.04, -1, -0.55],
    },
    curl: [0.12, 0.14],
  },
  /** Upright at the surface, elbows back. */
  surface: {
    aim: {
      spine01: [0, 1, -0.08], neck01: [0, 1, 0.18], head: [-0.05, 1, -0.12],
      clavicle_L: [1, 0.17, 0], upperarm01_L: [0.25, -1, -0.25], lowerarm01_L: [0.22, -1, 0.11],
      clavicle_R: [-1, 0.08, 0], upperarm01_R: [-0.29, -1, -0.27], lowerarm01_R: [-0.21, -1, 0.1],
    },
    curl: [0.35, 0.35],
  },
} satisfies Record<string, Pose>;
export type PoseName = keyof typeof POSES;
