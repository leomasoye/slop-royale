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

function paethPredictor(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodePng(buffer) {
  const sig = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < 8; i++) {
    if (buffer[i] !== sig[i]) {
      throw new Error('Not a valid PNG file');
    }
  }

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks = [];

  while (offset < buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
      const interlace = data[12];
      if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6) || interlace !== 0) {
        throw new Error(
          `Unsupported PNG format: bitDepth=${bitDepth} colorType=${colorType} interlace=${interlace}`
        );
      }
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }
  }

  const bpp = colorType === 6 ? 4 : 3;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const stride = width * bpp;
  const rgba = Buffer.alloc(width * height * 4);
  const prevRow = Buffer.alloc(stride);
  const curRow = Buffer.alloc(stride);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * (stride + 1);
    const filter = raw[rowOffset];
    for (let i = 0; i < stride; i++) {
      const x = raw[rowOffset + 1 + i];
      const a = i >= bpp ? curRow[i - bpp] : 0;
      const b = prevRow[i];
      const c = i >= bpp ? prevRow[i - bpp] : 0;
      let val = x;
      if (filter === 1) val = (x + a) & 0xff;
      else if (filter === 2) val = (x + b) & 0xff;
      else if (filter === 3) val = (x + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) val = (x + paethPredictor(a, b, c)) & 0xff;
      curRow[i] = val;
    }

    for (let x = 0; x < width; x++) {
      const dst = (y * width + x) * 4;
      const src = x * bpp;
      rgba[dst] = curRow[src];
      rgba[dst + 1] = curRow[src + 1];
      rgba[dst + 2] = curRow[src + 2];
      rgba[dst + 3] = bpp === 4 ? curRow[src + 3] : 255;
    }
    curRow.copy(prevRow);
  }

  return { width, height, rgba };
}

