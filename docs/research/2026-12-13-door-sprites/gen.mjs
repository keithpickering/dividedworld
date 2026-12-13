/**
 * Draft sprites for the front door's note: four pixel drawings, one for each line of how the game is played, in the manner of the
 * instance's Gabe sprite (a black outline around every part, flat fills, a hard band of shadow down the right and under, a few colors
 * to a material). Run: node gen.mjs (writes <name>.png at 1x and <name>@8x.png).
 */
import { INK, sprite, ellipse, rect, and, or, not, shift, poly, blob, frame, png } from './kit.mjs';

/* The palette: Gabe's pinks, blues, white and browns, and what the four subjects add. */
const C = {
  white: '#ebf4fd', whiteS: '#b3c1e0', whiteD: '#7d8bb5', pure: '#ffffff',
  yellow: '#ffd23c', yellowS: '#f09a1e', yellowD: '#c96a14', yellowH: '#fff3a0',
  red: '#e8304a', redS: '#b01a3c', redD: '#7a1030', redH: '#ff8a96',
  pink: '#fba6be', pinkS: '#f3779a', pinkD: '#d93f63',
  blue: '#4271c7', blueS: '#2b487e', blueH: '#8fb3f5',
  tear: '#7ccaf5', tearS: '#4a9ae0',
  green: '#3fb078', greenS: '#267a5a',
  grey: '#6a6f8a', greyS: '#454a66', greyD: '#2a2c40', greyH: '#9aa0bd',
  brown: '#8d6f60', brownS: '#4b4746', hair: '#3a2a26', hairH: '#6a4e44',
  amber: '#ff9a1a', amberD: '#a8500e', amberH: '#ffe27a',
};

/* ---------- 1. masks: a big grin and an awesome face ---------- */
function awesome() {
  const s = sprite(80, 64), f = frame(56, 29, 10);
  const body = f.in(ellipse(0, 0, 18.5, 18.5));
  s.fill(body, C.yellow);
  s.fill(and(body, not(f.in(ellipse(-2.5, -2.5, 18.5, 18.5)))), C.yellowS);
  s.fill(and(body, not(f.in(ellipse(-1, -1, 18.5, 18.5)))), C.yellowD);
  s.stroke(f.ps([[-14, -6], [-11, -11], [-6, -14]]), C.yellowH);
  // mouth: a flat top, a deep round bottom
  const mouth = f.in(and(ellipse(0, 1, 13.5, 13), (x, y) => y > 1.5));
  s.fill(mouth, C.redD);
  s.fill(and(mouth, f.in(ellipse(1, 15, 8, 6.5))), C.pinkS);
  s.fill(and(mouth, f.in(ellipse(0, 15.5, 5.5, 4))), C.pink);
  s.rim(mouth, INK);
  // eyes: tall whites, pupils rolled up
  for (const [ex, ey] of [[-7, -8], [6, -9]]) {
    const eye = f.in(ellipse(ex, ey, 3.6, 5.2));
    s.fill(eye, C.pure).rim(eye, INK);
    s.fill(f.in(ellipse(ex + 0.6, ey - 2, 1.7, 2.3)), INK);
    s.stroke(f.ps([[ex - 4, ey - 7.5], [ex, ey - 9.5], [ex + 4, ey - 8]]), INK);
  }
  // the ribbon it would tie on with
  const rib = blob([[72, 22], [77, 15], [79, 19], [76, 25], [79, 32], [76, 33], [73, 28]]);
  const back = sprite(80, 64).fill(rib, C.red).fill(and(rib, (x, y) => y > 25), C.redS).outline();
  return back.stamp(s.outline());
}

