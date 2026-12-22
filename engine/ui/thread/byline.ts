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

interface Byline<A extends Act | undefined> { readonly act: A; readonly person: PostbitPerson | undefined }

export function useBylineNow<A extends Act | undefined>(plays: Plays, act: A, person: PostbitPerson | undefined): Byline<A> {
  const { instance } = useKayfa();
  const id = act?.id ?? '';
  const here = usePlays(plays, id).plays;
  const { withheld } = usePostLanding(plays, id);
  const landing = here.some((p) => withheld.has(p.id) && instance.cards.some((c) => c.key === p.card && c.veil === 'author'));
  const last = useRef<Byline<A>>({ act, person });
  const was = last.current;
  const held = landing && was.act?.id === id && was.act.character !== act?.character;
  if (!held) last.current = { act, person };
  const character = was.act?.character ?? null;
  const drawn = useMemo(() => (held ? { ...act, character } as A : act), [held, act, character]);
  return { act: drawn, person: held ? was.person : person };
}
