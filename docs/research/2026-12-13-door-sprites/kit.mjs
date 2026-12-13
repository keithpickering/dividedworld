/**
 * A small pixel-drawing kit for the door sprites' drafts (gen.mjs). A sprite is a grid of colors. Shapes are predicates sampled at pixel
 * centers; a blob is a closed spline through hand-placed points, so an outline is drawn rather than computed from circles. Each part
 * of a sprite is drawn on a layer of its own, given its black outline, and stamped onto the sprite, the way the instance's Gabe sprite
 * outlines every part.
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

export const INK = '#000000';
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255];
const N4 = [[1, 0], [-1, 0], [0, 1], [0, -1]];

export function sprite(w, h) {
  const px = Array.from({ length: h }, () => Array(w).fill(null));
  const api = {
    w, h, px,
    get(x, y) { return px[y]?.[x] ?? null; },
    /** Paint every pixel whose center the predicate holds for; `only` keeps the paint to pixels already one of those colors. */
    fill(fn, color, only) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (!fn(x + 0.5, y + 0.5)) continue;
        if (only && !only.includes(px[y][x])) continue;
        px[y][x] = color;
      }
      return api;
    },
    dot(x, y, color, only) { x = Math.round(x); y = Math.round(y); if (x >= 0 && y >= 0 && x < w && y < h && (!only || only.includes(px[y][x]))) px[y][x] = color; return api; },
    dots(list, color, only) { for (const [x, y] of list) api.dot(x, y, color, only); return api; },
    line(x0, y0, x1, y1, color, only) {
      x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let i = 0; i <= n; i++) api.dot(x0 + ((x1 - x0) * i) / (n || 1), y0 + ((y1 - y0) * i) / (n || 1), color, only);
      return api;
    },
    /** A stroke through points: a spline when `smooth`, straight runs otherwise; `thick` doubles it downward. */
    stroke(pts, color, { smooth = true, closed = false, thick = false, only } = {}) {
      const path = smooth ? spline(pts, closed, 8) : (closed ? [...pts, pts[0]] : pts);
      for (let i = 1; i < path.length; i++) {
        api.line(path[i - 1][0], path[i - 1][1], path[i][0], path[i][1], color, only);
        if (thick) api.line(path[i - 1][0], path[i - 1][1] + 1, path[i][0], path[i][1] + 1, color, only);
      }
      return api;
    },
    /** The outline: every empty pixel that touches a painted one by an edge turns to ink. */
    outline(color = INK) {
      const add = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[y][x] === null && N4.some(([dx, dy]) => px[y + dy]?.[x + dx] != null)) add.push([x, y]);
      return api.dots(add, color);
    },
    /** A line of `color` just inside the edge of a region: the pixels of `fn` that touch a pixel outside it. */
    rim(fn, color, only) {
      const add = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (fn(x + 0.5, y + 0.5) && N4.some(([dx, dy]) => !fn(x + dx + 0.5, y + dy + 0.5))) add.push([x, y]);
      return api.dots(add, color, only);
    },
    /** Lay another sprite's painted pixels over this one. */
    stamp(other, ox = 0, oy = 0) {
      for (let y = 0; y < other.h; y++) for (let x = 0; x < other.w; x++) if (other.px[y][x] !== null) api.dot(x + ox, y + oy, other.px[y][x]);
      return api;
    },
    /** Rows of text, one character a pixel, looked up in `key`; a space or an unknown character paints nothing. */
    art(rows, ox, oy, key) {
      rows.forEach((row, y) => [...row].forEach((ch, x) => { if (key[ch]) api.dot(ox + x, oy + y, key[ch]); }));
      return api;
    },
  };
  return api;
}

/** Points along a Catmull-Rom spline through `pts`. */
export function spline(pts, closed, steps = 8) {
  const n = pts.length, out = [];
  const at = (i) => (closed ? pts[((i % n) + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let s = 0; s < steps; s++) {
      const t = s / steps, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((k) => 0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3)));
    }
  }
  out.push(closed ? out[0] : pts[n - 1]);
  return out;
}

export const ellipse = (cx, cy, rx, ry) => (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
export const rect = (x0, y0, x1, y1) => (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1;
export const and = (...f) => (x, y) => f.every((g) => g(x, y));
export const or = (...f) => (x, y) => f.some((g) => g(x, y));
export const not = (f) => (x, y) => !f(x, y);
export const shift = (f, dx, dy) => (x, y) => f(x - dx, y - dy);
export const poly = (pts) => (x, y) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
/** A closed shape through hand-placed points, smoothed. */
export const blob = (pts) => poly(spline(pts, true, 10));

/** A frame: local coordinates around (cx, cy), turned by `deg` (clockwise on screen). `p` maps a local point out; `in` wraps a local predicate. */
export function frame(cx, cy, deg) {
  const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  return {
    p: ([x, y]) => [cx + x * c - y * s, cy + x * s + y * c],
    ps: (pts) => pts.map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]),
    in: (fn) => (x, y) => fn((x - cx) * c + (y - cy) * s, -(x - cx) * s + (y - cy) * c),
  };
}

export function png(s, scale, file) {
  const W = s.w * scale, H = s.h * scale, raw = Buffer.alloc((W * 4 + 1) * H);
  for (let y = 0; y < H; y++) { raw[y * (W * 4 + 1)] = 0; for (let x = 0; x < W; x++) { const c = s.px[Math.floor(y / scale)][Math.floor(x / scale)]; raw.set(c ? hex(c) : [0, 0, 0, 0], y * (W * 4 + 1) + 1 + x * 4); } }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = ~0; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); const o = Buffer.alloc(8 + d.length + 4); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), 8 + d.length); return o; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W); ihdr.writeUInt32BE(H, 4); ihdr.set([8, 6, 0, 0, 0], 8);
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
