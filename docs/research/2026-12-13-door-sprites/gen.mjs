/**
 * Draft sprites for the front door's note: four pixel drawings, one for each line of how the game is played, made here so the design
 * session has something to stagger in the mockup. Each is drawn at its native size from shapes sampled at pixel centers, then given a
 * one-pixel dark outline the way the instance's Gabe sprite has one. Run: node gen.mjs (writes <name>.png at 1x and <name>@6x.png).
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16), 255];
const INK = '#1c1230';

function sprite(w, h) {
  const px = Array.from({ length: h }, () => Array(w).fill(null));
  const api = {
    w, h, px,
    /** Paint every pixel whose center the predicate holds for; `only` keeps the paint on pixels already one of those colors. */
    fill(fn, color, only) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (!fn(x + 0.5, y + 0.5)) continue;
        if (only && !only.includes(px[y][x])) continue;
        px[y][x] = color;
      }
      return api;
    },
    dot(x, y, color) { if (x >= 0 && y >= 0 && x < w && y < h) px[y][x] = color; return api; },
    dots(list, color) { for (const [x, y] of list) api.dot(x, y, color); return api; },
    line(x0, y0, x1, y1, color) {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
      for (let i = 0; i <= n; i++) api.dot(Math.round(x0 + ((x1 - x0) * i) / (n || 1)), Math.round(y0 + ((y1 - y0) * i) / (n || 1)), color);
      return api;
    },
    /** The outline: every empty pixel touching a painted one (edges, not corners) turns to ink. */
    outline(color = INK) {
      const add = [];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (px[y][x] !== null) continue;
        if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => px[y + dy]?.[x + dx] != null)) add.push([x, y]);
      }
      return api.dots(add, color);
    },
  };
  return api;
}

const ellipse = (cx, cy, rx, ry) => (x, y) => ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1;
const rect = (x0, y0, x1, y1) => (x, y) => x >= x0 && x < x1 && y >= y0 && y < y1;
const rot = (fn, cx, cy, deg) => { const a = (-deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return (x, y) => fn(cx + (x - cx) * c - (y - cy) * s, cy + (x - cx) * s + (y - cy) * c); };
const and = (...f) => (x, y) => f.every((g) => g(x, y));
const or = (...f) => (x, y) => f.some((g) => g(x, y));
const not = (f) => (x, y) => !f(x, y);
const poly = (pts) => (x, y) => { let c = false; for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };

function png(s, scale, file) {
  const W = s.w * scale, H = s.h * scale, raw = Buffer.alloc((W * 4 + 1) * H);
  for (let y = 0; y < H; y++) { raw[y * (W * 4 + 1)] = 0; for (let x = 0; x < W; x++) { const c = s.px[Math.floor(y / scale)][Math.floor(x / scale)]; const p = c ? hex(c) : [0, 0, 0, 0]; raw.set(p, y * (W * 4 + 1) + 1 + x * 4); } }
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b) => { let c = ~0; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]); const o = Buffer.alloc(8 + d.length + 4); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), 8 + d.length); return o; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W); ihdr.writeUInt32BE(H, 4); ihdr.set([8, 6, 0, 0, 0], 8);
  writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

