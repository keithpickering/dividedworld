/**
 * `sentence`, the refusal line's rule (docs/plans/2026-11-28-refusal-sentences-design.md, sections 2.1 and 2.2), kept in plain TypeScript
 * apart from `RefusalLine.tsx` so the `.ts` modules that need a sentence (the card faces, the Lens's words) load without JSX.
 */
const LETTER = /\p{L}/u;

/** Whether `text` opens with `name`, followed by the end, a space or a non-letter ("bob" opens "bob: gone", not "bobby is here"). */
function opensWith(text: string, name: string): boolean {
  if (name === '' || !text.startsWith(name)) return false;
  const next = text.charAt(name.length);
  return next === '' || next === ' ' || !LETTER.test(next);
}

/** `text` as a sentence: its first lowercase letter capitalized unless it opens with one of `names`, and a stop added unless it ends in one. */
export function sentence(text: string, names: readonly string[]): string {
  const trimmed = text.replace(/ +$/, '');
  if (trimmed === '') return '';
  const first = trimmed.charAt(0);
  const capitalized = first !== first.toUpperCase() && !names.some((n) => opensWith(trimmed, n)) ? first.toUpperCase() + trimmed.slice(1) : trimmed;
  return /[.!?…]$/.test(capitalized) ? capitalized : `${capitalized}.`;
}
