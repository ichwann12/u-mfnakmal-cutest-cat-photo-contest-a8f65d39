// Mochi and the Butterfly — Cutest Cat Photo Contest entry.
// A Node 22 stdlib-only program that paints a cute kitten illustration
// (a sitting orange tabby, one paw raised, gazing up at a little blue
// butterfly) into a single 1024x1024 PNG at $MAKEFUN_OUTPUT_DIR/entry.png.
// No dependencies: the rasterizer and the PNG encoder are written here.

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------------------
// Pixel buffer + blending helpers
// ---------------------------------------------------------------------------
const buf = new Float32Array(W * H * 3);

type RGB = [number, number, number];

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}
function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
// Blend one pixel toward a color by coverage alpha (0..1).
function blend(x: number, y: number, c: RGB, a: number): void {
  if (a <= 0) return;
  if (a > 1) a = 1;
  const i = (y * W + x) * 3;
  const inv = 1 - a;
  buf[i] = buf[i] * inv + c[0] * a;
  buf[i + 1] = buf[i + 1] * inv + c[1] * a;
  buf[i + 2] = buf[i + 2] * inv + c[2] * a;
}

// Fill an axis-aligned ellipse with a soft (feathered) edge.
function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB, alpha: number, feather = 2.5): void {
  const x0 = Math.max(0, Math.floor(cx - rx - feather - 1));
  const x1 = Math.min(W - 1, Math.ceil(cx + rx + feather + 1));
  const y0 = Math.max(0, Math.floor(cy - ry - feather - 1));
  const y1 = Math.min(H - 1, Math.ceil(cy + ry + feather + 1));
  for (let y = y0; y <= y1; y++) {
    const dy = (y - cy) / ry;
    for (let x = x0; x <= x1; x++) {
      const dx = (x - cx) / rx;
      const d = Math.sqrt(dx * dx + dy * dy);
      const a = alpha * (1 - smoothstep(1 - feather / Math.max(rx, ry), 1, d));
      if (a > 0.003) blend(x, y, c, a);
    }
  }
}

function circle(cx: number, cy: number, r: number, c: RGB, alpha: number, feather = 2.5): void {
  ellipse(cx, cy, r, r, c, alpha, feather);
}

// Rotated ellipse: angle in radians.
function ellipseRot(cx: number, cy: number, rx: number, ry: number, ang: number, c: RGB, alpha: number, feather = 2.5): void {
  const cos = Math.cos(ang);
  const sin = Math.sin(ang);
  const ex = Math.abs(rx * cos) + Math.abs(ry * sin);
  const ey = Math.abs(rx * sin) + Math.abs(ry * cos);
  const x0 = Math.max(0, Math.floor(cx - ex - feather - 1));
  const x1 = Math.min(W - 1, Math.ceil(cx + ex + feather + 1));
  const y0 = Math.max(0, Math.floor(cy - ey - feather - 1));
  const y1 = Math.min(H - 1, Math.ceil(cy + ey + feather + 1));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const u = (dx * cos + dy * sin) / rx;
      const v = (-dx * sin + dy * cos) / ry;
      const d = Math.sqrt(u * u + v * v);
      const a = alpha * (1 - smoothstep(1 - feather / Math.max(rx, ry), 1, d));
      if (a > 0.003) blend(x, y, c, a);
    }
  }
}

