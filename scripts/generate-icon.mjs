import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const BUILD_DIR = path.resolve(process.cwd(), 'build');

const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

/** @param {Buffer} buf */
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = (CRC_TABLE[(c ^ (buf[i] ?? 0)) & 0xff] ?? 0) ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

/** @param {string} type @param {Buffer} data */
function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/** @param {number} size @param {Buffer} rgba */
function encodePngRgba(size, rgba) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * stride] = 0;
    rgba.copy(raw, y * stride + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/** @param {number} size @param {Buffer} rgba */
function encodeBmpDib(size, rgba) {
  const xorBytes = size * size * 4;
  const andRowStride = Math.ceil(size / 32) * 4;
  const andBytes = andRowStride * size;
  const header = Buffer.alloc(40);
  header.writeUInt32LE(40, 0);
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8);
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  header.writeUInt32LE(0, 16);
  header.writeUInt32LE(xorBytes + andBytes, 20);

  const xor = Buffer.alloc(xorBytes);
  const andMask = Buffer.alloc(andBytes);
  for (let y = 0; y < size; y += 1) {
    const dstY = size - 1 - y;
    for (let x = 0; x < size; x += 1) {
      const sOff = (y * size + x) * 4;
      const dOff = (dstY * size + x) * 4;
      const a = rgba[sOff + 3] ?? 0;
      xor[dOff] = rgba[sOff + 2] ?? 0;
      xor[dOff + 1] = rgba[sOff + 1] ?? 0;
      xor[dOff + 2] = rgba[sOff] ?? 0;
      xor[dOff + 3] = a;
      if (a < 128) {
        const byteIdx = dstY * andRowStride + (x >> 3);
        andMask[byteIdx] = (andMask[byteIdx] ?? 0) | (0x80 >> (x & 7));
      }
    }
  }
  return Buffer.concat([header, xor, andMask]);
}