/* ---------- 1. masks: a trollface mask and an awesome-face mask ---------- */
function masks() {
  const s = sprite(64, 56);
  // Awesome face, behind and to the right, tipped clockwise.
  const Y = '#ffd83a', Yd = '#e0a416', Yl = '#fff08a';
  const aw = ellipse(43, 30, 17, 17);
  s.fill(aw, Y).fill(and(aw, not(ellipse(41, 27, 17, 17))), Yd).fill(ellipse(36, 20, 5, 3), Yl, [Y]);
  // ribbon tails
  s.fill(poly([[57, 20], [63, 14], [63, 19], [59, 24]]), '#d8324a');
  // eyes: two white ovals with pupils looking up-left
  s.fill(ellipse(37, 24, 3.2, 4.2), '#ffffff').fill(ellipse(48, 23, 3.2, 4.2), '#ffffff');
  s.fill(rect(35, 21, 37, 24), INK).fill(rect(46, 20, 48, 23), INK);
  s.line(34, 18, 39, 17, INK).line(45, 17, 50, 16, INK);
  // big open grin
  const grin = and(ellipse(43, 31, 11.5, 11), (x, y) => y > 31.5 - (x - 43) * 0.06);
  s.fill(grin, '#8a1420').fill(and(grin, ellipse(44, 43, 7, 5)), '#ff6a7a');
  s.line(31, 31, 55, 30, INK);
  for (let x = 31; x <= 55; x++) { const y = Math.round(31 + Math.sqrt(Math.max(0, 1 - ((x - 43) / 12) ** 2)) * 11.5); s.dot(x, y, INK); }
  // Trollface, in front and to the left, tipped the other way.
  const W = '#f4f1e8', Wd = '#c9c4d4', Wdd = '#9a94b0';
  const face = rot(or(ellipse(20, 24, 15, 13), poly([[6, 26], [34, 26], [31, 40], [22, 47], [12, 44]])), 20, 28, -10);
  s.fill(face, W);
  s.fill(and(face, not(rot(ellipse(18, 24, 15, 19), 20, 28, -10))), Wd);
  s.fill(poly([[3, 16], [0, 9], [5, 12], [8, 15]]), '#3a6ad8');
  // brow wrinkles
  s.line(9, 15, 15, 13, Wdd).line(10, 12, 17, 10, Wdd).line(22, 12, 29, 12, Wdd);
  // eyes: heavy-lidded, smug
  s.line(8, 19, 15, 18, INK).line(8, 20, 15, 19, INK).dots([[11, 21], [12, 21], [13, 21]], INK).line(8, 22, 14, 23, Wdd);
  s.line(21, 18, 29, 19, INK).line(21, 19, 29, 20, INK).dots([[24, 21], [25, 21], [26, 21]], INK).line(22, 23, 28, 23, Wdd);
  // nose
  s.line(17, 21, 16, 26, Wdd).line(16, 27, 19, 28, INK);
  // the grin: a wide crescent of teeth, corners pulled up, cheek creases
  const mouth = and(rot(ellipse(20, 30, 13, 10), 20, 28, -8), (x, y) => y > 31.5 + (x - 20) * 0.12 - Math.abs(x - 20) * 0.22);
  s.fill(mouth, '#ffffff');
  const edge = [];
  for (let y = 1; y < s.h - 1; y++) for (let x = 1; x < s.w - 1; x++) if (mouth(x + 0.5, y + 0.5) && [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !mouth(x + dx + 0.5, y + dy + 0.5))) edge.push([x, y]);
  s.dots(edge, INK);
  for (const x of [11, 14, 17, 20, 23, 26, 29]) for (let y = 28; y < 42; y++) if (mouth(x + 0.5, y + 0.5)) s.dot(x, y, Wdd);
  for (let x = 8; x < 33; x++) { const y = Math.round(35 + (x - 20) * 0.1 - Math.abs(x - 20) * 0.12); if (mouth(x + 0.5, y + 0.5) && s.px[y][x] !== INK) s.dot(x, y, Wdd); }
  s.line(5, 27, 7, 31, INK).line(34, 30, 33, 34, INK);
  s.line(12, 44, 18, 46, Wdd);
  return s.outline();
}

