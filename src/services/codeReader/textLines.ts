// src/services/codeReader/textLines.ts
// Picture work around the two text models (see codeReader.worker.ts): the picture as numbers for
// the finder, its answer as tilted boxes, and each box straightened for the reader. Plain arrays
// only, so it runs in a worker and in the tests.

export interface Picture { width: number; height: number; data: Uint8ClampedArray }
/** A tilted box around one line of writing, in picture pixels; `angle` in radians. */
export interface TextBox { cx: number; cy: number; w: number; h: number; angle: number }

const STRIDE = 32;
const MEAN = [0.485, 0.456, 0.406];
const SPREAD = [0.229, 0.224, 0.225];
const READ_HEIGHT = 48;
const READ_MAX_WIDTH = 480;

const sum = new Float64Array(3);
/**
 * Adds the colour at a point between pixels to `sum`, blue-green-red as the models expect. Called
 * for every pixel several times a second, so it makes no objects.
 */
function addColour(picture: Picture, x: number, y: number): void {
  const { width, height, data } = picture;
  const cx = x < 0 ? 0 : x > width - 1 ? width - 1 : x;
  const cy = y < 0 ? 0 : y > height - 1 ? height - 1 : y;
  const x0 = cx | 0;
  const y0 = cy | 0;
  const fx = cx - x0;
  const fy = cy - y0;
  const right = x0 < width - 1 ? 4 : 0;
  const a = (y0 * width + x0) * 4;
  const b = y0 < height - 1 ? a + width * 4 : a;
  for (let c = 0; c < 3; c++) {
    const i = 2 - c;
    sum[c] += (data[a + i] * (1 - fx) + data[a + right + i] * fx) * (1 - fy) + (data[b + i] * (1 - fx) + data[b + right + i] * fx) * fy;
  }
}

/** The picture for the finder, its longer side at most `longest`. */
export function finderInput(picture: Picture, longest: number): { data: Float32Array; width: number; height: number } {
  const scale = Math.min(1, longest / Math.max(picture.width, picture.height));
  const fit = (n: number) => Math.max(STRIDE, Math.round((n * scale) / STRIDE) * STRIDE);
  const width = fit(picture.width);
  const height = fit(picture.height);
  const data = new Float32Array(3 * width * height);
  const area = width * height;
  for (let y = 0, at = 0; y < height; y++) {
    for (let x = 0; x < width; x++, at++) {
      sum.fill(0);
      addColour(picture, ((x + 0.5) * picture.width) / width - 0.5, ((y + 0.5) * picture.height) / height - 0.5);
      for (let c = 0; c < 3; c++) data[c * area + at] = (sum[c] / 255 - MEAN[c]) / SPREAD[c];
    }
  }
  return { data, width, height };
}

const INK = 0.2;
const SURE = 0.4;
const MIN_PIXELS = 24;
const GROW = 1.4;

interface Blob { n: number; sum: number; x: number; y: number; xx: number; yy: number; xy: number; pixels: number[] }

