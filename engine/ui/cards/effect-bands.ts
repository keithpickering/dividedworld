/**
 * The bands a card's pieces are drawn in (docs/plans/2026-12-18-effect-bands-design.md, section 3). A piece that is drawn outside the
 * words (a head, a sign, a splat, a curtain) lies in one of six bands, bottom to top: `ground` under the words, then `surface`,
 * `thrown`, `air`, `reach` and `screen` over them. The words themselves are the content area's own flow, between `ground` and `surface`.
 * `reach` holds what a reader catches or presses on the post, over everything the engine lifts, a spun thread's ORIGIN box among it
 * (thread.css, 35), and under the tape: a piece a reader must reach is never under something else on the post (the owner, #1911).
 *
 * The engine owns one layer for each band in each content area (the box `body.ts` finds), and a slot in the layer for each piece; the
 * card renders its piece into its slot. A z-index on each piece cannot do this: a wrap above a piece that starts a stacking context of
 * its own (a `filter`, a `transform`, as Steel Chair's dent, Time Machine and the foil do) traps the piece under its neighbors, whatever
 * number it carries. A piece in a layer of the area is never inside another card's wrap, so no card's CSS can trap it.
 *
 * A layer is made when its first slot is asked for and taken away with its last, so a post with no effect outside its words has none.
 * Slots carry no z-index and each isolates, so nothing inside one reaches past it: their order in the layer is their paint order (`beneath` first, then the play's `playedAt`, its id, the
 * piece's name). Asking again for the same band, play and piece returns the same slot and counts a hold; each `dropSlot` gives one back.
 * Nothing is kept on the area itself: a slot's key and holds live in WeakMaps here, and the layer is found by its `data-kb-band`.
 * The hook that finds the area for a card's host is `useBand` (Task 2); this file touches no card and no instance.
 */
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import type { Id } from '../data/api.ts';
import { bodyOf } from './body.ts';

/** The bands an effect's piece can be drawn in, bottom to top. The words are the content area's own flow, between `ground` and `surface`. */
export type EffectBand = 'ground' | 'surface' | 'thrown' | 'air' | 'reach' | 'screen';

export const EFFECT_BANDS: readonly EffectBand[] = ['ground', 'surface', 'thrown', 'air', 'reach', 'screen'];

/** Each band layer's z-index in its content area. */
export const BAND_Z: Readonly<Record<EffectBand, number>> = { ground: -1, surface: 10, thrown: 20, air: 30, reach: 37, screen: 40 };

/** Which piece a slot is for: the play (its id and its `playedAt`), the piece's name where one play draws two pieces in one band, and `beneath` for a card drawn lowest in its band. */
export interface SlotKey {
  readonly play: Id;
  readonly at: string;
  readonly piece?: string;
  readonly beneath?: boolean;
}

/** The key each live slot was made with, and the holds on it; a removed slot is in neither, which is how a stale drop is told. */
const keys = new WeakMap<HTMLElement, SlotKey>();
const holds = new WeakMap<HTMLElement, number>();

const SIDES = ['top', 'right', 'bottom', 'left'] as const;

