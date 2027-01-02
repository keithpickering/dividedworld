/**
 * The marks over a post (docs/plans/2026-10-31-marks-and-the-lens-design.md, section 1): what the thread shows of the
 * cards played on a post. One mark per card kind, never one per play, in the post's date row beside its number: the
 * card's mark icon, a count when the kind has more than one play, an edge in the card's ink that fills as the card's
 * view says its effect has gone (`CardView.progress`), a gold notch when the card says the reader has something to do
 * (`CardView.yours`), and a small still sign in the corner while any play of the kind has drawn more public reactions
 * than the post it landed on. A mark has no words on it, so no caster's or card's name can break its box; its name for
 * a screen reader carries them. Every mark is a button, and every play is reachable from the mark of its kind (the
 * owner on #84).
 *
 * Marks are positioned over the post and never in the page's flow (marks.css), so a post is as tall with no marks as
 * with nine. Order is billing's, set when the page was read: a kind's place is the place of its first play there, and
 * a play that arrives live puts a new kind at the end, so no live reaction moves a mark under a reader's pointer.
 * Billing puts the spent kinds last (spent-marks design, section 4), so live cards fill the strip before "+N". Spent
 * is judged at a post's first billing in this page's life, so a clock passing, on a re-read or a catch-up, never moves
 * a mark; a kind that goes spent while the page is open keeps its place.
 * Past four marks on a desktop, or three where the page is narrow, the rest are one "+N" mark that opens the first kind
 * it hides. While a card is armed and can land on the post, the strip ends in the ghost mark (PlayActions.tsx).
 *
 * A mark of a card that has a cue (`CardUi.cue`), in a post's date row, registers with the page's cue store (Cue.tsx, cues.ts): while the post is
 * in view and the cue is due, a one-line cue hangs beside the mark, which carries `aria-describedby` and a ring. Pressing the mark hides it. The strip says where each
 * mark's effect stands on the post, so the cues of one post go from the outermost effect in and none shows for an effect under a shut cover or fold (issue #2410). An effect that is finished for
 * everyone comes after every live one (#2441), and the cue of a kind folded into "+N" hangs beside "+N" (#2431).
 *
 * "At a busy instance's scale": a mark is memoized per kind and subscribes to the tallies of its own kind's plays
 * alone, as a boolean, so a reaction to a play wakes the mark of its kind and never the strip's others. A reaction to
 * the post itself redraws that post's marks (each compares with the post's sum), and no other post's. A strip that
 * compares nothing (a card play's ORIGIN box) listens to no tally.
 *
 * `PostMarks` is the strip with what a mark opens: the Lens (Lens.tsx), on the mark's tab; "+N" opens the first kind it hides.
 */
import { memo, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type MouseEvent, type RefObject } from 'react';
import { ENGINE_DEFAULT_PRONOUNS, type PronounSet } from '../../rules/pronouns.ts';
import { useKayfa } from '../context.tsx';
import type { Act, Id, Visit, VisitEnd } from '../data/api.ts';
import type { Mine } from '../reactions/mine.ts';
import type { Tallies } from '../thread/tallies.ts';
import { drawnInOrder, useNarrow, useOnInk, useUntil } from './Effects.tsx';
import { areaUnder, watchReach, watchWidth } from './marks-reach.ts';
import { tipHeldBack, useShutCards } from '../thread/cover.tsx';
import { useRowFold } from '../thread/fold.tsx';
import { FaceCloud, FaceIcon, countOf, kindFace, faceStyle, useInk, keptOf } from './mark-face.tsx';
import { PlacedCue, useCue, useHideCue } from './Cue.tsx';
import type { CuePlace } from './cues.ts';
import { Lens, togglesShut, useLensCue, useLensFor, useLensHost, useLensStore, useMomentThen, useResolvedView } from './Lens.tsx';
import { GhostMark, ReachGhost, type ReachAt } from './PlayActions.tsx';
import type { LensForm } from './Forms.tsx';
import { VisitMark } from './Visit.tsx';
import { VISIT_KIND, type MarkOn } from './visit.ts';
import { MARKS_NARROW, MARKS_WIDE, backWords, kindsOf, markName, moreName, sumOf } from './marks.ts';
import { asThen, isBack, keepingKeys, kindFinished, kindSpent, markedPlays, shownPlays, usePlays, type Plays } from './plays.ts';
import { useStanding } from './standing.ts';
import type { CardPlay, CardUi } from './types.ts';
import { drawnNow, usePostLanding } from './useLanding.ts';
import '../glass/meta-tile.css';
/* The back's cloud is postcard.css's, which marks.css draws over, so it loads first. */
import './postcard.css';
import './marks.css';
import { Layers } from '../glass/layer.tsx';
import type { ReportTo } from '../conduct/Report.tsx';

