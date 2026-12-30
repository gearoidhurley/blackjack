// Draws the app icons (blackjack: a playing card with a spade on green felt;
// poker trainer: a gold chip on teal) and saves them as PNG files for phones: run `node scripts/make-icons.mjs`.
// No image libraries needed: each pixel is worked out here (4×4 samples per
// pixel for smooth edges) and written as a PNG with Node's built-in zlib.
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const FELT_CENTRE = [0x13, 0x74, 0x4a];
const FELT_EDGE = [0x06, 0x33, 0x20];
const CARD = [0xff, 0xfd, 0xf8];
const CARD_EDGE = [0xd9, 0xc2, 0x7a];
const SPADE = [0x1a, 0x1a, 0x1a];

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/** Inside a rounded rectangle centred at (cx, cy)? */
function inRoundRect(x, y, cx, cy, w, h, r) {
  const dx = Math.max(Math.abs(x - cx) - (w / 2 - r), 0);
  const dy = Math.max(Math.abs(y - cy) - (h / 2 - r), 0);
  return dx * dx + dy * dy <= r * r;
}

/** Inside the spade? (u, v) in spade units: about −1.2..1.2 across, −1.1..1.7 down. */
function inSpade(u, v) {
  // The heart curve (x² + y² − 1)³ − x²y³ ≤ 0, upside down: point at the top, lobes at the bottom.
  const x = u;
  const y = v;
  const a = x * x + y * y - 1;
  if (a * a * a - x * x * y * y * y <= 0) return true;
  // The stem: a narrow triangle under the middle.
  if (v >= 0.5 && v <= 1.7) {
    const half = 0.08 + (v - 0.5) * 0.38;
    return Math.abs(u) <= half;
  }
  return false;
}

/** Colour at a point of the icon (0..1 across and down). `scale` < 1 shrinks the card (for maskable icons). */
function colourAt(px, py, scale) {
  const dist = Math.hypot(px - 0.5, py - 0.42) / 0.75;
  let colour = mix(FELT_CENTRE, FELT_EDGE, Math.min(1, dist));
  const w = 0.56 * scale;
  const h = 0.76 * scale;
  if (inRoundRect(px, py, 0.5, 0.5, w + 0.02 * scale, h + 0.02 * scale, 0.07 * scale)) colour = CARD_EDGE;
  if (inRoundRect(px, py, 0.5, 0.5, w, h, 0.06 * scale)) {
    colour = CARD;
    const size = 0.19 * scale;
    if (inSpade((px - 0.5) / size, (py - 0.49) / size)) colour = SPADE;
  }
  return colour;
}

const TEAL_CENTRE = [0x1f, 0x72, 0x80];
const TEAL_EDGE = [0x0a, 0x2a, 0x33];
const GOLD = [0xf0, 0xb6, 0x48];
const WHITE = [0xff, 0xff, 0xff];

/** The poker trainer's icon: a chip with a white spade. */
function chipAt(px, py, scale) {
  const distance = Math.hypot(px - 0.5, py - 0.5);
  const background = mix(TEAL_CENTRE, TEAL_EDGE, Math.min(1, distance / 0.7));
  const r = distance / scale;
  if (r > 0.4) return background;
  if (r > 0.29) {
    // Eight white marks around the edge.
    const turn = ((Math.atan2(py - 0.5, px - 0.5) / (2 * Math.PI)) * 8 + 8.5) % 1;
    return Math.abs(turn - 0.5) < 0.17 ? WHITE : GOLD;
  }
  if (r > 0.27) return WHITE;
  const size = 0.145 * scale;
  return inSpade((px - 0.5) / size, (py - 0.475) / size) ? WHITE : TEAL_EDGE;
}

function render(size, scale, colourAt) {
  const samples = 4;
  const rows = [];
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 3); // filter byte 0, then RGB
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const c = colourAt((x + (sx + 0.5) / samples) / size, (y + (sy + 0.5) / samples) / size, scale);
          r += c[0];
          g += c[1];
          b += c[2];
        }
      }
      const n = samples * samples;
      row[1 + x * 3] = Math.round(r / n);
      row[2 + x * 3] = Math.round(g / n);
      row[3 + x * 3] = Math.round(b / n);
    }
    rows.push(row);
  }
  return png(size, Buffer.concat(rows));
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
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

function png(size, raw) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8; // bits per channel
  header[9] = 2; // RGB
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const files = [
  ['icon-192.png', 192, 1],
  ['icon-512.png', 512, 1],
  ['apple-touch-icon.png', 180, 1],
  // Android may crop "maskable" icons to a circle: keep everything well inside.
  ['icon-maskable-512.png', 512, 0.78],
];
for (const [name, size, scale] of files) {
  writeFileSync(new URL(`../public/icons/${name}`, import.meta.url), render(size, scale, colourAt));
  writeFileSync(new URL(`../public/poker/icons/${name}`, import.meta.url), render(size, scale, chipAt));
  console.log('wrote', name, 'for both apps');
}
