/**
 * A play's moment on the post (docs/plans/2026-11-03-effect-history-design.md, section 4, as docs/plans/2026-11-16-playable-moments-design.md replaces its still mode): the post as it
 * read when the play landed, with every play on it then as each stood, drawn in place of the post's live body when a reader presses As it landed in the play's Lens row, and in the
 * ORIGIN box of a thread spun from the play. **A moment is playable** (design, sections 1 to 4): each effect drawn in it starts from the state it had then (`PlayMoment`'s saved
 * states, the post's version then, the plays then) and runs as it runs on a live post, taking input, moving and sounding, at the moment's own time, which does not advance
 * (`EffectProps.moment`). Nothing a reader does in it is saved or sent, and it is as it landed again on Reset (the frame remounts each effect from the moment's states, so chairs fly
 * again, a tail types in again and ink is back), on Back to now, and on a reload. The moment itself is read once for the page (`useMomentRead`, kept by the Lens store) and never changes;
 * what a reader does inside it is their own screen's, nothing is broadcast, and the log is unchanged.
 *
 * The frame is a plate (docs/plans/2026-12-19-moment-plate-design.md, sections 2.1 to 2.7; docs/plans/2026-12-19-moment-plate-plan.md): glass laid on a board post, in plain words and
 * never in character. The plate is a one-line caption ("As it landed", its time, Reset, Back to now, "Nothing you do here is saved.") in the play's ink (`inkOf`), or its card's
 * alignment's color, and it stands outside the post's row, so no effect or cover on the row touches it and Back to now is always reachable. What the post's words wear is not
 * masked or restyled: the effect draws as it was live, border to border in the content area.
 * The place gives the frame a slot (`MomentSlotCtx`: a thread's post, the front door's staged post, an ORIGIN box, Stick Around's view): the plate is portaled into the slot's plate element, and the slot's frame wears the edge's mark
 * (`data-kb-moment` and `--kb-moment-ink`, which the instance's hold ring reads), the ring around the plate and the box together. A frame that is the box's content (no way back: a play-spun
 * ORIGIN box) is framed by the box and its own head, so it marks nothing and has no edge; the box's foot (`listInto`) keeps only the facts about the play (what became of it, the plays
 * on the post then, what wasn't recorded), with no note, since the plate says that nothing done here is saved. Every place that shows a moment gives a slot; a frame with none (a place not yet given one) falls back to drawing its plate in its own flow above its words and no edge.
 */
import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useKayfa } from '../context.tsx';
import type { Act, Id, PlayMoment } from '../data/api.ts';
import { MomentEffects, inkOf, momentParts, useOnInk } from './Effects.tsx';
import { useLensStore, type LensStore } from './Lens.tsx';
import { MomentPlate } from './MomentPlate.tsx';
import { MomentSlotCtx } from './moment-slot.tsx';
import type { CardPlay, CardView, EffectPlace } from './types.ts';
import './moment.css';

/** A moment as it is being read: loading, failed (with a way to ask again), or read. */
export type MomentRead =
  | { readonly status: 'loading' }
  | { readonly status: 'failed'; readonly retry: () => void }
  | { readonly status: 'read'; readonly moment: PlayMoment | null };

/**
 * A moment, read once for the page (the Lens store keeps it under `key`: a play's id for a play's moment, a spin's for a spin's) by `load`,
 * and not again however often it is shown.
 */
export function useMomentRead(key: Id, load: () => Promise<PlayMoment | null>): MomentRead {
  const store = useLensStore();
  const kept = useSyncExternalStore(store.subscribe, () => store.kept(key));
  const [failed, setFailed] = useState(0);
  const [asked, setAsked] = useState(0);
  /* The reader is the caller's closure, new each render; the read is of `key`, so it is asked for the key and not for each new closure. */
  const loader = useRef(load);
  loader.current = load;
  useEffect(() => {
    if (kept !== undefined) return;
    let gone = false;
    store.readMoment(key, () => loader.current()).catch(() => { if (!gone) setFailed((n) => n + 1); });
    return () => { gone = true; };
  }, [store, key, kept, asked]);
  const retry = useCallback(() => setAsked((n) => n + 1), []);
  if (kept !== undefined) return { status: 'read', moment: kept };
  return failed > asked ? { status: 'failed', retry } : { status: 'loading' };
}

/**
 * The frame a moment is drawn in: its words, and its plate. `back` is Back to now's press (none in an ORIGIN box, whose moment is its content: the box frames it and the frame marks
 * nothing); `own` (what became of the play itself) and `named` are what the box's foot says (`listInto`); `unrecorded` says what else was on the post then wasn't recorded.
 */
