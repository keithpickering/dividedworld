/**
 * The refusal line (docs/plans/2026-11-28-refusal-sentences-design.md, sections 2.1 and 2.2): the one place a refusal is drawn, so every
 * one reads as a sentence whatever its source. The sources (SQL and edge texts, a screen's own words) stay as they are, and a prefix a
 * screen puts in front keeps working, because the sentence is made from the whole line.
 *
 * `sentence` changes casing and a final stop and nothing else: the first letter is capitalized when it is a lowercase letter and the text does
 * not open with a known name (a mask the player plays, a card's key or name), which keeps its own case; a period is added unless the text,
 * trailing spaces trimmed, already ends in `.`, `!`, `?` or `…`. A sentence run through it again comes back the same. The names come from the
 * player's own store and the instance's public rules, so they decide only the case of one letter in text the server already sent; nothing
 * is requested, sent or timed ("A response never proves a private fact"). The sign-in and admin screens, and a story, draw without a
 * player or an instance, so both are read where there is one.
 */
import { useMemo, type ReactNode } from 'react';
import { useKayfaIfAny } from '../context.tsx';
import { usePlayerIfAny } from '../player.tsx';

type DataAttributes = { readonly [name: `data-${string}`]: string | number | boolean | undefined };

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

/** The names a refusal may open with: the player's own masks and each card's key and name in the instance's rules, where there are any. */
export function useRefusalNames(): readonly string[] {
  const characters = usePlayerIfAny()?.characters;
  const cards = useKayfaIfAny()?.instance.cards;
  return useMemo(() => [
    ...(characters ?? []).map((c) => c.name),
    ...(cards ?? []).flatMap((c) => [c.key, c.name]),
  ], [characters, cards]);
}

export function RefusalLine({ children, as = 'p', ...rest }: { readonly children: string | null; readonly as?: 'p' | 'div'; readonly className?: string; readonly id?: string } & DataAttributes): ReactNode {
  const names = useRefusalNames();
  if (children === null || children === '') return null;
  const Tag = as;
  return <Tag role="alert" {...rest}>{sentence(children, names)}</Tag>;
}