export { MARKS_NARROW, MARKS_WIDE, kindsOf };

type Open = (kind: string, opener: HTMLElement) => void;

/**
 * Whether any of these plays has more public reactions than the post: a boolean, so only a change in the answer draws the
 * mark again. Where `compare` is off (the post's tally is not read here) it listens to nothing and says no.
 */
function useOutdrawing(tallies: Tallies, plays: readonly CardPlay[], postTotal: number, compare: boolean): boolean {
  const subscribe = useCallback((changed: () => void) => {
    if (!compare) return () => {};
    const off = plays.map((p) => tallies.subscribe(p.id, changed));
    return () => { for (const o of off) o(); };
  }, [tallies, plays, compare]);
  return useSyncExternalStore(subscribe, () => compare && plays.some((p) => sumOf(tallies.get(p.id)) > postTotal));
}

/** The sum of the post's own tally; 0, listening to nothing, where the strip compares nothing. */
function usePostTotal(tallies: Tallies, post: Id, compare: boolean): number {
  const subscribe = useCallback((changed: () => void) => (compare ? tallies.subscribe(post, changed) : () => {}), [tallies, post, compare]);
  return useSyncExternalStore(subscribe, () => (compare ? sumOf(tallies.get(post)) : 0));
}

interface MarkProps {
  readonly post: Id;
  readonly kind: string;
  /** This kind's plays on the post, in billing order. */
  readonly plays: readonly CardPlay[];
  readonly store: Plays;
  readonly tallies: Tallies;
  readonly postTotal: number;
  /** Whether to compare the plays' reactions with the post's: not where the post's tally is not read (the ORIGIN box of a card play). */
  readonly compare: boolean;
  readonly expanded: boolean;
  /** A Lens is open on this post (on any of its kinds): the cue stands aside while it is, and returns when it closes, unless the Lens was opened from its mark. */
  readonly lensOpen: boolean;
  readonly onOpen: Open;
  /** A character's name, for a card back's (who set it). */
  readonly nameOf?: (character: Id | null) => string;
  /** What the marks are on, as a screen reader hears it: a post, or a character, a thread or a board. */
  readonly where: string;
  /** When the post was written, where it is a character's postbit: the mark's view reads only the plays that fall on that post (as the strip's `postAt`). */
  readonly postAt?: string;
  /** Plays shown as they stood in a moment (`PostMarks.then`): an end since is no part of what the mark says. */
  readonly then?: ReadonlySet<Id>;
  /** How many of this kind's plays a live rewind hides (`rewoundOf`): the mark says how many are drawn, so the server's count is lowered by them. */
  readonly hidden: number;
  /** Under a rewind with a picture, the mark counts the plays it was given, which are the drawn ones, and never the server's count of all the post has had. */
  readonly drawnOnly: boolean;
  /** Where the kind's effect stands on the post, for its cue's turn (`CuePlace`): its rank from the innermost out, so a play landing over the others leaves their marks as they were, whether something shut is over it, and whether it is finished for everyone. */
  readonly rank: number;
  readonly under: boolean;
  readonly finished: boolean;
}