// Filled convex polygon with a soft edge (signed distance to the edges).
function poly(points: [number, number][], c: RGB, alpha: number, feather = 3): void {
  let x0 = W; let x1 = 0; let y0 = H; let y1 = 0;
  for (const [px, py] of points) {
    x0 = Math.min(x0, px); x1 = Math.max(x1, px);
    y0 = Math.min(y0, py); y1 = Math.max(y1, py);
  }
  x0 = Math.max(0, Math.floor(x0 - feather - 1));
  x1 = Math.min(W - 1, Math.ceil(x1 + feather + 1));
  y0 = Math.max(0, Math.floor(y0 - feather - 1));
  y1 = Math.min(H - 1, Math.ceil(y1 + feather + 1));
  const n = points.length;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      let d = -Infinity;
      for (let i = 0; i < n; i++) {
        const [ax, ay] = points[i];
        const [bx, by] = points[(i + 1) % n];
        const ex = bx - ax; const ey = by - ay;
        const len = Math.hypot(ex, ey);
        // Signed distance; polygon points are wound clockwise on screen
        // (y down), so inside is to the right of each edge.
        const sd = ((x - ax) * ey - (y - ay) * ex) / len;
        if (sd > d) d = sd;
      }
      const a = alpha * (1 - smoothstep(0, feather, d));
      if (a > 0.003) blend(x, y, c, a);
    }
  }
}

// Thick line segment (capsule) with soft edge.
function capsule(x1: number, y1: number, x2: number, y2: number, w: number, c: RGB, alpha: number): void {
  const dx = x2 - x1; const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const r = w / 2;
  const x0 = Math.max(0, Math.floor(Math.min(x1, x2) - r - 2));
  const x1b = Math.min(W - 1, Math.ceil(Math.max(x1, x2) + r + 2));
  const y0 = Math.max(0, Math.floor(Math.min(y1, y2) - r - 2));
  const y1b = Math.min(H - 1, Math.ceil(Math.max(y1, y2) + r + 2));
  for (let y = y0; y <= y1b; y++) {
    for (let x = x0; x <= x1b; x++) {
      let t = len2 === 0 ? 0 : ((x - x1) * dx + (y - y1) * dy) / len2;
      t = clamp(t, 0, 1);
      const px = x1 + t * dx; const py = y1 + t * dy;
      const d = Math.hypot(x - px, y - py);
      const a = alpha * (1 - smoothstep(r - 1.2, r + 0.8, d));
      if (a > 0.003) blend(x, y, c, a);
    }
  }
}

// Deterministic hash noise in [0,1).
function hash2(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  h = (h ^ (h >> 16)) >>> 0;
  return h / 4294967295;
}

// ---------------------------------------------------------------------------
// Palette
// ---------------------------------------------------------------------------
const CREAM: RGB = [255, 243, 224];
const FUR: RGB = [240, 158, 74];       // orange tabby
const FUR_DARK: RGB = [214, 120, 44];  // stripes / shading
const FUR_LIGHT: RGB = [250, 190, 110];
const PINK: RGB = [244, 143, 163];
const PINK_DARK: RGB = [226, 105, 132];
const BROWN: RGB = [96, 58, 34];
const INK: RGB = [52, 32, 22];
const WHITE: RGB = [255, 255, 255];
const AMBER: RGB = [216, 138, 43];
const BLUE: RGB = [127, 184, 232];
const BLUE_DARK: RGB = [84, 138, 196];

// ---------------------------------------------------------------------------
// Background: warm morning light, soft bokeh, sun glow
// ---------------------------------------------------------------------------
function background(): void {
  for (let y = 0; y < H; y++) {
    const t = y / (H - 1);
    // peach -> warm cream gradient
    const r = 255 - 14 * t;
    const g = 233 - 22 * t;
    const b = 214 - 26 * t;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      buf[i] = r; buf[i + 1] = g; buf[i + 2] = b;
    }
  }
  // Sun glow, top-left.
  for (let y = 0; y < 560; y++) {
    for (let x = 0; x < 560; x++) {
      const d = Math.hypot(x - 150, y - 110) / 520;
      const a = 0.5 * Math.max(0, 1 - d) ** 2;
      if (a > 0.004) blend(x, y, [255, 246, 214], a);
    }
  }
  // Soft bokeh dots.
  const dots: [number, number, number, RGB, number][] = [
    [120, 300, 46, [255, 255, 255], 0.10],
    [880, 180, 60, [255, 214, 190], 0.12],
    [930, 420, 34, [255, 255, 255], 0.10],
    [80, 620, 52, [255, 205, 180], 0.10],
    [210, 130, 26, [255, 255, 255], 0.12],
    [760, 90, 30, [255, 255, 255], 0.09],
    [950, 700, 44, [255, 190, 170], 0.09],
    [60, 830, 30, [255, 255, 255], 0.08],
    [330, 60, 20, [255, 255, 255], 0.10],
    [690, 300, 24, [255, 235, 210], 0.10],
  ];
  for (const [cx, cy, r, c, a] of dots) circle(cx, cy, r, c, a, 10);
  // Gentle diagonal sunbeam.
  poly([[0, 0], [430, 0], [130, 1024], [0, 1024]], [255, 250, 225], 0.06, 60);
}

