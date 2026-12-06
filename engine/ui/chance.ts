/**
 * The one source of chance for the screens. This file is the only UI code that may read `Math.random` or
 * `crypto.getRandomValues`; every other draw reads the `chance` the `Kayfa` context carries.
 *
 * A player's screen gets `cryptoChance()`: real chance, computed from nothing about who anyone is. The end-to-end build
 * gets `fromAddress(location.search)`: a seeded source, so every page is the same page on every run unless a test names
 * another seed (`?seed=abc`) or lists the uint32 values `seed()` returns (`?seeds=1,2`). A unit test or story gets
 * `seededChance` from `test-world.tsx`.
 *
 * Engine code: it names no card and no instance.
 */

/** Where a screen draws from: `random()` is 0 up to, never including, 1; `seed()` is a uint32 for a seed a card keeps. */
export interface Chance {
  random(): number;
  seed(): number;
}

/**
 * A small seeded generator for the engine's layers: the same string always gives the same sequence, and nothing here
 * reads `Math.random`, so a post's foil and flakes look the same on every device and every visit.
 * The string is hashed (FNV-1a), then mixed per call; the shape is the approved bench's `rng`
 * (docs/research/2026-11-06-shine-bench).
 */
export function seededRng(seed: string): () => number {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
}

const UINT32 = 4294967296;

/** Real chance for a player's screen: backed by `crypto.getRandomValues`, and by `Math.random` only where crypto is absent. */
export function cryptoChance(): Chance {
  const word = (): number => {
    const webCrypto = globalThis.crypto;
    if (typeof webCrypto?.getRandomValues !== 'function') return Math.floor(Math.random() * UINT32);
    const one = new Uint32Array(1);
    webCrypto.getRandomValues(one);
    return one[0]!;
  };
  return { random: () => word() / UINT32, seed: word };
}

/** The same sequence for the same string. `seeds` are the values `seed()` returns first, in order; then the generator takes over. */
export function seededChance(seed: string, seeds: readonly number[] = []): Chance {
  const rng = seededRng(seed);
  let listed = 0;
  return {
    random: rng,
    seed: () => (listed < seeds.length ? seeds[listed++]! : Math.floor(rng() * UINT32)),
  };
}

/** A source whose `random()` is always 0: the board fixture's, where every pick is the first. */
export const zeroChance: Chance = { random: () => 0, seed: () => 0 };

/** The default seed of every end-to-end page. */
export const E2E_SEED = 'kb-e2e';

/**
 * The end-to-end build's source, from the page's address: `?fixture=boards` is `zeroChance`; otherwise a seeded source,
 * `?seed=<string>` naming the seed (default `kb-e2e`) and `?seeds=1,2,3` listing the uint32 values `seed()` returns first.
 * A malformed `seeds` throws, naming the parameter, because a test's fixture is wrong and that is said loudly.
 */
export function fromAddress(search: string): Chance {
  const params = new URLSearchParams(search);
  if (params.get('fixture') === 'boards') return zeroChance;
  const raw = params.get('seeds');
  let seeds: number[] = [];
  if (raw !== null) {
    seeds = raw.split(',').map((part) => (/^\d+$/.test(part) ? Number(part) : NaN));
    if (seeds.some((n) => !(n < UINT32))) throw new Error(`The "seeds" address parameter must be comma-separated uint32 values; got "${raw}".`);
  }
  return seededChance(params.get('seed') ?? E2E_SEED, seeds);
}
