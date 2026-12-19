/**
 * The slot a place gives a moment's plate (docs/plans/2026-12-19-moment-plate-design.md, section 2.6).
 *
 * A moment is a play's frame laid over a post: a plate that names it ("As it landed", its time, Reset, the way back) and a ring around the bordered box that holds the post's words.
 * Where the thread shows a post, the engine knows both. A place that shows a post in a bordered box of its own (a spun thread's ORIGIN box, a place added later) owes the moment three things,
 * given here as one value:
 *
 * - `plate`: the element the plate is portaled into, which the place puts where the plate belongs, on the side of the box that meets the post, out of the box's flow so the plate never sits inside the words' area;
 * - `frame`: the bordered box the ring surrounds, which the engine marks `data-kb-moment`, so what an effect fills (the content area, "An effect fills the post, border to border") and what the ring surrounds are one box;
 * - `keep`: whether the page is what scrolls there. Where it is, the plate scrolls the page by its own height as it comes and goes (`MomentPlate`'s `keep`), so the post does not jump under the reader's eye; where
 *   an inner box scrolls, or nothing does, it is false.
 *
 * A place that gives none (`null`, the default) shows the moment without a plate slot: the plate renders where it stands, and the thread's own placing applies.
 */
import { createContext } from 'react';

export const MomentSlotCtx = createContext<{ readonly plate: HTMLElement | null; readonly frame: HTMLElement | null; readonly keep: boolean } | null>(null);
