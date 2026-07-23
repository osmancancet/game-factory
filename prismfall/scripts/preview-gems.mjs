/**
 * Renders a preview PNG of the six gems + the rainbow, so the jewel art can be
 * eyeballed without launching the app. Rasterises the SAME facet logic Gem.tsx
 * draws in SVG — vertices, per-facet lit/shaded tone, rim, specular — pixel by
 * pixel through the project's hand-rolled PNG encoder.
 *
 *   node scripts/preview-gems.mjs   →  /tmp/gem-preview.png
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

/* ---- PNG (same encoder as make-assets.mjs) ---- */
const CRC = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (b) => {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const ch = (t, d) => {
  const l = Buffer.alloc(4);
  l.writeUInt32BE(d.length);
  const body = Buffer.concat([Buffer.from(t), d]);
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc32(body));
  return Buffer.concat([l, body, c]);
};
function png(w, h, px) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc(h * (w * 4 + 1));
  for (let y = 0; y < h; y += 1) px.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    ch('IHDR', ihdr),
    ch('IDAT', deflateSync(raw, { level: 9 })),
    ch('IEND', Buffer.alloc(0)),
  ]);
}

/* ---- gem geometry + colours (mirrors theme.ts / Gem.tsx) ---- */
const GEMS = [
  { base: '#ff3b5c', light: '#ffb3c2', dark: '#8f0a25', fl: '#ff7d94', fd: '#c31338', rim: '#ffd0da', shape: 'diamond' },
  { base: '#ffb020', light: '#ffe6a0', dark: '#9a5f00', fl: '#ffd066', fd: '#cc7f00', rim: '#ffeec2', shape: 'circle' },
  { base: '#20d9a8', light: '#96ffe2', dark: '#067a5c', fl: '#5cf0c8', fd: '#0fa27c', rim: '#c2fff0', shape: 'triangle' },
  { base: '#39a6ff', light: '#a8dcff', dark: '#0c5399', fl: '#6ec2ff', fd: '#1a78d6', rim: '#cfe9ff', shape: 'square' },
  { base: '#a878ff', light: '#dcc4ff', dark: '#552cb8', fl: '#c09cff', fd: '#7a4ad6', rim: '#e6d8ff', shape: 'star' },
  { base: '#dfe4ff', light: '#ffffff', dark: '#8890c0', fl: '#f2f4ff', fd: '#aab0e0', rim: '#ffffff', shape: 'hexagon' },
];
const PRISM = ['#ff3b5c', '#ffb020', '#20d9a8', '#39a6ff', '#a878ff', '#ff5fa8'];

const rgb = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

function polygon(n, r, rot = -90) {
  return Array.from({ length: n }, (_, i) => {
    const a = ((rot + (i * 360) / n) * Math.PI) / 180;
    return [50 + r * Math.cos(a), 50 + r * Math.sin(a)];
  });
}
function starPts(sp, o, ii) {
  return Array.from({ length: sp * 2 }, (_, i) => {
    const r = i % 2 === 0 ? o : ii;
    const a = ((-90 + (i * 180) / sp) * Math.PI) / 180;
    return [50 + r * Math.cos(a), 50 + r * Math.sin(a)];
  });
}
function points(shape) {
  switch (shape) {
    case 'diamond': return polygon(4, 46);
    case 'triangle': return [[50, 9], [89, 83], [11, 83]];
    case 'square': return polygon(4, 52, -45);
    case 'star': return starPts(5, 47, 20);
    case 'hexagon': return polygon(6, 46);
    default: return null; // circle
  }
}

const inTri = (p, a, b, c) => {
  const s = (u, v, w) => (u[0] - w[0]) * (v[1] - w[1]) - (v[0] - w[0]) * (u[1] - w[1]);
  const d1 = s(p, a, b), d2 = s(p, b, c), d3 = s(p, c, a);
  const neg = d1 < 0 || d2 < 0 || d3 < 0;
  const pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
};

/** Colour at unit-square coord (ux,uy in 0..100) for one gem, or null if outside. */
function sample(gem, ux, uy) {
  const pts = points(gem.shape);
  const light = rgb(gem.light), base = rgb(gem.base), dark = rgb(gem.dark);
  const rim = rgb(gem.rim);
  // radial body factor (light at 38,30)
  const rd = Math.hypot(ux - 38, uy - 30) / 60;
  const body = mix(mix(light, base, Math.min(1, rd)), dark, Math.max(0, (rd - 0.6) / 0.4));

  let col = null;
  if (!pts) {
    if (Math.hypot(ux - 50, uy - 50) <= 44) col = body;
  } else {
    for (let i = 0; i < pts.length; i += 1) {
      const p = pts[i], q = pts[(i + 1) % pts.length];
      if (inTri([ux, uy], [50, 50], p, q)) {
        const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
        const dx = mx - 50, dy = my - 50, len = Math.hypot(dx, dy) || 1;
        const lit = (dx / len) * -0.55 + (dy / len) * -0.83;
        const t = 1 - (lit + 1) / 2;
        const facet = mix(rgb(gem.fl), rgb(gem.fd), t);
        col = mix(facet, body, 0.4); // facet + soft body knit
        break;
      }
    }
  }
  if (!col) return null;
  // specular highlight
  const sp = Math.max(0, 1 - Math.hypot((ux - 40) / 24, (uy - 30) / 15));
  col = mix(col, [255, 255, 255], sp * 0.6);
  const glint = Math.max(0, 1 - Math.hypot((ux - 35) / 6, (uy - 26) / 4));
  col = mix(col, [255, 255, 255], glint * 0.85);
  // rim near edge
  return col.map((v) => Math.round(v)) && { col, rim };
}

/* ---- compose sheet ---- */
const CELL = 150;
const N = GEMS.length + 1;
const W = CELL * N;
const H = CELL;
const px = Buffer.alloc(W * H * 4);
const BG = [14, 12, 26];

for (let gi = 0; gi < N; gi += 1) {
  const isRainbow = gi === GEMS.length;
  for (let y = 0; y < CELL; y += 1) {
    for (let x = 0; x < CELL; x += 1) {
      const ux = (x / CELL) * 100, uy = (y / CELL) * 100;
      let out = BG;
      if (isRainbow) {
        const pts = polygon(6, 46);
        const ang = (Math.atan2(uy - 50, ux - 50) * 180) / Math.PI;
        let hit = null;
        for (let i = 0; i < pts.length; i += 1) {
          if (inTri([ux, uy], [50, 50], pts[i], pts[(i + 1) % pts.length])) { hit = i; break; }
        }
        if (hit !== null) {
          out = rgb(PRISM[hit]);
          const core = Math.max(0, 1 - Math.hypot(ux - 50, uy - 50) / 30);
          out = mix(out, [255, 255, 255], core * 0.9);
        }
        void ang;
      } else {
        const s = sample(GEMS[gi], ux, uy);
        if (s) out = s.col;
      }
      const i = ((gi * CELL + x) + y * W) * 4;
      px[i] = Math.max(0, Math.min(255, Math.round(out[0])));
      px[i + 1] = Math.max(0, Math.min(255, Math.round(out[1])));
      px[i + 2] = Math.max(0, Math.min(255, Math.round(out[2])));
      px[i + 3] = 255;
    }
  }
}

writeFileSync('/tmp/gem-preview.png', png(W, H, px));
console.log(`wrote /tmp/gem-preview.png (${W}x${H})`);