const Mark = memo(function Mark({ post, kind, plays, store, tallies, postTotal, compare, expanded, lensOpen, onOpen, nameOf, where, postAt, then, hidden, drawnOnly, rank, under, finished }: MarkProps) {
  const { api, instance, ui } = useKayfa();
  const back = isBack(kind);
  /* What the mark draws of its kind (the icon, the count, the ink) is mark-face.tsx's, which the Lens's tab draws too. */
  const face = kindFace(instance, ui, kind, plays);
  const { revealed, rules } = face;
  const cardUi = ui.cards.find((c) => c.key === face.shown);
  const view = useResolvedView(store, post, kind, nameOf, postAt, then);
  const more = useOutdrawing(tallies, plays, postTotal, compare);
  /* Only the name is read here, so the clock passed does not matter. */
  const name = back ? backWords(plays[0]!, nameOf?.(plays[0]!.caster) ?? 'someone', (k) => instance.cards.find((c) => c.key === k)?.name ?? k, api.now()).name : rules?.name ?? kind;
  const art = face.art;
  /* Spent (spent-marks design, section 2): every play of the kind is over. The clock is `useUntil`'s, so a play's end unlights the mark with no re-read. */
  const now = useUntil(plays);
  const keeps = useMemo(() => keepingKeys(instance.cards), [instance.cards]);
  const judged = useMomentThen(store, post, then);
  const spent = kindSpent(plays, now, keeps, judged);
  /* What the mark counts: the plays that took, of every play the post has had (the server's count, which the store keeps, since a page holds only some of an old kind's plays). A play that did not take (`untaken`) is over, so it is no layer on the post; where none took, the mark counts them all, since it still says what became of each.
     A back's kinds are counted by the store as one (every back that sprang), which is no one mark's, so a back's mark counts its own plays. */
  /* Read as a number, so a mark is drawn again only when its own kind's count moves, never for another kind's play. */
  const subscribe = useCallback((l: () => void) => store.subscribe(post, l), [store, post]);
  const stored = useSyncExternalStore(subscribe, () => keptOf(back ? undefined : store.get(post).counts.get(kind)));
  /* `kindCount` (mark-face.tsx) is `countOf(keptOf(tally), plays)`; the snapshot is the number alone, so this mark is drawn again only when its own count moves. */
  const kept = countOf(drawnOnly ? keptOf(undefined) : stored, plays);
  /* A play a rewind hides is neither drawn nor counted: the count says how many of the kind the post shows (it comes back with them). */
  const counted = kept.stored ? Math.max(1, kept.n - hidden) : kept.n;
  /* The ink is the top-billed play's, where the card chooses one for it (`CardUi.tag` is given the kind's plays in play order). */
  const onInk = useOnInk();
  const ink = useInk(ui, plays, onInk, art);
  const progress = view.progress === null ? null : Math.min(1, Math.max(0, view.progress));
  const style = {
    ...faceStyle(art, ink, spent),
    ...(progress === null || spent ? {} : { '--kb-mark-progress': progress }),
  } as CSSProperties;
  const button = useRef<HTMLButtonElement>(null);
  const cue = useCue(kind, cardUi?.cue, button, { pile: post, rank, under, finished });
  /* A Lens open on the post covers the cue: it stands aside, and returns when the Lens closes, unless it was opened from this mark. */
  const cueId = lensOpen ? null : cue.id;
  const press = (e: MouseEvent<HTMLButtonElement>) => {
    if (cardUi?.cue) cue.hide();
    onOpen(kind, e.currentTarget);
  };
  /* A landed mark is a control on the glass's lit state (#1630, #1633), a face-down back too: its cloud is an element of its own (`.kb-mark-cloud`), so the tile's ::before and ::after are the lit state's. */
  return (
    <>
    <button
      ref={button} type="button" className="kb-mark kb-meta-tile kb-glass-lit" data-kb-card={kind} data-kb-plays={counted} data-kb-alignment={rules?.alignment} data-kb-edge={progress === null || spent ? undefined : 'true'}
      data-kb-back={back ? (revealed ? 'sprung' : 'down') : undefined} data-kb-spent={spent ? 'true' : undefined}
      aria-label={markName({ card: name, plays: counted, state: back ? '' : view.state, more, yours: view.yours, where })} aria-haspopup="dialog" aria-expanded={expanded} aria-describedby={cueId ?? undefined} data-kb-cued={cueId ? '' : undefined}
      style={style} onClick={press}
    >
      <FaceCloud face={face} />
      <span className="kb-meta-tile-in" aria-hidden="true">
        {/* A back is the face-down card itself, its cloud drawn by the tile (marks.css), and the same for every reader, its setter too, whose card the Lens names (the card template design's amendment of 2026-11-07). */}
        <FaceIcon face={face} />
        {counted > 1 && <span className="kb-mark-count">×{counted}</span>}
      </span>
      {progress !== null && !spent && <span className="kb-mark-edge" aria-hidden="true" />}
      {view.yours && <span className="kb-mark-notch" data-kb-notch="" aria-hidden="true" />}
      {more && <span className="kb-mark-sign" data-kb-more="" aria-hidden="true" />}
    </button>
    {cueId && cardUi?.cue && <PlacedCue id={cueId} words={cardUi.cue.words} gesture={cardUi.cue.gesture} onClose={cue.close} mark={button} />}
    </>
  );
});

