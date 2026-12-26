// Icon set from the "NO" mark of the header: node scripts/gen-favicons.mjs
// public/og.png is separate: a still of the hero, 1200x630.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const out = (name) => fileURLToPath(new URL(`../public/${name}`, import.meta.url));
/** `fill`: share of the width the mark takes. Small icons need it larger; maskable ones, smaller. */
const render = (size, fill) => {
  const k = (100 * fill) / 52;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${size}" height="${size}"><rect width="100" height="100" fill="#c8ff1f"/><g fill="#0b0c0a" transform="translate(${50 - 26 * k} ${50 - 14 * k}) scale(${k})"><path d="M0 28V0h8l10 15V0h6v28h-8L6 13v15z"/><circle cx="39" cy="14" r="13"/></g></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
};

const files = { "favicon-16.png": [16, 0.9], "favicon-32.png": [32, 0.88], "favicon-48.png": [48, 0.86], "favicon-96.png": [96, 0.82], "apple-touch-icon.png": [180, 0.68], "android-chrome-192.png": [192, 0.72], "android-chrome-512.png": [512, 0.72] };
const png = {};
for (const [name, [size, fill]] of Object.entries(files)) writeFileSync(out(name), (png[size] = await render(size, fill)));

// favicon.ico with PNG entries
const sizes = [16, 32, 48], head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((size, i) => {
  const at = 6 + 16 * i;
  head.set([size, size, 0, 0], at);
  head.writeUInt16LE(1, at + 4);
  head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(png[size].length, at + 8);
  head.writeUInt32LE(offset, at + 12);
  offset += png[size].length;
});
writeFileSync(out("favicon.ico"), Buffer.concat([head, ...sizes.map((size) => png[size])]));
