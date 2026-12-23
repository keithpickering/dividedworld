/**
 * The byline a post is drawn under now.
 *
 * Under a rewind drawn with an author veil in its picture (`useDrawnRewind`), the post is signed by the view's stand-in: `person` is the stand-in's postbit, read by the thread's own read of people, and none
 * until it is in, never the author's. The Act stays the post's own, so what goes by who wrote it (Edit, links, quotes, reactions) goes on reading the author, and `own` is the author's postbit for what
 * names them in earnest (a report).
 *
 * An author veil's play has the page read again, and that read brings the post under the stand-in while the card may still be in the air. A landing's cover shuts on the post as it was
 * (docs/plans/2026-12-16-play-landing-design.md, section 2), so until it has shut the post keeps the character and the postbit it was last drawn with, from this screen's own memory: nothing is read for
 * it. Everything else of the Act (an edit's words) is drawn as it is read. No other card's landing holds a byline.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { rewindStandIn, usePlays, type Plays } from '../cards/plays.ts';
import { useDrawnRewind } from '../cards/standing.ts';
import { usePostLanding } from '../cards/useLanding.ts';
import { useKayfa } from '../context.tsx';
import type { Act, Id } from '../data/api.ts';
import type { PostbitPerson } from '../postbit/Postbit.tsx';
import { useThread } from './context.ts';

interface Byline { readonly act: Act; readonly person: PostbitPerson | undefined; readonly own: PostbitPerson | undefined }

/** The postbit of a character the page's own read may not have brought (a rewind's stand-in), read by the thread's own read where it is not held; undefined until it is, and for none. */
function useRead(character: Id | null): PostbitPerson | undefined {
  const { personOf, know } = useThread();
  const person = personOf?.(character);
  const unread = character !== null && person === undefined;
  const [, redraw] = useState(0);
  useEffect(() => {
    if (!unread || !know) return;
    let live = true;
    void know([character]).then(() => { if (live) redraw((n) => n + 1); });
    return () => { live = false; };
  }, [unread, character, know]);
  return person;
}

export function useBylineNow(plays: Plays, act: Act, own: PostbitPerson | undefined): Byline {
  const { instance } = useKayfa();
  const here = usePlays(plays, act.id).plays;
  const { withheld } = usePostLanding(plays, act.id);
  const rewound = useDrawnRewind(plays, act.id);
  const standIn = rewound === null ? null : rewindStandIn(rewound, instance.cards);
  const read = useRead(standIn);
  const person = standIn === null ? own : read;
  const landing = here.some((p) => withheld.has(p.id) && instance.cards.some((c) => c.key === p.card && c.veil === 'author'));
  const last = useRef<Byline | null>(null);
  const was = landing && last.current !== null && last.current.act.character !== act.character ? last.current : null;
  if (was === null) last.current = { act, person, own };
  /* The same Act while nothing is held, and one new Act for a hold, so the post's memo is kept. */
  const drawn = useMemo(() => (was === null ? act : { ...act, character: was.act.character }), [was, act]);
  return was === null ? { act: drawn, person, own } : { act: drawn, person: was.person, own: was.own };
}
