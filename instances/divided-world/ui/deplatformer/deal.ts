/**
 * What a Deplatformer tower is dealt (docs/plans/2027-01-01-deplatformer-plan.md, Task 2): which tower a seed comes to, its reactions and its ads.
 * Pure: no DOM, clock or Math.random. All of it is by the seed alone, so that every reader is dealt the same.
 */
import { chance, climbing, DEPTH, platformsFor, shuffled, SPIN_PLACED_AS, THICK, toEnd, tower, type Kind, type Platform, type Tower } from './tower.ts';
import { readingUp } from './words.ts';

export interface Kinded { readonly key: string; readonly quadrant: string | null }
/** A reaction on a platform: where in the platform's own frame, and whether that is the side a hop lands on (`lx` below 0). */
export interface Item { readonly platform: number; readonly kind: string; readonly lx: number; readonly lz: number; readonly near: boolean }
/** An ad's window on a platform; `n` counts them from 0. */
export interface AdSpot { readonly platform: number; readonly n: number; readonly lx: number; readonly lz: number }
/** Whether a tower can be climbed one way, found a slice at a time: null where it cannot. */
export type Judge = (w: Tower) => Generator<void, number | null>;

/** The bot's climb in 3D, and the reader's in words. */
const JUDGES: readonly Judge[] = [climbing, readingUp];
/** How many towers are tried before one is made that can be climbed. */
const TRIES = 20;
/** One past the greatest seed a tower is dealt again by. */
const SEEDS = 2147483648;
/** What sets each of a tower's runs of chance apart from the others. */
const AGAIN_SALT = 101, ITEM_SALT = 17, AD_SALT = 9;

function* passes(w: Tower, judges: readonly Judge[]): Generator<void, boolean> {
  for (const judge of judges) if ((yield* judge(w)) === null) return false;
  return true;
}

/** Every platform made a still one of a size both judges get up. */
function slabbed(w: Tower): Tower {
  const slab = ({ blocks, pegs, ...p }: Platform): Platform => ({ ...p, kind: 'slab', d: DEPTH, h: THICK, w: p.kind === 'spin' ? SPIN_PLACED_AS : p.w });
  return { ...w, platforms: w.platforms.map(slab) };
}

/** `dealt` a slice at a time. The judges are handed in only so that a test can make every try fail. */
export function* dealing(seed: number, length: number, judges: readonly Judge[] = JUDGES): Generator<void, Tower> {
  const count = platformsFor(length);
  const next = chance(seed + AGAIN_SALT);
  for (let n = 0; n < TRIES; n++) {
    const w = tower(n === 0 ? seed : Math.floor(next() * SEEDS), count);
    if (yield* passes(w, judges)) return w;
  }
  return slabbed(tower(seed, count));
}

export function dealt(seed: number, length: number): Tower {
  return toEnd(dealing(seed, length));
}

/** How far across a platform's width a reaction may stand (half of it either side of the middle), and how far from the middle of its depth. */
const ACROSS = 0.45, ASIDE = 0.27;

export function itemsOn(w: Tower, kinds: readonly Kinded[]): readonly Item[] {
  const next = chance(w.seed + ITEM_SALT);
  const quadrants = [...new Set(kinds.flatMap((k) => (k.quadrant === null ? [] : [k.quadrant])))];
  if (!quadrants.length) return [];
  /* A group holds each quadrant once, and a quadrant's bag each of its kinds once, so neither a quadrant nor a kind is rarer. */
  let group: string[] = [];
  const bags = new Map<string, string[]>();
  return w.platforms.slice(1, -1).map((p, i) => {
    if (!group.length) group = shuffled(quadrants, next);
    const quadrant = group.pop()!;
    let bag = bags.get(quadrant);
    if (!bag?.length) {
      bag = shuffled(kinds.filter((k) => k.quadrant === quadrant).map((k) => k.key), next);
      bags.set(quadrant, bag);
    }
    const kind = bag.pop()!;
    const lx = (next() - 0.5) * ACROSS * p.w;
    /* Turn about, in two rows. */
    const lz = (i % 2 ? ASIDE : -ASIDE) * p.d;
    return { platform: p.id, kind, lx, lz, near: lx < 0 };
  });
}

/** Whether an ad stands on a kind of platform: not on one that would carry it off, drop it or turn it over. */
const HOLDS_AD: Record<Kind, boolean> = { slab: true, lift: true, slide: true, sink: true, spin: true, belt: false, bridge: false, roll: false, tick: false };
/** An ad is this far along its platform from the middle, as a share of the width. */
const AD_ALONG = 0.08;
/** The first ad is on this platform or the next, and each after it this many on. */
const FIRST_AD = 2, AD_EVERY = 3;

export function adsOn(w: Tower): readonly AdSpot[] {
  const out: AdSpot[] = [];
  let due = FIRST_AD + Math.floor(chance(w.seed + AD_SALT)() * 2);
  for (const p of w.platforms.slice(0, -1)) {
    if (p.id < due || !HOLDS_AD[p.kind]) continue;
    out.push({ platform: p.id, n: out.length, lx: AD_ALONG * p.w, lz: 0 });
    due = p.id + AD_EVERY;
  }
  return out;
}