/* ---------- 2. megaphone with action lines ---------- */
function megaphone() {
  const s = sprite(64, 56);
  const R = '#e8344a', Rd = '#a81c3a', Rl = '#ff7a86', Wt = '#f4f1e8', Wd = '#c9c4d4', G = '#5a5470', Gd = '#3a3450';
  const tilt = (f) => rot(f, 26, 30, -18);
  // cone: narrow at the left, wide at the right
  const cone = tilt(poly([[10, 25], [40, 12], [40, 48], [10, 35]]));
  s.fill(cone, R).fill(and(cone, tilt((x, y) => y > 30 + (x - 10) * 0.28)), Rd).fill(and(cone, tilt((x, y) => y < 24.5 - (x - 10) * 0.3 + 3 && y > 24.5 - (x - 10) * 0.3 + 1)), Rl);
  // bell rim
  const rim = tilt(rect(40, 9, 45, 51));
  s.fill(rim, Wt).fill(and(rim, tilt((x, y) => y > 36)), Wd);
  // mouthpiece and grip
  s.fill(tilt(rect(5, 24, 10, 36)), Wt).fill(tilt(rect(5, 31, 10, 36)), Wd);
  const grip = tilt(poly([[16, 36], [23, 38], [21, 52], [14, 51]]));
  s.fill(grip, G).fill(and(grip, tilt((x) => x > 19)), Gd);
  s.outline();
  // action lines off the bell, after the outline so they carry no ink
  const Yl = '#ffd83a';
  const burst = [[52, 6, 58, 1], [54, 13, 62, 9], [55, 21, 63, 20], [56, 29, 63, 31], [54, 37, 61, 42]];
  for (const [x0, y0, x1, y1] of burst) { s.line(x0, y0, x1, y1, Yl).line(x0, y0 + 1, x1, y1 + 1, Yl); }
  return s.outline();
}

/* ---------- 3. a fan of cards, with a laughing and an angry face ---------- */
function face(s, cx, cy, kind) {
  const r = 6.5, body = ellipse(cx, cy, r, r);
  if (kind === 'joy') {
    s.fill(body, '#ffd83a').fill(and(body, not(ellipse(cx - 1, cy - 1.5, r, r))), '#e0a416');
    s.line(cx - 4, cy - 2, cx - 2, cy - 3, INK).dot(cx - 5, cy - 1, INK).line(cx + 1, cy - 3, cx + 3, cy - 2, INK).dot(cx + 4, cy - 1, INK);
    const m = and(ellipse(cx - 0.5, cy + 0.5, 4.5, 4.5), (x, y) => y > cy + 0.5);
    s.fill(m, '#8a1420'); s.line(cx - 4, cy + 1, cx + 3, cy + 1, '#ffffff');
    s.dots([[cx - 6, cy], [cx - 7, cy + 1], [cx - 7, cy + 2], [cx - 6, cy + 2], [cx + 5, cy], [cx + 6, cy + 1], [cx + 6, cy + 2], [cx + 5, cy + 2]], '#58b8ff');
  } else {
    s.fill(body, '#f04a3a').fill(and(body, not(ellipse(cx - 1, cy - 1.5, r, r))), '#b0222a').fill(and(body, (x, y) => y < cy - 3), '#d8324a');
    s.line(cx - 5, cy - 3, cx - 2, cy - 1, INK).line(cx + 4, cy - 3, cx + 1, cy - 1, INK);
    s.dots([[cx - 3, cy], [cx - 3, cy + 1], [cx + 2, cy], [cx + 2, cy + 1]], INK);
    s.line(cx - 3, cy + 4, cx - 1, cy + 3, INK).line(cx, cy + 3, cx + 2, cy + 4, INK);
  }
}
function cards() {
  const s = sprite(64, 56);
  const pivot = [32, 62];
  const card = (deg, back, backD, pip) => {
    const body = rot(rect(22, 20, 42, 50), pivot[0], pivot[1], deg);
    const inner = rot(rect(24, 22, 40, 48), pivot[0], pivot[1], deg);
    const edge = [];
    for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) if (body(x + 0.5, y + 0.5)) {
      if ([[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !body(x + dx + 0.5, y + dy + 0.5))) edge.push([x, y]);
    }
    s.fill(body, '#f4f1e8').fill(inner, back).fill(and(inner, not(rot(rect(26, 24, 38, 46), pivot[0], pivot[1], deg))), backD);
    s.fill(rot(ellipse(32, 34, 5, 5), pivot[0], pivot[1], deg), pip);
    s.dots(edge, INK);
  };
  card(-26, '#3a6ad8', '#2a4cb0', '#ffd83a');
  card(0, '#8a4ad8', '#6a30b0', '#ffd83a');
  card(26, '#28a878', '#1a8060', '#ffd83a');
  s.outline();
  face(s, 9, 9, 'joy');
  face(s, 54, 9, 'rage');
  return s.outline();
}