function grin() {
  const s = sprite(80, 64), f = frame(25, 35, -8);
  const head = f.in(blob([[-17, -9], [-13, -18], [-2, -22], [10, -20], [17, -11], [19, 2], [16, 13], [8, 21], [-4, 22], [-13, 17], [-19, 6]]));
  s.fill(head, C.white);
  s.fill(and(head, not(shift(head, -3, -2))), C.whiteS);
  s.fill(and(head, not(shift(head, -1, -1))), C.whiteD);
  // sketch hatching in the shadow, as the drawing it comes from is hatched
  s.fill(and(head, not(shift(head, -5, -4)), (x, y) => (Math.floor(x) + Math.floor(y)) % 4 === 0), C.whiteS, [C.white]);
  // the grin: corners pulled up and back, two rows of teeth
  const up = (x) => -1 + 5 * (1 - (x / 16.5) ** 2);
  const lo = (x) => -1 + 18 * (1 - (Math.abs(x) / 16.5) ** 2.4);
  const mouth = f.in((x, y) => Math.abs(x) < 16.5 && y > up(x) && y < lo(x));
  s.fill(mouth, C.pure);
  s.fill(and(mouth, f.in((x, y) => y > lo(x) - 2.2 && Math.abs(x) < 12)), C.whiteS);
  const mid = (x) => (up(x) + lo(x)) / 2 + 1.5 * (1 - (x / 16.5) ** 2);
  const midPts = []; for (let x = -16; x <= 16; x += 4) midPts.push(f.p([x, mid(x)]));
  s.stroke(midPts, C.whiteD, { only: [C.pure, C.whiteS] });
  for (const tx of [-12, -8, -4, 0, 4, 8, 12]) s.line(...f.p([tx, up(tx)]), ...f.p([tx * 0.92, lo(tx)]), C.whiteD, [C.pure, C.whiteS]);
  s.rim(mouth, INK);
  // cheeks bunched up over the corners
  s.stroke(f.ps([[-17, -4], [-19, 0], [-17, 4]]), INK).stroke(f.ps([[17, -5], [19.5, -1], [18, 3]]), INK);
  s.stroke(f.ps([[-6, 19.5], [0, 20.5], [6, 19]]), C.whiteD);
  // brows knotted, eyes screwed shut
  s.stroke(f.ps([[-15, -13], [-9, -12], [-3, -8]]), INK, { thick: true }).stroke(f.ps([[15, -15], [9, -13], [3, -8]]), INK, { thick: true });
  s.stroke(f.ps([[-1, -13], [0, -10]]), INK).stroke(f.ps([[-5, -15], [-3, -12]]), C.whiteD).stroke(f.ps([[4, -16], [2, -12]]), C.whiteD);
  s.stroke(f.ps([[-14, -6], [-9, -8], [-4, -5]]), INK).stroke(f.ps([[4, -5], [9, -9], [14, -7]]), INK);
  s.stroke(f.ps([[-12, -4], [-8, -5]]), C.whiteD).stroke(f.ps([[7, -5], [11, -6]]), C.whiteD);
  s.stroke(f.ps([[-1, -6], [1, -3], [-1, -2]]), INK);
  // tears of joy at the outer corners
  for (const [tx, ty, d] of [[-15.5, -3.5, -1], [15.5, -4.5, 1]]) {
    const tear = f.in(or(ellipse(tx, ty, 2.2, 2.6), ellipse(tx + d * 0.8, ty + 3, 1.3, 1.6)));
    s.fill(tear, C.tear, [C.white, C.whiteS, C.whiteD]).dot(...f.p([tx - 0.5, ty - 1]), C.pure, [C.tear]);
  }
  const rib = blob([[8, 24], [3, 17], [1, 21], [4, 27], [1, 33], [4, 35], [8, 30]]);
  const back = sprite(80, 64).fill(rib, C.blue).fill(and(rib, (x, y) => y > 27), C.blueS).outline();
  return back.stamp(s.outline());
}

const masks = () => sprite(80, 64).stamp(awesome()).stamp(grin());