// ---------------------------------------------------------------------------
// Windowsill
// ---------------------------------------------------------------------------
function windowsill(): void {
  // Soft shadow where the cat sits.
  ellipse(512, 872, 330, 46, [120, 70, 40], 0.16, 26);
  // Sill surface: warm wood tone with a soft top edge.
  for (let y = 836; y < H; y++) {
    const t = (y - 836) / (H - 836);
    const r = 232 - 34 * t;
    const g = 185 - 40 * t;
    const b = 138 - 34 * t;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 3;
      const a = y < 842 ? (y - 836) / 6 : 1;
      buf[i] = buf[i] * (1 - a) + r * a;
      buf[i + 1] = buf[i + 1] * (1 - a) + g * a;
      buf[i + 2] = buf[i + 2] * (1 - a) + b * a;
    }
  }
  // Thin bright rim on the sill edge.
  capsule(0, 838, W, 838, 3, [255, 236, 205], 0.55);
}

// ---------------------------------------------------------------------------
// The cat: Mochi, a sitting orange tabby kitten
// ---------------------------------------------------------------------------
function tail(): void {
  // Curled tail: a smooth tapering stroke along a quadratic bezier from
  // the body's right side around to the front, tip resting near the yarn.
  const p0: [number, number] = [678, 786];
  const p1: [number, number] = [792, 852];
  const p2: [number, number] = [648, 924];
  const steps = 26;
  const pts: [number, number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = (1 - t) * (1 - t) * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0];
    const y = (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1];
    pts.push([x, y, 38 - 12 * t]);
  }
  for (const [x, y, r] of pts) circle(x, y, r, FUR, 1, 3);
  // Stripes: short dark bands across the tail, kept inside its width.
  for (let k = 1; k <= 4; k++) {
    const t = k / 5;
    const [x, y, r] = pts[Math.round(t * steps)];
    const [nx, ny] = pts[Math.min(steps, Math.round(t * steps) + 1)];
    const dx = nx - x; const dy = ny - y;
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len; const py = dx / len; // perpendicular
    const half = r * 0.85;
    capsule(x - px * half, y - py * half, x + px * half, y + py * half, 10, FUR_DARK, 0.75);
  }
  // Pale tail tip.
  const [tx, ty] = pts[steps];
  circle(tx, ty, 22, CREAM, 1, 3);
}

function body(): void {
  // Sitting body, slightly pear-shaped.
  ellipse(512, 742, 196, 158, FUR, 1, 4);
  ellipse(512, 700, 168, 128, FUR_LIGHT, 0.5, 30);
  // Cream chest.
  ellipse(512, 792, 112, 108, CREAM, 1, 4);
  // Belly shading at the bottom.
  ellipse(512, 852, 150, 46, FUR_DARK, 0.18, 22);
  // Left paw resting on the sill.
  ellipse(418, 872, 58, 30, FUR, 1, 3);
  ellipse(418, 866, 46, 20, FUR_LIGHT, 0.6, 8);
  capsule(398, 868, 398, 884, 3, FUR_DARK, 0.5);
  capsule(418, 870, 418, 886, 3, FUR_DARK, 0.5);
  capsule(438, 868, 438, 884, 3, FUR_DARK, 0.5);
}

