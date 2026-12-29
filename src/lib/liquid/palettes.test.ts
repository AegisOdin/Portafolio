import assert from "node:assert/strict";
import { test } from "node:test";
import { PALETTES, type Palette } from "./palettes.ts";

for (const [name, palette] of Object.entries<Palette>(PALETTES)) {
  const { kit, ...colors } = palette;
  test(`${name}: the diver wears the colors of its section`, () => {
    for (const part of ["shell", "field", "trim", "visor", "gear"] as const) assert(Object.values(colors).includes(kit[part]), `${part}: ${kit[part]}`);
  });
  test(`${name}: the face and the print stand out`, () => {
    assert(kit.visor !== colors.base && kit.visor !== kit.shell, "visor");
    assert.equal(new Set([kit.shell, kit.field, kit.trim]).size, 3, "print");
  });
}