/* ---------- 2. megaphone with action lines ---------- */
function megaphone() {
  const W = 84, H = 72, f = frame(31, 44, -22);
  // the grip, behind the horn
  const grip = sprite(W, H);
  const g = f.in(blob([[-11, 4], [-4, 5], [-3, 22], [-6, 25], [-12, 24], [-13, 12]]));
  grip.fill(g, C.grey).fill(and(g, not(shift(g, -2.5, -1))), C.greyS).fill(f.in(rect(-13, 8, -2, 10)), C.greyS, [C.grey]);
  const trig = f.in(blob([[-3, 9], [2, 10], [1, 14], [-3, 14]]));
  grip.fill(trig, C.red).outline();
  // the mouthpiece
  const back = sprite(W, H);
  const cyl = f.in(or(rect(-26, -7, -16, 7), ellipse(-26, 0, 3, 7)));
  back.fill(cyl, C.white).fill(and(cyl, f.in((x, y) => y > 2)), C.whiteS).fill(and(cyl, f.in((x, y) => y > 5)), C.whiteD);
  back.fill(f.in(ellipse(-26.5, 0, 1.6, 4.5)), C.greyD).outline();
  // the horn
  const horn = sprite(W, H);
  const cone = f.in(poly([[-17, -6.5], [17, -21], [17, 21], [-17, 6.5]]));
  const slope = (x) => 6.5 + ((x + 17) / 34) * 14.5;
  horn.fill(cone, C.red);
  horn.fill(and(cone, f.in((x, y) => y > slope(x) * 0.28)), C.redS);
  horn.fill(and(cone, f.in((x, y) => y > slope(x) * 0.72)), C.redD);
  horn.fill(and(cone, f.in((x, y) => y < -slope(x) * 0.5 && y > -slope(x) * 0.78)), C.redH);
  // a white band round the horn
  const band = and(cone, f.in((x) => x > 3 && x < 7.5));
  horn.fill(band, C.white).fill(and(band, f.in((x, y) => y > slope(x) * 0.28)), C.whiteS).fill(and(band, f.in((x, y) => y > slope(x) * 0.72)), C.whiteD);
  horn.outline();
  // the bell: a white rim round a dark throat
  const bell = sprite(W, H);
  const rim = f.in(ellipse(18, 0, 7.5, 22.5));
  bell.fill(rim, C.white).fill(and(rim, not(shift(rim, -1.5, -2.5))), C.whiteS);
  const throat = f.in(ellipse(18.5, 0, 5, 18.5));
  bell.fill(throat, C.redS).fill(and(throat, shift(throat, -2, 3)), C.redD).fill(f.in(ellipse(17, 1, 1.8, 6)), INK);
  bell.rim(throat, INK).outline();
  const s = sprite(W, H).stamp(grip).stamp(back).stamp(horn).stamp(bell);
  // action lines: wedges thrown off the bell
  const lines = sprite(W, H);
  const wedge = (deg, r0, r1, half) => { const a = (deg * Math.PI) / 180, o = f.p([20, 0]); const at = (r, off) => [o[0] + Math.cos(a) * r - Math.sin(a) * off, o[1] + Math.sin(a) * r + Math.cos(a) * off]; return poly([at(r0, -half), at(r1, -half * 0.35), at(r1, half * 0.35), at(r0, half)]); };
  for (const [deg, r0, r1, half] of [[-80, 26, 33, 1.5], [-54, 15, 27, 2.1], [-22, 13, 27, 2.3], [10, 15, 27, 2.1], [36, 26, 33, 1.5]]) lines.fill(wedge(deg, r0, r1, half), C.yellow);
  return s.stamp(lines.outline());
}