/** The cue up at "+N": its words' id, and its card. */
interface FoldedCued { readonly id: string; readonly card: string }

/** The cue of one kind folded into "+N", offered to the page as its own mark would offer it, and drawn at "+N" (`button`). `onCued` hears it come and go. */
function FoldedCue({ card, cue, place, button, lensOpen, onCued }: { readonly card: string; readonly cue: NonNullable<CardUi['cue']>; readonly place: CuePlace; readonly button: RefObject<HTMLButtonElement | null>; readonly lensOpen: boolean; readonly onCued: (cued: FoldedCued | null) => void }) {
  const offered = useCue(card, cue, button, place);
  const id = lensOpen ? null : offered.id;
  useLayoutEffect(() => {
    if (id === null) return;
    onCued({ id, card });
    return () => onCued(null);
  }, [id, card, onCued]);
  return id === null ? null : <PlacedCue id={id} words={cue.words} gesture={cue.gesture} onClose={offered.close} mark={button} />;
}

/**
 * The "+N" mark: the kinds the strip has no room for, opening the first of them. It carries the cue of any it hides (issue #2431), one at a time as the page's store decides, and a press ends that cue,
 * and the cue of the kind it opens, as a press on their own marks would.
 */
function More({ kinds, placeOf, expanded, lensOpen, onOpen }: { readonly kinds: readonly string[]; readonly placeOf: (kind: string) => CuePlace; readonly expanded: boolean; readonly lensOpen: boolean; readonly onOpen: Open }) {
  const { ui } = useKayfa();
  const button = useRef<HTMLButtonElement>(null);
  const [cued, setCued] = useState<FoldedCued | null>(null);
  const hide = useHideCue();
  const first = kinds[0]!;
  const press = (e: MouseEvent<HTMLButtonElement>) => {
    hide(first);
    if (cued) hide(cued.card);
    onOpen(first, e.currentTarget);
  };
  return (
    <>
    <button
      ref={button} type="button" className="kb-mark kb-meta-tile kb-mark-more kb-glass-lit" aria-label={moreName(kinds.length)} aria-haspopup="dialog" aria-expanded={expanded}
      aria-describedby={cued?.id} data-kb-cued={cued ? '' : undefined} onClick={press}
    >
      <span className="kb-meta-tile-in" aria-hidden="true"><span className="kb-mark-count">+{kinds.length}</span></span>
    </button>
    {kinds.map((kind) => { const cue = ui.cards.find((c) => c.key === kind)?.cue; return cue && <FoldedCue key={kind} card={kind} cue={cue} place={placeOf(kind)} button={button} lensOpen={lensOpen} onCued={setCued} />; })}
    </>
  );
}