/* ---------- 4. FanGaME: a hanging core in a red cap, with a mustache ---------- */
function fangame() {
  const s = sprite(64, 64);
  const Wt = '#f0f0f4', Wd = '#b8bcd0', Wdd = '#8088a8', K = '#3a3450', Kd = '#2a2440', R = '#e8283a', Rd = '#a81830', Rl = '#ff6a70';
  // the arm it hangs from, off the top right
  s.fill(poly([[40, 26], [63, 6], [63, 16], [46, 32]]), K).fill(poly([[48, 28], [63, 14], [63, 16], [46, 32]]), Kd);
  s.fill(ellipse(46, 30, 7, 7), K).fill(ellipse(46, 30, 3, 3), Wdd);
  // body: a tall shell, tipped a little
  const shell = rot(ellipse(26, 36, 15, 22), 26, 36, 12);
  s.fill(shell, Wt).fill(and(shell, not(rot(ellipse(23, 33, 15, 22), 26, 36, 12))), Wd).fill(and(shell, not(rot(ellipse(20, 31, 15, 23), 26, 36, 12))), Wdd);
  // the dark face plate and the eye
  const plate = rot(rect(16, 26, 31, 48), 26, 36, 12);
  s.fill(and(plate, shell), K).fill(and(rot(rect(27, 26, 31, 48), 26, 36, 12), shell), Kd);
  s.fill(ellipse(22, 35, 4.2, 4.2), '#7a3a10').fill(ellipse(22, 35, 3, 3), '#ff9a1a').fill(ellipse(22, 35, 1.6, 1.6), '#fff08a');
  // mustache
  const st = or(ellipse(15, 46, 8, 4.2), ellipse(29, 48, 8, 4.2));
  s.fill(st, '#2a1c1c').fill(and(st, (x, y) => y < 45.5 + (x - 15) * 0.14), '#4a3434');
  s.fill(ellipse(7, 44, 2.2, 2.2), '#2a1c1c').fill(ellipse(37, 50, 2.2, 2.2), '#2a1c1c');
  // cap: dome, brim, badge
  const dome = and(rot(ellipse(27, 20, 17, 12), 27, 20, 12), (x, y) => y < 24 + (x - 27) * 0.2);
  s.fill(dome, R).fill(and(dome, not(rot(ellipse(24, 18, 17, 12), 27, 20, 12))), Rd).fill(rot(ellipse(20, 12, 5, 2), 27, 20, 12), Rl, [R]);
  const brim = rot(ellipse(15, 24, 13, 4), 15, 24, 10);
  s.fill(brim, R).fill(and(brim, (x, y) => y > 24 + (x - 15) * 0.17), Rd);
  s.fill(ellipse(21, 15, 5.2, 5.2), '#ffffff');
  s.dots([[19, 17], [19, 16], [19, 15], [19, 14], [20, 14], [21, 15], [22, 14], [23, 14], [23, 15], [23, 16], [23, 17]], R);
  return s.outline();
}

for (const [name, s] of Object.entries({ masks: masks(), megaphone: megaphone(), cards: cards(), fangame: fangame() })) {
  png(s, 1, new URL(`${name}.png`, import.meta.url));
  png(s, 6, new URL(`${name}@6x.png`, import.meta.url));
}
