/**
 * The refusal line (docs/plans/2026-11-28-refusal-sentences-design.md, sections 2.1 and 2.2): the one place a refusal is drawn, so every
 * one reads as a sentence whatever its source. The sources (SQL and edge texts, a screen's own words) stay as they are, and a prefix a
 * screen puts in front keeps working, because the sentence is made from the whole line.
 *
 * `sentence` changes casing and a final stop and nothing else: the first letter is capitalized when it is a lowercase letter and the text
 * does not open with the name of a mask the player plays, which keeps its own case; a period is added unless the text, trailing whitespace
 * trimmed, already ends in `.`, `!`, `?` or `…` (inside closing quotes or brackets or not). A sentence run through it again comes back the
 * same. Card keys and names are not among the names (the owner, #1315): a key opens a refusal only in quotes, which already keep it, a
 * display name is already capitalized, and the key `this` would otherwise keep hundreds of refusals that open with the word "this"
 * lowercase. The masks come from the player's own store, so they decide only the case of one letter in text the server already sent;
 * nothing is requested, sent or timed ("A response never proves a private fact"). The sign-in and admin screens, and a story, draw without
 * a player, so the masks are read where there is one.
 */
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { usePlayerIfAny } from '../player.tsx';
import { sentence } from './sentence.ts';
import { useCue } from './useCue.ts';

export { sentence };

type DataAttributes = { readonly [name: `data-${string}`]: string | number | boolean | undefined };

/** The names a refusal may open with that keep their case: the player's own masks, where there is a player. */
export function useRefusalNames(): readonly string[] {
  const characters = usePlayerIfAny()?.characters;
  return useMemo(() => (characters ?? []).map((c) => c.name), [characters]);
}

export function RefusalLine({ children, as = 'p', ...rest }: { readonly children: string | null; readonly as?: 'p' | 'div'; readonly className?: string; readonly id?: string } & DataAttributes): ReactNode {
  const names = useRefusalNames();
  const words = children === null ? '' : sentence(children, names);
  /* Its note: once as it comes with words (the ref keeps StrictMode's second effect from sounding it again), and again only after it has been empty. */
  const play = useCue();
  const sounded = useRef(false);
  const has = words !== '';
  useEffect(() => {
    if (!has) { sounded.current = false; return; }
    if (sounded.current) return;
    sounded.current = true;
    play('refusal');
  }, [has, play]);
  if (words === '') return null;
  const Tag = as;
  return <Tag role="alert" {...rest}>{words}</Tag>;
}
