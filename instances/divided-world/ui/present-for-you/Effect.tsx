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
import type { Id } from '../../../../engine/ui/data/api.ts';
import { plainRefusal } from '../../../../engine/ui/cards/faces.ts';
import type { CardPlay, CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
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
const returnedWords = (why: string | null, giver: string): string => `It could not land${why ? `: ${why}` : ''}. It went back to ${giver}'s hand.`;

/** What an open came to: the gift landed, or went back with the words the refusal used. */
type Outcome = { readonly did: 'landed' | 'returned'; readonly why: string | null };
const outcomeOf = (payload: Readonly<Record<string, unknown>>): Outcome => ({ did: payload.did === 'returned' ? 'returned' : 'landed', why: typeof payload.why === 'string' && payload.why !== '' ? payload.why : null });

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
 * What this screen has seen of its boxes' opens, kept outside the component. When the gift lands the post's effects nest anew (the gift's card wraps, or is wrapped by, this one), and React mounts
 * this effect afresh: state held in it, and the timer it set, are lost with the unwrap half played, and the box (which the page's own plays learn is opened only later) is drawn again with its Open.
 * One memory per backend (`api`), so a world, and a test, starts empty.
 */
interface Seen { readonly gone: ReadonlySet<Id>; readonly unwrapping: Id | null; readonly outcomes: readonly { readonly box: Id; readonly words: string }[]; readonly moved: boolean }
interface Memory { seen: Seen; readonly listeners: Set<() => void> }
const memories = new WeakMap<object, Memory>();
const memoryOf = (api: object): Memory => {
  let m = memories.get(api);
  if (!m) { m = { seen: { gone: new Set(), unwrapping: null, outcomes: [], moved: false }, listeners: new Set() }; memories.set(api, m); }
  return m;
};
const remember = (m: Memory, change: (was: Seen) => Seen): void => { m.seen = change(m.seen); for (const l of [...m.listeners]) l(); };

export function PresentEffect({ post, plays, reader, moment, still, show, met, nameOf, children }: EffectProps) {
  const { api } = useKayfa();
  /* Where a thread keeps its plays: absent outside one (a story's lone post), where the page's own read brings the gift. */
  const thread = useContext(ThreadCtx);
  const reduced = useMotionReduced();
  /* The boxes this screen has seen opened, whose place the page's own read has not yet taken, and the words under each box's button. */
  const memory = memoryOf(api);
  const { gone, unwrapping, outcomes, moved } = useSyncExternalStore((l) => { memory.listeners.add(l); return () => { memory.listeners.delete(l); }; }, () => memory.seen);
  const setUnwrapping = (to: Id | null): void => remember(memory, (was) => ({ ...was, unwrapping: to }));
  const [problem, setProblem] = useState<{ readonly box: Id; readonly words: string } | null>(null);
  /* A box this screen opened leaves its place: focus goes to the line that says what became of it, so a keyboard or screen reader reader is not dropped on the page. */
  const said = useRef<HTMLDivElement>(null);

  const live: readonly CardPlay[] = plays.filter((p) => !p.opened && !p.reversed && !gone.has(p.id));
  const author = nameOf(post.character);
  const acts = reader.author && moment === null && !still;
  const shown = live.length > 0;

  /* The box is over: it goes after the unwrap, and a gift that went back says so. */
  const finish = (play: CardPlay, outcome: Outcome) => {
    remember(memory, (was) => ({ ...was, outcomes: [...was.outcomes.filter((o) => o.box !== play.id), { box: play.id, words: outcome.did === 'returned' ? returnedWords(outcome.why, nameOf(play.caster)) : LANDED }] }));
    setProblem(null);
    /* Not cleared with this effect: the timer only writes to the memory, which whichever effect is mounted then reads. */
    const done = () => remember(memory, (was) => ({ ...was, gone: new Set([...was.gone, play.id]), unwrapping: was.unwrapping === play.id ? null : was.unwrapping, moved: true }));
    if (reduced) done(); else setTimeout(done, UNWRAP_MS);
  };

  const open = async (play: CardPlay) => {
    if (!acts || unwrapping !== null) return;
    setProblem(null);
    setUnwrapping(play.id);
    let answer;
    try { answer = await api.openGift(play.id); } catch { answer = undefined; }
    if (answer?.ok) {
      /* The gift the open answered with is added at once, so it shows though the thread's channel dropped; the channel's own copy lands in the same place. */
      if (answer.value.gift) thread?.plays.add([answer.value.gift]);
      finish(play, outcomeOf({ did: answer.value.did, why: answer.value.why }));
      return;
    }
    if (answer !== undefined && !answer.uncertain) { setUnwrapping(null); setProblem({ box: play.id, words: plainRefusal(answer.error) }); return; }
    /* No answer: the open may have gone through, so read what the box's open Act says before anything more is offered. */
    try {
      const read = await api.cardEnds([play.id]);
      const found = read.find((a) => a.kind === 'open_gift' && a.payload.box === play.id);
      if (found) { finish(play, outcomeOf(found.payload)); return; }
      setUnwrapping(null);
      setProblem({ box: play.id, words: LOST_SHUT });
    } catch {
      setUnwrapping(null);
      setProblem({ box: play.id, words: LOST_UNREAD });
    }
  };
  /* A refused or unread open leaves the box shut: the button was disabled while it was out, so focus is put back on it. */
  useEffect(() => { if (problem !== null && unwrapping === null) document.querySelector<HTMLButtonElement>('.dw-present-open')?.focus(); }, [problem, unwrapping]);
  useEffect(() => { if (moved && said.current) { said.current.focus(); remember(memory, (was) => ({ ...was, moved: false })); } }, [moved]); // eslint-disable-line react-hooks/exhaustive-deps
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
          <aside key={play.id} className={`dw-present${unwrapping === play.id ? ' is-unwrapping' : ''}`} aria-label={acts ? STATE_YOURS : forWords(author)}>
            <Box />
            <div className="dw-present-words">
              <p className="dw-present-line">{acts ? STATE_YOURS : forWords(author)}</p>
              {acts && (
                <button type="button" className="dw-present-open" disabled={unwrapping !== null} onClick={() => void open(play)} aria-describedby={problem?.box === play.id ? `${play.id}-present-problem` : undefined}>Open</button>
              )}
              {problem?.box === play.id && <p id={`${play.id}-present-problem`} className="dw-present-problem" role="alert">{problem.words}</p>}
            </div>
          </aside>
        ))}
        {outcomes.length > 0 && <div role="status" tabIndex={-1} ref={said}>{outcomes.map((o) => <p key={o.box} className="dw-present-said">{o.words}</p>)}</div>}
      </div>
    </>
  );
}
