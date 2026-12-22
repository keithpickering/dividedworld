/**
 * The byline a post is drawn under now. An author veil's play has the page read again, and that read brings the post under the stand-in while the card may still be in the air. A landing's
 * cover shuts on the post as it was (docs/plans/2026-12-16-play-landing-design.md, section 2), so until it has shut the post keeps the character and the postbit it was last drawn with,
 * from this screen's own memory: nothing is read for it. Everything else of the Act (an edit's words) is drawn as it is read. No other card's landing holds a byline.
 */
import { useMemo, useRef } from 'react';
import { usePlays, type Plays } from '../cards/plays.ts';
import { usePostLanding } from '../cards/useLanding.ts';
import { useKayfa } from '../context.tsx';
import type { Act } from '../data/api.ts';
import type { PostbitPerson } from '../postbit/Postbit.tsx';

interface Byline { readonly act: Act; readonly person: PostbitPerson | undefined }

export function useBylineNow(plays: Plays, act: Act, person: PostbitPerson | undefined): Byline {
  const { instance } = useKayfa();
  const here = usePlays(plays, act.id).plays;
  const { withheld } = usePostLanding(plays, act.id);
  const landing = here.some((p) => withheld.has(p.id) && instance.cards.some((c) => c.key === p.card && c.veil === 'author'));
  const last = useRef<Byline | null>(null);
  const was = landing && last.current !== null && last.current.act.character !== act.character ? last.current : null;
  if (was === null) last.current = { act, person };
  /* The same Act while nothing is held, and one new Act for a hold, so the post's memo is kept. */
  const drawn = useMemo(() => (was === null ? act : { ...act, character: was.act.character }), [was, act]);
  return { act: drawn, person: was === null ? person : was.person };
}
