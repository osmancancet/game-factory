/**
 * Generates the app icon, adaptive icon and splash as real PNGs.
 *
 *   node scripts/make-assets.mjs
 *
 * Kept as code rather than committed binaries so the brand colours stay in one
 * place: change `theme.ts`, mirror the hexes here, regenerate.
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets');

/* ------------------------------------------------------------------- png */

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** `pixels` is RGBA, length = w*h*4. */
function encodePng(width, height, pixels) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type: RGBA
  // 10..12 = compression / filter / interlace, all 0

  // Each scanline is prefixed with filter byte 0 (None).
  const raw = Buffer.alloc(height * (width * 4 + 1));
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width * 4 + 1);
    raw[rowStart] = 0;
    pixels.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ------------------------------------------------------------- drawing */

const hex = (h) => [
  parseInt(h.slice(1, 3), 16),
  parseInt(h.slice(3, 5), 16),
  parseInt(h.slice(5, 7), 16),
];

const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = (t) => Math.min(1, Math.max(0, t));

/** Signed distance to a diamond (rotated square) of radius r, centred at origin. */
const diamondSdf = (x, y, r) => Math.abs(x) + Math.abs(y) - r;

/**
 * Paints a prism: a diamond with a vertical colour split and a soft glow,
 * over the app's near-black background.
 */
function render(size, { background, glyphScale, transparent }) {
  const px = Buffer.alloc(size * size * 4);
  const bg = hex(background);

  const top = hex('#4cc9f0');
  const mid = hex('#b98cff');
  const low = hex('#ff4d6d');
  const glow = hex('#7bdfff');

  const r = size * glyphScale;
  const centre = size / 2;
  const edge = size * 0.006; // antialias width

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = x - centre;
      const dy = y - centre;
      const d = diamondSdf(dx, dy, r);

      // Vertical gradient across the gem.
      const t = clamp01((dy + r) / (2 * r));
      const gem =
        t < 0.5
          ? [0, 1, 2].map((i) => lerp(top[i], mid[i], t * 2))
          : [0, 1, 2].map((i) => lerp(mid[i], low[i], (t - 0.5) * 2));

      // A facet highlight down the left face.
      const facet = clamp01(1 - Math.abs(dx + dy) / (r * 0.9)) * 0.28;
      const lit = gem.map((c) => Math.min(255, c + 255 * facet * 0.45));

      const inside = clamp01(0.5 - d / edge);
      const halo = Math.exp(-Math.max(0, d) / (size * 0.06)) * 0.5;

      const i = (y * size + x) * 4;
      if (transparent) {
        const alpha = clamp01(inside + halo * 0.35);
        px[i] = lit[0] * inside + glow[0] * (1 - inside);
        px[i + 1] = lit[1] * inside + glow[1] * (1 - inside);
        px[i + 2] = lit[2] * inside + glow[2] * (1 - inside);
        px[i + 3] = Math.round(alpha * 255);
      } else {
        const base = [0, 1, 2].map((k) => lerp(bg[k], glow[k], halo * 0.35));
        px[i] = Math.round(lerp(base[0], lit[0], inside));
        px[i + 1] = Math.round(lerp(base[1], lit[1], inside));
        px[i + 2] = Math.round(lerp(base[2], lit[2], inside));
        px[i + 3] = 255;
      }
    }
  }
  return px;
}

mkdirSync(OUT, { recursive: true });

const jobs = [
  ['icon.png', 1024, { background: '#0a0a12', glyphScale: 0.34, transparent: false }],
  // Adaptive icons get cropped to a circle: keep the art inside the safe zone.
  ['adaptive-icon.png', 1024, { background: '#0a0a12', glyphScale: 0.24, transparent: true }],
  ['splash.png', 1024, { background: '#0a0a12', glyphScale: 0.18, transparent: false }],
];

for (const [name, size, opts] of jobs) {
  const png = encodePng(size, size, render(size, opts));
  writeFileSync(join(OUT, name), png);
  console.log(`${name.padEnd(20)} ${size}x${size}  ${(png.length / 1024).toFixed(1)} KB`);
}
