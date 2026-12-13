/**
 * The water a wash leaves: drips that run down the post and beads that sit where the brush went
 * (`docs/plans/2026-12-12-suds-mass-design.md`, section 4; the arithmetic is the bench's `washMass` and `stepStage`).
 * Pure; `rnd` is the only chance. `stepWater` changes its lists in place because `suds.ts` holds them in its pool and
 * steps them every frame: a copy a frame would be garbage at the page's cap. It does not bound them; the pool does.
 */

/** A drop of dirty water running down the post. `born` is ms; `life` seconds; `v` px a second; `acc` px a second a second. */
export interface Drip { x: number; y: number; v: number; readonly acc: number; r: number; readonly born: number; life: number; readonly ph: number; readonly ph2: number }
/** A drop sitting where it was left. */
export interface Bead { readonly x: number; readonly y: number; readonly r: number; readonly born: number; readonly life: number }
/** Every drop's size is times DROP (the owner's 1.0); a bead over HEAVY × DROP in radius runs; a drip grows to at most MOST × DROP. */
export const DROP = 1;
export const HEAVY = 3.4;
export const MOST = 7.5;

const MAX_TRAVEL = 400;
const TAU = Math.PI * 2;

/** The water a wash from `from` to `to` leaves. `rate` is the drips' rate (the instance's 2). */
export function layWater(
  from: { readonly x: number; readonly y: number }, to: { readonly x: number; readonly y: number },
  brush: number, overInk: boolean, now: number, rate: number, rnd: () => number,
): { drips: Drip[]; beads: Bead[] } {
  const r = brush / 2;
  const d = Math.min(MAX_TRAVEL, Math.hypot(to.x - from.x, to.y - from.y) || 4);
  const drips: Drip[] = [], beads: Bead[] = [];
  if (rnd() < ((rate * d) / 150) * (overInk ? 1 : 0.35)) {
    drips.push({
      x: to.x + (rnd() - 0.5) * r * 0.9, y: to.y + r * 0.35,
      v: 10 + rnd() * 18, acc: 8 + rnd() * 22, r: (1.8 + rnd() * 1.6) * DROP,
      born: now, life: 1.8 + rnd() * 2.2, ph: rnd() * TAU, ph2: rnd() * TAU,
    });
  }
  /* Beads are left where the wash went: small ones that dry where they sit, and a few big enough to run. */
  if (rnd() < (rate * d) / 110) {
    const t = rnd();
    beads.push({
      x: from.x + (to.x - from.x) * t + (rnd() - 0.5) * r * 1.5,
      y: from.y + (to.y - from.y) * t + (rnd() - 0.5) * r * 1.5,
      r: (1 + rnd() ** 2 * 3.2) * DROP, born: now, life: 2.2 + rnd() * 2.6,
    });
  }
  return { drips, beads };
}

/** Where a drip ran in one step: a line `width` wide to add to the wet sheen. */
export interface Trail { readonly from: { readonly x: number; readonly y: number }; readonly to: { readonly x: number; readonly y: number }; readonly width: number }

/** `dt` seconds pass, ending at `now`. Changes both lists in place. `floor` is the height of the host's box. */
export function stepWater(drips: Drip[], beads: Bead[], now: number, dt: number, floor: number, rnd: () => number): Trail[] {
  const trails: Trail[] = [];
  /* A drip stalls and starts, wanders a little, thins as it leaves its trail, and takes up the beads it meets. */
  for (let i = drips.length - 1; i >= 0; i--) {
    const d = drips[i]!, age = (now - d.born) / 1000;
    if (age >= d.life || d.r < 0.7 || d.y > floor + 10) { drips.splice(i, 1); continue; }
    const n = Math.sin(age * 2.3 + d.ph) + Math.sin(age * 5.1 + d.ph * 1.7);
    const pace = Math.max(0.06, Math.min(1.7, 0.2 + 0.55 * (n + 1.1)));
    d.v += d.acc * dt * pace;
    const px = d.x, py = d.y;
    d.y += d.v * pace * dt;
    d.x += Math.sin(age * 3.1 + d.ph2) * 7 * pace * dt;
    d.r -= 0.22 * dt;
    if (pace < 0.35 && rnd() < 2.4 * dt) beads.push({ x: d.x, y: d.y - d.r, r: d.r * (0.45 + 0.3 * rnd()), born: now, life: 1.6 + rnd() * 2 });
    for (let j = beads.length - 1; j >= 0; j--) {
      const b = beads[j]!;
      // Only a bead below the drip is in its path: a drip runs down, and the bead it just left sits above it.
      if (b.y > d.y && Math.hypot(b.x - d.x, b.y - d.y) < b.r + d.r) {
        d.r = Math.min(MOST * DROP, Math.sqrt(d.r * d.r + b.r * b.r)); d.v += 10; d.life += 0.4; beads.splice(j, 1);
      }
    }
    if (d.r < 0.7) { drips.splice(i, 1); continue; }
    trails.push({ from: { x: px, y: py - d.r * 0.5 }, to: { x: d.x, y: d.y - d.r * 0.5 }, width: Math.max(1, d.r * 1.1) });
  }
  for (let i = beads.length - 1; i >= 0; i--) {
    const b = beads[i]!, age = (now - b.born) / 1000;
    if (age >= b.life) { beads.splice(i, 1); continue; }
    /* A bead too heavy to sit starts to run. */
    if (b.r > HEAVY * DROP && age > 0.5) {
      beads.splice(i, 1);
      drips.push({ x: b.x, y: b.y, v: 4, acc: 8 + rnd() * 18, r: b.r, born: now, life: 2 + rnd() * 2, ph: rnd() * TAU, ph2: rnd() * TAU });
    }
  }
  return trails;
}