/** Each kind's plays in billing order, the same array as before while the kind's plays are the same, so a memoized mark is drawn again only for a change in its own kind. */
function useKindPlays(billed: readonly CardPlay[]): ReadonlyMap<string, readonly CardPlay[]> {
  const kept = useRef<ReadonlyMap<string, readonly CardPlay[]>>(new Map());
  return useMemo(() => {
    const next = new Map<string, CardPlay[]>();
    for (const p of billed) {
      const list = next.get(p.card);
      if (list) list.push(p); else next.set(p.card, [p]);
    }
    const out = new Map<string, readonly CardPlay[]>();
    for (const [kind, list] of next) {
      const was = kept.current.get(kind);
      out.set(kind, was && was.length === list.length && was.every((p, i) => p === list[i]) ? was : list);
    }
    kept.current = out;
    return out;
  }, [billed]);
}

/** A form a post's strip opens its Lens on: each ask has its own `n`, so pressing the same control again asks again, and the control that asked, which the Lens gives focus back to. */
export interface FormAsk {
  readonly n: number;
  readonly form: LensForm;
  readonly opener: HTMLElement;
}

export interface MarkStripProps {
  /** The post the marks are on (the id its plays are kept under). */
  readonly post: Id;
  readonly plays: Plays;
  readonly tallies: Tallies;
  /** A mark was pressed: the kind it stands for (the first it hides, for "+N"), and the button, which the Lens gives focus back to. */
  readonly onOpen: Open;
  /** The kind whose cards are open now, if any: the mark of it, or the "+N" that hides it, says so. */
  readonly open?: string | null;
  /** Offer the armed card on this post with a ghost mark at the strip's end: the thread's posts do, and the ORIGIN box (a view of another thread's Act) does not. */
  readonly ghost?: Act;
  /** Offer the armed card on a target beyond a post (a postbit's character, a thread's head, a board's banner): its ghost, where the card can land there. */
  readonly reachAt?: ReachAt;
  /** What the marks are on, as a screen reader hears it: the reach's (`reachAt`) unless said, else a post. */
  readonly where?: string;
  /** When the post the strip is on was written, where it is a character's postbit (`reachAt.reach` is 'character'): an ended play of a card that keeps is marked only for a post written while it was up. */
  readonly postAt?: string;
  /** Compare the plays' reactions with the post's for the corner sign; false where the post's tally is not read here (a card play's ORIGIN box, whose post is in another thread). */
  readonly compare?: boolean;
  /** A character's name, for a card back's (who set it). */
  readonly nameOf?: (character: Id | null) => string;
  /** Plays shown as they stood in a moment and not as the post has them (`PostMarks.then`): their ends since are not shown. */
  readonly then?: ReadonlySet<Id>;
  /** The post's visit, if it has one: its mark is first in the strip, ahead of the card kinds (Visit.tsx), and takes a place of the room the cards have. */
  readonly visit?: { readonly visit: Visit; readonly mod: string; readonly pronouns: PronounSet; /** `answer` where the post is a Mod's outcome post that answers the visit, not the visited post. */ readonly on?: MarkOn };
}

