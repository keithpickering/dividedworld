/** A picture's alternative text (docs/plans/2027-01-01-picture-descriptions-plan.md, Task 5): the player's own words, else what a machine says of it, else where it comes from. */
import type { PictureWords } from '../../system/pictures.ts';

/** A machine's words in the order they are said: what it shows, what moves, what is written in it. */
export function saidOf({ description, motion, words }: PictureWords): string {
  return [description, motion, words === '' ? '' : `Words in the picture: ${words}`].filter((part) => part !== '').join(' ');
}

function from(src: string): string {
  try { return `Image from ${new URL(src).hostname}`; } catch { return 'Image from another site'; }
}

export function altOf({ own, machine, src }: { readonly own?: string | undefined; readonly machine?: PictureWords | null | undefined; readonly src: string }): string {
  if (own !== undefined && own !== '') return own;
  return machine ? `Described by a machine: ${saidOf(machine)}` : from(src);
}
