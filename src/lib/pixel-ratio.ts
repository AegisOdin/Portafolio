/** Sharp on normal screens, bounded on 4K: past this many pixels the GPU cost grows and the eye gains little. */
const PIXEL_BUDGET = 6_000_000;

export function pixelRatio(width: number, height: number, coarse: boolean) {
  const budget = Math.sqrt(PIXEL_BUDGET / Math.max(1, width * height));
  return Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2, Math.max(0.85, budget));
}