/** One mark per kind of card played on the post, "+N" for the kinds past the strip's room, and the ghost mark while an armed card can land here. */
export function MarkStrip({ post, plays, tallies, onOpen, open = null, ghost, reachAt, where = reachAt?.reach ?? 'post', postAt, compare = true, nameOf, then, visit }: MarkStripProps) {
  const here = usePlays(plays, post);
  const narrow = useNarrow();
  /* A strip a takeover hosts (Stick Around's view) offers no ghost mark: its play form would open under the view. */
  const hosted = useLensHost() !== document.body;
  const postTotal = usePostTotal(tallies, post, compare);
  /* The strip is out of the page's flow, so it is measured: its cell is told its width, and the content area under its row how far the marks reach over it (marks-reach.ts). */
  const strip = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => watchWidth(strip.current!), []);
  /* Looked up on every draw, and watched anew only where it changed: a fold moves the strip to its bar and back, and an ORIGIN box's area comes after its head. */
  const over = useRef<{ readonly area: HTMLElement; readonly stop: () => void } | null>(null);
  useLayoutEffect(() => {
    const area = areaUnder(strip.current!);
    if (area === (over.current?.area ?? null)) return;
    over.current?.stop();
    over.current = area && { area, stop: watchReach(strip.current!, area) };
  });
  useLayoutEffect(() => () => { over.current?.stop(); over.current = null; }, []);
  /* A card back whose time has passed with nothing springing it is gone, as the server drops it. */
  const { api, instance, ui } = useKayfa();
  /* A play beyond a post goes at its end, by itself: no reread (its way out). */
  const now = useUntil(here.billed);
  /* A live rewind on the post (a moment's strip, `then`, draws the post as it stood and never rewinds): the plays it hides are left out, not ended. */
  const { rewound, presenting, picture, past, plays: standing, states } = useStanding(plays, post);
  /* While "The present" is shown over a picture, the marks are the post's own, as with no rewind. */
  const out = then === undefined && !(presenting && rewound?.rewind.picture) ? rewound : null;
  const drawn = then === undefined ? picture : null;
  /* A play that has not landed yet has no mark yet (`useLanding.ts`); its landing is what puts it on the post. */
  const { withheld } = usePostLanding(plays, post);
  const billed = useMemo(() => {
    /* A picture's card the page never billed (worn off since) is marked too: it is on the post again. */
    const unbilled = drawn === null ? [] : here.plays.filter((p) => past.has(p.id) && !here.billed.some((b) => b.id === p.id));
    const marked = markedPlays(shownPlays(asThen(drawnNow(unbilled.length === 0 ? here.billed : [...here.billed, ...unbilled], withheld), drawn === null ? then : past), api.now()), now, keepingKeys(instance.cards), postAt);
    if (out === null) return marked;
    const kept = new Set(out.shown.map((p) => p.id));
    const left = marked.filter((p) => kept.has(p.id));
    return left.length === marked.length ? marked : left;
  }, [here.billed, here.plays, withheld, now, api, instance.cards, postAt, then, out, drawn, past]);
  const byKind = useKindPlays(billed);
  /* `onOpen` may be a new function every render of the post; the marks are given one that is not. */
  const latest = useRef(onOpen);
  latest.current = onOpen;
  const press = useCallback<Open>((kind, opener) => latest.current(kind, opener), []);
  const kinds = kindsOf(billed);
  /* The visit's mark takes one of the strip's places, so a strip is no wider with a visit than without. */
  const room = (narrow ? MARKS_NARROW : MARKS_WIDE) - (visit ? 1 : 0);
  const shown = kinds.length > room ? kinds.slice(0, room) : kinds;
  const hidden = kinds.slice(shown.length);
  /* The order the post's effects are drawn in, for the cues' turns: worked out once for the strip, and handed to each mark as its own number, so a mark is drawn again only when its own place changes. */
  const shut = useShutCards();
  const fold = useRowFold();
  const order = useMemo(() => drawnInOrder(drawnNow(standing, withheld), shut, ui.cards, instance.cards, ui.rowOrder), [standing, withheld, shut, ui.cards, instance.cards, ui.rowOrder]);
  const keeps = useMemo(() => keepingKeys(instance.cards), [instance.cards]);
  const placeOf = (kind: string): Pick<MarkProps, 'rank' | 'under' | 'finished'> => {
    const finished = kindFinished(byKind.get(kind)!, now, keeps, states, instance.cards, past);
    return { finished, rank: finished ? -1 : order.indexOf(kind), under: tipHeldBack(ui.cards.find((c) => c.key === kind) ?? { key: kind }, fold !== null && !fold.open, shut, ui.rowOrder) };
  };
  return (
    <span className="kb-marks" ref={strip}>
      {visit && <VisitMark visit={visit.visit} mod={visit.mod} pronouns={visit.pronouns} on={visit.on ?? 'post'} expanded={open === VISIT_KIND} onOpen={press} />}
      {shown.map((kind) => (
        <Mark key={kind} post={post} kind={kind} plays={byKind.get(kind)!} store={plays} tallies={tallies} postTotal={postTotal} compare={compare} expanded={open === kind} lensOpen={open !== null} onOpen={press} nameOf={nameOf} where={where} postAt={postAt} then={then} hidden={out === null || drawn !== null || isBack(kind) ? 0 : out.hidden.filter((p) => p.card === kind && !p.untaken).length} drawnOnly={drawn !== null} {...placeOf(kind)} />
      ))}
      {hidden.length > 0 && <More kinds={hidden} placeOf={(kind) => ({ pile: post, ...placeOf(kind) })} expanded={open !== null && hidden.includes(open)} lensOpen={open !== null} onOpen={press} />}
      {ghost && !hosted && <GhostMark act={ghost} />}
      {reachAt && !hosted && <ReachGhost at={reachAt} />}
    </span>
  );
}

