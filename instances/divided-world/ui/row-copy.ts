/**
 * What a copy of a post's row takes and what it leaves, for the two pictures made of one: Tune It Out's station (tune-it-out/row-picture.ts) and Cut to Pieces' pieces (cut-to-pieces/still.ts).
 */
import { LOADING_MARK, SETTLING_MARK } from '../../../engine/ui/cards/settling.ts';

/**
 * What a copy never carries: an id is the row's alone, and the engine's marks say what the live row is doing (one copied would never be taken off). `data-dw-tune-set` gives the row the set's room and `data-dw-cut` holds it to
 * the puzzle's, and a picture is given its height by what draws it.
 */
export const NEVER: ReadonlySet<string> = new Set(['id', SETTLING_MARK, LOADING_MARK, 'data-dw-tune-set', 'data-dw-cut']);

/** What the row holds beside the post and draws over it for itself: the cover's own host, a cue's bubble (cards/Cue.tsx) and a play's landing (cards/Landing.tsx). None is the post, so none is in its picture. */
export const OVER_THE_SET = '.kb-row-cover, [data-kb-cue-slot], .kb-landing-flood, .kb-landing-layer';

/** What a shell takes of the element the row stands in: its class and its data. The post's number finds a post in the page (engine/ui/glass/back.ts), so it is taken only where `seq` asks. */
export const ofPlace = (name: string, seq = false): boolean => name === 'class' || (name.startsWith('data-') && (seq || name !== 'data-kb-seq') && !NEVER.has(name));

/**
 * `copy` inside an element with the class and the data of the element the row stands in: a place lays its row out by that (a thread's post is stacked by its article's layout, and on a phone). The stylesheet or the caller
 * gives the shell no box of its own, and nothing else of the place is in it.
 */
export function shellOf(place: Element | null, copy: Element, seq = false): HTMLElement {
  const shell = document.createElement('div');
  for (const { name, value } of place?.attributes ?? []) if (ofPlace(name, seq)) shell.setAttribute(name, value);
  shell.setAttribute('data-dw-shell', '');
  shell.append(copy);
  return shell;
}