function overlay(el: HTMLElement): void {
  el.style.position = 'absolute';
  for (const side of SIDES) el.style[side] = '0px';
  el.style.pointerEvents = 'none';
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The slots' order in a layer: `beneath` first, then `at`, then `play`, then `piece` with an absent one before any name. */
function before(a: SlotKey, b: SlotKey): boolean {
  if (!!a.beneath !== !!b.beneath) return !!a.beneath;
  const order = cmp(a.at, b.at) || cmp(a.play, b.play) || Number(a.piece !== undefined) - Number(b.piece !== undefined) || cmp(a.piece ?? '', b.piece ?? '');
  return order < 0;
}

function layerOf(area: HTMLElement, band: EffectBand): HTMLElement | null {
  for (const child of Array.from(area.children)) if (child.getAttribute('data-kb-band') === band) return child as HTMLElement;
  return null;
}

/** `band`'s layer in `area`, made if there is none: `ground` first in the area, the others after its flow. */
function layerIn(area: HTMLElement, band: EffectBand): HTMLElement {
  let layer = layerOf(area, band);
  if (layer === null) {
    layer = area.ownerDocument.createElement('div');
    layer.setAttribute('data-kb-band', band);
    overlay(layer);
    layer.style.zIndex = String(BAND_Z[band]);
    if (band === 'ground') area.insertBefore(layer, area.firstChild);
    else area.appendChild(layer);
  }
  return layer;
}

/** The slot in `layer` with `key`'s play and piece, and the slot `key` goes before (null for the end); `skip` is left out of both. */
function findIn(layer: HTMLElement, key: SlotKey, skip: HTMLElement | null = null): { same: HTMLElement | null; after: HTMLElement | null } {
  let after: HTMLElement | null = null;
  for (const child of Array.from(layer.children) as HTMLElement[]) {
    const have = keys.get(child);
    if (have === undefined || child === skip) continue;
    if (have.play === key.play && have.piece === key.piece) return { same: child, after: null };
    if (after === null && before(key, have)) after = child;
  }
  return { same: null, after };
}

/** The slot for `key` in `band` of `area`, made (with the band's layer) if there is none. Asking again for the same band, play and piece returns the same element and counts one more hold. */
export function bandSlot(area: HTMLElement, band: EffectBand, key: SlotKey): HTMLElement {
  const layer = layerIn(area, band);
  const { same, after } = findIn(layer, key);
  if (same !== null) {
    holds.set(same, (holds.get(same) ?? 0) + 1);
    return same;
  }
  const slot = area.ownerDocument.createElement('div');
  slot.setAttribute('data-kb-band-slot', '');
  slot.setAttribute('data-kb-play', key.play);
  if (key.piece !== undefined) slot.setAttribute('data-kb-piece', key.piece);
  overlay(slot);
  /* A slot is a stacking context of its own (with no z-index), so a z-index a card sets inside its piece (Whoops!'s ink, the engine's `data-kb-effect-ink`
     lift, a chair over a chair) orders that piece's parts and never reaches past its slot: the slots' order in the layer is their paint order. */
  slot.style.isolation = 'isolate';
  keys.set(slot, key);
  holds.set(slot, 1);
  layer.insertBefore(slot, after);
  return slot;
}

/**
 * Moves a live slot, the same element with its key and its holds, into `band`'s layer of `area`, in its order there, and takes away the layer it left
 * if that is empty. What a card portaled into the slot moves with it and is not remounted (a canvas keeps its pixels, an observer its target). Where
 * `area` already holds the slot it stays. Where `area`'s layer has a slot of the same play and piece already, the two are not merged: the moved one
 * goes beside it, since each holder gives back the element it holds. A slot held by two components moves for both: a takeover moves all it holds,
 * so two holders of one band, play and piece are inside it together.
 */
function moveSlot(slot: HTMLElement, area: HTMLElement, band: EffectBand): void {
  const key = keys.get(slot);
  const from = slot.parentElement;
  if (key === undefined || from?.parentElement === area) return;
  const layer = layerIn(area, band);
  const { same, after } = findIn(layer, key, slot);
  layer.insertBefore(slot, same !== null ? same.nextSibling : after);
  if (from !== null && from.childElementCount === 0) from.remove();
}

/** Drops one hold on a slot `bandSlot` returned. The slot is removed when its holds reach zero, and its layer when the layer has no slot left. A drop on a slot already removed does nothing. */
export function dropSlot(slot: HTMLElement): void {
  const held = holds.get(slot);
  if (held === undefined) return;
  if (held > 1) {
    holds.set(slot, held - 1);
    return;
  }
  holds.delete(slot);
  keys.delete(slot);
  const layer = slot.parentElement;
  slot.remove();
  if (layer !== null && layer.childElementCount === 0) layer.remove();
}

/**
 * Where a takeover has put the words it wraps, for the effects inside it (design section 3.1; issue #1910). A takeover that moves the words'
 * element without remounting what it holds (Stick Around lifts it into its view with `appendChild`) provides a value that changes when it moves
 * them, and `useBand` moves the slot it holds when the value changes. The value means nothing to the engine but its change; the default is the
 * place no takeover has moved.
 */
export const BandPlace = createContext<unknown>(null);

/**
 * The slot for `key` in `band` of the content area `host` stands in (`bodyOf`, engine/ui/cards/body.ts), or in `host`'s own element where it
 * stands in none (no area above it, or a row's layer or cover between). Null until the host is mounted, and while `key` is null. The slot is
 * state, so it arrives with the re-render after the first commit that has both. It is dropped when the component unmounts, when `key` becomes
 * null, and when `band`, `key.play` or `key.piece` change: a new one is asked for first, and the old is dropped only once the new one is
 * committed, so no committed value is null across the change and a piece portaled into the old slot is in the new one before the old goes.
 * `key.at` and `key.beneath` are read when the slot is asked for, and a change to them alone asks for nothing. The area is found when the slot
 * is asked for, and a host that moves is followed when a takeover says it moved (`BandPlace`): the slot itself moves, the same element with its
 * holds, so the piece portaled into it is not remounted. A host lifted into a view that is no area has its slot moved into its own element, and
 * one put back has it moved into the area's layer again. A host moved by nothing that says so is not followed, though a host element that is
 * replaced (or mounted late) is asked for again.
 *
 * A card whose plays on a post share one world (Steel Chair's chairs) asks for one slot for all of them with `useSharedBand` below, which
 * keys the slot by the earliest play and keeps it for the effect's life.
 *
 * The effect that asks runs after every commit and asks only when what it asked for (the host element, the band, the play and the piece) has
 * changed, since a ref's element changes without a render to say so. A change of place alone is a move, made in a layout effect, so the slot is
 * with the words before the browser paints them where they went: the takeover moves the words from the first thing inside them, whose layout
 * effect runs before those of the effects after it. The asking effect is not the one that gives back on unmount: a cleanup that ran before the
 * next ask would drop the old slot first. The held slot is in a ref, and the unmount effect drops it, so StrictMode's mount, cleanup, mount leaves
 * one hold.
 */
export function useBand(host: RefObject<HTMLElement | null>, band: EffectBand, key: SlotKey | null): HTMLElement | null {
  const place = useContext(BandPlace);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const held = useRef<HTMLElement | null>(null);
  const retired = useRef<HTMLElement[]>([]);
  const askedFor = useRef<readonly unknown[] | null>(null);

  /* Only the place changed: the takeover moved the host, and the slot it holds goes with it, the same element, so the piece in it stays mounted. */
  useLayoutEffect(() => {
    const el = host.current;
    const was = askedFor.current;
    if (el === null || key === null || held.current === null || was === null || was[4] === place) return;
    if (![el, band, key.play, key.piece].every((v, i) => v === was[i])) return;
    askedFor.current = [...was.slice(0, 4), place];
    moveSlot(held.current, bodyOf(el) ?? el, band);
  });

  useEffect(() => {
    const el = host.current;
    const want = el === null ? null : key;
    const now = [el, band, want?.play, want?.piece, place];
    const was = askedFor.current;
    if (was !== null && now.every((v, i) => v === was[i])) return;
    askedFor.current = now;
    const next = want === null ? null : bandSlot(bodyOf(el!) ?? el!, band, want);
    const old = held.current;
    held.current = next;
    /* The same element again (a replaced host in the same area) came with one more hold: give it back now, since no new state will commit. */
    if (old !== null && old === next) dropSlot(old);
    else if (old !== null) retired.current.push(old);
    setSlot(next);
  });

  useEffect(() => {
    const old = retired.current;
    retired.current = [];
    for (const s of old) dropSlot(s);
  }, [slot]);

  useEffect(
    () => () => {
      const old = [...retired.current, ...(held.current === null ? [] : [held.current])];
      held.current = null;
      retired.current = [];
      askedFor.current = null;
      for (const s of old) dropSlot(s);
    },
    [],
  );

  return slot;
}

/** A play as a shared slot reads it: its id and when it was played. */
export interface PlayAt {
  readonly id: Id;
  readonly playedAt: string;
}

/** The key of a slot shared by `plays`: the earliest of them by `playedAt`, then by id, and `piece` where one is named. Null with no play. */
export function earliestKey(plays: readonly PlayAt[], piece?: string): SlotKey | null {
  let first: PlayAt | null = null;
  for (const p of plays) if (first === null || cmp(p.playedAt, first.playedAt) < 0 || (p.playedAt === first.playedAt && cmp(p.id, first.id) < 0)) first = p;
  if (first === null) return null;
  return piece === undefined ? { play: first.id, at: first.playedAt } : { play: first.id, at: first.playedAt, piece };
}

/**
 * One slot in `band` for all of a card's plays on the post, for an effect that draws them in one world (design section 3.2; issue #1912): Steel
 * Chair's chairs share one physics run and stand over each other by depth, which one slot for each play would cut apart. The slot is keyed by the
 * earliest of `plays` when the first is given, so it stands among other cards' slots where that play does, and it is kept for the effect's life:
 * a play that comes later, runs out or is reversed never moves it, since moving it would draw the whole world again. `useBand` holds it, so it is
 * followed where a takeover moves the host, and it goes when the effect unmounts. Null until a play is given. `piece`, like the plays, is read
 * once, when the slot is first keyed.
 */
export function useSharedBand(host: RefObject<HTMLElement | null>, band: EffectBand, plays: readonly PlayAt[], piece?: string): HTMLElement | null {
  const anchor = useRef<SlotKey | null>(null);
  if (anchor.current === null) anchor.current = earliestKey(plays, piece);
  return useBand(host, band, anchor.current);
}