/** @param {number} v */
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** @param {number} e0 @param {number} e1 @param {number} x */
const smoothstep = (e0, e1, x) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/** @param {number} px @param {number} py @param {number} cx @param {number} cy @param {number} hw @param {number} hh @param {number} r */
function sdRoundedBox(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - hw + r;
  const dy = Math.abs(py - cy) - hh + r;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

/** @param {number} px @param {number} py @param {number} cx @param {number} cy @param {number} rMid @param {number} halfThick @param {number} cutMinX */
function sdRingArc(px, py, cx, cy, rMid, halfThick, cutMinX) {
  const distCircle = Math.abs(Math.hypot(px - cx, py - cy) - rMid) - halfThick;
  if (px <= cutMinX) return distCircle;
  const angleLimit = Math.abs(py - cy) - (px - cx) * 0.72;
  return Math.max(distCircle, -angleLimit);
}

/** @param {[number, number, number, number]} dst @param {number} r @param {number} g @param {number} b @param {number} a */
function blendOver(dst, r, g, b, a) {
  const srcA = clamp01(a);
  if (srcA <= 0) return;
  const inv = 1 - srcA;
  dst[0] = dst[0] * inv + r * srcA;
  dst[1] = dst[1] * inv + g * srcA;
  dst[2] = dst[2] * inv + b * srcA;
  dst[3] = dst[3] + (1 - dst[3]) * srcA;
}

/** @param {number} size */
function renderBadgeRgba(size) {
  const out = Buffer.alloc(size * size * 4);
  const aa = 1.25 / size;
  for (let py = 0; py < size; py += 1) {
    const y = (py + 0.5) / size;
    for (let px = 0; px < size; px += 1) {
      const x = (px + 0.5) / size;
      /** @type {[number, number, number, number]} */
      const rgba = [0, 0, 0, 0];

      const bgDist = sdRoundedBox(x, y, 0.5, 0.5, 0.44, 0.44, 0.14);
      const bgAlpha = 1 - smoothstep(-aa, aa, bgDist);
      if (bgAlpha > 0) {
        const grad = clamp01((x * 0.45 + y * 0.55 - 0.15) / 0.85);
        blendOver(rgba, 30 - grad * 8, 64 - grad * 22, 175 - grad * 55, bgAlpha);

        const rimDist = Math.abs(sdRoundedBox(x, y, 0.5, 0.5, 0.39, 0.39, 0.11)) - 0.014;
        const rimAlpha = (1 - smoothstep(-aa, aa, rimDist)) * bgAlpha * 0.35;
        blendOver(rgba, 191, 219, 254, rimAlpha);
      }

      const cLeft = sdRingArc(x, y, 0.35, 0.48, 0.135, 0.044, 0.37);
      const cRight = sdRingArc(x, y, 0.67, 0.48, 0.135, 0.044, 0.69);
      const ccAlpha = Math.max(1 - smoothstep(-aa, aa, cLeft), 1 - smoothstep(-aa, aa, cRight));
      blendOver(rgba, 255, 255, 255, ccAlpha);

      const barDist = sdRoundedBox(x, y, 0.5, 0.785, 0.24, 0.026, 0.013);
      blendOver(rgba, 245, 158, 11, 1 - smoothstep(-aa, aa, barDist));

      const dotDist = Math.hypot(x - 0.76, y - 0.26) - 0.052;
      blendOver(rgba, 251, 191, 36, 1 - smoothstep(-aa, aa, dotDist));

      const off = (py * size + px) * 4;
      const aNorm = clamp01(rgba[3]);
      out[off] = aNorm > 0 ? Math.round(clamp01(rgba[0] / (255 * aNorm)) * 255) : 0;
      out[off + 1] = aNorm > 0 ? Math.round(clamp01(rgba[1] / (255 * aNorm)) * 255) : 0;
      out[off + 2] = aNorm > 0 ? Math.round(clamp01(rgba[2] / (255 * aNorm)) * 255) : 0;
      out[off + 3] = Math.round(aNorm * 255);
    }
  }
  return out;
}

/** @param {Array<{ size: number; payload: Buffer }>} frames */
function buildIcoFile(frames) {
  const count = frames.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(count, 4);

  const dir = Buffer.alloc(16 * count);
  let offset = 6 + 16 * count;
  for (let i = 0; i < count; i += 1) {
    const frame = frames[i];
    if (!frame) continue;
    const e = i * 16;
    dir[e] = frame.size >= 256 ? 0 : frame.size;
    dir[e + 1] = frame.size >= 256 ? 0 : frame.size;
    dir[e + 2] = 0;
    dir[e + 3] = 0;
    dir.writeUInt16LE(1, e + 4);
    dir.writeUInt16LE(32, e + 6);
    dir.writeUInt32LE(frame.payload.length, e + 8);
    dir.writeUInt32LE(offset, e + 12);
    offset += frame.payload.length;
  }
  return Buffer.concat([header, dir, ...frames.map((f) => f.payload)]);
}

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" role="img" aria-label="ContabCore Studio">
  <defs>
    <linearGradient id="ccBg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#1E40AF"/>
      <stop offset="100%" stop-color="#172554"/>
    </linearGradient>
  </defs>
  <rect x="16" y="16" width="224" height="224" rx="36" fill="url(#ccBg)"/>
  <rect x="28" y="28" width="200" height="200" rx="28" fill="none" stroke="#BFDBFE" stroke-opacity="0.35" stroke-width="6"/>
  <path d="M114 96a35 35 0 1 0 0 54" fill="none" stroke="#FFFFFF" stroke-width="22" stroke-linecap="round"/>
  <path d="M196 96a35 35 0 1 0 0 54" fill="none" stroke="#FFFFFF" stroke-width="22" stroke-linecap="round"/>
  <rect x="66" y="194" width="124" height="14" rx="7" fill="#F59E0B"/>
  <circle cx="195" cy="67" r="13" fill="#FBBF24"/>
</svg>\n`;

fs.mkdirSync(BUILD_DIR, { recursive: true });
fs.writeFileSync(path.join(BUILD_DIR, 'icon.svg'), ICON_SVG, 'utf8');

const png256 = encodePngRgba(256, renderBadgeRgba(256));
fs.writeFileSync(path.join(BUILD_DIR, 'icon.png'), png256);

const icoSizes = [16, 32, 48, 64];
const icoFrames = [
  ...icoSizes.map((s) => ({ size: s, payload: encodeBmpDib(s, renderBadgeRgba(s)) })),
  { size: 256, payload: png256 },
];
fs.writeFileSync(path.join(BUILD_DIR, 'icon.ico'), buildIcoFile(icoFrames));
console.log('ICON_ASSETS_GENERATED=OK');
