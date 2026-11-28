import type { Locator, Page } from '@playwright/test';
import { DIAL_STEP } from '../instances/divided-world/ui/tune-it-out/tuning.ts';

/**
 * Tune It Out's two dials, turned from the keyboard as a reader turns them (instances/divided-world/ui/tune-it-out/Dial.tsx): Page Up and Page Down by five steps, an arrow by one, Home and End to
 * the ends. The reader's station is theirs alone, in their browser (`readerMemory`, engine/ui/cards/reader-memory.ts: JSON under `kb-reader:<play>`), so a spec that wants to lock the set reads
 * it from there. Shared by e2e/season-two-cards.spec.ts and e2e/origin-effects.spec.ts, and not a spec, since a spec that imports another runs all of its tests too.
 */

/** What a reader keeps of their set (Cover.tsx's `Kept`). */
export interface KeptSet { readonly station: { readonly x: number; readonly y: number }; readonly dials: { readonly x: number; readonly y: number }; readonly channels: readonly { readonly x: number; readonly y: number }[] }

/** The set's place for a play, as the page's own browser storage holds it; null until the set has written it. */
export const keptSet = (page: Page, play: string): Promise<KeptSet | null> =>
  page.evaluate((id) => { try { const raw = localStorage.getItem(`kb-reader:${id}`); return raw === null ? null : (JSON.parse(raw) as KeptSet); } catch { return null; } }, play);

/** A dial's place from 0 to 1, as its slider reads it (a thousand places). */
export const dialAt = async (dial: Locator): Promise<number> => Number(await dial.getAttribute('aria-valuenow')) / 1000;

/** Whether the dial's set is past tuning (revealing or opened) or gone. */
const shutOrGone = (dial: Locator): Promise<boolean> =>
  dial.locator('xpath=ancestor::*[@data-dw-tune]').getAttribute('data-phase', { timeout: 500 }).then((phase) => phase !== 'tuning', () => true);

/**
 * Turns a dial to within `within` of `target` by keys alone, as a reader does: the presses to get there are worked out from one read of the slider (page keys by five steps, then arrows by one), pressed, and read again to correct
 * what was missed, so a turn is a few reads and not one for each press. Returns how many key presses it took.
 */
export async function turnDialTo(page: Page, dial: Locator, target: number, within = 0.012, step = DIAL_STEP): Promise<number> {
  if (await shutOrGone(dial)) return 0;
  await dial.focus();
  let presses = 0;
  for (let round = 0; round < 12; round++) {
    /* The set locks when both dials are within its tolerance (0.025), which can be before the second dial is turned at all, and a locked set takes no more turns. */
    if (round > 0 && (await shutOrGone(dial))) return presses;
    const diff = target - (await dialAt(dial));
    if (Math.abs(diff) <= within) return presses;
    const pages = Math.floor(Math.abs(diff) / (5 * step));
    const arrows = pages > 0 ? 0 : Math.max(1, Math.round(Math.abs(diff) / step));
    const up = diff > 0;
    for (let i = 0; i < pages; i++) await page.keyboard.press(up ? 'PageUp' : 'PageDown');
    for (let i = 0; i < arrows; i++) await page.keyboard.press(up ? 'ArrowRight' : 'ArrowLeft');
    presses += pages + arrows;
  }
  throw new Error(`the dial never reached ${target}: it reads ${await dialAt(dial)}`);
}

/** Turns both dials of the set in `scope` onto the reader's station for `play`, as a reader who found it would. */
export async function lockTheSet(page: Page, scope: Locator, play: string): Promise<void> {
  const kept = await keptSet(page, play);
  if (!kept) throw new Error(`the set kept no station for ${play}`);
  await turnDialTo(page, scope.getByRole('slider', { name: 'Fine tuning' }), kept.station.x);
  await turnDialTo(page, scope.getByRole('slider', { name: 'Vertical hold' }), kept.station.y);
}
