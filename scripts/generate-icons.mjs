import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const combined = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(combined), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function renderIconPng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const cx = size / 2;
  const cy = size / 2;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      const nx = (x - cx) / (size / 2);
      const ny = (y - cy) / (size / 2);

      // Écu divisé Bleu Royal & Pourpre Royal
      let r = nx < 0 ? 29 : 185;
      let g = nx < 0 ? 78 : 28;
      let b = nx < 0 ? 216 : 28;

      // Cadre chêne + bordure or martelé
      const box = Math.max(Math.abs(nx), Math.abs(ny));
      if (box > 0.88) {
        r = 26;
        g = 15;
        b = 7;
      } else if (box > 0.78) {
        r = 234;
        g = 179;
        b = 8;
      } else if (box > 0.71) {
        r = 59;
        g = 36;
        b = 20;
      }

      // Couronne / blason or central
      const diamond = Math.abs(nx) * 0.9 + Math.abs(ny) * 0.9;
      if (diamond < 0.45) {
        r = 26;
        g = 15;
        b = 7;
        if (diamond < 0.38) {
          r = 250;
          g = 204;
          b = 21;
        }
        if (diamond < 0.22) {
          r = 239;
          g = 226;
          b = 196;
        }
        if (diamond < 0.1) {
          r = 180;
          g = 83;
          b = 9;
        }
      }

      raw[idx] = r;
      raw[idx + 1] = g;
      raw[idx + 2] = b;
      raw[idx + 3] = 255;
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

const outDir = path.resolve('packages/client/public/icons');
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'icon-192.png'), renderIconPng(192));
fs.writeFileSync(path.join(outDir, 'icon-512.png'), renderIconPng(512));
fs.writeFileSync(path.join(outDir, 'apple-touch-icon.png'), renderIconPng(180));
console.log('Generated Royal Medieval PWA icons in', outDir);