function raisedArmAndPaw(): void {
  // Right foreleg reaching up beside the head toward the butterfly.
  capsule(612, 762, 700, 646, 58, FUR, 1);
  capsule(612, 762, 700, 646, 38, FUR_LIGHT, 0.35);
  // Raised paw, pads facing the viewer, clear of the head circle.
  ellipseRot(716, 612, 52, 44, -0.5, FUR, 1, 3);
  ellipseRot(716, 608, 40, 32, -0.5, CREAM, 0.9, 6);
  // Toe beans.
  ellipseRot(696, 590, 10, 13, -0.5, PINK, 1, 2);
  ellipseRot(716, 582, 10, 13, -0.5, PINK, 1, 2);
  ellipseRot(736, 590, 10, 13, -0.5, PINK, 1, 2);
  ellipseRot(716, 614, 16, 11, -0.5, PINK_DARK, 1, 2);
}

function head(): void {
  // Ears first (behind the head circle).
  poly([[368, 348], [398, 150], [512, 296]], FUR, 1, 6);
  poly([[508, 296], [642, 136], [664, 352]], FUR, 1, 6);
  poly([[396, 322], [414, 200], [486, 288]], PINK, 1, 5);
  poly([[540, 288], [624, 192], [634, 324]], PINK, 1, 5);
  // Head.
  circle(512, 492, 208, FUR, 1, 4);
  // Soft light on the forehead.
  ellipse(512, 380, 150, 96, FUR_LIGHT, 0.45, 40);
  // Forehead tabby stripes.
  capsule(470, 318, 462, 366, 14, FUR_DARK, 0.8);
  capsule(512, 306, 512, 356, 14, FUR_DARK, 0.8);
  capsule(554, 318, 562, 366, 14, FUR_DARK, 0.8);
  // Cheek stripes.
  capsule(330, 470, 372, 478, 10, FUR_DARK, 0.45);
  capsule(694, 470, 652, 478, 10, FUR_DARK, 0.45);
  capsule(336, 512, 374, 516, 10, FUR_DARK, 0.35);
  capsule(688, 512, 650, 516, 10, FUR_DARK, 0.35);
  // Cream muzzle.
  ellipse(512, 592, 108, 74, CREAM, 1, 4);
  // Blush.
  ellipse(392, 566, 34, 22, PINK, 0.4, 10);
  ellipse(632, 566, 34, 22, PINK, 0.4, 10);
}

function eye(cx: number, cy: number, lookUp: number): void {
  // Big round kitten eye, gazing up at the butterfly.
  ellipse(cx, cy, 44, 54, WHITE, 1, 3);
  circle(cx, cy - 4 + lookUp, 30, AMBER, 1, 3);
  circle(cx, cy - 4 + lookUp, 22, [190, 110, 30], 0.85, 3);
  circle(cx, cy - 4 + lookUp, 13, INK, 1, 2);
  circle(cx - 12, cy - 20 + lookUp, 9, WHITE, 1, 2);
  circle(cx + 12, cy + 10 + lookUp, 5, WHITE, 0.9, 2);
  // Upper lash line, kept faint so the gaze stays soft, not stern.
  capsule(cx - 30, cy - 36, cx + 30, cy - 36, 4, BROWN, 0.3);
}

function face(): void {
  eye(428, 478, -8);
  eye(596, 478, -8);
  // Nose: little pink triangle, softly rounded.
  poly([[490, 548], [534, 548], [512, 574]], PINK_DARK, 1, 4);
  circle(512, 552, 12, PINK, 1, 2);
  // Open little mouth in wonder ("o") with a hint of tongue.
  ellipse(512, 606, 17, 21, [122, 52, 52], 1, 3);
  ellipse(512, 614, 11, 9, [232, 120, 130], 1, 2);
  // Whiskers.
  const whisker: RGB = [90, 60, 40];
  capsule(452, 580, 330, 556, 3, whisker, 0.6);
  capsule(452, 596, 332, 596, 3, whisker, 0.6);
  capsule(452, 610, 338, 634, 3, whisker, 0.6);
  capsule(572, 580, 694, 556, 3, whisker, 0.6);
  capsule(572, 596, 692, 596, 3, whisker, 0.6);
  capsule(572, 610, 686, 634, 3, whisker, 0.6);
}