function encodePng(width, height, rgba) {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0;
    rgba.copy(raw, rowStart + 1, y * stride, (y + 1) * stride);
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw, { level: 9 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function sampleCornerKey(width, height, rgba) {
  const patches = [
    [2, 2],
    [width - 8, 2],
    [2, height - 8],
    [width - 8, height - 8],
  ];
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;
  for (const [px, py] of patches) {
    for (let dy = 0; dy < 6; dy++) {
      for (let dx = 0; dx < 6; dx++) {
        const x = Math.max(0, Math.min(width - 1, px + dx));
        const y = Math.max(0, Math.min(height - 1, py + dy));
        const idx = (y * width + x) * 4;
        rSum += rgba[idx];
        gSum += rgba[idx + 1];
        bSum += rgba[idx + 2];
        count++;
      }
    }
  }
  return [rSum / count, gSum / count, bSum / count];
}

function isStrongMagenta(r, g, b) {
  return r > 155 && b > 155 && g < 130 && r - g > 50 && b - g > 50;
}

function isStrongGreen(r, g, b) {
  return g > 155 && r < 130 && b < 130 && g - r > 50 && g - b > 50;
}

function colorDist(r, g, b, key) {
  return Math.hypot(r - key[0], g - key[1], b - key[2]);
}

function cutoutChroma(filePath) {
  const buf = fs.readFileSync(filePath);
  const { width, height, rgba } = decodePng(buf);
  const key = sampleCornerKey(width, height, rgba);
  const keyIsMagenta = isStrongMagenta(key[0], key[1], key[2]);
  const keyIsGreen = isStrongGreen(key[0], key[1], key[2]);

  const total = width * height;
  const bgMask = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const hardTol = keyIsMagenta || keyIsGreen ? 115 : 65;

  const tryEnqueue = (x, y) => {
    if (x < 0 || x >= width || y < 0 || y >= height) return;
    const p = y * width + x;
    if (bgMask[p]) return;
    const idx = p * 4;
    const r = rgba[idx];
    const g = rgba[idx + 1];
    const b = rgba[idx + 2];
    const a = rgba[idx + 3];
    if (
      a < 25 ||
      colorDist(r, g, b, key) <= hardTol ||
      (keyIsMagenta && isStrongMagenta(r, g, b)) ||
      (keyIsGreen && isStrongGreen(r, g, b))
    ) {
      bgMask[p] = 1;
      queue[tail++] = p;
    }
  };

  for (let x = 0; x < width; x++) {
    tryEnqueue(x, 0);
    tryEnqueue(x, height - 1);
  }
  for (let y = 0; y < height; y++) {
    tryEnqueue(0, y);
    tryEnqueue(width - 1, y);
  }

  while (head < tail) {
    const p = queue[head++];
    const x = p % width;
    const y = (p - x) / width;
    tryEnqueue(x + 1, y);
    tryEnqueue(x - 1, y);
    tryEnqueue(x, y + 1);
    tryEnqueue(x, y - 1);
  }

  // Also remove enclosed pure-magenta or pure-green pockets (between legs, wings, shields, tail)
  if (keyIsMagenta || keyIsGreen) {
    for (let p = 0; p < total; p++) {
      if (bgMask[p]) continue;
      const idx = p * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const isKeyColor = keyIsMagenta ? isStrongMagenta(r, g, b) : isStrongGreen(r, g, b);
      if (isKeyColor && colorDist(r, g, b, key) < 125) {
        bgMask[p] = 1;
      }
    }
  }

  // Apply transparency and 1px edge feathering + chroma despill
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = y * width + x;
      const idx = p * 4;
      if (bgMask[p]) {
        rgba[idx + 3] = 0;
        continue;
      }

      // Check if adjacent to background
      let adjBg = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx >= 0 && nx < width && ny >= 0 && ny < height) {
            if (bgMask[ny * width + nx]) adjBg++;
          }
        }
      }

      if (adjBg > 0) {
        const r = rgba[idx];
        const g = rgba[idx + 1];
        const b = rgba[idx + 2];
        const dist = colorDist(r, g, b, key);
        if (keyIsMagenta) {
          // Despill magenta fringing on border pixels
          const maxAllowed = Math.max(g + 14, Math.min(r, b) * 0.72);
          if (r > g + 20 && b > g + 20) {
            const avgRB = (r + b) * 0.5;
            const spill = Math.max(0, avgRB - g);
            rgba[idx] = Math.max(0, Math.round(r - spill * 0.75));
            rgba[idx + 2] = Math.max(0, Math.round(b - spill * 0.75));
            rgba[idx + 1] = Math.min(255, Math.round(Math.max(g, maxAllowed * 0.45)));
          }
        } else if (keyIsGreen) {
          // Despill green fringing on border pixels
          const maxRB = Math.max(r, b);
          if (g > maxRB + 18) {
            const spill = g - maxRB;
            rgba[idx + 1] = Math.max(0, Math.round(g - spill * 0.85));
          }
        }
        if (dist < hardTol + 48) {
          const factor = Math.max(0.18, Math.min(1, (dist - hardTol + 10) / 55));
          rgba[idx + 3] = Math.round(rgba[idx + 3] * factor);
        }
      }
    }
  }

  // Trim transparent margins with 4px padding
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    throw new Error(`Image became completely transparent: ${filePath}`);
  }

  const pad = 4;
  minX = Math.max(0, minX - pad);
  minY = Math.max(0, minY - pad);
  maxX = Math.min(width - 1, maxX + pad);
  maxY = Math.min(height - 1, maxY + pad);

  const outW = maxX - minX + 1;
  const outH = maxY - minY + 1;
  const outRgba = Buffer.alloc(outW * outH * 4);
  for (let y = 0; y < outH; y++) {
    const srcStart = ((minY + y) * width + minX) * 4;
    rgba.copy(outRgba, y * outW * 4, srcStart, srcStart + outW * 4);
  }

  fs.writeFileSync(filePath, encodePng(outW, outH, outRgba));
  console.log(`Cutout OK: ${path.basename(filePath)} -> ${outW}x${outH} (key=${key.map(Math.round).join(',')})`);
}

const targets = process.argv.slice(2);
if (targets.length === 0) {
  console.error('Usage: node scripts/chroma-cutout.mjs <file1.png> [file2.png ...]');
  process.exit(1);
}

for (const t of targets) {
  cutoutChroma(path.resolve(t));
}
