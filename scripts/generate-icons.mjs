import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// Minimal PNG encoder (RGBA 8-bit)
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, combined, crcBuf]);
}

function encodePng(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}

function smoothstep(edge0, edge1, x) {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function distSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const c1 = vx * wx + vy * wy;
  const c2 = vx * vx + vy * vy;
  const t = c2 > 0 ? clamp01(c1 / c2) : 0;
  const dx = px - (ax + t * vx);
  const dy = py - (ay + t * vy);
  return Math.hypot(dx, dy);
}

function renderIcon(size) {
  const buf = Buffer.alloc(size * size * 4);
  const bars = [
    { x: 0.24, h: 0.16, bright: false },
    { x: 0.34, h: 0.28, bright: true },
    { x: 0.44, h: 0.21, bright: false },
    { x: 0.54, h: 0.34, bright: true },
    { x: 0.64, h: 0.25, bright: true },
    { x: 0.74, h: 0.14, bright: false },
  ];

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size;
      const v = (y + 0.5) / size;

      // Deep midnight navy radial gradient background
      const distCenter = Math.hypot(u - 0.5, v - 0.45);
      const grad = clamp01(1 - distCenter * 1.15);
      let r = 8 + grad * 16;
      let g = 21 + grad * 32;
      let b = 44 + grad * 52;

      // Subtle inner ring accent
      const ringDist = Math.abs(Math.hypot(u - 0.5, v - 0.5) - 0.39);
      const ringAlpha = 1 - smoothstep(0.006, 0.015, ringDist);
      r += ringAlpha * 28;
      g += ringAlpha * 90;
      b += ringAlpha * 145;

      // Stylized dual-layer audio waveform bars
      for (const bar of bars) {
        const d = distSegment(u, v, bar.x, 0.5 - bar.h, bar.x, 0.5 + bar.h);
        const radius = 0.032;
        const a = 1 - smoothstep(radius - 0.006, radius + 0.006, d);
        if (a > 0) {
          const cr = bar.bright ? 56 : 36;
          const cg = bar.bright ? 195 : 122;
          const cb = bar.bright ? 248 : 190;
          r = r * (1 - a) + cr * a;
          g = g * (1 - a) + cg * a;
          b = b * (1 - a) + cb * a;
        }
      }

      // Crisp emerald A-marker dot on left-bottom & amber B-marker dot on right-top
      const dA = Math.hypot(u - 0.34, v - 0.81);
      const aA = 1 - smoothstep(0.025, 0.035, dA);
      if (aA > 0) {
        r = r * (1 - aA) + 52 * aA;
        g = g * (1 - aA) + 211 * aA;
        b = b * (1 - aA) + 153 * aA;
      }

      const dB = Math.hypot(u - 0.64, v - 0.19);
      const aB = 1 - smoothstep(0.025, 0.035, dB);
      if (aB > 0) {
        r = r * (1 - aB) + 251 * aB;
        g = g * (1 - aB) + 191 * aB;
        b = b * (1 - aB) + 36 * aB;
      }

      const idx = (y * size + x) * 4;
      buf[idx] = Math.round(Math.min(255, r));
      buf[idx + 1] = Math.round(Math.min(255, g));
      buf[idx + 2] = Math.round(Math.min(255, b));
      buf[idx + 3] = 255;
    }
  }

  return encodePng(size, size, buf);
}

const outDir = path.resolve('public/icons');
fs.mkdirSync(outDir, { recursive: true });

for (const [name, size] of [
  ['icon-192.png', 192],
  ['icon-512.png', 512],
  ['apple-touch-icon.png', 180],
]) {
  const png = renderIcon(size);
  const fullPath = path.join(outDir, name);
  fs.writeFileSync(fullPath, png);
  console.log('Created', fullPath, png.length, 'bytes');
}