function butterfly(): void {
  const cx = 548; const cy = 258;
  // Soft glow behind the wings.
  circle(cx, cy, 74, [255, 250, 220], 0.5, 26);
  // Wings: two pairs, upper larger.
  ellipseRot(cx - 34, cy - 22, 34, 46, 0.5, BLUE, 1, 3);
  ellipseRot(cx + 34, cy - 22, 34, 46, -0.5, BLUE, 1, 3);
  ellipseRot(cx - 28, cy + 26, 24, 30, -0.4, BLUE_DARK, 1, 3);
  ellipseRot(cx + 28, cy + 26, 24, 30, 0.4, BLUE_DARK, 1, 3);
  // Wing spots.
  circle(cx - 36, cy - 28, 9, WHITE, 0.9, 2);
  circle(cx + 36, cy - 28, 9, WHITE, 0.9, 2);
  // Body + antennae.
  capsule(cx, cy - 26, cx, cy + 34, 10, INK, 1);
  capsule(cx - 2, cy - 26, cx - 16, cy - 48, 3, INK, 0.9);
  capsule(cx + 2, cy - 26, cx + 16, cy - 48, 3, INK, 0.9);
  circle(cx - 17, cy - 50, 3, INK, 1, 1);
  circle(cx + 17, cy - 50, 3, INK, 1, 1);
}

function yarn(): void {
  // Small red yarn ball by the tail tip, with a loose curl of thread.
  circle(700, 946, 34, [214, 72, 72], 1, 3);
  capsule(676, 928, 724, 962, 5, [170, 48, 48], 0.7);
  capsule(676, 962, 724, 928, 5, [170, 48, 48], 0.7);
  capsule(724, 946, 760, 920, 4, [214, 72, 72], 0.8);
  capsule(760, 920, 786, 934, 4, [214, 72, 72], 0.8);
}

// Fur speckle: a whisper of texture over the orange areas only.
function furTexture(): void {
  for (let y = 250; y < 900; y++) {
    for (let x = 300; x < 740; x++) {
      const i = (y * W + x) * 3;
      // Orange fur pixels only (roughly: red high, green mid, blue low).
      if (buf[i] > 180 && buf[i + 1] > 100 && buf[i + 1] < 200 && buf[i + 2] < 150) {
        const n = (hash2(x, y) - 0.5) * 10;
        buf[i] = clamp(buf[i] + n, 0, 255);
        buf[i + 1] = clamp(buf[i + 1] + n * 0.7, 0, 255);
        buf[i + 2] = clamp(buf[i + 2] + n * 0.5, 0, 255);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Minimal PNG encoder (stdlib zlib + hand-rolled CRC32)
// ---------------------------------------------------------------------------
const CRC_TABLE: Uint32Array = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(data: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  out.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, "ascii"), data])), 8 + data.length);
  return out;
}

function encodePNG(): Buffer {
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0; // filter: none
    for (let x = 0; x < W; x++) {
      const si = (y * W + x) * 3;
      const di = y * (1 + W * 3) + 1 + x * 3;
      raw[di] = clamp(Math.round(buf[si]), 0, 255);
      raw[di + 1] = clamp(Math.round(buf[si + 1]), 0, 255);
      raw[di + 2] = clamp(Math.round(buf[si + 2]), 0, 255);
    }
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type RGB
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
function main(): void {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR
    ? process.env.MAKEFUN_OUTPUT_DIR
    : path.join(process.cwd(), "output");
  background();
  windowsill();
  tail();
  body();
  raisedArmAndPaw();
  head();
  face();
  butterfly();
  yarn();
  furTexture();

  const png = encodePNG();
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, "entry.png");
  fs.writeFileSync(outPath, png);
  console.log(`wrote ${outPath} (${png.length} bytes, ${W}x${H})`);
  if (png.length > 1048576) {
    console.error("ERROR: entry.png exceeds the 1 MiB gate");
    process.exitCode = 1;
  }
}

main();