export function MomentFrame({ play, at, read, back, backLabel = 'Back to now', bare = false, reset, run = 0, label = 'As it landed', own = null, named, unrecorded, listInto, frame, children }: {
  /** `none`: the read answered that the play is no play on a post, which a play on a post never is. */
  readonly play: CardPlay; readonly read: MomentRead['status'] | 'none';
  readonly back?: (() => void) | undefined;
  /** What the press that goes back says ("Back to now" for a moment; the present's frame goes back to the rewind). */
  readonly backLabel?: string;
  /** The frame is no moment: the plate does not say "Nothing you do here is saved" (the present is the post itself). */
  readonly bare?: boolean;
  /** Reset's press (design section 4): the plate's. In an ORIGIN box the head draws its own Reset, and the plate only says the status. */
  readonly reset?: (() => void) | undefined;
  /** How many times the moment has been reset: above 0, the plate says "As it landed again." out loud, to a screen reader only. */
  readonly run?: number;
  /** What the frame calls the moment: "As it landed" for a play's, "As it was spun" for a spin's. */
  readonly label?: string;
  /** The moment's time; none while it is not known (a spin's moment before it is read), and then the plate names none. */
  readonly at?: string | undefined;
  readonly own?: string | null; readonly named: readonly string[]; readonly unrecorded: boolean;
  /** Where the facts about the play stand: an element (an ORIGIN box's foot) they are portaled into, null while that element is not there yet (nothing is drawn, so nothing arrives late in the box's content area), and left out where there is no foot. */
  readonly listInto?: HTMLElement | null | undefined;
  /** The frame's element, for a control inside it to give focus to (Try again's answer). */
  readonly frame?: RefObject<HTMLDivElement | null>;
  readonly children: ReactNode;
}) {
  const { instance, ui } = useKayfa();
  /* A card back is drawn in no card's ink: which card it is stays the setter's. */
  const rules = play.faceDown ? undefined : instance.cards.find((c) => c.key === play.card);
  const onInk = useOnInk();
  const ink = play.faceDown ? undefined : inkOf(ui, play, [play], onInk);
  const slot = useContext(MomentSlotCtx);
  /* The moment is the content (a play-spun ORIGIN box): the box frames it, so it marks nothing and has no edge, and a read not yet done is said on the plate (and Try again). */
  const content = back === undefined;
  const status = read === 'read' ? null : read === 'loading' ? 'Loading the moment…' : read === 'failed' ? 'The moment did not load.' : 'This play has no moment to show.';
  /* The ink the plate and the edge are drawn in, the alignment's color where the play has none (as `.kb-moment` falls back in moment.css). */
  const edgeInk = ink ?? (rules?.alignment === 'salty' ? 'var(--kb-glass-salty)' : 'var(--kb-glass-sweet)');
  /* The slot's frame wears the edge's mark while the moment is mounted; a frame that is the box's content, or has no slot, marks nothing. */
  const frameBox = slot !== null && !content ? slot.frame : null;
  useLayoutEffect(() => {
    if (frameBox === null) return undefined;
    frameBox.setAttribute('data-kb-moment', bare ? 'present' : 'moment');
    frameBox.style.setProperty('--kb-moment-ink', edgeInk);
    return () => { frameBox.removeAttribute('data-kb-moment'); frameBox.style.removeProperty('--kb-moment-ink'); };
  }, [frameBox, bare, edgeInk]);
  /* What is said of the play in the box's foot (what became of it, what else was on the post then, what was not recorded), and not that nothing done here is saved: the plate says that. Nothing to say, no list. */
  const hasLines = read === 'read' && !bare && listInto !== undefined && (own !== null || named.length > 0 || unrecorded);
  /* The slot keeps the page where a reader toggles the moment; a content frame's plate is never toggled (it comes and goes with the box), so it keeps nothing (#2110). */
  const keep = (slot?.keep ?? false) && !content;
  const plate = (
    <MomentPlate
      label={label} at={at} status={status} reset={reset} back={back ? (from) => backToNow(from, play, back) : undefined} backLabel={backLabel}
      note={!bare} run={run} ink={edgeInk} keep={keep}
    />
  );
  return (
    <div ref={(el) => { if (frame) frame.current = el; }} tabIndex={-1} className="kb-moment" data-kb-alignment={rules?.alignment} data-kb-content={content ? '' : undefined} style={ink ? ({ '--kb-moment-ink': ink } as CSSProperties) : undefined}>
      {/* A frame with no slot at all draws its plate here, in flow above its words. */}
      {slot === null && plate}
      <div key="body" className="kb-moment-body" data-kb-quotable="hidden">{children}</div>
      {slot !== null && slot.plate !== null && createPortal(plate, slot.plate)}
      {hasLines && listInto && createPortal(
        <div className="kb-moment-list" data-kb-strip="" style={{ '--kb-moment-ink': edgeInk } as CSSProperties}>
          {own !== null && <p className="kb-moment-own">{own}.</p>}
          {named.length > 0 && <p>Also on the post then: {named.join(', ')}</p>}
          {unrecorded && <p>What else was on the post then wasn't recorded.</p>}
        </div>,
        listInto,
      )}
    </div>
  );
}

/**
 * Back to now, with focus kept where the reader is: the button goes with the frame, so focus moves to the play's As it landed in its
 * open Lens, else to the play's mark on the post.
 */
function backToNow(button: HTMLElement, play: CardPlay, back: () => void) {
  const post = button.closest('article, .kb-origin');
  back();
  queueMicrotask(() => {
    const pressed = document.querySelector<HTMLElement>(`.kb-lens-row[data-kb-play="${CSS.escape(play.id)}"] .kb-lens-action[aria-pressed]`);
    const mark = post?.querySelector<HTMLElement>(`.kb-mark[data-kb-card="${CSS.escape(play.card)}"]`);
    (pressed ?? mark)?.focus();
  });
}

/**
 * A play's moment, read and drawn: the frame, and the moment's version drawn by `bodyOf` inside the effects of its plays.
 * While it loads, or where it failed, the frame holds the post's words as they are now (`now`), so the post never empties, with the
 * plate saying so and Try again under the words.
 */
export function MomentView({ play, held, place, nameOf, bodyOf, back, now, source, onView, listInto }: {
  readonly play: CardPlay; readonly place: EffectPlace;
  /** The plays the page holds on the post, where it holds the post (`MomentEffects`). */
  readonly held?: readonly CardPlay[];
  /** A spin's moment in place of the play's own: the pressed post as it was when the spin was written, labeled "As it was spun". */
  readonly source?: { readonly spin: Id };
  readonly nameOf: (character: Id | null) => string;
  readonly bodyOf: (version: Act) => ReactNode;
  readonly back?: () => void;
  readonly now: ReactNode;
  /** Where the drawn effects' views go, by card (null when an effect is gone): the strip of the post the moment shows on, where its Lens reads them. */
  readonly onView: (card: string, view: CardView | null) => void;
  /** The frame's list goes here where given (the ORIGIN box's foot, under its content area); see `MomentFrame`. */
  readonly listInto?: HTMLElement | null | undefined;
}) {
  const { api, instance, ui } = useKayfa();
  const key = source ? source.spin : play.id;
  const read = useMomentRead(key, () => (source ? api.spinMoment(source.spin) : api.playMoment(play.id)));
  const label = source ? 'As it was spun' : 'As it landed';
  const frame = useRef<HTMLDivElement>(null);
  /* Reset: each run of the moment's effects is keyed by the run, so a press remounts every one from the moment's states; the read moment is kept. */
  const lens = useLensStore();
  const run = useSyncExternalStore(lens.subscribe, () => lens.run(key), () => 0);
  /* The store's run outlives the view (Back to now, then As it landed again reopens it), so the status is said only of a Reset pressed while this view is mounted on this key. */
  /* Kept with the key it was taken for: a view given another moment (a new key) takes the run that moment has then as its own start. */
  const runAtMount = useRef({ key, run });
  if (runAtMount.current.key !== key) runAtMount.current = { key, run };
  if (read.status !== 'read' || read.moment === null) {
    return (
      <MomentFrame frame={frame} play={play} at={source ? undefined : play.playedAt} label={label} read={read.status === 'read' ? 'none' : read.status} back={back} named={[]} unrecorded={false}>
        {now}
        {read.status === 'failed' && <button type="button" className="kb-moment-retry" onClick={() => { frame.current?.focus(); read.retry(); }}>Try again</button>}
      </MomentFrame>
    );
  }
  const moment = read.moment;
  const parts = momentParts(moment, instance.cards, ui.cards, nameOf);
  return (
    <MomentFrame frame={frame} play={play} at={moment.at} label={label} read="read" back={back} reset={() => lens.reset(key)} run={run - runAtMount.current.run} own={parts.own} named={parts.named} unrecorded={!moment.recorded} listInto={listInto}>
      <MomentEffects key={run} moment={moment} held={held} place={place} nameOf={nameOf} onView={onView} {...(source ? {} : { lands: play.id })}>{bodyOf(moment.version)}</MomentEffects>
    </MomentFrame>
  );
}

/** The play whose moment the page shows, or null; a post subscribes to it, and is redrawn when it changes. */
export function useShownMoment(store: LensStore): Id | null {
  return useSyncExternalStore(store.subscribe, store.moment, () => null);
}

/** The rewind play whose post the page shows as the present (Return to present), or null; a post subscribes to it, and is redrawn when it changes. */
export function useShownPresent(store: LensStore): Id | null {
  return useSyncExternalStore(store.subscribe, store.present, () => null);
}
