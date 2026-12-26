/** Colors of the liquid on each kind of background. Every value is a page token (see globals.css). */
export type Token = "lime" | "ink" | "paper" | "cobalt" | "signal";
export type Tokens = Record<Token, string>;

export interface Palette {
  /** Page color behind the liquid; the CSS paints it, the liquid only needs to know it. */
  base: Token;
  /** Body of the liquid, its glowing edge and the contour lines around it. */
  ink: Token; rim: Token; line: Token;
  /** The diver: dark side, lit side and highlights. */
  shade: Token; light: Token; spark: Token;
}

/** True when the liquid is darker than the page, which decides how the diver is outlined. */
export const isDark = (token: Token) => token === "ink" || token === "cobalt";

export const PALETTES = {
  acid: { base: "lime", ink: "ink", rim: "cobalt", line: "ink", shade: "ink", light: "lime", spark: "paper" },
  abyss: { base: "ink", ink: "lime", rim: "cobalt", line: "lime", shade: "ink", light: "lime", spark: "paper" },
  milk: { base: "paper", ink: "ink", rim: "cobalt", line: "ink", shade: "ink", light: "paper", spark: "lime" },
  marine: { base: "paper", ink: "cobalt", rim: "lime", line: "cobalt", shade: "cobalt", light: "paper", spark: "lime" },
  night: { base: "ink", ink: "cobalt", rim: "lime", line: "paper", shade: "ink", light: "cobalt", spark: "paper" },
  ember: { base: "ink", ink: "signal", rim: "lime", line: "signal", shade: "ink", light: "signal", spark: "paper" },
  ocean: { base: "cobalt", ink: "lime", rim: "paper", line: "paper", shade: "ink", light: "lime", spark: "paper" },
  foam: { base: "cobalt", ink: "paper", rim: "lime", line: "paper", shade: "ink", light: "paper", spark: "lime" },
  coral: { base: "signal", ink: "ink", rim: "paper", line: "ink", shade: "ink", light: "signal", spark: "paper" },
  reef: { base: "lime", ink: "cobalt", rim: "paper", line: "cobalt", shade: "ink", light: "lime", spark: "paper" },
} satisfies Record<string, Palette>;
export type PaletteName = keyof typeof PALETTES;