/* ---------- 3. a fan of cards, with a laughing and an angry face over it ---------- */
const star = (n, r0, r1, turn = -90) => poly(Array.from({ length: n * 2 }, (_, i) => { const a = ((turn + (i * 180) / n) * Math.PI) / 180, r = i % 2 ? r1 : r0; return [Math.cos(a) * r, -39 + Math.sin(a) * r]; }));
const STAR = star(5, 7, 3);
const SPARK = star(4, 7.5, 2.8);
const SPLAT = or(ellipse(0, -39.5, 5, 4), ellipse(-4.5, -41.5, 2.2, 2), ellipse(4.5, -37, 2.4, 2), ellipse(5.5, -43.5, 1.3, 1.3), ellipse(-5, -35, 1.5, 1.8), ellipse(1, -33.5, 1.2, 2), ellipse(-7.5, -38, 1, 1));
function card(deg, tone, toneS, toneH, emblem, emblemColor) {
  const s = sprite(76, 68), f = frame(38, 76, deg);
  const round = (x0, y0, x1, y1, r) => and(rect(x0, y0, x1, y1), not(or(...[[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([cx, cy]) => and((x, y) => Math.abs(x - cx) < r && Math.abs(y - cy) < r, not(ellipse(cx + (cx === x0 ? r : -r), cy + (cy === y0 ? r : -r), r, r)))))));
  const body = f.in(round(-12, -56, 12, -22, 3));
  const panel = f.in(round(-9.5, -53.5, 9.5, -24.5, 2));
  s.fill(body, C.white).fill(and(body, not(shift(body, -1.5, -1))), C.whiteS);
  s.fill(panel, tone).fill(and(panel, not(shift(panel, -2, -2))), toneS);
  s.fill(and(panel, f.in((x, y) => y < -52 || x < -8)), toneH, [tone]);
  // the emblem, turned with the card
  s.fill(and(panel, f.in(emblem)), emblemColor);
  return s.outline();
}
function emoji(kind, cx, cy, deg) {
  const s = sprite(76, 68), f = frame(cx, cy, deg), r = 8, body = f.in(ellipse(0, 0, r, r));
  if (kind === 'joy') {
    s.fill(body, C.yellow).fill(and(body, not(f.in(ellipse(-1.5, -1.5, r, r)))), C.yellowS);
    s.stroke(f.ps([[-6, -2], [-4, -4], [-2, -2]]), INK).stroke(f.ps([[1, -2], [3, -4], [5, -2]]), INK);
    const m = f.in(and(ellipse(0, 0.5, 5.5, 5.5), (x, y) => y > 0.5));
    s.fill(m, C.redD).fill(and(m, f.in((x, y) => y < 2.6)), C.pure).fill(and(m, f.in(ellipse(0, 6, 3, 2))), C.pinkS).rim(m, INK);
    for (const d of [-1, 1]) { const t = f.in(or(ellipse(d * 7.5, 0.5, 2, 2.2), ellipse(d * 8.2, 3, 1.4, 1.8))); s.fill(t, C.tear).fill(and(t, f.in((x, y) => y > 2.5)), C.tearS); }
  } else {
    s.fill(body, C.red).fill(and(body, f.in((x, y) => y > 1)), '#f2603a').fill(and(body, not(f.in(ellipse(-1.5, -1.5, r, r)))), C.redS);
    s.stroke(f.ps([[-6, -4], [-2, -1.5]]), INK, { thick: true, smooth: false }).stroke(f.ps([[5, -4], [1, -1.5]]), INK, { thick: true, smooth: false });
    s.fill(f.in(or(ellipse(-3.5, 0.8, 1.3, 1.5), ellipse(2.8, 0.8, 1.3, 1.5))), INK);
    s.stroke(f.ps([[-3, 5], [-0.5, 3.5], [2.5, 5]]), INK);
  }
  return s.outline();
}
function cards() {
  const s = sprite(76, 68);
  s.stamp(card(-27, C.blue, C.blueS, C.blueH, STAR, C.pure));
  s.stamp(card(0, C.pinkD, '#a02850', C.pinkS, SPARK, C.yellowH));
  s.stamp(card(27, C.green, C.greenS, '#7fd8a0', SPLAT, INK));
  s.stamp(emoji('joy', 11, 12, -14)).stamp(emoji('rage', 65, 12, 14));
  return s;
}

/* ---------- 4. FanGaME: a hanging core in a red cap, with a mustache ---------- */
function fangame() {
  const W = 76, H = 76;
  // the arm it hangs from
  const arm = sprite(W, H);
  const beam = poly([[50, 36], [72, 8], [76, 8], [76, 20], [58, 44]]);
  arm.fill(beam, C.grey).fill(and(beam, not(shift(beam, -3, -2))), C.greyS).line(55, 34, 73, 11, C.greyH);
  const joint = ellipse(53, 42, 9.5, 9.5);
  arm.fill(joint, C.grey).fill(and(joint, not(shift(joint, -2.5, -2.5))), C.greyS).fill(ellipse(53, 42, 5.5, 5.5), C.greyD).fill(ellipse(53, 42, 2.5, 2.5), C.greyH);
  arm.rim(ellipse(53, 42, 5.5, 5.5), INK);
  for (const t of [0.3, 0.55, 0.8]) arm.line(52 + 22 * t - 1, 38 - 28 * t - 3, 52 + 22 * t + 7, 38 - 28 * t + 4, INK, [C.grey, C.greyS, C.greyH]);
  const strut = sprite(W, H), rod = poly([[58, 50], [74, 30], [76, 30], [76, 35], [61, 53]]);
  strut.fill(rod, C.greyH).fill(and(rod, not(shift(rod, -1.5, -1))), C.grey).fill(ellipse(60, 51, 3, 3), C.greyS).outline();
  const armAll = sprite(W, H).stamp(strut).stamp(arm.outline());
  arm.px.forEach((row, y) => row.forEach((_, x) => { row[x] = armAll.px[y][x]; }));
  // the shell
  const f = frame(30, 45, 10), shell = sprite(W, H);
  const body = f.in(blob([[-14, -14], [-9, -24], [0, -27], [10, -24], [15, -13], [16, 4], [13, 17], [6, 25], [-4, 25], [-11, 18], [-15, 4]]));
  shell.fill(body, C.white).fill(and(body, not(shift(body, -4, -2))), C.whiteS).fill(and(body, not(shift(body, -1.5, -1))), C.whiteD);
  shell.stroke(f.ps([[-12, -10], [-13, 2], [-10, 14]]), C.pure, { only: [C.white] });
  // the slot its eye sits in
  const slot = f.in(blob([[-7, -17], [0, -19], [6, -17], [7, 0], [6, 17], [0, 19], [-7, 17], [-8, 0]]));
  shell.fill(and(slot, body), C.greyD).fill(and(slot, body, not(shift(slot, 2, 1))), C.greyS).rim(and(slot, body), INK);
  shell.stroke(f.ps([[9, -20], [11, -8], [11, 8], [9, 19]]), C.whiteD, { only: [C.white, C.whiteS] });
  const e = f.p([-0.5, -2]);
  shell.fill(ellipse(e[0], e[1], 5.6, 5.6), INK).fill(ellipse(e[0], e[1], 4.6, 4.6), C.amberD).fill(ellipse(e[0], e[1], 3.4, 3.4), C.amber).fill(ellipse(e[0] - 0.3, e[1] - 0.3, 1.9, 1.9), C.amberH).dot(e[0] - 1.5, e[1] - 1.5, C.pure);
  shell.outline();
  // the mustache: two bushy sweeps, curled at the tips
  const st = sprite(W, H), m = frame(28, 57, 8);
  const half = (d) => m.in(blob([[0, -3], [d * 6, -5], [d * 13, -3], [d * 18, -5], [d * 21, -8], [d * 22, -4], [d * 19, 2], [d * 12, 5], [d * 5, 4], [0, 1]]));
  const both = or(half(-1), half(1));
  st.fill(both, C.hair).fill(and(both, not(shift(both, 0, 2.5))), C.hairH);
  for (const d of [-1, 1]) for (const k of [5, 9, 13]) st.stroke(m.ps([[d * k, -3], [d * (k + 2), 1], [d * (k + 1), 4]]), INK, { only: [C.hair] });
  st.stroke(m.ps([[0, -3], [0, 1]]), INK);
  st.outline();
  // the cap
  const cap = sprite(W, H), c = frame(29, 21, 8);
  const dome = c.in(blob([[-17, 4], [-16, -6], [-9, -14], [2, -16], [12, -12], [18, -3], [19, 6], [8, 8], [-6, 7]]));
  cap.fill(dome, C.red).fill(and(dome, not(shift(dome, -4, -3))), C.redS).fill(and(dome, not(shift(dome, -1.5, -1))), C.redD);
  cap.stroke(c.ps([[-12, -6], [-7, -11], [-1, -13]]), C.redH);
  cap.outline();
  const brimL = sprite(W, H);
  const brim = c.in(blob([[-24, 9], [-20, 4], [-8, 3], [4, 5], [8, 9], [0, 12], [-14, 13]]));
  brimL.fill(brim, C.red).fill(and(brim, not(shift(brim, 0, -2.5))), C.redS).stroke(c.ps([[-20, 6], [-10, 5], [0, 6]]), C.redH, { only: [C.red] }).outline();
  cap.stamp(brimL);
  const badge = c.in(ellipse(-4, -4, 6, 6));
  cap.fill(badge, C.pure).fill(and(badge, not(shift(badge, -1.5, -1.5))), C.whiteS).rim(badge, INK);
  const [bx, by] = c.p([-4, -4]);
  cap.art(['#...#', '##.##', '#.#.#', '#...#', '#...#'], Math.round(bx) - 3, Math.round(by) - 3, { '#': C.red });
  return sprite(W, H).stamp(arm).stamp(shell).stamp(st).stamp(cap);
}

for (const [name, s] of Object.entries({ masks: masks(), megaphone: megaphone(), cards: cards(), fangame: fangame() })) {
  png(s, 1, new URL(`${name}.png`, import.meta.url));
  png(s, 8, new URL(`${name}@8x.png`, import.meta.url));
}
