const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

// CRC32 calculation for PNG chunks
function makeCrcTable() {
  const cTable = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      if (c & 1) c = 0xedb88320 ^ (c >>> 1);
      else c = c >>> 1;
    }
    cTable[n] = c;
  }
  return cTable;
}
const crcTable = makeCrcTable();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  const typeAndData = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(typeAndData), 0);
  return Buffer.concat([lenBuf, typeAndData, crcBuf]);
}

function generatePng(width, height, drawPixel) {
  const header = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  // IHDR
  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8; // bit depth 8
  ihdrData[9] = 6; // RGBA
  ihdrData[10] = 0; // compression method
  ihdrData[11] = 0; // filter method
  ihdrData[12] = 0; // interlace method
  const ihdr = makeChunk('IHDR', ihdrData);

  // Raw image data with 0 filter byte at start of each scanline
  const scanlineSize = 1 + width * 4;
  const rawData = Buffer.alloc(height * scanlineSize);

  for (let y = 0; y < height; y++) {
    const rowOffset = y * scanlineSize;
    rawData[rowOffset] = 0; // Filter type 0 (None)
    for (let x = 0; x < width; x++) {
      const pixelOffset = rowOffset + 1 + x * 4;
      const rgba = drawPixel(x, y, width, height);
      rawData[pixelOffset] = rgba[0];
      rawData[pixelOffset + 1] = rgba[1];
      rawData[pixelOffset + 2] = rgba[2];
      rawData[pixelOffset + 3] = rgba[3];
    }
  }

  const compressedData = zlib.deflateSync(rawData);
  const idat = makeChunk('IDAT', compressedData);

  // IEND
  const iend = makeChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([header, ihdr, idat, iend]);
}

// MailFlow Icon Generator Logic
// Draw rounded squircle background + Mail envelope & flow arrow
function drawMailFlowIcon(x, y, w, h) {
  const cx = w / 2;
  const cy = h / 2;
  const r = w * 0.2; // rounded corner radius

  // Distance from center for rounded box (squircle)
  const margin = w * 0.05;
  const boxW = w - 2 * margin;
  const boxH = h - 2 * margin;
  const left = margin + r;
  const right = margin + boxW - r;
  const top = margin + r;
  const bottom = margin + boxH - r;

  let insideBox = false;
  if (x >= left && x <= right && y >= margin && y <= margin + boxH) insideBox = true;
  else if (x >= margin && x <= margin + boxW && y >= top && y <= bottom) insideBox = true;
  else {
    // Check corners
    const distSq = (px, py) => (x - px) * (x - px) + (y - py) * (y - py);
    if (distSq(left, top) <= r * r) insideBox = true;
    else if (distSq(right, top) <= r * r) insideBox = true;
    else if (distSq(left, bottom) <= r * r) insideBox = true;
    else if (distSq(right, bottom) <= r * r) insideBox = true;
  }

  if (!insideBox) return [0, 0, 0, 0]; // transparent

  // Brand background gradient: #4F46E5 (Indigo) to #06B6D4 (Cyan)
  const gradRatio = (x + y) / (w + h);
  const bgR = Math.round(79 + gradRatio * (6 - 79));
  const bgG = Math.round(70 + gradRatio * (182 - 70));
  const bgB = Math.round(229 + gradRatio * (212 - 229));

  // Mail Envelope & Lightning Flow lines in white/cyan
  const nx = x / w;
  const ny = y / h;

  // Envelope bounds in normalized coordinates (0.22 to 0.78, 0.3 to 0.7)
  const envL = 0.22, envR = 0.78, envT = 0.30, envB = 0.70;
  const stroke = w <= 16 ? 0.09 : 0.06;

  let isEnvelope = false;

  // Envelope border
  if (nx >= envL && nx <= envR && ny >= envT && ny <= envB) {
    if (
      Math.abs(nx - envL) < stroke ||
      Math.abs(nx - envR) < stroke ||
      Math.abs(ny - envT) < stroke ||
      Math.abs(ny - envB) < stroke
    ) {
      isEnvelope = true;
    }

    // Flap V shape (from top corners down to center)
    const flapCenterY = 0.52;
    const flapProgress = (nx - envL) / (envR - envL);
    const flapY = envT + Math.abs(flapProgress - 0.5) * 2 * (flapCenterY - envT);
    if (Math.abs(ny - flapY) < stroke && ny <= flapCenterY + stroke) {
      isEnvelope = true;
    }
  }

  // Flow pulse / glow dot at top right
  const dotCx = 0.76, dotCy = 0.26, dotR = 0.12;
  const dx = nx - dotCx;
  const dy = ny - dotCy;
  const isDot = (dx * dx + dy * dy) <= dotR * dotR;

  if (isDot) {
    return [34, 211, 238, 255]; // Cyan pulse dot
  }

  if (isEnvelope) {
    return [255, 255, 255, 255]; // White icon
  }

  return [bgR, bgG, bgB, 255];
}

// Generate 16, 48, 128 PNG icons
const iconsDir = path.join(__dirname, '../extension/public/icons');
fs.mkdirSync(iconsDir, { recursive: true });

[16, 48, 128].forEach((size) => {
  const pngBuf = generatePng(size, size, drawMailFlowIcon);
  const outPath = path.join(iconsDir, `icon${size}.png`);
  fs.writeFileSync(outPath, pngBuf);
  console.log(`Generated ${outPath} (${size}x${size}, ${pngBuf.length} bytes)`);
});
