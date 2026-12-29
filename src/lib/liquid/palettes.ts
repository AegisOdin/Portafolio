/** Colors of the liquid on each kind of background. Every value is a page token (see globals.css). */
export type Token = "lime" | "ink" | "paper" | "cobalt" | "signal";
export type Tokens = Record<Token, string>;

/** Graphics printed on the helmet, in the order the shader knows them (livery() in diver.ts). */
export const PRINTS = ["split", "rings", "petals", "pixels", "bands"] as const;

/** What the diver wears on a background. Uses only the colors of its palette, so the figure belongs to the section. */
export interface Kit {
  print: (typeof PRINTS)[number];
  /** Helmet: paint, the print over it and its thin lines, also used on the suit. */
  shell: Token; field: Token; trim: Token;
  /** The strongest color of the figure. Never the page color, or the face would look like a hole. */
  visor: Token;
  /** Harness, cuffs, tanks and fins. */
  gear: Token;
}

export interface Palette {
  /** Page color behind the liquid; the CSS paints it, the liquid only needs to know it. */
  base: Token;
  /** Body of the liquid, its glowing edge and the contour lines around it. */
  ink: Token; rim: Token; line: Token;
  /** The diver: dark side, lit side and highlights. */
  shade: Token; light: Token; spark: Token;
  kit: Kit;
}

/** True when the liquid is darker than the page, which decides how the diver is outlined. */
export const isDark = (token: Token) => token === "ink" || token === "cobalt";

export const PALETTES = {
  acid: { base: "lime", ink: "ink", rim: "cobalt", line: "ink", shade: "ink", light: "lime", spark: "paper", kit: { print: "split", shell: "ink", field: "paper", trim: "lime", visor: "cobalt", gear: "paper" } },
  abyss: { base: "ink", ink: "lime", rim: "cobalt", line: "lime", shade: "ink", light: "lime", spark: "paper", kit: { print: "pixels", shell: "lime", field: "ink", trim: "paper", visor: "cobalt", gear: "paper" } },
  milk: { base: "paper", ink: "ink", rim: "cobalt", line: "ink", shade: "ink", light: "paper", spark: "lime", kit: { print: "split", shell: "ink", field: "lime", trim: "paper", visor: "cobalt", gear: "lime" } },
  marine: { base: "paper", ink: "cobalt", rim: "lime", line: "cobalt", shade: "cobalt", light: "paper", spark: "lime", kit: { print: "bands", shell: "cobalt", field: "paper", trim: "lime", visor: "lime", gear: "paper" } },
  night: { base: "ink", ink: "cobalt", rim: "lime", line: "paper", shade: "ink", light: "cobalt", spark: "paper", kit: { print: "rings", shell: "paper", field: "cobalt", trim: "lime", visor: "lime", gear: "paper" } },
  ember: { base: "ink", ink: "signal", rim: "lime", line: "signal", shade: "ink", light: "signal", spark: "paper", kit: { print: "pixels", shell: "signal", field: "ink", trim: "paper", visor: "lime", gear: "paper" } },
  ocean: { base: "cobalt", ink: "lime", rim: "paper", line: "paper", shade: "ink", light: "lime", spark: "paper", kit: { print: "bands", shell: "lime", field: "ink", trim: "paper", visor: "paper", gear: "paper" } },
  foam: { base: "cobalt", ink: "paper", rim: "lime", line: "paper", shade: "ink", light: "paper", spark: "lime", kit: { print: "rings", shell: "paper", field: "ink", trim: "lime", visor: "lime", gear: "paper" } },
  coral: { base: "signal", ink: "ink", rim: "paper", line: "ink", shade: "ink", light: "signal", spark: "paper", kit: { print: "petals", shell: "ink", field: "paper", trim: "signal", visor: "paper", gear: "paper" } },
  reef: { base: "lime", ink: "cobalt", rim: "paper", line: "cobalt", shade: "ink", light: "lime", spark: "paper", kit: { print: "petals", shell: "ink", field: "cobalt", trim: "lime", visor: "paper", gear: "paper" } },
} satisfies Record<string, Palette>;
export type PaletteName = keyof typeof PALETTES;