/**
 * Whether a strip is the post's own, the one a form asked for opens on: it stands on the post's date row, or on its fold bar while the row folds
 * (thread/fold.tsx `FoldedRow`). A card that lifts the post out of its thread draws the same strip again, and that one's Lens is its own.
 */
const takesAsk = (strip: Element | null): boolean => strip?.closest('header.kb-act-meta, .kb-fold-bar') != null;

/**
 * The strip, where a post's date row holds it, and the Lens its marks open (Lens.tsx): a mark opens it on its tab, "+N" on the
 * first kind it hides, and the same mark again closes it. One Lens is open on a page, so a strip subscribes to whether it is
 * the one and is redrawn for its own opening and closing alone.
 */
export function PostMarks({ post, plays, to, nameOf, faceOf, tallies, mine, ghost, reachAt, where = reachAt?.reach ?? 'post', postAt, compare = true, moments = true, then, onSpin, visit, on = 'post', modPronouns = ENGINE_DEFAULT_PRONOUNS, author = null, thread, onSpinAct, ask = null, reportTo, askOwner }: {
  readonly post: Id; readonly ghost?: Act; readonly reachAt?: ReachAt; readonly where?: string; readonly postAt?: string; readonly compare?: boolean; readonly plays: Plays;
  /** Where the Lens's Go to post leads: null where the Lens is on the page the post is on (a thread page's post, postbit and head), so none is drawn. */
  readonly to: string | null; readonly nameOf: (character: Id | null) => string;
  /** A character's picture URL, or null for none: the Lens draws it by the name. */
  readonly faceOf: (character: Id | null) => string | null;
  /** Whether a play's Lens row offers As it landed: not in an ORIGIN box that already draws the play's moment. */
  readonly moments?: boolean;
  /** Plays on the strip that are shown as they stood in a moment and not as the post has them (an ORIGIN box's other drawn plays): their Lens rows offer no reaction, spin, moment or end. */
  readonly then?: ReadonlySet<Id>;
  readonly tallies: Tallies; readonly mine: Mine;
  /** Spin a thread from a play: the Lens has closed, and the post opens its spin form for it, giving focus back to `opener` when the form closes. */
  readonly onSpin: (play: CardPlay, name: string, opener: HTMLElement) => void;
  /** The post's latest visit, with the post's author and thread (Visit.tsx): a mark ahead of the cards' and a tab in the Lens. */
  readonly visit?: Visit | undefined; readonly author?: Id | null; readonly thread?: Id;
  /** `answer` where `visit` is the visit this post answers (a Mod's outcome post), not one made to this post: the mark names it so, and `author` is the visited post's. */
  readonly on?: MarkOn;
  /** The visit's Mod's pronouns, as the thread knows them (the character holding the office now). */
  readonly modPronouns?: PronounSet;
  /** Spin a thread from one of the visit's Acts: the Lens has closed. */
  readonly onSpinAct?: (act: Id, name: string, opener: HTMLElement) => void;
  /** A form the post asked for (Report in its foot links, Appeal in its visit's tab): this strip's Lens opens on it, each new ask (`n`) once, wherever the post holds the strip (`takesAsk`). */
  readonly ask?: FormAsk | null;
  /** The post's Report to admins, offered at the foot of its Lens (the conduct plan, Task 6). */
  readonly reportTo?: ReportTo;
  /** Set to this strip's Lens owner while the strip is on the post's date row or its fold bar, the one strip a form asked for opens on (`takesAsk`), and null otherwise: the post reads it to sound a press as the store will toggle it. */
  readonly askOwner?: { current: string | null };
}) {
  const owner = useId();
  /* The end the Lens read for the visit, so the mark and the tab follow a visit that ended after the page was read (a try that worked). */
  const [seen, setSeen] = useState<VisitEnd | null>(null);
  const current = useMemo(() => (visit && seen && visit.end === null ? { ...visit, end: seen } : visit), [visit, seen]);
  const store = useLensStore();
  const open = useLensFor(store, owner);
  const anchor = useRef<HTMLSpanElement>(null);
  /* Gone with its Lens open (the post left the page, or a takeover's view did as the present was shown from it): the page's Lens is closed with it, a present it shows kept (`LensStore.leave`). */
  useEffect(() => () => { if (store.get()?.owner === owner) store.leave(); }, [store, owner]);
  const cue = useLensCue();
  /* A mark's press sounds as the React button does (useLensCue): its open as it opens a Lens (another post's included), its close as the same mark closes it. Never from mount or unmount. */
  const onOpen = useCallback<Open>((kind, opener) => {
    cue(togglesShut(store.get(), { owner, card: kind }) ? 'close' : 'open');
    store.toggle({ owner, card: kind, opener });
  }, [store, owner, cue]);
  const strip = useCallback(() => anchor.current, []);
  /* A form asked for: only the post's own strip opens it (`takesAsk`). */
  const asked = useRef(0);
  /* Read on every draw, not once: the strip is one node that a row's fold moves between the date row and the bar (thread/fold.tsx `FoldedRow`), and the post draws it again as it moves. */
  useLayoutEffect(() => {
    if (askOwner === undefined || !takesAsk(anchor.current)) return;
    askOwner.current = owner;
    return () => { if (askOwner.current === owner) askOwner.current = null; };
  });
  useEffect(() => {
    if (ask === null || ask.n === asked.current) return;
    asked.current = ask.n;
    if (!takesAsk(anchor.current)) return;
    store.toggle({ owner, card: ask.form.kind, opener: ask.opener });
  }, [ask, store, owner]);
  const form = ask !== null && open?.card === ask.form.kind ? ask.form : undefined;
  return (
    <span className="kb-marks-anchor" ref={anchor}>
      <MarkStrip post={post} plays={plays} tallies={tallies} ghost={ghost} reachAt={reachAt} where={where} postAt={postAt} compare={compare} open={open?.card ?? null} onOpen={onOpen} nameOf={nameOf} then={then} visit={current ? { visit: current, mod: nameOf(current.mod), pronouns: modPronouns, on } : undefined} />
      <Layers>
      {open && <Lens open={open} store={store} post={post} plays={plays} tallies={tallies} mine={mine} compare={compare} to={to} nameOf={nameOf} author={author} faceOf={faceOf} modPronouns={modPronouns} strip={strip} onSpin={onSpin} where={where} postAt={postAt} moments={moments} then={then} visit={current && thread ? { visit: current, thread, author, onSpinAct, onEnded: setSeen } : undefined} form={form} onSpinAct={onSpinAct} reportTo={reportTo} />}
      </Layers>
    </span>
  );
}
