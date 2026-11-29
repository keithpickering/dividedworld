/**
 * Present For You's box (docs/plans/2026-11-27-season-two-cards-plan.md, Task 12; design sections 1.4, 6 and 9): a wrapped present drawn under the post's words, ribboned in the
 * Pepperoni ink, the same for every gift. It fills nothing: it is a small block after the words inside the content area, so no effect's frame is broken and nothing it holds covers a
 * reader's controls. The words are drawn exactly as they would be without it.
 *
 * The post's author has an Open button. Pressing it asks the database to open the box (`openGift`) while a short unwrap plays (none under reduced motion); on the answer the box is gone
 * and the gift is the page's to read (it lands as the giver's play, which the open's answer carries and the thread's channel brings too). A refusal is said in the database's words under the button and the box stays.
 * An answer that never came back is not guessed at: the box's own open Act is read (`cardEnds`, #1269 F5), which says whether it opened and, if the gift could not land, why. A gift that
 * could not land is said in a line that stays while the page does. Every other reader sees the line "A present for {author}" and no control.
 *
 * Nothing acts in a moment or in History: the box is drawn as it was and has no button, whoever the reader is said to be. A box whose open or end is known (`CardPlay.opened`,
 * `reversed`) draws nothing at all. Privacy: nothing here is computed from what the box holds, which this screen never has.
 */
import { useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ThreadCtx } from '../../../../engine/ui/thread/context.ts';
import { useMotionReduced } from '../../../../engine/ui/appearance.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { usePlayer } from '../../../../engine/ui/player.tsx';
import type { Id } from '../../../../engine/ui/data/api.ts';
import { endingSentence } from '../../../../engine/ui/log/lines.ts';
import { cardNameOf } from '../../../../engine/rules/card-names.ts';
import { faceOf, withCardEconomy } from '../../../../engine/ui/cards/faces.ts';
import { Postcard } from '../../../../engine/ui/cards/Postcard.tsx';
import { CARD_GONE_WHY } from '../../../../engine/ui/cards/marks.ts';
import type { CardPlay, CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { RefusalLine } from '../../../../engine/ui/glass/RefusalLine.tsx';
import { memoryOf, remember, type Entry, type Inside } from './memory.ts';
import './present.css';

/** How long the unwrap plays, ms. The same wait is the box's whole open under motion; under reduced motion there is none. */
export const UNWRAP_MS = 700;

export const STATE_YOURS = 'A present for you';
export const ENDS_YOURS = 'Ends when you open it.';
export const LOST_SHUT = 'No answer came back, and the box is still shut. Press Open to try again.';
export const LOST_UNREAD = 'No answer came back, and the box could not be checked. Press Open to check again.';
const forWords = (author: string): string => `A present for ${author}`;
const endsWords = (author: string): string => `Ends when ${author} opens it, or an admin ends it.`;
export const LANDED = 'You opened it, and it landed on this post.';
export const GIVEN_UNSEEN = "You opened it, and what was inside is yours: it's in your hand or your wardrobe.";
export const OPEN_NOTE = 'Once you open it, everyone can see what was inside.';
const gotCard = (name: string, was?: string): string => `You got ${endingSentence(name)} It's in your hand.${was === undefined ? '' : ` It was ${was} when it was wrapped.`}`;
const gotGear = (name: string): string => `You got ${endingSentence(name)} It's in your wardrobe.`;
/* A card that left the game while in the box went nowhere: card_leaves had already refunded or renamed the giver's copy (0463), so the line says only that. */
const returnedWords = (why: string | null, giver: string): string => why === CARD_GONE_WHY ? 'It held a card that has left the game.' : `It could not land${why ? `: ${why}` : ''}. It went back to ${giver}'s hand.`;

/** What an open came to: the gift landed, or went back with the words the refusal used. */
type Outcome = { readonly did: 'landed' | 'returned' | 'given'; readonly why: string | null };
/** What a given box held, as the open Act names it. */
const insideOf = (v: unknown): Inside | null => { const o = v as Record<string, unknown> | null; return o && typeof o.card === 'string' ? { card: o.card, ...(typeof o.became === 'string' ? { became: o.became } : {}) } : o && typeof o.gear === 'string' ? { gear: o.gear } : null; };
const outcomeOf = (payload: Readonly<Record<string, unknown>>): Outcome => ({ did: payload.did === 'returned' ? 'returned' : payload.did === 'given' ? 'given' : 'landed', why: typeof payload.why === 'string' && payload.why !== '' ? payload.why : null });

/** The wrapped box, small enough to sit under a line of words: a body, a lid, a ribbon and a bow, all of the card's ink. */
function Box() {
  return (
    <svg className="dw-present-art" viewBox="0 0 96 72" aria-hidden="true" focusable="false">
      <rect className="dw-present-body" x="10" y="32" width="76" height="36" rx="3" />
      <g className="dw-present-lid">
        <rect className="dw-present-top" x="5" y="22" width="86" height="14" rx="3" />
        <rect className="dw-present-ribbon" x="42" y="22" width="12" height="14" />
        <ellipse className="dw-present-bow" cx="38" cy="16" rx="12" ry="7" transform="rotate(-20 38 16)" />
        <ellipse className="dw-present-bow" cx="58" cy="16" rx="12" ry="7" transform="rotate(20 58 16)" />
        <circle className="dw-present-knot" cx="48" cy="19" r="5" />
      </g>
      <rect className="dw-present-ribbon" x="42" y="36" width="12" height="32" />
    </svg>
  );
}

/**
 * What a given box held, lifting out of it: the card's face or the gear's default view, placed against the box where it sat. It fills nothing. Under reduced motion it is shown at once, with no lift.
 */
function Reveal({ inside, lift }: { readonly inside: Inside; readonly lift: boolean }) {
  const { instance, settings, ui } = useKayfa();
  let picture = null;
  if ('card' in inside) {
    const rules = instance.cards.find((c) => c.key === (inside.became ?? inside.card));
    if (rules) picture = <Postcard face={faceOf(rules, ui.cards.find((c) => c.key === rules.key), withCardEconomy(instance.settings, settings.cardEconomy), ui.copy.cardKinds)} size="slot" />;
  } else {
    const shipped = ui.gear[inside.gear];
    const art = shipped?.views[shipped.default]?.art;
    if (art !== undefined) picture = <img src={art} alt="" draggable={false} />;
  }
  if (picture === null) return null;
  return <span className={`dw-present-reveal${lift ? ' is-lifting' : ''}`} aria-hidden="true">{picture}</span>;
}

export function PresentEffect({ post, plays, reader, moment, still, show, met, nameOf, children }: EffectProps) {
  const { api, instance } = useKayfa();
  /* Where a thread keeps its plays: absent outside one (a story's lone post), where the page's own read brings the gift. */
  const thread = useContext(ThreadCtx);
  const reduced = useMotionReduced();
  /* The boxes this screen has seen opened, whose place the page's own read has not yet taken, and the words under each box's button. */
  const { session } = usePlayer();
  const memory = memoryOf(api, session.account);
  const boxes = useSyncExternalStore((l) => { memory.listeners.add(l); return () => { memory.listeners.delete(l); }; }, () => memory.boxes);
  /* This post's boxes' entries only: another post's box, and what became of it, is not drawn here. */
  const mine = (id: Id): Entry | undefined => { const e = boxes.get(id); return e !== undefined && e.post === post.id ? e : undefined; };
  const setUnwrapping = (box: Id, to: boolean): void => remember(memory, box, post.id, (was) => ({ ...was, unwrapping: to }));
  const [problem, setProblem] = useState<{ readonly box: Id; readonly words: string } | null>(null);
  /* A box this screen opened leaves its place: focus goes to the line that says what became of it, so a keyboard or screen reader reader is not dropped on the page. */
  const said = useRef<HTMLDivElement>(null);
  /* Each box's own Open, so a refusal puts focus back on the box it came from. */
  const buttons = useRef(new Map<Id, HTMLButtonElement>());
  const entries = [...boxes].filter(([, e]) => e.post === post.id);
  const outcomes = entries.flatMap(([box, e]) => (e.said === null ? [] : [{ box, words: e.said, inside: e.inside }]));
  const moved = entries.some(([, e]) => e.moved);

  /* A box the page's own plays report opened has no more to remember but a returned gift's words. */
  useEffect(() => {
    /* The thread's channel can say the box is opened before this screen's own open has its answer: the entry of an open still out (unwrapping, nothing said yet) is kept for the answer to fill. */
    for (const p of plays) {
      const was = p.opened ? mine(p.id) : undefined;
      /* Only a change is written: every write is heard by this effect again. */
      if (was !== undefined && !(was.said === null && was.unwrapping) && !(was.said !== null && !was.gone && !was.unwrapping && !was.moved)) remember(memory, p.id, post.id, (e) => (e.said === null ? null : { ...e, gone: false, unwrapping: false, moved: false }));
    }
  }); // eslint-disable-line react-hooks/exhaustive-deps

  /* A box heard opened is still drawn while this screen's own open of it plays out (its unwrap), and goes with it. */
  const live: readonly CardPlay[] = plays.filter((p) => (!p.opened || mine(p.id)?.unwrapping === true) && !p.reversed && mine(p.id)?.gone !== true);
  const author = nameOf(post.character);
  const acts = reader.author && moment === null && !still;
  const shown = live.length > 0;

  /* The box is over: it goes after the unwrap, and a gift that went back says so. */
  /* What a given box held, named by the instance's rules: a card or gear it no longer lists is not named by its key, and the plain line says where it went. */
  const givenWords = (inside: Inside | null): string => {
    const name = inside === null ? undefined : 'card' in inside ? instance.cards.find((c) => c.key === (inside.became ?? inside.card))?.name : instance.gear.find((g) => g.key === inside.gear)?.name;
    /* A card renamed while the box waited is the new card in the hand; the old name is said only where the instance still remembers it (`formerly`). */
    const was = inside !== null && 'card' in inside && inside.became !== undefined ? cardNameOf(instance, inside.card) : undefined;
    return inside === null || name === undefined ? GIVEN_UNSEEN : 'card' in inside ? gotCard(name, was) : gotGear(name);
  };
  const finish = (play: CardPlay, outcome: Outcome, inside: Inside | null = null) => {
    const given = outcome.did === 'given';
    const line = outcome.did === 'returned' ? returnedWords(outcome.why, nameOf(play.caster)) : given ? givenWords(inside) : LANDED;
    remember(memory, play.id, post.id, (was) => ({ ...was, said: line, inside: given ? inside : null }));
    setProblem(null);
    /* Not cleared with this effect: the timer only writes to the memory, which whichever effect is mounted then reads. */
    const done = () => { if (memory.boxes.has(play.id)) remember(memory, play.id, post.id, (was) => ({ ...was, gone: true, unwrapping: false, moved: true })); };
    if (reduced) done(); else setTimeout(done, UNWRAP_MS);
  };

  const open = async (play: CardPlay) => {
    if (!acts || mine(play.id)?.unwrapping === true) return;
    setProblem(null);
    setUnwrapping(play.id, true);
    let answer;
    try { answer = await api.openGift(play.id); } catch { answer = undefined; }
    if (answer?.ok) {
      /* The gift the open answered with is added at once, so it shows though the thread's channel dropped; the channel's own copy lands in the same place. */
      if (answer.value.gift) thread?.plays.add([answer.value.gift]);
      const did = outcomeOf({ did: answer.value.did, why: answer.value.why });
      /* What was inside comes with the answer, from the open Act it carries; only an open whose answer was lost is read back (below). */
      finish(play, did, did.did === 'given' ? answer.value.inside : null);
      return;
    }
    if (answer !== undefined && !answer.uncertain) { setUnwrapping(play.id, false); setProblem({ box: play.id, words: answer.error }); return; }
    /* No answer: the open may have gone through, so read what the box's open Act says before anything more is offered. */
    try {
      const read = await api.cardEnds([play.id]);
      const found = read.find((a) => a.kind === 'open_gift' && a.payload.box === play.id);
      if (found) { finish(play, outcomeOf(found.payload), insideOf(found.payload.inside)); return; }
      setUnwrapping(play.id, false);
      setProblem({ box: play.id, words: LOST_SHUT });
    } catch {
      setUnwrapping(play.id, false);
      setProblem({ box: play.id, words: LOST_UNREAD });
    }
  };
  /* A refused or unread open leaves the box shut: the button was disabled while it was out, so focus is put back on it. */
  const problemOut = problem !== null && mine(problem.box)?.unwrapping === true;
  useEffect(() => { if (problem !== null && !problemOut) buttons.current.get(problem.box)?.focus(); }, [problem, problemOut]);
  useEffect(() => {
    if (!moved || !said.current) return;
    said.current.focus();
    for (const [box, e] of entries) if (e.moved) remember(memory, box, post.id, (was) => ({ ...was, moved: false }));
  }, [moved]); // eslint-disable-line react-hooks/exhaustive-deps
  const openRef = useRef(open);
  openRef.current = open;
  const first = live[0];

  /* The Lens says what the box is and how it ends; the author's Open is also its control. A moment says it with no control. */
  useEffect(() => {
    if (!shown || !first) { show(null); return; }
    const view: CardView = {
      progress: null, state: acts ? STATE_YOURS : forWords(author), ends: acts ? ENDS_YOURS : endsWords(author), yours: acts, notes: {},
      controls: acts ? [{ kind: 'press', label: 'Open', run: () => { void openRef.current(first); } }] : [],
    };
    show(view);
    return () => show(null);
  }, [shown, first?.id, acts, author, show]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (shown && moment === null && !still) met(); }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!shown && outcomes.length === 0) return <>{children}</>;
  return (
    <>
      {children}
      <div className="dw-present-slot">
        {live.map((play) => (
          <aside key={play.id} className={`dw-present${mine(play.id)?.unwrapping === true ? ' is-unwrapping' : ''}`} aria-label={acts ? STATE_YOURS : forWords(author)}>
            <Box />
            <div className="dw-present-words">
              <p className="dw-present-line">{acts ? STATE_YOURS : forWords(author)}</p>
              {acts && <p className="dw-present-note">{OPEN_NOTE}</p>}
              {acts && (
                <button type="button" className="dw-present-open" ref={(el) => { if (el) buttons.current.set(play.id, el); else buttons.current.delete(play.id); }} disabled={mine(play.id)?.unwrapping === true} onClick={() => void open(play)} aria-describedby={problem?.box === play.id ? `${play.id}-present-problem` : undefined}>Open</button>
              )}
              {problem?.box === play.id && <RefusalLine id={`${play.id}-present-problem`} className="dw-present-problem">{problem.words}</RefusalLine>}
            </div>
          </aside>
        ))}
        {outcomes.length > 0 && (
          <div role="status" tabIndex={-1} ref={said}>
            {outcomes.map((o) => (
              <div key={o.box} className="dw-present-outcome">
                {o.inside !== null && moment === null && <Reveal inside={o.inside} lift={!reduced} />}
                <p className="dw-present-said">{o.words}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
