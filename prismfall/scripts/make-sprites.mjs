/**
 * Generates the particle / glow / texture sprites, as premultiplied white RGBA
 * PNGs meant to be *tinted* at render time.
 *
 *   node scripts/make-sprites.mjs   (or: npm run sprites)
 *
 * Kept as code, like make-assets.mjs and make-sounds.mjs: no licensing story to
 * worry about, exact control of the falloff curves, and the sprites match the
 * game's own theme rather than a generic pack. Everything is white with a shaped
 * alpha channel, so `<Image tintColor="...">` colours it to any accent.
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'sprites');

/* -------------------------------------------------------------------- png */

const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function encodePng(size, px) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6; // RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y += 1) {
    raw[y * (size * 4 + 1)] = 0;
    px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const buf = (size) => Buffer.alloc(size * size * 4);

/** Writes a white pixel with the given alpha (0..1). */
function put(px, size, x, y, a) {
  if (x < 0 || y < 0 || x >= size || y >= size) return;
  const i = (y * size + x) * 4;
  const alpha = Math.round(clamp01(a) * 255);
  px[i] = 255;
  px[i + 1] = 255;
  px[i + 2] = 255;
  px[i + 3] = alpha;
}

/* ---------------------------------------------------------------- shapes */

/** Soft radial glow: bright core, smooth exponential falloff. */
function glow(size, { power = 2.4, core = 0.16 } = {}) {
  const px = buf(size);
  const c = size / 2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const d = Math.hypot(x - c + 0.5, y - c + 0.5) / c;
      const a = d < core ? 1 : Math.pow(clamp01(1 - (d - core) / (1 - core)), power);
      put(px, size, x, y, a);
    }
  }
  return px;
}

/** A four-point sparkle (star flare): two crossed spikes plus a hot centre. */
function spark(size) {
  const px = buf(size);
  const c = size / 2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = Math.abs(x - c + 0.5);
      const dy = Math.abs(y - c + 0.5);
      const r = Math.hypot(dx, dy) / c;
      // Spikes: alpha high where one axis is near zero, falling along the other.
      const hor = Math.max(0, 1 - dy / (size * 0.06)) * Math.pow(clamp01(1 - dx / c), 1.6);
      const ver = Math.max(0, 1 - dx / (size * 0.06)) * Math.pow(clamp01(1 - dy / c), 1.6);
      const centre = Math.pow(clamp01(1 - r), 3) * 0.9;
      put(px, size, x, y, Math.max(hor, ver, centre));
    }
  }
  return px;
}

/** A thin ring / shockwave: bright at a radius, fading either side. */
function ring(size, { radius = 0.72, width = 0.1 } = {}) {
  const px = buf(size);
  const c = size / 2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const d = Math.hypot(x - c + 0.5, y - c + 0.5) / c;
      const a = Math.pow(clamp01(1 - Math.abs(d - radius) / width), 2);
      put(px, size, x, y, a);
    }
  }
  return px;
}

/**
 * A soft bokeh disc: faint filled interior with a brighter rim — the out-of-focus
 * light circles that give a background depth. Meant to be drawn large and faint.
 */
function bokeh(size) {
  const px = buf(size);
  const c = size / 2;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const d = Math.hypot(x - c + 0.5, y - c + 0.5) / c;
      if (d > 1) {
        put(px, size, x, y, 0);
        continue;
      }
      const fill = 0.14 * (1 - d * 0.4);
      const rim = Math.pow(clamp01(1 - Math.abs(d - 0.9) / 0.12), 2) * 0.5;
      put(px, size, x, y, Math.max(fill, rim));
    }
  }
  return px;
}

/** A rounded-square inner-shadow tile: dark frame fading to a clear centre. */
function socket(size) {
  const px = buf(size);
  const r = size * 0.22;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      // Distance to the nearest edge, rounded corners.
      const ex = Math.min(x, size - 1 - x);
      const ey = Math.min(y, size - 1 - y);
      const edge = Math.min(ex, ey);
      const a = Math.pow(clamp01(1 - edge / r), 2.2) * 0.55;
      put(px, size, x, y, a);
    }
  }
  return px;
}

/* -------------------------------------------------------------------- run */

mkdirSync(OUT, { recursive: true });

const jobs = [
  ['glow.png', 128, () => glow(128)],
  ['glow-soft.png', 128, () => glow(128, { power: 1.7, core: 0.05 })],
  ['spark.png', 96, () => spark(96)],
  ['ring.png', 128, () => ring(128)],
  ['bokeh.png', 160, () => bokeh(160)],
  ['socket.png', 96, () => socket(96)],
];

let total = 0;
for (const [name, size, make] of jobs) {
  const png = encodePng(size, make());
  writeFileSync(join(OUT, name), png);
  total += png.length;
  console.log(`${name.padEnd(16)} ${size}x${size}  ${(png.length / 1024).toFixed(1)} KB`);
}
console.log(`\n${jobs.length} sprites, ${(total / 1024).toFixed(1)} KB total`);