/** Boxes around the writing the finder marked, scaled to the picture. Biggest first. */
export function textBoxes(map: Float32Array, width: number, height: number, picture: { width: number; height: number }, most: number): TextBox[] {
  const seen = new Uint8Array(width * height);
  const boxes: TextBox[] = [];
  const sx = picture.width / width;
  const sy = picture.height / height;
  for (let start = 0; start < map.length; start++) {
    if (seen[start] || map[start] < INK) continue;
    seen[start] = 1;
    const blob: Blob = { n: 0, sum: 0, x: 0, y: 0, xx: 0, yy: 0, xy: 0, pixels: [start] };
    for (let i = 0; i < blob.pixels.length; i++) {
      const p = blob.pixels[i];
      const px = p % width;
      const py = (p - px) / width;
      const x = (px + 0.5) * sx;
      const y = (py + 0.5) * sy;
      blob.n++; blob.sum += map[p];
      blob.x += x; blob.y += y; blob.xx += x * x; blob.yy += y * y; blob.xy += x * y;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const q = (py + dy) * width + px + dx;
          if (px + dx < 0 || px + dx >= width || py + dy < 0 || py + dy >= height || seen[q] || map[q] < INK) continue;
          seen[q] = 1;
          blob.pixels.push(q);
        }
      }
    }
    if (blob.n < MIN_PIXELS || blob.sum / blob.n < SURE) continue;
    const mx = blob.x / blob.n;
    const my = blob.y / blob.n;
    const vx = blob.xx / blob.n - mx * mx;
    const vy = blob.yy / blob.n - my * my;
    const vxy = blob.xy / blob.n - mx * my;
    // The tilt of a long line shows in its shape; a short one is taken as level.
    const tilt = 0.5 * Math.atan2(2 * vxy, vx - vy);
    const angle = Math.abs(tilt) < Math.PI / 4 && vx > 3 * vy ? tilt : 0;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of blob.pixels) {
      const dx = ((p % width) + 0.5) * sx - mx;
      const dy = (Math.floor(p / width) + 0.5) * sy - my;
      const u = dx * cos + dy * sin;
      const v = dy * cos - dx * sin;
      left = Math.min(left, u); right = Math.max(right, u); top = Math.min(top, v); bottom = Math.max(bottom, v);
    }
    const w = right - left + sx;
    const h = bottom - top + sy;
    // The finder marks the middle of the writing; grow the box back to its edges.
    const grow = ((w * h) / (2 * (w + h))) * GROW;
    const u = (left + right) / 2;
    const v = (top + bottom) / 2;
    boxes.push({ cx: mx + u * cos - v * sin, cy: my + u * sin + v * cos, w: w + 2 * grow, h: h + 2 * grow, angle });
  }
  return joinLines(boxes).sort((a, b) => b.w * b.h - a.w * a.h).slice(0, most);
}

/** A code written with gaps ("TRFR 533 10") is found in pieces: side-by-side pieces become one line. */
function joinLines(boxes: TextBox[]): TextBox[] {
  const list = [...boxes].sort((a, b) => a.cx - a.w / 2 - (b.cx - b.w / 2));
  const lines: TextBox[] = [];
  for (const box of list) {
    const i = lines.findIndex((l) => {
      const gap = box.cx - box.w / 2 - (l.cx + l.w / 2);
      const drop = Math.abs(box.cy - (l.cy + Math.tan(l.angle) * (box.cx - l.cx)));
      const [small, big] = [Math.min(box.h, l.h), Math.max(box.h, l.h)];
      return gap < small * 0.6 && gap > -small && drop < small * 0.4 && big < small * 1.8;
    });
    if (i < 0) { lines.push(box); continue; }
    const l = lines[i];
    const left = l.cx - l.w / 2;
    const right = Math.max(l.cx + l.w / 2, box.cx + box.w / 2);
    const angle = Math.atan2(box.cy - l.cy, box.cx - l.cx);
    const w = right - left;
    lines[i] = { cx: (left + right) / 2, cy: l.cy + Math.tan(angle) * ((left + right) / 2 - l.cx), w, h: Math.max(l.h, box.h), angle };
  }
  return lines;
}

/** One line cut out, straightened and sized for the reader. */
export function readerInput(picture: Picture, box: TextBox): { data: Float32Array; width: number; height: number } {
  const width = Math.min(READ_MAX_WIDTH, Math.max(READ_HEIGHT, Math.round((READ_HEIGHT * box.w) / box.h / 8) * 8));
  const data = new Float32Array(3 * READ_HEIGHT * width);
  const cos = Math.cos(box.angle);
  const sin = Math.sin(box.angle);
  // Large writing is averaged over several points, so thin strokes don't drop out.
  const n = Math.min(3, Math.max(1, Math.round(box.h / READ_HEIGHT)));
  const area = READ_HEIGHT * width;
  for (let y = 0, at = 0; y < READ_HEIGHT; y++) {
    for (let x = 0; x < width; x++, at++) {
      sum.fill(0);
      for (let j = 0; j < n; j++) {
        const v = ((y + (j + 0.5) / n) / READ_HEIGHT - 0.5) * box.h;
        for (let i = 0; i < n; i++) {
          const u = ((x + (i + 0.5) / n) / width - 0.5) * box.w;
          addColour(picture, box.cx + u * cos - v * sin, box.cy + u * sin + v * cos);
        }
      }
      for (let c = 0; c < 3; c++) data[c * area + at] = sum[c] / (n * n) / 127.5 - 1;
    }
  }
  return { data, width, height: READ_HEIGHT };
}
