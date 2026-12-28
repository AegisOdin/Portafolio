import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SkinnedMesh, Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { readRest, solvePose } from "./poses.ts";

test("both hands curl inward from the diver's mirrored rest pose", async () => {
  const file = readFileSync(new URL("../../assets/diver.glb", import.meta.url));
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(file).buffer, "");
  scene.updateMatrixWorld(true);
  const mesh = scene.getObjectByName("diver");
  assert(mesh instanceof SkinnedMesh);
  const { bones } = mesh.skeleton, rest = readRest(bones);
  const turns = solvePose(bones, rest, { aim: {}, curl: [0.2, 0.2] });
  bones.forEach((bone, i) => bone.quaternion.copy(turns[i]));
  for (const hand of ["L", "R"]) {
    const name = `finger3-3_${hand}`;
    const bent = scene.getObjectByName(name)!.getWorldPosition(new Vector3());
    assert(Math.abs(bent.x) < Math.abs(rest.at.get(name)!.x), name);
  }
});
