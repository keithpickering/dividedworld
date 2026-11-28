import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useKayfa } from '../context.tsx';
import { useAhead } from '../composer/until.ts';
import type { Id } from '../data/api.ts';
import { useFeel } from './motion.ts';
import { markStamp, seenStamp } from './stamp-seen.ts';
import './ban-stamp.css';

/**
 * Bans claimed for a slam by a mounted stamp (its key: character and end). It is what makes two stamps of one ban in one commit slam once where
 * the memory cannot be written (BanStamp.test.tsx, "where the memory cannot be written"): there the second stamp's layout effect finds no
 * mark, only the claim. Where the memory works, the mark does the same job.
 */
const claimed = new Map<string, object>();

/**
 * The rubber stamp over a banned character's portrait (docs/plans/2026-11-27-ban-stamp-design.md, sections 2 and 3). It draws only while `until`
 * is ahead and drops itself when the clock passes it (`useAhead`), over the positioned parent that holds the portrait; the caller grays its own
 * portrait with the class `kb-banned`. It is decoration (`aria-hidden`): the ban is in words wherever the stamp is, and its word is drawn by the stylesheet from `data-word`, not held as text: axe's
 * label-content-name-mismatch (WCAG 2.5.3) reads on-screen text aria-hidden included, so a word in the DOM would be read with the avatar's letter beside it ("pbanned") as the visible label of the link the stamp sits in. `'mark'` is the frame alone,
 * for a portrait too small for letters.
 *
 * It slams the first time this browser draws the ban and under no motion setting Off. The decision is made in a layout effect, before paint:
 * the first stamp to claim the ban's key slams and marks it seen, and a second drawn in the same commit finds it claimed (or, where the store works, seen). A claim is released
 * when its stamp goes, and the memory (stamp-seen.ts) carries the rest. The claimant is a ref's object, so StrictMode's second run of the
 * effect finds its own claim.
 */
export function BanStamp({ character, until, size }: { readonly character: Id; readonly until: string | null | undefined; readonly size: 'large' | 'small' | 'mark' }) {
  const { api } = useKayfa();
  const ahead = useAhead(until);
  const motion = useFeel() !== null;
  const me = useRef<object>({});
  const key = until ? `${character}|${until}` : null;
  const live = ahead && key !== null;
  const [slamKey, setSlamKey] = useState<string | null>(null);

  useLayoutEffect(() => {
    if (!live || !motion || !until) return;
    const owner = claimed.get(key);
    if (owner === undefined && !seenStamp(character, until)) {
      claimed.set(key, me.current);
      markStamp(character, until, api.now());
      setSlamKey(key);
    }
  }, [live, motion, key, character, until, api]);
  useEffect(() => () => { if (key !== null && claimed.get(key) === me.current) claimed.delete(key); }, [key]);

  if (!live) return null;
  return (
    <span className="kb-ban-stamp" data-size={size} aria-hidden="true" {...(motion && slamKey === key ? { 'data-kb-slam': '' } : {})}>
      <span className="kb-ban-stamp-ink" {...(size === 'mark' ? {} : { 'data-word': 'BANNED' })} />
    </span>
  );
}
