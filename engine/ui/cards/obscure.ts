/**
 * What a post's effects cover of its words, as the engine holds it ("An obstacle blocks only what it sits on"; docs/plans/2026-11-29-obstacles-block-what-they-cover-design.md,
 * section 5). A card says what it covers with `EffectProps.obscure`; this is the per-post store of those covers, kept by card key, the context that hands them to whatever is
 * drawn inside the words (the press gate, the judging of the words, an effect that redraws them), and the record of which presses the gate judged covered.
 *
 * The store is pure and holds no DOM, so a test drives it with none. `PostEffects` makes one per post (as it makes the ink registry), `MomentEffects` and `VersionEffects` one each.
 */
import { createContext, useContext, useSyncExternalStore } from 'react';
import { WORDS_BOX } from './body.ts';
import type { Obscured } from './types.ts';

/** What the key of a picture's card begins with (`PostEffects`, under a rewind), so its cover does not take the place of the same card's played live. */
export const PAST_SLOT = 'past:';
/** What the key of the engine's own cover begins with, over a post whose card could not be drawn (unloaded.tsx), before the key that card's covers have: the card clears its own as it goes, and may do so after the engine has said this one, so the two never share a key. */
export const UNLOADED_SLOT = 'unloaded:';
/** The card a key is of. */
const cardOf = (key: string): string => [UNLOADED_SLOT, PAST_SLOT].reduce((k, slot) => (k.startsWith(slot) ? k.slice(slot.length) : k), key);

/** One post's covers, by card key. */
export interface Covers {
  /** A card's cover, or null once it covers nothing. The same cover again is no change and tells no one. */
  set(key: string, cover: Obscured | null): void;
  /** The covers now registered, in the order the cards first said one: a card that clears and covers again keeps its place. */
  all(): readonly Obscured[];
  /** The same covers with the key of the card that said each, in the same order: what the engine needs to name the card that hid a focused element (judging the words, Effects.tsx). */
  keyed(): readonly (readonly [string, Obscured])[];
  /** Hear every change; returns the way to stop. */
  subscribe(listener: () => void): () => void;
  /** What `useCovers` reads: the same object until a cover changes. */
  snapshot(): CoversNow;
}

/** The judge of a post's covers, as the quote and the copy ask it: where any card's cover is over a point (viewport px), as the covers stand when it is called. */
export function coveredAt(covers: Covers): (x: number, y: number) => boolean {
  return (x, y) => covers.all().some((c) => c.at(x, y));
}

/** The covers and a number that changes whenever any of them does (a cover set, replaced or cleared). */
export interface CoversNow { readonly covers: readonly Obscured[]; readonly version: number }

export function createCovers(): Covers {
  /* A key keeps the place it first took, even while it holds no cover, so the order is the cards' and not the order they last changed in. */
  const places = new Map<string, number>();
  const held = new Map<string, Obscured>();
  const listeners = new Set<() => void>();
  let now: CoversNow = { covers: [], version: 0 };
  const rebuild = () => {
    const covers = [...held.entries()].sort(([a], [b]) => places.get(a)! - places.get(b)!).map(([, cover]) => cover);
    now = { covers, version: now.version + 1 };
  };
  return {
    set(key, cover) {
      if ((held.get(key) ?? null) === cover) return;
      if (cover !== null && !places.has(key)) places.set(key, places.size);
      if (cover === null) held.delete(key); else held.set(key, cover);
      rebuild();
      for (const l of [...listeners]) l();
    },
    all: () => now.covers,
    keyed: () => [...held.entries()].sort(([a], [b]) => places.get(a)! - places.get(b)!).map(([key, cover]) => [cardOf(key), cover] as const),
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    snapshot: () => now,
  };
}

/** The post's covers store, provided around its words box; null outside one (the front door's sample, a screen that draws words without effects). */
export const CoversCtx = createContext<Covers | null>(null);

const NONE: CoversNow = { covers: [], version: 0 };
const NO_STORE: Covers = { set() {}, all: () => NONE.covers, keyed: () => [], subscribe: () => () => {}, snapshot: () => NONE };

/**
 * The covers on the post whose words this is drawn inside, and a version that changes whenever any of them does, for an effect or a redrawer inside the words to read. Outside one it
 * is no covers, always. A cover's own `version` (its `reading` changed) arrives as the card saying a new cover, so it bumps this too.
 */
export function useCovers(): CoversNow {
  const store = useContext(CoversCtx) ?? NO_STORE;
  return useSyncExternalStore(store.subscribe, store.snapshot, store.snapshot);
}

/** The covers store of the post whose words this is drawn inside (no covers, ever, outside one), for a redrawer of the words that judges them itself (judged.ts's `useJudgedWords`, Console Slog's terminal). */
export function useCoversStore(): Covers { return useContext(CoversCtx) ?? NO_STORE; }

/* The press events the gate judged covered: its pointer-down, and the mousedown, click and auxclick of the same press. A WeakSet, so an event nobody holds is forgotten. */
const covered = new WeakSet<Event>();

/** Mark an event as part of a press the gate judged covered (the press gate calls this; a card never does). */
export function markPressCovered(event: Event): void { covered.add(event); }

/** Whether the press behind this event was judged covered: an effect inside the words that acts on a pointer-down itself does nothing for a covered press. False for an event the gate never saw. */
export function pressCovered(event: Event): boolean { return covered.has(event); }

/* The covers of each post's words box, found by the box: a WeakMap, so a box that leaves the page takes its entry with it. */
const ofBox = new WeakMap<HTMLElement, Covers>();

/** Record `covers` as those of the words box `box` while it is drawn (`PostEffects` does, in `WordsBox` and `WordsIn`); returns the way to take it back, which is cleared on unmount. */
export function registerCovers(box: HTMLElement, covers: Covers): () => void {
  ofBox.set(box, covers);
  return () => { if (ofBox.get(box) === covers) ofBox.delete(box); };
}

/**
 * The covers of the post whose words `body` is (or is inside: the renderer's own `.kb-bb` sits inside the words box), or null for words drawn with no effects. What a selection quote and a copy
 * ask, so they leave out what the post's cards cover, as the reader sees it.
 */
export function coversOfBody(body: Element): Covers | null {
  for (let el: Element | null = body; el; el = el.parentElement) {
    const found = ofBox.get(el as HTMLElement);
    if (found) return found;
    if (el.hasAttribute(WORDS_BOX)) return null;
  }
  return null;
}
