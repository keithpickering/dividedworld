/**
 * What a card play shows on its post: the card's effect around the post's words, and the hooks a card's effect speaks to the
 * marks through.
 *
 * A play's presence in a thread is its card's mark (Marks.tsx, in the post's date row): a card play takes no number and is never
 * a line of its own, and the post it lands on keeps its number and everyone's reactions. A card the instance gives no `CardUi` is
 * shown as its mark alone. An effect says what its card's state is on this post with `show` (`CardView`), and the mark and the
 * Lens draw from it; the post's own body holds the effect and nothing a player presses.
 *
 * An effect (`CardUi.Effect`) wraps the post's words wherever they are drawn (the thread, and the ORIGIN box of a thread spun
 * from the post), and paints on the content area it stands in: the nearest element marked `data-kb-content-area` (cards/body.ts),
 * a post's body in a thread and the area of the ORIGIN box (spin/Origin.tsx). The order they nest in is `nestOrder`'s, the one
 * place it is stated, from the innermost out: the cards that write (`CardRules.writes`, on the post's own reach) wrap the words
 * first, so a tail they draw is the words' next sibling under every other card, whatever the play order; then the cards with
 * `CardUi.beneath` (the layer other cards' ink lies on); then every other card, so the latest played is outermost; then the cards that
 * draw the post's reactions (`CardUi.drawsReactions`), outside those as the reactions row is outside every effect; then the
 * takeovers (Stick Around, which lifts the post out of its thread), so every other card's effect is inside a takeover's
 * `children`; and last the cards that cover the row (`CardUi.coversRow`), outside even a takeover. Each group keeps play order, and a card that writes and takes over is a takeover. The thread's and the board's
 * plays wrap as their own layers do. The moment (`MomentEffects`) and a History version (`VersionEffects`) nest by the same
 * function. Only a takeover is given the post's `marks` (the strip the post's date row draws, handed in by the post) and draws
 * them on the post it lifts. A post with no plays, or whose plays' cards draw no effect, is drawn untouched.
 *
 * **The words box** (`WORDS_BOX`, cards/body.ts; docs/plans/2026-11-23-dent-bend-design.md, section 2.2): the post's words are always drawn in one plain block, `<div data-kb-words-box>`, which
 * takes no room of its own. It stands inside every effect but a card that writes's (so a tail bends with the words) and outside those, the words' own wraps inside it; a compose's body
 * element is the box itself. The moment draws the same box. An effect that bends the words filters it (`setBend`); a History version draws no box.
 *
 * **A play's moment is playable** (docs/plans/2026-11-16-playable-moments-design.md; the frame is Moment.tsx). `MomentEffects` draws each play that `playsInMoment` says is drawn
 * (it has an effect, is no takeover, and until issue #774 its rules have no surface or drive; the engine names no card) and names the rest (`momentParts`). Each effect is the
 * live effect, started from the state it had then and run at the moment's own time (`EffectProps.moment`: null on a live post, `{ at }` in a moment), so it takes input, moves and
 * sounds as it does live; the reader is nobody in particular (`{ author: false, caster: false }`, the same for everyone), `save`, `release`, `give` and a surface's `draw` and `wash`
 * refuse without asking, `followed` and `holdScreen` do nothing, and no marks or wallet are handed in: nothing a reader does in a moment is saved or sent. Each effect's `show` reaches the
 * strip where the moment is drawn (`onView`), so its mark and Lens speak in the moment. `EffectProps.still` is now History's alone (`VersionEffects`, through `StillEffect`): a
 * writing card's tail drawn whole from one version's rows, with no input.
 */
import { createPortal, flushSync } from 'react-dom';
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore, type ComponentType, type MutableRefObject, type ReactNode } from 'react';
import { useKayfa } from '../context.tsx';
import type { Act, EffectState, Id, KayfaApi, PlayAbove, PlayMoment, SurfaceAct } from '../data/api.ts';
import { usePlayer } from '../player.tsx';
import { useWarmSounds } from '../audio/sound.ts';
import { usePlay, type Composing, type PlayControls } from './play.tsx';
import { useFollowed } from './Cue.tsx';
import { useHoldScreen } from '../tips/Tips.tsx';
import { useLensStore } from './Lens.tsx';
import { useStaged } from '../staged.ts';
import { SAMPLE, useReleaseEffect } from './release.ts';
import { PRESENT_BACK, PRESENT_LABEL } from './lens-words.ts';
import { MomentFrame, MomentView, useShownMoment, useShownPresent } from './Moment.tsx';
import { backoff, REPEAT_TRIES, tailStore, useTails } from './tails.ts';
import { driveStore, drivesOfPlays, giftOf, useDriveGifts, type Gifts, type PlayedDrive } from './drives.ts';
import { currentVersion, resolveWritten, versionAt, versionsOf } from './written.ts';
import { actsOnPost, createPlays, hiddenByRewind, homeOf, inPlayOrder, keepingKeys, livePlays, localKindsOf, nextEnd, playOf, playsFallingOn, readSurface, shownPlays, TIMER_MOST, useAt, usePlays, useRewound, withHandedOut, type Plays } from './plays.ts';
import { createClaims, NO_INK } from './claims.ts';
import { createCovers, CoversCtx, registerCovers, type Covers } from './obscure.ts';
import { Loading } from './Loading.tsx';
import { createSettling, LOAD_PREFIX, useSettle, useSettlingMark, type Settling } from './settling.ts';
import { useCopyGate } from './copy.ts';
import { usePressGate } from './press-gate.ts';
import { heldStretch, judgeWords, keepHeld, reachable, reselect, selectionTouches } from './judge.ts';
import { markOf } from './marks.ts';
import { CoverPieces, type CoveredRange } from '../bbcode/cover.tsx';
import { liftedOver, WORDS_BOX } from './body.ts';
import { surfaceMost, type CardRules, type Reach } from '../../rules/cards.ts';
import type { Span } from '../../rules/types.ts';
import type { PostPlays } from './plays.ts';
import { landingsOf } from './landings.ts';
import { FRAME_FALLBACK_MS } from './landing-beats.ts';
import { OWED_START, stepOwedWiring } from './owed.ts';
import { drawnNow, usePostLanding } from './useLanding.ts';
import { Landing } from './Landing.tsx';
import type { CardPlay, CardUi, CardView, Drive, EffectPlace, EffectProps, Obscured, Written } from './types.ts';
import { glassInk } from './ink.ts';
import { useOwnerOf } from '../thread/context.ts';
import { useTallyIf, type Tallies } from '../thread/tallies.ts';
import { useTotalsWithheld } from './totals.ts';
import { CoveredCtx, rowRank, useCovered, useRowCover } from '../thread/cover.tsx';
import { useRowFill } from '../thread/fill.tsx';
import { useRowFold } from '../thread/fold.tsx';
import { useReactionDeck } from '../reactions/Reactions.tsx';
import { LateNote } from '../jobs/LateNote.tsx';

const NOT_AUTHOR = 'only the post\'s author saves what is on it';
export { SAMPLE };

/** The place a path's fill layers have when it draws none, so the landing host after them is at one position on every path. */
const NO_FILLS: readonly ReactNode[] = [];

/**
 * Wraps a post's words in the effect of each card played on it, and in the effects of the live plays above it (the card mechanic's
 * design, section 7): the layers in the order the board's, the thread's, the author's, then the post's own, as a card's rules see them
 * (effectsOnTarget), nested as `nestOrder` says (a card that writes innermost, then every takeover, then every card that covers the row outermost). A play beyond a post stops
 * wrapping at its end, by itself. The post's landing host (`Landing.tsx`) is drawn after all of it, on every path: a play that arrives live is thrown at the post as a card
 * before it is drawn (`useLanding.ts` withholds it until the landing has shut).
 */
export function PostEffects({ plays, post, board = null, place, marks = null, nameOf, bodyOf, tallies, children }: {
  readonly plays: Plays; readonly post: Act; readonly place: EffectPlace;
  /** The thread's tallies: its effects are given the post's counts (`EffectProps.tally`) from it, null where the reader's row withholds them. None where the place has no counts (the front door). */
  readonly tallies?: Tallies;
  /**
   * How the screen draws a version of the post's words (as it draws `children` from the post now): a play's moment (As it landed,
   * Moment.tsx) draws the version it names with it, in place of `children` and every effect but a takeover. None draws no moment.
   */
  readonly bodyOf?: (version: Act) => ReactNode;
  /** The board the post's thread is on, whose live board card wraps it; none where the screen does not know it. */
  readonly board?: Id | null;
  /** The post's marks, as the post's date row draws them: given to a takeover's effect alone. */
  readonly marks?: ReactNode;
  /** A character's name as the screen knows it, for an effect that names a caster. */
  readonly nameOf: (character: Id | null) => string; readonly children: ReactNode;
}) {
  const { api, ui, instance } = useKayfa();
  const { actingCharacters, writingCharacters, characters, hudCharacter, wallet, refresh, session } = usePlayer();
  const play = usePlay();
  const here = usePlays(plays, post.id);
  /* The plays that arrived live and have not yet landed on this post: not drawn yet, though still plays for everything below that reads them for what they are (`useLanding.ts`). */
  const { withheld: notYet } = usePostLanding(plays, post.id);
  /*
   * A live rewind (Time Machine design, 4.2): the post's words are the version it names, and the plays drawn are those it lets show (`rewoundOf`). A hidden play is not ended, only not drawn here, so
   * everything below that reads the post's plays for what they are (tails, drives, the count) still does. Nothing is drawn until the rewind's view is in the store.
   */
  const rewound = useRewound(plays, post.id);
  /* Return to present (design, 4.5): the Lens shows this post as it is now, the newest words and every play but the rewind's own, framed "The present". */
  const lens = useLensStore();
  const shownPresent = useShownPresent(lens);
  const presenting = rewound !== null && bodyOf !== undefined && shownPresent === rewound.rewind.play;
  const hidden = useMemo(() => hiddenByRewind(rewound, presenting), [rewound, presenting]);
  /* The version whose words are drawn in place of the post's now (null where none); the effects are given its body (`EffectProps.body`) so one that reads the words reads these. */
  const rewoundTo = rewound && bodyOf && !presenting ? rewound.rewind.version : null;
  const words = rewoundTo && bodyOf ? bodyOf(rewoundTo) : children;
  const drawnBody = bodyText(rewoundTo ?? post);
  /*
   * The tails of the plays here that write, read for the page together (tails.ts): a post with none of them is never read. The version drawn
   * is the post's current one, the newest any play has a row for, and a failed regeneration keeps the tail the play had (`resolveWritten`).
   */
  const writing = useMemo(() => writingKeys(instance.cards), [instance.cards]);
  const redrawers = useMemo(() => redrawerKeys(ui.cards), [ui.cards]);
  const tailRows = useTails(post, here.plays.filter((p) => writes(p, writing) && !p.caught && !p.reversed && !p.opened && !p.cut && !p.untaken).map((p) => p.id));
  /*
   * A play whose first generation failed for good is over, which the page holds only from the plays' read (`untaken`). A page showing it learns
   * it from its tails: every row of a play the page counts failed, none waiting, none a text (a failure a newer job waits behind shows that job
   * waiting, and a failed regeneration after a text has the text). Then that one post's plays are read again (`postPlays` for the one post, once
   * for each play), so the mark's count, the Lens and the effect catch up without a reload. A read that fails is tried again after the wait the
   * tails' own timer keeps (`backoff`), at most `REPEAT_TRIES` times, and then waits for the next change of the post's tails, so a server that
   * keeps failing is asked a handful of times and never in a loop.
   */
  const reread = useRef<Set<Id>>(new Set());
  const tries = useRef(0);
  const [again, setAgain] = useState(0);
  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (retry.current !== null) clearTimeout(retry.current); }, []);
  useEffect(() => {
    const over = here.plays.filter((p) => writes(p, writing) && !p.caught && !p.reversed && !p.opened && !p.cut && !p.untaken && !reread.current.has(p.id)
      && (() => { const own = tailRows.filter((r) => r.play === p.id); return own.length > 0 && own.every((r) => r.failed && r.text === null && !r.waiting); })());
    if (over.length === 0) return;
    for (const p of over) reread.current.add(p.id);
    void api.postPlays([post.id]).then((read) => { tries.current = 0; plays.add(read.plays); plays.setCounts(read.counts); }, () => {
      for (const p of over) reread.current.delete(p.id);
      const attempt = tries.current++;
      if (attempt + 1 >= REPEAT_TRIES) { tries.current = 0; return; }
      if (retry.current !== null) clearTimeout(retry.current);
      retry.current = setTimeout(() => { retry.current = null; setAgain((n) => n + 1); }, backoff(attempt));
    });
  }, [api, plays, post.id, here.plays, tailRows, writing, again]);
  /*
   * The drives of the cards here that have one, read for the page together (drives.ts): a post with none is never read. A drive is the plays of
   * one card that name it (their payload's `drive`), and it closes `lasts` after its latest play.
   */
  const driving = useMemo(() => new Map(instance.cards.flatMap((c): [string, NonNullable<CardRules['drive']>][] => (c.drive ? [[c.key, c.drive]] : []))), [instance.cards]);
  /* The page's own clock is the drives' own closes (useAt), so a play's end is judged first at the time of this render, then at the redrawn time. */
  const soon = drivesOfPlays(here.plays, driving, api.now());
  const gifts = useDriveGifts(post.thread, soon.map((d) => d.id));
  const at = useAt(soon.map((d) => d.closes));
  const played = drivesOfPlays(here.plays, driving, at);
  const drawn = currentVersion(tailRows);
  const written = useMemo(() => resolveWritten(tailRows, versionsOf(tailRows), drawn, 'current'), [tailRows, drawn]);
  const moment = useShownMoment(lens);
  const onBoard = usePlays(plays, board ?? '');
  const onThread = usePlays(plays, post.thread);
  const onAuthor = usePlays(plays, post.character ?? '');
  /*
   * The character of the reader's that wrote the post, if any: the only one a state is saved as. Retired or not, since the
   * post's player answers for what is on it (#85); casting and releasing stay with the masks that can act. A post under an author veil is drawn
   * under the stand-in, and its author's player alone is told it is theirs (`ownerOf`).
   */
  const owner = useOwnerOf();
  const author = writingCharacters.find((c) => c.id === owner(post)) ?? null;
  /* The totals a blind play withholds, judged as the reactions row judges them (`useTotalsWithheld`): an effect is given the post's counts only where the row shows them. */
  const { withheld } = useTotalsWithheld(here.plays, owner(post));
  const localKinds = useMemo(() => localKindsOf(here.plays, instance.cards), [here.plays, instance.cards]);
  const staged = useStaged();
  /* The post's ink registry, one for all its effects (claims.ts). */
  const claims = useMemo(createClaims, []);
  /* What its effects cover of the words, one store for the post (obscure.ts), provided around the words box. */
  const covering = useMemo(createCovers, []);
  /* Which of its effects are still moving the layout or the words (settling.ts), marked on the content area the words box stands in. */
  const settles = useMemo(createSettling, []);
  /* Where the post's words are drawn, for the post's landing host (Landing.tsx), which finds the content area and the row from it and puts no element among the words. */
  const seat = useRef<HTMLElement | null>(null);
  /*
   * A surface play's face for its effect (`EffectProps.surface`): its cells and live Acts as the store holds them, and the three things an effect
   * does with it. Each play's `near`, and the object handed to its effect, are the same until what they say changes, so an effect may list them in its dependencies.
   */
  const nears = useRef(new Map<Id, () => void>());
  const faces = useRef(new Map<Id, { readonly key: string; readonly face: NonNullable<EffectProps['surface']> }>());
  /* A staged wall's Acts are in the store already (the front door's), so asking for them reads nothing. */
  const nearOf = (play: Id): (() => void) => {
    let near = nears.current.get(play);
    if (!near) { near = () => { if (!staged && plays.wantSurface(play)) void readSurface(api, plays, play); }; nears.current.set(play, near); }
    return near;
  };
  const draw = useCallback<NonNullable<EffectProps['surface']>['draw']>(async (play, as, input) => {
    if (staged) return { ok: false, error: SAMPLE };
    const drawn = await api.draw(play, as, input);
    if (drawn.ok) afterSurface(plays, api, play, drawn.value.covered, drawn.value.live);
    return drawn;
  }, [api, plays, staged]);
  const wash = useCallback<NonNullable<EffectProps['surface']>['wash']>(async (play, input) => {
    if (staged) return { ok: false, error: SAMPLE };
    if (!author) return { ok: false, error: NOT_AUTHOR };
    const washed = await api.wash(play, author.id, input);
    if (washed.ok) afterSurface(plays, api, play, washed.value.covered, washed.value.live);
    return washed;
  }, [api, author, plays, staged]);
  const surfaceOf = (key: string, mine: readonly CardPlay[], of: PostPlays): EffectProps['surface'] => {
    const rules = instance.cards.find((c) => c.key === key);
    /* A surface card has a stack of 1 (engine/rules/instance.ts refuses otherwise), so one play per post: the first is the only. */
    const play = mine[0];
    if (!rules?.surface || !play) return undefined;
    const held = of.surfaces[play.id];
    const acts: readonly SurfaceAct[] | null = held?.acts ?? null;
    const covered = held?.covered ?? 0;
    const most = surfaceMost(key, rules.surface.limitKey, instance.settings);
    const stamp = `${covered}|${most}|${acts === null ? 'unread' : `read:${acts.map((a) => `${a.id}:${a.share ?? ''}`).join(',')}`}`;
    const was = faces.current.get(play.id);
    if (was && was.key === stamp && was.face.draw === draw && was.face.wash === wash) return was.face;
    const face = { covered, most, acts, near: nearOf(play.id), draw, wash };
    faces.current.set(play.id, { key: stamp, face });
    return face;
  };
  const save = useCallback<EffectProps['save']>(async (play, state) => {
    if (staged) return { ok: false, error: SAMPLE };
    if (!author) return { ok: false, error: NOT_AUTHOR };
    const saved = await api.saveEffect(play, author.id, state);
    if (saved.ok) plays.setStates({ [play]: { state, savedAt: saved.value.savedAt } });
    return saved;
  }, [api, author, plays, staged]);
  const release = useReleaseEffect(plays);
  const give = useCallback<EffectProps['give']>(async (drive, amount) => {
    if (staged) return { ok: false, error: SAMPLE };
    if (!hudCharacter) return { ok: false, error: 'choose a character to give as' };
    const given = await api.donate(hudCharacter.id, drive, amount);
    if (given.ok) {
      /* The answer shows the gift at once; the same gift heard on the channel is the same gift (drives.ts keeps each by its id). */
      const gift = giftOf(given.value.act);
      if (gift) driveStore(api).add(gift.drive, gift.gift);
      void refresh();
    }
    return given;
  }, [api, hudCharacter, refresh, staged]);
  const moreGifts = useCallback<EffectProps['moreGifts']>((drive) => driveStore(api).more(drive), [api]);
  /* The layers above the post, each its own reach's plays still live, redrawn at the soonest end (useUntil). */
  const above = [
    { reach: 'board' as const, drawn: board === null ? [] : onBoard.plays, of: onBoard },
    { reach: 'thread' as const, drawn: onThread.plays, of: onThread },
    { reach: 'character' as const, drawn: post.character === null ? [] : onAuthor.plays, of: onAuthor },
  ].map((l) => ({ ...l, drawn: l.drawn.filter((p) => p.reach === l.reach) }));
  const now = useUntil(above.flatMap((l) => l.drawn));

  /*
   * A play a trap caught does nothing, and a card back draws no effect: neither wraps the post (the card mechanic's design, section 4). The thread's and the author's plays are
   * those that fall on this post (`playsFallingOn`): up now, or of a card that keeps and written while the post was up, so a week-long play still lights a post written inside it.
   */
  const keeping = useMemo(() => keepingKeys(instance.cards), [instance.cards]);
  /* The post's plays with the sign's count (`withHandedOut`), so a refunded cast arriving live redraws the sign. Only the post layer handed to Effects reads it; the moment, tails and drives reads below use `here.plays`, which carry no count. */
  const counted = useMemo(() => withHandedOut(here.plays), [here.plays]);
  /* An opened play whose card says its effect still has something to show this reader (an author's reveal of what a box held) stays on the post's layer until it has shown it. */
  const lingering = (p: CardPlay): boolean => p.opened === true && !p.reversed && !p.caught && !p.cut && !p.untaken && !p.faceDown && !p.reach && ui.cards.find((c) => c.key === p.card)?.lingers?.(api, session.account, p) === true;
  const layers = [
    ...above.map((l) => ({ reach: l.reach as Reach, acting: (l.reach === 'thread' || l.reach === 'character' ? playsFallingOn(l.drawn, post, keeping, now) : livePlays(l.drawn, now)).filter((p) => (rewound === null || presenting || rewound.shows(p)) && !notYet.has(p.id)), of: l.of })),
    { reach: 'post' as Reach, acting: counted.filter((p) => (actsOnPost(p) || lingering(p)) && !hidden.has(p.id) && !notYet.has(p.id)), of: here },
  ];
  /*
   * A play's moment shown here (As it landed): it replaces the post's words and every effect inside the takeovers, which keep wrapping
   * it, so a held post stays held. Nothing the reader does reaches the live effects while it shows: they are not drawn.
   */
  const momentAct = moment !== null && bodyOf ? here.plays.find((p) => p.id === moment) : undefined;
  /* A play being made on this post itself (`CardUi.Compose`) is the innermost thing here: the post's words are its children. */
  const composing = play?.compose && play.compose.target.post?.id === post.id ? play.compose : null;
  const Compose = composing ? ui.cards.find((c) => c.key === composing.card)?.Compose : undefined;
  const bodyRef = useRef<HTMLDivElement | null>(null);
  if (composing && Compose && bodyRef.current === null && typeof document !== 'undefined') { bodyRef.current = document.createElement('div'); bodyRef.current.setAttribute(WORDS_BOX, ''); }
  if (!composing) bodyRef.current = null;
  const bodyEl = bodyRef.current;
  /* The slot is the outermost thing here, so a play landing on the post mid-compose (a layer wrapping the words) never moves it in the tree: it would remount, and the card's drawing with it. */
  const slot = (inner: ReactNode) => (composing && play && Compose && bodyEl ? <ComposeSlot composing={composing} Compose={Compose} post={post} play={play} body={bodyEl}>{inner}</ComposeSlot> : inner);
  /* The post's words sit in `bodyEl`, a div the slot owns (so it is one element however the layers wrap it), innermost inside every layer but a card that writes's. */
  const plain = (inner: ReactNode) => (composing && Compose && bodyEl ? <CoversCtx.Provider value={covering}><WordsIn el={bodyEl} covers={covering} settles={settles} seat={seat}>{inner}</WordsIn></CoversCtx.Provider> : <CoversCtx.Provider value={covering}><WordsBox covers={covering} settles={settles} seat={seat}>{inner}</WordsBox></CoversCtx.Provider>);
  /* The post's landing host (Landing.tsx) is the last sibling on every path, in the same place, so a path changing (a first play arriving) moves neither it nor the words: a fragment's children are placed by position, and `filled` is an array that is empty where a path draws no fills. */
  const landing = <Landing key="landing" plays={plays} post={post} board={board} seat={seat} settles={settles} />;
  if (layers.every((l) => l.acting.length === 0) && !momentAct && !presenting) return <>{slot(plain(words))}{NO_FILLS}{landing}</>;
  /* Each layer's cards in the order each was first played there; `nestOrder` says the order they nest in. */
  const firsts = layers.flatMap((l) => [...new Set(l.acting.map((p) => p.card))].map((key): Wrap => ({ reach: l.reach, key, mine: l.acting.filter((p) => p.card === key), of: l.of })));
  /* A card drawn by another gives its plays to that card's wrap before the wraps are ordered, so the post draws one effect of the named card (`handedOn`). */
  const wraps = handedOn(firsts, here, ui.cards);
  const { redraws, writing: within, rest, takeovers, covers } = nestOrder(wraps, ui.cards, writing, ui.rowOrder);
  /* A live redrawing play this reader has not released: every other effect is given `redrawn` (computed from the plays and releases alone). */
  const redrawn = redrawnBy(wraps, redrawers);
  const row = useRowBinding();
  const deck = useReactionDeck();
  /* The fill layers' portals, drawn beside the post's own tree so that a layer coming or going never remounts the words. */
  const filled: ReactNode[] = [];
  /* `inRow`: a card that fills the row is drawn in its layer over the row (thread/fill.tsx), not around the words; a shown moment and a present have no row to fill (the moment's own row is drawn by `MomentEffects`). */
  const wrapIn = (node: ReactNode, list: readonly Wrap[], from: number, inRow = false): ReactNode => {
    let wrapped = node;
    for (const [i, { key, reach, mine, of }] of list.entries()) {
      const card = ui.cards.find((c) => c.key === key);
      if (!card?.Effect) continue;
      const Effect = card.Effect;
      /* Every play here is beyond the post and over: the effect draws what the post keeps of it (`kept`), not a live effect. */
      const kept = mine.length > 0 && mine.every((p) => p.reach !== undefined && p.ends !== undefined && Date.parse(p.ends) <= now);
      const layer = inRow && row.fills(card, reach);
      const hosted = layer ? row.host(key) : null;
      if (layer && hosted === null) continue;
      const bound = (
        <BoundEffect
          key={`${reach}:${key}`} Effect={Effect} store={plays} covers={covering} settles={settles} reach={reach} cardKey={key}
          post={post} plays={mine} states={of.states} released={of.released} place={place} marks={card.takeover ? marks : null}
          {...(card.readsTally ? { ...(tallies && !withheld ? { tallies } : {}), localKinds } : {})}
          {...(drawnBody !== undefined ? { body: drawnBody } : {})}
          {...(redrawn && card.redraws !== true ? { redrawn: true as const } : {})}
          {...(kept ? { kept: true as const } : {})} written={writtenOf(written, mine, writing)} {...(drawn !== null && reach === 'post' ? { version: drawn } : {})}
          save={reach === 'post' ? save : beyondSave} release={release} nameOf={nameOf}
          give={give} moreGifts={moreGifts} wallet={wallet}
          {...(reach === 'post' && driving.has(key) ? { drives: drivesOf(played, key, gifts, at) } : {})}
          reader={{ author: author !== null, caster: mine.some((p) => actingCharacters.some((c) => c.id === p.caster)) }}
          {...row.props(card, reach)}
          {...(deck !== undefined && reach === 'post' && card.drawsReactions ? { reactions: deck } : {})}
          ink={claims.at(`${reach}:${key}`, from + i)} {...(reach === 'post' ? { surface: surfaceOf(key, mine, of) } : {})}
        >
          {layer ? null : wrapped}
        </BoundEffect>
      );
      if (hosted !== null) filled.push(row.portal(bound, key, `${reach}:${key}`, hosted));
      else wrapped = bound;
    }
    return wrapped;
  };
  /*
   * A shown moment replaces the words and every effect inside the takeovers (`MomentView` is given the words as they are drawn without it). Its effects say their views to the
   * post's own store, as the live effects they replace did: those unmount in this commit and clear theirs before the moment's effects mount and say theirs (React runs a commit's
   * unmount cleanups ahead of its mounts), and Back to now is the same turned about.
   */
  /* The present is the post itself, framed: its words and every play but the rewind's own inside the takeovers, as a moment's frame holds them, with a press back to the rewind. */
  const rewindPlay = presenting ? here.plays.find((p) => p.id === rewound.rewind.play) : undefined;
  if (rewindPlay) {
    const inner = wrapIn(plain(wrapIn(wrapIn(words, redraws, 0), within, redraws.length)), rest, redraws.length + within.length);
    const shown = (
      <MomentFrame play={rewindPlay} read="read" label={PRESENT_LABEL} backLabel={PRESENT_BACK} back={() => lens.showPresent(null)} bare named={[]} unrecorded={false}>{inner}</MomentFrame>
    );
    return <>{slot(wrapIn(wrapIn(shown, takeovers, 0), covers, takeovers.length))}{NO_FILLS}{landing}</>;
  }
  if (momentAct && bodyOf) {
    const shown = (
      <MomentView
        play={momentAct} place={place} nameOf={nameOf} bodyOf={bodyOf} now={plain(words)}
        back={() => lens.showMoment(null)} onView={(card, view) => plays.setView(post.id, card, view)}
      />
    );
    /* A card that fills the row is drawn by the moment's own row (`MomentEffects`, in the row's layer), so the live post's is not drawn around the moment as well. */
    const unfilled = (list: readonly Wrap[]) => list.filter((w) => { const c = ui.cards.find((x) => x.key === w.key); return c === undefined || !row.fills(c, w.reach); });
    const [over, under] = [unfilled(takeovers), unfilled(covers)];
    return <>{slot(wrapIn(wrapIn(shown, over, 0), under, over.length))}{NO_FILLS}{landing}</>;
  }
  /* The effects of the cards that write wrap the words first, so a tail is their next sibling under every other card; a compose's body holds both. */
  const inner = redraws.length + within.length;
  const wrapped = wrapIn(wrapIn(wrapIn(plain(wrapIn(wrapIn(words, redraws, 0), within, redraws.length)), rest, inner), takeovers, inner + rest.length), covers, inner + rest.length + takeovers.length, true);
  return <>{slot(wrapped)}{filled}{landing}</>;
}

/**
 * The note a post with a play still waiting for its words carries once the write job has stopped, drawn by each screen beside the post's content area and never inside it
 * (CLAUDE.md, "An effect fills the post, border to border": an effect fills that box, so nothing of the glass's stands in it). The thread draws it in the post's footer, the front
 * door under the content area, and the ORIGIN box under its own; all three give it the plays store and the post `PostEffects` was given, so they share one reading of "a waiting play".
 *
 * It reads the tails `PostEffects` watches (a post it does not draw has none held, so a hidden post says nothing), of the plays that write and still count, at the version now.
 * A live rewind and a shown moment draw a past version of the post, which has no waiting play to speak of, so no note stands then. A waiting play that writes is always among
 * the post's acting plays (`writes` leaves out a reach and a face-down card, the filter here leaves out what `PostEffects` leaves out, and only a rewind hides the rest), so
 * `PostEffects`' no-acting-layers return needs no note of its own.
 */
export function WriteLateNote({ plays, post }: { readonly plays: Plays; readonly post: Act }) {
  const { api, instance } = useKayfa();
  const here = usePlays(plays, post.id);
  const rewound = useRewound(plays, post.id);
  const moment = useShownMoment(useLensStore());
  const writing = useMemo(() => writingKeys(instance.cards), [instance.cards]);
  const store = tailStore(api);
  const rows = useSyncExternalStore((l) => store.subscribe(post.id, l), () => store.rows(post.id));
  const waiting = useMemo(() => {
    const ids = new Set(here.plays.filter((p) => writes(p, writing) && !p.caught && !p.reversed && !p.opened && !p.cut && !p.untaken).map((p) => p.id));
    const own = rows.filter((r) => ids.has(r.play));
    return [...resolveWritten(own, versionsOf(own), currentVersion(own), 'current').values()].some((w) => 'waiting' in w);
  }, [here.plays, rows, writing]);
  if (rewound !== null || (moment !== null && here.plays.some((p) => p.id === moment)) || !waiting) return null;
  return <LateNote job="kayfabb-write" lead={({ ran }) => `This card's words are late: the job that writes them ${ran}.`} />;
}

/** One card's effect on a post, as `PostEffects` draws it: the layer it is drawn for, the card, and the plays it is given (its own, then any another card lends it). */
interface Wrap { readonly reach: Reach; readonly key: string; readonly mine: readonly CardPlay[]; readonly of: PostPlays }

/** A store entry with the saved states and releases of the lent plays added to it: the stores are keyed by play, so what each lender holds for its own plays is a union, never a clash. */
function joined(own: PostPlays, lender: PostPlays, lent: readonly CardPlay[]): PostPlays {
  const ids = new Set(lent.map((p) => p.id));
  const states = Object.entries(lender.states).filter(([id]) => ids.has(id));
  const released = [...lender.released].filter((id) => ids.has(id));
  if (states.length === 0 && released.length === 0) return own;
  return { ...own, states: { ...own.states, ...Object.fromEntries(states) }, released: new Set([...own.released, ...released]) };
}

/**
 * Takes each wrap of a card drawn by another (`CardUi.drawnBy`) out and appends its plays to the post layer's wrap of the card it names, after that card's own plays, each
 * play still carrying its own `reach`. Where the post has no wrap of the named card, one is made with no plays of its own in the post layer's first place (where the first
 * post-layer wrap stands, else last), so the post draws one effect of the card whatever lends it. The merged wrap is a post-layer wrap: `of` is the post's own store entry.
 */
export function handedOn(wraps: readonly Wrap[], post: PostPlays, cards: readonly CardUi[]): readonly Wrap[] {
  const lender = (key: string) => cards.find((c) => c.key === key)?.drawnBy;
  if (!wraps.some((w) => lender(w.key) !== undefined)) return wraps;
  const out = wraps.filter((w) => lender(w.key) === undefined);
  for (const w of wraps) {
    const named = lender(w.key);
    if (named === undefined) continue;
    const at = out.findIndex((o) => o.reach === 'post' && o.key === named);
    if (at >= 0) out[at] = { ...out[at]!, mine: [...out[at]!.mine, ...w.mine], of: joined(out[at]!.of, w.of, w.mine) };
    else {
      const first = out.findIndex((o) => o.reach === 'post');
      out.splice(first < 0 ? out.length : first, 0, { reach: 'post', key: named, mine: w.mine, of: joined(post, w.of, w.mine) });
    }
  }
  return out;
}

/**
 * Where a card's `Compose` is mounted: the post's words inside it, in a box this measures (client px) and tells it. When the slot goes (the post
 * leaves the screen) the compose ends with it. It is the card's to draw; this keeps only the box, the way out and the answer.
 */
function ComposeSlot({ composing, Compose, post, play, body, children }: {
  readonly composing: Composing; readonly Compose: NonNullable<CardUi['Compose']>; readonly post: Act; readonly play: PlayControls; readonly body: HTMLDivElement; readonly children: ReactNode;
}) {
  const [box, setBox] = useState<{ readonly w: number; readonly h: number } | null>(null);
  useLayoutEffect(() => {
    const el = body;
    const measure = () => { const r = el.getBoundingClientRect(); setBox((was) => (was && was.w === r.width && was.h === r.height ? was : { w: r.width, h: r.height })); };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [body]);
  /* Gone with its post, but not on a development remount that puts it straight back. */
  const alive = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; setTimeout(() => { if (!alive.current) play.dropCompose(composing); }, 0); };
  }, [play, composing]);
  return (
    <div className="kb-compose-slot">
      <Compose post={post} box={box} under={body} submit={play.submitCompose} cancel={play.cancelCompose} hold={play.holdCompose} ready={play.composeReady}>{children}</Compose>
      {/* Esc and Cancel do nothing while the play is out; this is where a sighted player sees why (the status says it aloud). */}
      {play.sending && <p className="kb-notice">Your play is on its way.</p>}
    </div>
  );
}

/**
 * What judging a post's words found, as drawn: whether a cover is registered at all, the stretches covered for a press and a selection (`Obscured.at`), those covered for Tab and a screen reader (`reading ?? at`; the same array while no
 * cover's `reading` is a judgment of its own: `splits`), and the edges of a stretch held for a selection (`cuts`, cover.tsx; empty while nothing is held).
 */
interface Judged { readonly on: boolean; readonly covered: readonly CoveredRange[]; readonly unread: readonly CoveredRange[]; readonly cuts: readonly number[] }

const NO_RANGES: readonly CoveredRange[] = [];
const NO_CUTS: readonly number[] = [];

/** The two lists and the held edges, as drawn or about to be. */
interface Drawn { readonly covered: readonly CoveredRange[]; readonly unread: readonly CoveredRange[]; readonly cuts: readonly number[] }
const NOTHING_DRAWN: Drawn = { covered: NO_RANGES, unread: NO_RANGES, cuts: NO_CUTS };

/**
 * Which judge a selection asks a cover: its `at`, or its `reading` where that is only a faster `at` (`Obscured.readingIsFasterAt`, Whoops!'s: the same answer but at a rare point, at a fraction of the cost). Tab and a screen reader ask
 * `reading ?? at`; a cover for which the two differ (Hot Box's, whose `reading` is a judgment of its own) splits the post it is on (`splits`), which is then judged twice.
 */
const selectionJudge = (c: Obscured): NonNullable<Obscured['reading']> => (c.readingIsFasterAt && c.reading ? c.reading : c.at);
const splits = (c: Obscured): boolean => selectionJudge(c) !== (c.reading ?? c.at);
const selectionAt = (c: Obscured, x: number, y: number): boolean => selectionJudge(c).call(c, x, y);
/* What a press's judgment asks a cover: its `at` with the press's stamp, but the `reading` of a cover whose `reading` is only a faster `at`: that `at` must equal its `reading`, so a stamp means nothing to it. */
const pressAt = (c: Obscured, x: number, y: number, stamp: number): boolean => (c.readingIsFasterAt && c.reading ? c.reading.call(c, x, y) : c.at(x, y, stamp));
const sameRanges = (a: readonly CoveredRange[], b: readonly CoveredRange[]): boolean => a === b || (a.length === b.length && a.every((r, i) => r[0] === b[i]![0] && r[1] === b[i]![1]));
const sameCuts = (a: readonly number[], b: readonly number[]): boolean => a === b || (a.length === b.length && a.every((c, i) => c === b[i]));

/** `found` as one of `kept` where it is the same ranges, so a list that did not change keeps its identity, which is what says nothing is owed. */
const reuse = (found: readonly CoveredRange[], ...kept: readonly (readonly CoveredRange[])[]): readonly CoveredRange[] => kept.find((k) => sameRanges(k, found)) ?? found;

/**
 * How many judgments the observers may make in `WINDOW_MS` before the rest wait for the window to pass. The judging cannot feed itself (the covered spans add no padding or border and change no text, and a
 * judgment that finds the same ranges sets nothing), so this is a floor under the argument, not a part of it: whatever a browser does, a post's words are never measured faster than this.
 */
const WINDOW_MS = 100;
const WINDOW_MOST = 4;

/**
 * The covered words of a post, judged (judge.ts) against the covers its cards have said (obscure.ts), for the BBCode renderer inside `box` (cover.tsx), and Tab and focus kept in step ("An obstacle blocks only what it sits on").
 *
 * Two judgments are made where a cover's `reading` is a judgment of its own (Hot Box's: the post is split, `splits`): `unread`, by `reading ?? at`, is what Tab and a screen reader follow (`aria-hidden`, `reachable`), and `covered`, by `at`, is what a
 * selection follows (`user-select: none`); a cover beside it whose `reading` is only a faster `at` (`Obscured.readingIsFasterAt`, Whoops!'s) is asked its `reading` for both, which is the same answer at a fraction of the cost.
 * Where no cover's `reading` is a judgment of its own they are one judgment, by `reading ?? at`, made once and given as one array. A link's words, which the renderer does not tag, are judged the same two ways by `reachable` on a split post (unread by `reading ?? at`, selectable as `covered` is), and once otherwise.
 *
 * It judges when the covers' version changes (a card says a new cover, or none), when `box` changes size (ResizeObserver), when the words are drawn again (MutationObserver, which only listens for a change of the box's *text*:
 * the renderer cutting its own spans changes none, so its own redrawing never wakes it) and when a picture in the words loads or fails to (a capture listener: a secret emoji's picture is judged covered until it has a box). Never on a pointer move, and only the post whose covers changed: each post has its own store and its own observers, none while it holds no cover.
 * Every primary press is noted on a post with a cover on (not one with Shift, one on something lifted over the words, or another button's; a post that is not split pays nothing more), and while it is down every judgment of the selection side is made with its stamp, as the press leaves the cover: on a post
 * split from the start and on one that becomes split under it (Hot Box's first touch opening a clearing), whatever judges it (a version, a picture, a resize), and its `selectstart` is its own.
 * Two other times, only while the post is split, judge `covered` (and the selection side of a link's words) again, and draw it at once (`flushSync`, inside the listener):
 * - A press (`pointerdown`, not one with Shift, which extends a selection), with the press's `timeStamp` (`pressAt`), so a selection the press starts is judged against the cover as it stood just before the press, as the press gate judges the press
 *   (press-gate.ts). It is drawn before the press's `mousedown` starts the selection.
 * - A selection starting anywhere in the document (`selectstart`), by `selectionAt` with no press's stamp (`at`, or the `reading` of a cover whose `reading` is only a faster `at`); see that listener for the starts it leaves alone and the caret it holds.
 *
 * Only the words a selection lies on wait (issue #1949): drawing the ranges again replaces the text nodes of the pieces it re-cuts (design 2026-11-29, section 2.3), and a selection whose node is replaced is lost. So on a split post each
 * judgment is kept as the latest (`latest`), and what is drawn is the latest everywhere but the stretch of pieces the document's selection lies on in `box` (`heldStretch`): a selection that is not collapsed, or a caret while the press
 * the re-judge ran for is down or a keyboard start extends from it. Inside that stretch the pieces keep their edges, words and marks, so React keeps their text nodes; a link the selection lies on keeps its selection side. Tab and focus
 * never wait. The cost, stated plainly: while a selection lies on some words, a change a card makes to those words (a line Hot Box's sweep newly clears, say) is not read out of or into a screen reader's view, nor in or out of a selection,
 * until the selection moves off them or is let go; a select-all lies on the whole post, so it holds the whole post. The listeners on `selectstart` and on the selection's changes (`settle`) say how each case is drawn.
 * A post that was never split holds nothing and draws each judgment at once. When the covers stop being split, the stretch the selection lies on keeps waiting until the selection leaves it, and then the post settles to its one judgment
 * (`lingering`; the owner's answer on #1949); when the last cover goes nothing stays held, so a cover that goes is never left drawn.
 *
 * A judgment sets the ranges only when they differ, which is what ends the render it causes. Then, once the renderer has drawn them (a layout effect on the ranges), `reachable` takes the links and buttons the cover leaves no way to out of the
 * Tab order, and focus that was on one goes to the mark of the card that covered it, with no scroll, so the way back to the post's state is the next thing Tab finds.
 */
function useJudgedWords(box: HTMLElement | null, covers: Covers): Judged {
  const now = useSyncExternalStore(covers.subscribe, covers.snapshot, covers.snapshot);
  const on = now.covers.length > 0;
  const split = now.covers.some(splits);
  const [drawn, setDrawn] = useState<Drawn>(NOTHING_DRAWN);
  /* What is drawn now, or set to be: a listener compares with it without a new listener for each judgment. */
  const shown = useRef(drawn);
  shown.current = drawn;
  /* The newest judgment, drawn everywhere a selection does not hold it back. */
  const latest = useRef<Pick<Drawn, 'covered' | 'unread'>>(NOTHING_DRAWN);
  /* The words as they were when last judged: a mutation that leaves the text alone is the renderer's own cutting (or a card's drawing around the words), and is not a reason to measure. */
  const judgedText = useRef<string | null>(null);
  /* Whether `reachable` has been run with a cover on and not yet given everything back: only then is there anything for it to undo. */
  const touched = useRef(false);
  const isCovered = useCallback((x: number, y: number) => covers.all().some((c) => (c.reading ?? c.at)(x, y)), [covers]);
  /* Whether a primary press on the box is still down, and its stamp: noted on every post with a cover on (the press listener below), so every judgment while it is down, split from the start or split under it, is made as the press leaves the cover (`selecting`). Its caret is a drag's anchor, and holds its piece. */
  const pressed = useRef(false);
  const pressedAt = useRef<number | null>(null);
  /* Ends a press noted on this box, or drops the stamp a cancelled one kept (the press listener's `end`). */
  const endPress = useRef<(() => void) | null>(null);
  /*
   * What a selection follows (a link's words are judged by it, as the pieces are, in `reachable`): on a split post, `at`, or a cover's `reading` where that is only a faster `at`; otherwise the one judgment. While a primary press
   * noted on this box is down, `at` with that press's stamp (`pressAt`: a cover whose `reading` is only a faster `at` is asked its `reading`): "a press is judged against the cover as it stood just before the press", so every judgment made while it is down (a version, a picture loading, a resize, the post
   * becoming split under it) leaves out what the press itself opened, for the selection it starts. The stamp removes only that, so it costs nothing to keep for the whole press; the first judgment after it is up has none. A press that
   * is cancelled keeps its stamp until its selectstart (`end`), so `pressedAt` is that press's stamp then too.
   */
  const selecting = useCallback((x: number, y: number) => {
    const stamp = pressedAt.current;
    return covers.all().some((c) => (stamp === null ? selectionAt(c, x, y) : pressAt(c, x, y, stamp)));
  }, [covers]);
  /*
   * Whether the post still holds the stretch a selection lies on though no cover splits it now (the owner's answer on #1949): a post that stops being split keeps that stretch, as a split post does, until the selection
   * leaves it, and then settles to its one judgment. `lingering` is the same as state, which arms the listeners that hear the selection leave; `splitDrawn` is whether the last drawing was made split.
   */
  const lingers = useRef(false);
  const splitDrawn = useRef(false);
  const [lingering, setLingering] = useState(false);
  /* The caret a keyboard start in this box extends from (`selectstart`): it holds its piece while the selection is still that caret. */
  const keyCaret = useRef<{ readonly node: Node; readonly offset: number } | null>(null);
  /* Whether a caret in the box holds its piece now. */
  const caretHolds = useCallback(() => pressed.current || keyCaret.current !== null, []);
  /* The links whose selection side `reachable` last left as it was, and a count bumped when the selection leaves one, which runs `reachable` again. */
  const heldLinks = useRef<readonly HTMLElement[]>([]);
  const [released, setReleased] = useState(0);
  /* Whether the selection lies on `el` and holds it: only on a split post, or one that still holds the stretch it was split in (`lingers`). */
  const holds = useCallback((el: HTMLElement): boolean => !!box && (covers.all().some(splits) || lingers.current) && selectionTouches(el, box.ownerDocument.getSelection(), caretHolds()), [box, covers, caretHolds]);

  /*
   * Draws the latest judgment, but for the stretch the selection lies on (none with `free`: a primary press replaces the selection; a caret counts as `caretHolds` says). `sync` draws it before the listener returns. Sets nothing where
   * nothing changes. A piece edge inside a held stretch never moves while it is held: the drawn ranges are kept there (`keepHeld`), and so is every cut already drawn there, beside the stretch's own edges, so a stretch that grows over
   * an edge only a cut made keeps it.
   */
  const draw = useCallback((sync: boolean, free = false) => {
    if (!box) return;
    const was = shown.current;
    const newest = latest.current;
    const all = covers.all(), splitNow = all.some(splits);
    /* A post that stops being split keeps holding (`lingers`) while some cover is still on it; once the last goes, nothing it covered is left drawn. */
    const held = free || all.length === 0 || !(splitNow || splitDrawn.current || lingers.current) ? null : heldStretch(box, box.ownerDocument.getSelection(), caretHolds());
    splitDrawn.current = splitNow;
    lingers.current = !splitNow && held !== null;
    setLingering(lingers.current);
    const edges = held === null ? NO_CUTS : [...new Set([...was.cuts.filter((c) => c > held[0] && c < held[1]), ...held.filter((c) => c > 0 && Number.isFinite(c))])].sort((p, q) => p - q);
    const next: Drawn = held === null ? { ...newest, cuts: NO_CUTS } : {
      covered: reuse(keepHeld(was.covered, newest.covered, held), newest.covered, was.covered),
      unread: reuse(keepHeld(was.unread, newest.unread, held), newest.unread, was.unread),
      cuts: sameCuts(was.cuts, edges) ? was.cuts : edges,
    };
    if (next.covered === was.covered && next.unread === was.unread && next.cuts === was.cuts) return;
    shown.current = next;
    if (sync) flushSync(() => setDrawn(next)); else setDrawn(next);
  }, [box, covers, caretHolds]);

  const judge = useCallback(() => {
    if (!box) return;
    judgedText.current = box.textContent;
    const all = covers.all();
    const was = shown.current;
    const old = latest.current;
    const read = reuse(all.length > 0 ? judgeWords(box, 'data-kb-at', isCovered) : NO_RANGES, was.unread, old.unread);
    /* A judgment while a primary press noted on this box is down is made as the press leaves the cover (`selecting`), the post split from the start or split under it (Hot Box's first touch opening a clearing). */
    const split = all.some(splits);
    /* With no cover whose `reading` is a different judgment the two are one: not measured twice, and the same array. */
    const selectable = split ? reuse(judgeWords(box, 'data-kb-at', selecting), was.covered, old.covered) : read;
    latest.current = { covered: selectable, unread: read };
    draw(false);
  }, [box, covers, isCovered, selecting, draw]);

  /* On the covers' version (and when a cover first comes or the last goes). */
  useLayoutEffect(() => { judge(); }, [judge, on, now.version]);

  /*
   * On a primary press on a post with a cover on (not one with Shift or on something lifted over the words): noted (`pressed`, `pressedAt`), with its end heard while it is down, its pointerup or cancel, or for one whose pointerup is lost (let go outside the window) the next move with no
   * button down or the next press elsewhere. That is all a post that is not split pays. While the post is split, the `at` judgment again, as the cover stands just before the press (see above); a post that only holds a
   * stretch it was split in (`lingering`) lets a primary press draw it free, since the press replaces the selection.
   */
  const settleHeld = useRef<(() => void) | null>(null);
  useEffect(() => {
    if (!box || !on) return undefined;
    const doc = box.ownerDocument;
    const lost = (event: Event) => {
      const e = event as PointerEvent;
      if (e.type === 'pointermove' ? e.buttons === 0 : !(e.target instanceof Node && box.contains(e.target))) end();
    };
    const unwatch = () => {
      doc.removeEventListener('pointermove', lost, true); doc.removeEventListener('pointerdown', lost, true);
      doc.removeEventListener('pointerup', end, true); doc.removeEventListener('pointercancel', end, true);
    };
    /*
     * A cancel ends the press (it holds nothing) but keeps its stamp for the selection side: on Android a long-press gets its pointercancel as the browser's selection takes the gesture over, before that selection's selectstart,
     * and the press's own clearing must stay out of the selection it starts. That selectstart is the press's own and drops the stamp (`endPress`), as does the next press elsewhere or move with no button down (`lost`, still heard).
     * A cancel that was a scroll has no selectstart: the kept stamp then only errs toward covered, and only on that press's own clearing, which closes by itself (Hot Box's `touchHold`), until the next press or buttonless move.
     */
    function end(event?: Event): void {
      pressed.current = false;
      if (event?.type === 'pointercancel') {
        doc.removeEventListener('pointerup', end, true); doc.removeEventListener('pointercancel', end, true);
      } else {
        unwatch();
        pressedAt.current = null;
      }
      settleHeld.current?.();
    }
    endPress.current = () => end();
    const onDown = (event: Event) => {
      const down = event as PointerEvent;
      if (liftedOver(down.target, box)) return;
      /* A press with Shift extends a selection that is already there, and the words it lies on are not replaced. */
      if (down.shiftKey) return;
      /* Only a primary press starts a selection and replaces the one there is; another button (a right click for the menu's Copy, a middle click) keeps it, and its stretch stays held. */
      const primary = down.button === 0;
      keyCaret.current = null;
      if (primary) {
        pressed.current = true; pressedAt.current = down.timeStamp;
        doc.addEventListener('pointermove', lost, { capture: true, passive: true }); doc.addEventListener('pointerdown', lost, { capture: true, passive: true });
        doc.addEventListener('pointerup', end, { capture: true, passive: true }); doc.addEventListener('pointercancel', end, { capture: true, passive: true });
      }
      if (!covers.all().some(splits)) {
        if (primary && lingers.current) draw(true, true);
        return;
      }
      const at = (x: number, y: number) => covers.all().some((c) => pressAt(c, x, y, down.timeStamp));
      latest.current = { ...latest.current, covered: reuse(judgeWords(box, 'data-kb-at', at), shown.current.covered, latest.current.covered) };
      /* Synchronously: the press's `mousedown` follows this event at once and starts the selection, so the words must already be drawn as this press leaves them. A render left to React would come after it. */
      draw(true, primary);
      /* A link's words are not in the pieces: they are judged by the same stamp, with the pieces drawn as this press leaves them. */
      reselect(box, at, primary ? undefined : holds);
    };
    box.addEventListener('pointerdown', onDown, { capture: true, passive: true });
    return () => {
      box.removeEventListener('pointerdown', onDown, true); unwatch();
      pressed.current = false; pressedAt.current = null; keyCaret.current = null; endPress.current = null;
    };
  }, [box, on, covers, draw, holds]);

  /*
   * On a selection starting anywhere in the document (`selectstart`: a drag begun in another post or outside this one, a select-all, a keyboard start), while the post is split: `covered` (and the selection side of a link's words)
   * is judged again as the cover stands now, by `selectionAt` with no press's stamp (`at`, or the `reading` of a cover whose `reading` is only a faster `at`), so a clearing that closed since this post's last press or version leaves its
   * words out of the selection that forms. It is drawn at once (`flushSync`), before the selection forms, but for the words a selection still lies on as it starts, which wait as they would for any judgment (see above). Not for the
   * selectstart of a press noted on this box that is still down: that press's judgments are made against the cover as it stood before it (`selecting`), and a re-cut now would replace the node its anchor
   * was just placed in. Nor for one inside a form control or an editable (an input, a textarea, a select, `contenteditable`), since a selection there cannot reach a post's words: every split post on the page hears each start, and
   * this keeps typing in the reply box from judging them. A selection started from a caret inside this box and aimed inside it (a keyboard start from there, Shift with an arrow) extends from that caret, so the caret's own piece is
   * held, as a press's caret is, and keeps its node; every other piece is drawn from the new judgment. The caret holds (`keyCaret`) while the selection is still that caret, and a link it lies in keeps its selection side the same
   * way. A select-all is aimed at the document's root, not inside the box, and replaces the selection whole, so a caret left in the box holds nothing then. A post that only lingers has its one judgment already: it is drawn, not judged.
   */
  const holding = split || lingering;
  useEffect(() => {
    if (!box || !holding) return undefined;
    const doc = box.ownerDocument;
    const onStart = (event: Event) => {
      if (pressed.current) return;
      /* The selectstart of a press cancelled as the browser's selection took it over is that press's own, as a live press's is: not judged again, and the stamp it kept goes. */
      if (pressedAt.current !== null) { endPress.current?.(); return; }
      const target = event.target instanceof Node ? event.target : null;
      const from = target instanceof Element ? target : target?.parentElement;
      if (from?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')) return;
      const sel = doc.getSelection();
      const caret = !!sel && sel.rangeCount > 0 && sel.isCollapsed && box.contains(sel.anchorNode) && target !== null && box.contains(target);
      keyCaret.current = caret ? { node: sel!.anchorNode!, offset: sel!.anchorOffset } : null;
      if (!covers.all().some(splits)) { draw(true); return; }
      const at = (x: number, y: number) => covers.all().some((c) => selectionAt(c, x, y));
      latest.current = { ...latest.current, covered: reuse(judgeWords(box, 'data-kb-at', at), shown.current.covered, latest.current.covered) };
      draw(true);
      reselect(box, at, holds);
    };
    doc.addEventListener('selectstart', onStart, { capture: true, passive: true });
    return () => doc.removeEventListener('selectstart', onStart, true);
  }, [box, holding, covers, draw, holds]);

  /*
   * While the post is split, or holds a stretch it was split in: the selection's changes and the end of a press redraw what a selection held, from the latest judgment, and return at once when nothing is owed. That is range arithmetic
   * and a walk of the pieces with `intersectsNode` (`heldStretch`), with no layout measured, so a drag's stream of selection changes stays cheap. A keyboard start's caret stops holding once the selection is no longer that caret, and a
   * link the selection has left is judged again (`released`). The end of a press noted on this box is heard by the press's own listener (`end`), which settles here: a pointerup changes no selection, and only the end of this box's press changes
   * what a caret holds, so nothing else here listens for one. When the covers stop being split, the stretch the selection lies on
   * waits as before, and once the selection leaves it the post settles to its one judgment and these listeners go.
   */
  useEffect(() => {
    if (!box || !holding) return undefined;
    const doc = box.ownerDocument;
    const settle = () => {
      const key = keyCaret.current;
      if (key) {
        const sel = doc.getSelection();
        if (!sel || !sel.isCollapsed || sel.anchorNode !== key.node || sel.anchorOffset !== key.offset) keyCaret.current = null;
      }
      const was = shown.current;
      /* A post that lingers owes a drawing even where its ranges already equal the judgment: the drawing is what finds the selection gone and ends the hold (a select-all holds the whole post with no cut). */
      if (was.covered !== latest.current.covered || was.unread !== latest.current.unread || was.cuts.length > 0 || lingers.current) draw(false);
      if (heldLinks.current.some((el) => !holds(el))) setReleased((n) => n + 1);
    };
    settleHeld.current = settle;
    doc.addEventListener('selectionchange', settle);
    return () => {
      doc.removeEventListener('selectionchange', settle);
      settleHeld.current = null; keyCaret.current = null;
    };
  }, [box, holding, draw, holds]);

  /* On the box's size, on the words drawn again and on a picture loading: only while a cover is registered, and never faster than WINDOW_MOST per WINDOW_MS (the rest wait, and are made once the window has passed). */
  useLayoutEffect(() => {
    if (!box || !on) return undefined;
    let stamps: number[] = [];
    let timer: ReturnType<typeof setTimeout> | null = null;
    const observed = () => {
      const t = performance.now();
      stamps = stamps.filter((s) => t - s < WINDOW_MS);
      if (stamps.length >= WINDOW_MOST) {
        timer ??= setTimeout(() => { timer = null; stamps = []; judge(); }, WINDOW_MS);
        return;
      }
      stamps.push(t);
      judge();
    };
    const resize = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(observed);
    resize?.observe(box);
    const mutate = new MutationObserver(() => { if (box.textContent !== judgedText.current) observed(); });
    mutate.observe(box, { childList: true, characterData: true, subtree: true });
    /* A picture in the words loading (or failing to) changes no text and need not change the box's size, but a unit judged by it (judge.ts's `unsized`) is covered only until then. A load does not bubble, so it is heard in capture. */
    box.addEventListener('load', observed, true);
    box.addEventListener('error', observed, true);
    return () => { resize?.disconnect(); mutate.disconnect(); box.removeEventListener('load', observed, true); box.removeEventListener('error', observed, true); if (timer) clearTimeout(timer); };
  }, [box, on, judge]);

  /* After the renderer has drawn the ranges: Tab, then focus. The covers' version is a dependency too, since a control with no words is judged at its center whatever the ranges did. */
  useLayoutEffect(() => {
    if (!box) return;
    /* A post no cover has been on has nothing to take out or give back: it is not searched, on mount or on any later version. */
    if (!on && !touched.current) return;
    /* Only the selection side of a link the selection lies on waits (`data-kb-covered`, `data-kb-quotable`: `released` runs this again once the selection leaves it). A link's own Tab side and focus (`tabindex`, `aria-hidden`, and focus moving to the card's mark) never wait: they replace no text node. */
    const waiting: HTMLElement[] = [];
    touched.current = on;
    const hid = reachable(box, on ? isCovered : null, on ? (split ? selecting : isCovered) : null, (el) => { const h = holds(el); if (h) waiting.push(el); return h; });
    heldLinks.current = waiting;
    const active = document.activeElement;
    if (!on || !(active instanceof HTMLElement) || !hid.includes(active)) return;
    const at = active.getBoundingClientRect();
    const keyed = covers.keyed();
    const card = (keyed.find(([, c]) => (c.reading ?? c.at)(at.left + at.width / 2, at.top + at.height / 2)) ?? keyed[0])?.[0];
    if (card !== undefined) markOf(box, card)?.focus({ preventScroll: true });
  }, [box, covers, isCovered, selecting, split, lingering, on, drawn, now.version, released, holds]);

  return { on, covered: drawn.covered, unread: drawn.unread, cuts: drawn.cuts };
}

/**
 * The post's words box, the plain block that holds them (`WORDS_BOX`), with the press gate on it (press-gate.ts) and its words judged (`useJudgedWords`): a press where a card covers the words does nothing to them, and the covered words are hidden from a selection and a screen reader.
 * Exported for tests of effects that draw inside the words.
 */
export function WordsBox({ covers, settles, seat, children }: { readonly covers: Covers; /** Where the box is kept for the post's landing host (`PostEffects`): set to the box while it is mounted. */ readonly seat?: MutableRefObject<HTMLElement | null>; /** The post's busy cards: the content area this stands in is marked while any is busy (settling.ts). */ readonly settles?: Settling; readonly children: ReactNode }) {
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const keep = useCallback((el: HTMLDivElement | null) => { setBox(el); if (seat) seat.current = el; }, [seat]);
  useSettlingMark(box, settles);
  usePressGate(box, covers);
  useCopyGate(box, covers);
  useEffect(() => (box ? registerCovers(box, covers) : undefined), [box, covers]);
  const judged = useJudgedWords(box, covers);
  return <div {...{ [WORDS_BOX]: '' }} ref={keep}><CoverPieces on={judged.on} covered={judged.covered} unread={judged.unread} cuts={judged.cuts}>{children}</CoverPieces></div>;
}

/** The post's words inside the compose's own body element, wherever in the tree the layers put it: the element is the slot's, so it never changes. */
function WordsIn({ el, covers, settles, seat, children }: { readonly el: HTMLDivElement; readonly covers: Covers; readonly settles?: Settling; readonly seat?: MutableRefObject<HTMLElement | null>; readonly children: ReactNode }) {
  useEffect(() => { if (!seat) return undefined; seat.current = el; return () => { if (seat.current === el) seat.current = null; }; }, [el, seat]);
  usePressGate(el, covers);
  useCopyGate(el, covers);
  useEffect(() => registerCovers(el, covers), [el, covers]);
  const judged = useJudgedWords(el, covers);
  const host = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { const h = host.current; if (h && el.parentNode !== h) h.appendChild(el); });
  /* After the layout effect that puts the element in the page, so its content area is found. */
  useSettlingMark(el, settles);
  return <><div ref={host} className="kb-compose-body" />{createPortal(<CoverPieces on={judged.on} covered={judged.covered} unread={judged.unread} cuts={judged.cuts}>{children}</CoverPieces>, el)}</>;
}

/** What the store takes from a draw or a wash that landed: the cells now covered and the live ids, and the live Acts read again where they are wanted. */
function afterSurface(plays: Plays, api: KayfaApi, play: Id, covered: number, live: readonly Id[]): void {
  plays.setSurfaces({ [play]: { covered, live } });
  if (plays.wantsSurface(play)) void readSurface(api, plays, play);
}

/**
 * The order cards nest around a post's words, the one place it is stated (PostEffects, MomentEffects and VersionEffects all take it). Given the
 * cards to wrap in play order (one entry for each card of a layer, `reach` naming the layer where it is not the post's own), it returns the
 * cards that redraw the words (`CardUi.redraws`) on the post's own reach as `redraws`, which wrap the words before every other card (the words' innermost),
 * then the cards that write on the post's own reach as `writing`, which wrap them next so their tail is the words' next sibling under every other
 * card, then `rest` outward from them (the `beneath` cards, then the others, then the cards that draw the post's reactions, `CardUi.drawsReactions`: they stand in for the
 * reactions row, which is drawn outside every effect's words, so no card's words hold them, and a card that makes its words inert while they are covered, as Whoops!'s ink
 * does, never takes their presses), then `takeovers`, then `covers` outermost, each group in the order given. A
 * takeover is a takeover whatever else it is, so `rest` never holds one; a card that covers the row (`CardUi.coversRow`) is in `covers` whatever else it is, so
 * neither `rest` nor `takeovers` holds one. It reads the cards' rules and UI alone, never who played a card or
 * who owns a character.
 */
export function nestOrder<T extends { readonly key: string; readonly reach?: Reach }>(
  cards: readonly T[], ui: readonly CardUi[], writing: ReadonlySet<string>, order?: readonly string[],
): { readonly redraws: readonly T[]; readonly writing: readonly T[]; readonly rest: readonly T[]; readonly takeovers: readonly T[]; readonly covers: readonly T[] } {
  const layer = (key: string) => { const c = ui.find((u) => u.key === key); return c?.coversRow === true || c?.fillsRow === true; };
  const take = (key: string) => ui.find((c) => c.key === key)?.takeover === true;
  const under = (key: string) => ui.find((c) => c.key === key)?.beneath === true;
  const loose = (key: string) => ui.find((c) => c.key === key)?.drawsReactions === true;
  const own = (c: T) => c.reach === undefined || c.reach === 'post';
  const redraw = (c: T) => ui.find((u) => u.key === c.key)?.redraws === true && own(c);
  const inside = (c: T) => !redraw(c) && !layer(c.key) && !take(c.key) && writing.has(c.key) && own(c);
  const others = cards.filter((c) => !redraw(c) && !inside(c));
  const restOf = others.filter((c) => !layer(c.key) && !take(c.key));
  return {
    redraws: cards.filter(redraw),
    writing: cards.filter(inside),
    rest: [...restOf.filter((c) => !loose(c.key) && under(c.key)), ...restOf.filter((c) => !loose(c.key) && !under(c.key)), ...restOf.filter((c) => loose(c.key))],
    takeovers: others.filter((c) => !layer(c.key) && take(c.key)),
    /* Innermost first, as every list here is wrapped: the later in `order` the nearer the words, and a card the order does not list outermost. The sort is stable, so the plays of one card keep the order given. */
    covers: others.filter((c) => layer(c.key)).sort((a, b) => rowRank(order, b.key) - rowRank(order, a.key)),
  };
}

/**
 * Whether a redrawing card's play is live for this reader: one on the post's own reach that the reader has not released themselves from. Read from the plays and the releases alone.
 * `redrawers` are the keys of the cards that redraw (`CardUi.redraws`).
 */
const redrawnBy = (wraps: readonly { readonly key: string; readonly reach?: Reach; readonly mine: readonly CardPlay[]; readonly of: { readonly released: ReadonlySet<Id> } }[], redrawers: ReadonlySet<string>): boolean =>
  wraps.some((w) => redrawers.has(w.key) && (w.reach === undefined || w.reach === 'post') && w.mine.some((p) => !w.of.released.has(p.id)));

/** The keys of the cards that redraw the words (`CardUi.redraws`). */
const redrawerKeys = (cards: readonly CardUi[]): ReadonlySet<string> => new Set(cards.filter((c) => c.redraws === true).map((c) => c.key));

/** The keys of the cards that write (`CardRules.writes`): only their plays have tails to read. */
const writingKeys = (cards: readonly CardRules[]): ReadonlySet<string> => new Set(cards.filter((c) => c.writes !== undefined).map((c) => c.key));
/** Whether a play is of a card that writes, on its post's own reach (a card that writes reaches a post alone). */
const writes = (play: CardPlay, keys: ReadonlySet<string>): boolean => keys.has(play.card) && !play.reach && !play.faceDown;
/** Each drive of a card (drivesOfPlays says which plays make one), in the order each was first played, with what the page knows of its gifts. */
/** The BBCode source of an Act's current words, for `EffectProps.body`; undefined where it has none (a hidden version). */
function bodyText(a: Act): string | undefined {
  const body = a.currentPayload.body;
  return typeof body === 'string' ? body : undefined;
}

function drivesOf(played: readonly PlayedDrive[], card: string, gifts: ReadonlyMap<Id, Gifts>, now: number): readonly Drive[] {
  return played.filter((d) => d.card === card).map((d): Drive => {
    const g = gifts.get(d.id);
    return { id: d.id, plays: d.plays, closes: new Date(d.closes).toISOString(), open: d.closes > now, total: g?.total ?? 0, count: g?.count ?? 0, gifts: g?.gifts ?? [], more: (g?.gifts.length ?? 0) < (g?.count ?? 0) };
  });
}

const NOTHING_WRITTEN: ReadonlyMap<Id, Written> = new Map();
/** What an effect is given of the tails: those of its own plays that write, and none for a card that does not. */
function writtenOf(all: ReadonlyMap<Id, Written>, mine: readonly CardPlay[], keys: ReadonlySet<string>): ReadonlyMap<Id, Written> {
  if (all.size === 0 || !mine.some((p) => writes(p, keys))) return NOTHING_WRITTEN;
  return new Map(mine.flatMap((p): [Id, Written][] => { const w = all.get(p.id); return w ? [[p.id, w]] : []; }));
}

/** A play beyond a post has no post author to save its state (save_effect_state, 0055): refused without asking. */
const beyondSave: EffectProps['save'] = async () => ({ ok: false, error: 'a card beyond a post keeps no state on the post' });

/**
 * The time, redrawn when the soonest of these plays' ends passes, so a play beyond a post stops drawing at its end without a reread
 * (its way out). Nothing is scheduled while none ends ahead.
 */
export function useUntil(plays: readonly CardPlay[]): number {
  const { api } = useKayfa();
  const [now, setNow] = useState(() => api.now());
  const next = nextEnd(plays, now);
  useEffect(() => {
    if (next === null) return;
    /* A timer's delay is held under 2^31 ms; a later end is waited for in steps, each re-arming at the time it wakes to. */
    const timer = setTimeout(() => setNow(api.now()), Math.min(TIMER_MOST, Math.max(0, next - api.now()) + 1));
    return () => clearTimeout(timer);
  }, [api, next, now]);
  return now;
}

/**
 * One card's effect on one post, given a `show` bound to that post and card, and clearing the card's view when the effect
 * is gone (unmounted: the plays that drew it left, or the post did), so a mark never keeps saying what a dead effect last
 * said. `show` is stable for the pair, so an effect may list it in its dependencies. A view is keyed by post and card,
 * not by where the post is drawn: a post is drawn once on a page, in its thread or in the ORIGIN box of a thread spun
 * from it, never both, so the two places never share a key at once.
 */
function BoundEffect({ Effect, store, covers, settles, marks, cardKey: card, tallies, ...props }: Omit<EffectProps, 'show' | 'obscure' | 'settling' | 'followed' | 'holdScreen' | 'still' | 'moment' | 'covered' | 'tally' | 'landing' | 'holdLandings'> & { /** The thread's tallies, given only to a card that reads them (`CardUi.readsTally`) and only where the reader's row shows the totals. */ readonly tallies?: Tallies; readonly Effect: ComponentType<EffectProps>; readonly store: Plays; /** The post's covers (obscure.ts), which `obscure` says this card's into. */ readonly covers: Covers; /** The post's busy cards (settling.ts), which `settling` says this card's into. */ readonly settles: Settling; /** The card whose effect this is: not always its first play's card, where plays are lent to it (`handedOn`). */ readonly cardKey: string }) {
  const post = props.post.id;
  /* A view is a post's: an effect above the post, drawn on many posts at once, says none (its mark is its target's). */
  const own = props.reach === 'post';
  const show = useCallback((view: CardView | null) => { if (own) store.setView(post, card, view); }, [store, post, card, own]);
  useEffect(() => () => { if (own) store.setView(post, card, null); }, [store, post, card, own]);
  const obscure = useObscure(covers, card, own);
  const settling = useSettle(settles, `${props.reach}:${card}`);
  const followed = useFollowed(card);
  const holdScreen = useHoldScreen();
  const covered = useCovered();
  /* A card that draws its own arrival is told where the post's landing run is, while the run is one of the plays it draws (`CardUi.entrance`). The one subscription is the post's own (`useLanding.ts`). */
  const cardUi = useKayfa().ui.cards.find((c) => c.key === card);
  const entrance = cardUi?.entrance === true;
  const run = usePostLanding(store, post).run;
  const landingPlay = entrance && own && run !== null && run.phase !== 'flying' && props.plays.some((p) => p.id === run.play) ? run.play : null;
  const landingPhase = landingPlay !== null && run !== null && run.phase !== 'flying' ? run.phase : null;
  /* An entrance that is not a fold is owed while the post is covered: a run that reaches `opened` under a cover gives the effect nothing, and the effect is given that beat once the post is uncovered, one play at a time (owed.ts). A fold's never waits. */
  const owing = entrance && own && cardUi?.foldsRow !== true;
  const [owed, owe] = useReducer(stepOwedWiring, covered, (c) => ({ ...OWED_START, covered: c }));
  /* The plays whose `opened` beat came under a cover: the live run no longer gives them, it is the owed state that does. */
  const deferred = useRef<Set<string>>(new Set());
  /* The plays whose `opened` beat this effect has heard, live or owed: a run still at `opened` when the cover shuts again is not owed a second time. */
  const heard = useRef<Set<string>>(new Set());
  useEffect(() => { if (owing) owe({ kind: 'covered', covered }); }, [owing, covered]);
  /* A run that reaches `opened` uncovered while an owed play is given or waits is owed behind it, so it is given after it, in order, and never lost (`oweBehind`). */
  const queued = owed.giving !== null || owed.owed.length > 0;
  useEffect(() => {
    if (!owing || landingPlay === null || landingPhase !== 'opened' || heard.current.has(landingPlay)) return;
    heard.current.add(landingPlay);
    if (covered) { deferred.current.add(landingPlay); owe({ kind: 'opened', play: landingPlay }); return; }
    if (queued) { deferred.current.add(landingPlay); owe({ kind: 'behind', play: landingPlay }); }
  }, [owing, landingPlay, landingPhase, covered, queued]);
  /* A play that left the effect is no longer owed. */
  useEffect(() => {
    if (!owing) return;
    for (const id of [...owed.owed, ...(owed.giving === null ? [] : [owed.giving])]) if (!props.plays.some((p) => p.id === id)) { deferred.current.delete(id); heard.current.delete(id); owe({ kind: 'gone', play: id }); }
  }, [owing, owed.owed, owed.giving, props.plays]);
  /* The effect is given the beat for a frame, the animation frame after it was set or a timer where none comes (a hidden tab), as Landing.tsx ends its run. */
  const waiting = owed.giving !== null || (owed.owed.length > 0 && !owed.covered && !owed.held);
  useEffect(() => {
    if (!waiting) return;
    let done = false;
    const end = (): void => { if (!done) { done = true; owe({ kind: 'frame' }); } };
    const frame = requestAnimationFrame(end);
    const timer = setTimeout(end, FRAME_FALLBACK_MS);
    return () => { done = true; cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [waiting, owed.giving]);
  /* A beat already given live stays live when a cover shuts over it or others queue: it is not taken back and given again. */
  const heardLive = landingPlay !== null && heard.current.has(landingPlay) && !deferred.current.has(landingPlay);
  const live = landingPlay !== null && landingPhase !== null && !(owing && landingPhase === 'opened' && (((covered || queued) && !heardLive) || deferred.current.has(landingPlay) || owed.owed.includes(landingPlay) || owed.giving === landingPlay));
  const liveHere = live ? landingPlay : null;
  const livePhase = live ? landingPhase : null;
  const givingPlay = owing ? owed.giving : null;
  /* One object while the run stands where it was, so an effect may list it among its dependencies. */
  const landing = useMemo(() => (givingPlay !== null ? { play: givingPlay, phase: 'opened' as const } : liveHere !== null && livePhase !== null ? { play: liveHere, phase: livePhase } : undefined), [givingPlay, liveHere, livePhase]);
  /* A hold on the post's landings is the card's own, released with the effect as a busy mark is (`useSettle`). An arrival that holds the post holds the next owed one too. */
  const holdKey = `${props.reach}:${card}`;
  const holdLandings = useCallback((held: boolean) => { landingsOf(store).hold(post, holdKey, held); if (owing) owe({ kind: 'held', held }); }, [store, post, holdKey, owing]);
  useEffect(() => () => { landingsOf(store).hold(post, holdKey, false); }, [store, post, holdKey]);
  /* The post's counts, read here so a reaction wakes only the effects that read them (`CardUi.readsTally`), never the rest of the post's. */
  const tally = useTallyIf(tallies ?? null, props.post.id);
  /* The card's sounds warm while its effect's code loads, so they are ready when the effect asks (`CardUi.sounds`). */
  useWarmSounds(useKayfa().ui.cards.find((c) => c.key === card)?.sounds);
  /* An effect may load on first use: until it lands the post shows its words (`children`), so a post never pops in without them. */
  return <Suspense fallback={<Loading settles={settles} id={`${LOAD_PREFIX}${props.reach}:${card}`}>{props.children}</Loading>}><Effect {...props} still={false} moment={null} show={show} obscure={obscure} settling={settling} followed={followed} holdScreen={holdScreen} covered={covered} marks={marks} tally={tally} holdLandings={holdLandings} {...(landing ? { landing } : {})} /></Suspense>;
}

/**
 * A card's `obscure`, bound to the post's covers and the card's key: stable for the pair, so an effect may list it in its dependencies. The card's cover is cleared when its effect is gone, as
 * its view is, so a cover never outlives the effect that drew it. A card above the post covers none of this post's words (`own` is false), so it says nothing.
 */
function useObscure(covers: Covers, card: string, own: boolean): (cover: Obscured | null) => void {
  const obscure = useCallback((cover: Obscured | null) => { if (own) covers.set(card, cover); }, [covers, card, own]);
  useEffect(() => () => { if (own) covers.set(card, null); }, [covers, card, own]);
  return obscure;
}

/* ------------------------------------------------------------------------------ a play's moment ---- */

/** What a moment draws and what it names (docs/plans/2026-11-03-effect-history-design.md, section 3). */
export interface MomentParts {
  /** The plays on the post then whose cards play in a moment (`playsInMoment`), in play order. */
  readonly drawn: readonly CardPlay[];
  /** What each drawn play had saved then, by play; a play that had saved none is absent and is drawn as it landed. */
  readonly states: Readonly<Record<Id, EffectState>>;
  /**
   * Everything else on the post then, and every play above it, in words: "Holdy", "a card set face down", "Smear, caught by Trappy",
   * "Sparkly on Spritey". Never the play whose moment it is: its mark, its Lens row and an ORIGIN box's head already name it (the owner,
   * 2026-11-07: "Also on the post then" naming the spun play itself was redundant).
   */
  readonly named: readonly string[];
  /** What became of the play itself as it landed, where it was not simply played: "Caught by Trappy". Null for a play that landed. */
  readonly own: string | null;
  /**
   * The moment's own play where its reach is a character (a spin's moment: the play the spin was made from, which is no layer on the post): its
   * card's effect is drawn around the post, playable like every other in the moment, and it is named nowhere. Null for a play on a post.
   */
  readonly above: CardPlay | null;
}

/**
 * Whether a card's effect plays in a play's moment (docs/plans/2026-11-16-playable-moments-design.md, section 5): it has an effect, is no
 * takeover, and its rules have neither a surface nor a drive. The last two conditions go with issue #774, which gives a moment the read of
 * the past that a surface's cells and a drive's gifts need.
 */
export function playsInMoment(rules: CardRules | undefined, ui: CardUi | undefined): boolean {
  return ui?.Effect !== undefined && ui.takeover !== true && rules?.surface === undefined && rules?.drive === undefined;
}

/**
 * A post's row as an effect stands in it, read once for every place that draws effects around a post's words (`PostEffects`, `MomentEffects`): what a card's effect is given of the row
 * (`fold` for a card that folds it, `cover` for one that covers it, each only on the post's own reach), and the fill layer of a card that fills it (thread/fill.tsx). A card fills
 * the row wherever a `RowFillCtx` is given (a thread's post, the ORIGIN box, the front door, a moment), whatever the place; where none is, it wraps the words as any other.
 */
function useRowBinding() {
  const fold = useRowFold();
  const cover = useRowCover();
  const fill = useRowFill();
  return {
    /** The `fold` and `cover` props the card's effect is given on this reach. */
    props: (card: CardUi, reach: Reach): Pick<EffectProps, 'fold' | 'cover'> => ({
      ...(fold !== null && reach === 'post' && card.foldsRow ? { fold } : {}),
      ...(cover !== null && reach === 'post' && card.coversRow ? { cover } : {}),
    }),
    /** Whether the card's effect is drawn in the row's layer rather than around the words. */
    fills: (card: CardUi, reach: Reach): boolean => fill !== null && reach === 'post' && card.fillsRow === true,
    /** The layer's element for a card that fills (null until it is in the page). */
    host: (key: string): HTMLElement | null => fill?.host(key) ?? null,
    /** The effect drawn into its layer, covered while a cover ranked outside it is shut. */
    portal: (bound: ReactNode, key: string, id: string, host: HTMLElement): ReactNode => createPortal(<CoveredCtx.Provider key={id} value={fill!.covered(key)}>{bound}</CoveredCtx.Provider>, host, id),
  };
}

/** The moment's own time as an epoch: a play's is its own date, a spin's is the spin's, and every play is judged live or over at it. */
export function momentTime(moment: PlayMoment): number {
  const stated = Date.parse(moment.at);
  return Number.isNaN(stated) ? Date.parse(moment.layers[0]!.act.createdAt) : stated;
}

/**
 * Splits a moment into what is drawn and what is named. Liveness is judged at the play's own time, never now: a Use that had ended
 * by then is left out, a play an admin had ended by then is named "ended by an admin" (its card_end is among the layers, before the moment), a caught play is named "caught by" its trap's card (the spring that caught it made that card public), and a
 * card back is named as a back, always, even once it sprang: which card it is is never read. A play above the post is named with
 * what it was on, and never drawn, since its moment isn't one post's; the moment's own play, where it is on a character, is the one
 * exception (`above`), judged at the moment's time as every other is: live then, and its card's effect drawn. A card whose effect does not play in a moment (`playsInMoment`) is named.
 */
export function momentParts(moment: PlayMoment, rules: readonly CardRules[], ui: readonly CardUi[], nameOf: (character: Id | null) => string): MomentParts {
  const at = momentTime(moment);
  const cardName = (key: string) => rules.find((c) => c.key === key)?.name ?? key;
  const springs = moment.layers.map((l) => l.act).filter((a) => a.kind === 'spring');
  /* A play an admin had ended by then: its card_end rides among the layers, and counts only when it came before the moment. */
  const endedBy = new Map(moment.layers.map((l) => l.act).filter((a) => a.kind === 'card_end' && a.targetActId !== null && Date.parse(a.createdAt) <= at).map((a) => [a.targetActId!, a.id] as const));
  const drawn: CardPlay[] = [];
  const states: Record<Id, EffectState> = {};
  const named: { readonly words: string; readonly play: CardPlay }[] = [];
  /* The first layer is the play whose moment it is (play_moment, 0072): drawn where its card is, and never named beside itself. */
  const self = moment.layers[0]!.act.id;
  let own: string | null = null;
  let above: CardPlay | null = null;
  for (const { act, state } of moment.layers) {
    if (act.kind === 'spring' || act.kind === 'card_end') continue;
    const play = playOf(act);
    if (!play) continue;
    /* A play whose first generation failed never took: a live post leaves it out (`PostEffects`), so a moment of that post does too, drawing and naming nothing of it. */
    if (play.untaken) continue;
    if (play.reach) {
      /* The moment's own play on a character: not a layer on the post, drawn around it where it was live and its card has an effect. */
      if (act.id === self && play.reach === 'character' && !play.caught && !endedBy.has(play.id) && (play.ends === undefined || Date.parse(play.ends) > at) && ui.find((c) => c.key === play.card)?.Effect) above = play;
      continue;
    }
    if (act.id === self && (play.faceDown || play.caught !== undefined)) {
      /* A back says nothing of itself; a caught play says what caught it, as its own fate rather than as something else on the post. */
      if (play.caught !== undefined) {
        const trap = springs.find((s) => s.payload.set === play.caught)?.payload.card;
        own = `Caught by ${typeof trap === 'string' ? cardName(trap) : 'a trap'}`;
      }
      continue;
    }
    if (play.faceDown) {
      /* A back whose time had passed by then, with nothing springing it, was gone from the post then (card_target), as now. */
      if (shownPlays([play], at).length === 0 && !springs.some((x) => x.payload.set === play.id)) continue;
      named.push({ words: 'a card set face down', play });
      continue;
    }
    if (play.caught !== undefined) {
      const trap = springs.find((s) => s.payload.set === play.caught)?.payload.card;
      named.push({ words: `${cardName(play.card)}, caught by ${typeof trap === 'string' ? cardName(trap) : 'a trap'}`, play });
      continue;
    }
    if (endedBy.has(play.id)) {
      named.push({ words: `${cardName(play.card)}, ended by an admin`, play });
      continue;
    }
    if (play.ends !== undefined && Date.parse(play.ends) <= at) continue;
    const card = rules.find((c) => c.key === play.card);
    if (playsInMoment(card, ui.find((c) => c.key === play.card))) {
      drawn.push(play);
      if (state) states[play.id] = state;
    } else if (act.id !== self) {
      named.push({ words: cardName(play.card), play });
    }
  }
  const where = (a: PlayAbove) => (a.reach === 'character' ? nameOf(a.target) : `the ${a.reach}`);
  return {
    drawn: drawn.sort(inPlayOrder),
    states,
    named: [
      ...named.sort((a, b) => inPlayOrder(a.play, b.play)).map((n) => n.words),
      ...moment.above.map((a) => `${cardName(typeof a.act.payload.card === 'string' ? a.act.payload.card : '')} on ${where(a)}`),
    ],
    own,
    above,
  };
}

/** What a moment draws: its parts, and the store of its drawn plays and their saved states. Kept by the moment object, built again only for other rules or other cards. */
interface Drawing { readonly rules: readonly CardRules[]; readonly ui: readonly CardUi[]; readonly parts: MomentParts; readonly store: Plays }
const drawings = new WeakMap<PlayMoment, Drawing>();
function momentDrawing(moment: PlayMoment, rules: readonly CardRules[], ui: readonly CardUi[]): Drawing {
  const kept = drawings.get(moment);
  if (kept && kept.rules === rules && kept.ui === ui) return kept;
  /* What is drawn does not depend on names, so the parts are made with none. */
  const parts = momentParts(moment, rules, ui, () => '');
  const store = createPlays();
  /* The moment's own play on a character is in the store too (it is `above`, not drawn among the post's layers), so the moment's landing host finds it to throw. */
  store.add(moment.layers.map((l) => l.act).filter((a) => parts.drawn.some((p) => p.id === a.id) || a.id === parts.above?.id));
  store.setStates(parts.states);
  const made = { rules, ui, parts, store };
  drawings.set(moment, made);
  return made;
}

/**
 * The Plays store of a moment's drawn plays with the states they had saved then (`momentParts`), one for a moment (the cache holds one entry per moment, replaced when its rules or cards change): the moment's effects (`MomentEffects`) and the row a moment is
 * drawn in (thread/row.tsx `usePostRow`) read the same store, so the fold, the covers and the fills of the row are those of the plays the moment draws. Nothing here reads or changes a live post's store.
 */
export function momentStore(moment: PlayMoment, rules: readonly CardRules[], ui: readonly CardUi[]): Plays {
  return momentDrawing(moment, rules, ui).store;
}

const NOTHING_SAVED = 'nothing in a moment is saved';
const momentSave: EffectProps['save'] = async () => ({ ok: false, error: NOTHING_SAVED });
const momentRelease: EffectProps['release'] = async () => ({ ok: false, error: NOTHING_SAVED });
const momentGive: EffectProps['give'] = async () => ({ ok: false, error: NOTHING_SAVED });
const momentMore: EffectProps['moreGifts'] = async () => {};
/**
 * A surface in a moment: nothing is drawn or washed, and the moment holds no read of the layer (it is not in the play's moment), so it has
 * no cells and no acts (null, never read), and `near` does nothing. A card with a surface is named in a moment today (`playsInMoment`);
 * this is the face a surface is given on a History version, until issue #774 reads the past for it.
 */
const momentSurface = (most: number): NonNullable<EffectProps['surface']> => ({
  covered: 0, most, acts: null, near: nothing,
  draw: async () => ({ ok: false, error: NOTHING_SAVED }), wash: async () => ({ ok: false, error: NOTHING_SAVED }),
});
const nothing = () => {};
const NONE_RELEASED: ReadonlySet<Id> = new Set();
/** Nobody in particular reads a moment: the same for every reader, and one object so an effect may list it in its dependencies. */
const MOMENT_READER: EffectProps['reader'] = Object.freeze({ author: false, caster: false });

/**
 * A play's moment, drawn: `children` (the moment's version of the post, as the caller draws a post's words) wrapped in the effects of
 * the moment's drawn layers (`momentParts`), each run as it runs live at the moment's time (`EffectProps.moment`), from the state it had
 * saved then, with no marks, a `save` and a `release` that refuse without asking, and a `followed` that does nothing; its `show` hands the
 * whole view to `onView`, by card. The layers wrap in the order PostEffects wraps a post's own (`nestOrder`), from a Plays store of its
 * own, so nothing here reads or changes the live post's, and share one ink registry as a post's do. The reader is nobody in particular:
 * a moment is the same for every reader. Each effect is given the moment's row's `covered` (`CoveredCtx`), as a live post's is, so an
 * effect that starts on sight waits while a cover over the moment's row is shut.
 */
export function MomentEffects({ moment, place, nameOf, onView, lands, children }: {
  readonly moment: PlayMoment; readonly place: EffectPlace;
  /** The moment's own play, thrown at the post as it was when this is drawn (a play's own moment; "As it was spun" gives none). Each mount arrives it again, so Reset (which remounts this) plays it again. */
  readonly lands?: Id;
  readonly nameOf: (character: Id | null) => string;
  /** The view each drawn card's effect shows, by card key, or null when its effect is gone. */
  readonly onView: (card: string, view: CardView | null) => void;
  readonly children: ReactNode;
}) {
  const { instance, ui } = useKayfa();
  /* What is drawn does not depend on names, so a caller's new `nameOf` never builds the store again; the store is the moment's own, which its row reads too (`momentStore`). */
  const { parts, store } = momentDrawing(moment, instance.cards, ui.cards);
  const here = store.get(moment.version.id);
  /* A play the moment's own store has not landed yet is not drawn, as on a live post (`useLanding.ts`). */
  const { withheld: held } = usePostLanding(store, moment.version.id);
  /* The play to land is withheld from the first frame, before it is arrived below, so its effect is never drawn and taken away again. */
  const [asked, setAsked] = useState(lands === undefined);
  const withheld = useMemo(() => (asked || lands === undefined || held.has(lands) ? held : new Set([...held, lands])), [asked, lands, held]);
  const counted = useMemo(() => withHandedOut(drawnNow(here.plays, withheld)), [here.plays, withheld]);
  const above = parts.above !== null && !withheld.has(parts.above.id) ? parts.above : null;
  /* Where the moment's words are drawn, for the moment's landing host (Landing.tsx). */
  const seat = useRef<HTMLElement | null>(null);
  /* After the host's join (a child's layout effect runs first): the play arrives, and the host throws it once the moment's content area is framed. */
  useLayoutEffect(() => {
    if (lands === undefined) return;
    const own = [...here.plays, ...(parts.above === null ? [] : [parts.above])].find((p) => p.id === lands);
    if (own !== undefined) landingsOf(store).arrive({ play: own.id, home: homeOf(own), beyond: own.reach !== undefined }, { again: true });
    setAsked(true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  /* The moment's ink registry, one for all its effects (claims.ts), ranked as PostEffects ranks them. */
  const claims = useMemo(createClaims, []);
  const row = useRowBinding();
  const filled: ReactNode[] = [];
  const covering = useMemo(createCovers, []);
  const settles = useMemo(createSettling, []);
  const at = useMemo(() => momentTime(moment), [moment]);
  /*
   * The tails of the plays then that write, at the version the play landed on (the post's own rows for it alone, so a tail that was made
   * later, for an edit after it, is not here). The moment names its version by the Act, whose `editedAt` is the edit's time, so the version
   * is found in the post's History, read once when a writing play is drawn here.
   */
  const writing = useMemo(() => writingKeys(instance.cards), [instance.cards]);
  const redrawers = useMemo(() => redrawerKeys(ui.cards), [ui.cards]);
  const writingPlays = here.plays.filter((p) => writes(p, writing));
  const tailRows = useTails(moment.version, writingPlays.map((p) => p.id));
  const drawnAt = useMomentVersion(moment.version, writingPlays.length > 0);
  const written = useMemo(() => resolveWritten(tailRows, [], drawnAt, 'version'), [tailRows, drawnAt]);
  /*
   * The moment's own play on a character is ordered as PostEffects orders a post's author's (`nestOrder`): given before the post's own cards, so inside them, and inside every takeover.
   * Built once for the moment's plays, so each drawn card is handed the same `plays` and `written` on every render of this one: an effect that says a fresh view in an effect listing
   * them in its dependencies says it once, not once for each render its own view causes.
   */
  const order = useMemo(() => {
    const wraps = [
      ...(above ? [{ key: above.card, reach: 'character' as const, mine: [above] }] : []),
      ...[...new Set(counted.map((p) => p.card))].map((key) => ({ key, reach: 'post' as const, mine: counted.filter((p) => p.card === key) })),
    ];
    const nested = nestOrder(wraps, ui.cards, writing, ui.rowOrder);
    const list = [...nested.redraws, ...nested.writing, ...nested.rest, ...nested.takeovers, ...nested.covers].map((w) => ({ ...w, written: w.reach === 'post' ? writtenOf(written, w.mine, writing) : NOTHING_WRITTEN }));
    /* A moment's reader has released nothing, so a redrawing play in it is live: every other effect is given `redrawn`. */
    return { list, inside: nested.redraws.length + nested.writing.length, redrawn: nested.redraws.length > 0 };
  }, [counted, above, ui.cards, writing, written]);
  /* The words box holds the words and the writing cards' wraps; every other wrap is outside it, as in PostEffects. */
  let wrapped: ReactNode = children;
  const words = (node: ReactNode) => <CoversCtx.Provider value={covering}><WordsBox covers={covering} settles={settles} seat={seat}>{node}</WordsBox></CoversCtx.Provider>;
  if (order.inside === 0) wrapped = words(wrapped);
  for (const [rank, { key, reach, mine, written: tails }] of order.list.entries()) {
    const card = ui.cards.find((c) => c.key === key)!;
    const Effect = card.Effect!;
    /* A card that fills the row is drawn in its layer over the row, not around the words, as on a live post (`PostEffects`); until the layer is in the page it draws nothing. */
    const layer = row.fills(card, reach);
    const hosted = layer ? row.host(key) : null;
    if (!layer || hosted !== null) {
      const bound = (
        <MomentEffect key={`${reach}:${key}`} Effect={Effect} card={key} at={at} onView={onView} covers={covering} settles={settles}
          post={moment.version} {...(bodyText(moment.version) !== undefined ? { body: bodyText(moment.version)! } : {})} {...(order.redrawn && !redrawers.has(key) ? { redrawn: true as const } : {})} plays={mine} states={reach === 'post' ? here.states : NO_STATES} released={NONE_RELEASED}
          written={tails} {...(drawnAt !== null && reach === 'post' ? { version: drawnAt } : {})}
          reader={MOMENT_READER} tally={null} place={place} reach={reach} nameOf={nameOf} ink={claims.at(`${reach}:${key}`, rank)} {...row.props(card, reach)}>
          {layer ? null : wrapped}
        </MomentEffect>
      );
      if (hosted !== null) filled.push(row.portal(bound, key, `${reach}:${key}`, hosted));
      else wrapped = bound;
    }
    if (rank + 1 === order.inside) wrapped = words(wrapped);
  }
  return <>{wrapped}{filled}<Landing key="landing" plays={store} post={moment.version} seat={seat} settles={settles} /></>;
}

/** The id of the version a moment's post is drawn at, read from the post's History once it is wanted; null until then and where it is not found. */
function useMomentVersion(version: Act, wanted: boolean): Id | null {
  const { api } = useKayfa();
  const [found, setFound] = useState<Id | null>(null);
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    api.history(version.id).then((history) => { if (live) setFound(versionAt(history, version.editedAt)); }, () => { /* the moment is drawn without its tails */ });
    return () => { live = false; };
  }, [api, version.id, version.editedAt, wanted]);
  return found;
}

/**
 * A version of a post drawn with the tails its writing plays made for it, still (History, design section 7): each play's effect in still mode,
 * given `written` for this version's own rows and no saved state, so a tail shows in full whatever was cleared. A play with nothing for this
 * version draws none, and a post whose plays have nothing draws its words alone. Nothing here saves, releases or takes input.
 */
export function VersionEffects({ post, version, body, plays, written, nameOf = () => '', children }: {
  /** The post (its words are `children`, the version's own). */
  readonly post: Act; readonly version: Id;
  /** The version's own BBCode source, given to each effect as `EffectProps.body`. */
  readonly body?: string;
  /** The live writing plays on the post, in play order; those with nothing in `written` are left out. */
  readonly plays: readonly CardPlay[];
  readonly written: ReadonlyMap<Id, Written>;
  readonly nameOf?: (character: Id | null) => string; readonly children: ReactNode;
}) {
  const { ui, instance } = useKayfa();
  const writing = useMemo(() => writingKeys(instance.cards), [instance.cards]);
  const has = plays.filter((p) => written.has(p.id));
  const covering = useMemo(createCovers, []);
  const settles = useMemo(createSettling, []);
  const [probe, setProbe] = useState<HTMLSpanElement | null>(null);
  useSettlingMark(probe, settles);
  const order = nestOrder([...new Set(has.map((p) => p.card))].filter((k) => ui.cards.find((c) => c.key === k)?.Effect).map((key) => ({ key })), ui.cards, writing, ui.rowOrder);
  /* A redrawer has no written rows, so it never reaches `has`: the version is drawn as written, and no effect here is given `redrawn`. */
  let wrapped = children;
  for (const { key } of [...order.redraws, ...order.writing, ...order.rest, ...order.takeovers, ...order.covers]) {
    const Effect = ui.cards.find((c) => c.key === key)!.Effect!;
    wrapped = (
      <StillEffect key={key} Effect={Effect} card={key} covers={covering} settles={settles}
        post={post} {...(body !== undefined ? { body } : {})} plays={has.filter((p) => p.card === key)} states={NO_STATES} released={NONE_RELEASED} written={written} version={version}
        reader={{ author: false, caster: false }} tally={null} place="thread" reach="post" nameOf={nameOf}>
        {wrapped}
      </StillEffect>
    );
  }
  /* A version has no words box of its own, so a hidden probe finds the content area it is drawn in. */
  return <CoversCtx.Provider value={covering}>{wrapped}<span hidden ref={setProbe} /></CoversCtx.Provider>;
}
const NO_STATES: Readonly<Record<Id, EffectState>> = Object.freeze({});

/**
 * One card's effect in a moment, run as it runs live at the moment's time (`EffectProps.moment`), its `show` bound to its card and
 * handing the whole view to `onView`, which hears null when the effect is gone. Nothing it does is saved or sent: `save`, `release`, `give`
 * and a surface refuse without asking, `followed` and `holdScreen` do nothing, and it has no marks and no wallet.
 */
function MomentEffect({ Effect, card, at, onView, covers, settles, ...props }: Omit<EffectProps, 'show' | 'obscure' | 'settling' | 'followed' | 'holdScreen' | 'still' | 'moment' | 'covered' | 'save' | 'release' | 'marks' | 'drives' | 'give' | 'moreGifts' | 'wallet' | 'surface' | 'landing' | 'holdLandings'> & {
  readonly Effect: ComponentType<EffectProps>; readonly card: string; readonly at: number; readonly onView: (card: string, view: CardView | null) => void; readonly covers: Covers; readonly settles: Settling;
}) {
  const { instance, ui } = useKayfa();
  const rules = instance.cards.find((c) => c.key === card);
  const surface = useMemo(() => (rules?.surface ? momentSurface(surfaceMost(card, rules.surface.limitKey, instance.settings)) : undefined), [rules, card, instance.settings]);
  const moment = useMemo(() => ({ at }), [at]);
  /* The caller's `onView` may be a new function every render; `show` is stable for the card, so an effect may list it in its dependencies. */
  const latest = useRef(onView);
  latest.current = onView;
  /* A view is a post's, as on a live post (`BoundEffect`): a play above the post (the spun play, around the post of a character's spin) says none, so it cannot take the place of a post card of the same card key. */
  const own = props.reach === 'post';
  const show = useCallback((view: CardView | null) => { if (own) latest.current(card, view); }, [card, own]);
  useEffect(() => () => { if (own) latest.current(card, null); }, [card, own]);
  const obscure = useObscure(covers, card, own);
  const settling = useSettle(settles, `${props.reach}:${card}`);
  useWarmSounds(ui.cards.find((c) => c.key === card)?.sounds);
  /* The moment's own row's cover (a fill layer's portal gives its own rank), as live: an effect that starts on sight waits behind a shut one (#1841). */
  const covered = useCovered();
  return <Suspense fallback={<Loading settles={settles} id={`${LOAD_PREFIX}${props.reach}:${card}`}>{props.children}</Loading>}><Effect {...props} still={false} moment={moment} covered={covered} show={show} obscure={obscure} settling={settling} followed={nothing} holdScreen={nothing} holdLandings={nothing} marks={null} save={momentSave} release={momentRelease} give={momentGive} moreGifts={momentMore} wallet={null} {...(surface ? { surface } : {})} /></Suspense>;
}

/**
 * One card's effect on a History version, still: it draws a writing card's tail whole from that version's own rows and takes no input
 * (`EffectProps.still`). Nothing it does is saved or sent, and it says nothing to any frame.
 */
function StillEffect({ Effect, card, covers, settles, ...props }: Omit<EffectProps, 'show' | 'obscure' | 'settling' | 'followed' | 'holdScreen' | 'still' | 'moment' | 'covered' | 'save' | 'release' | 'marks' | 'drives' | 'give' | 'moreGifts' | 'wallet' | 'surface' | 'ink' | 'landing' | 'holdLandings'> & {
  readonly Effect: ComponentType<EffectProps>; readonly card: string; readonly covers: Covers; readonly settles: Settling;
}) {
  const { instance } = useKayfa();
  const rules = instance.cards.find((c) => c.key === card);
  const surface = useMemo(() => (rules?.surface ? momentSurface(surfaceMost(card, rules.surface.limitKey, instance.settings)) : undefined), [rules, card, instance.settings]);
  const obscure = useObscure(covers, card, true);
  const settling = useSettle(settles, `post:${card}`);
  return <Suspense fallback={<Loading settles={settles} id={`${LOAD_PREFIX}post:${card}`}>{props.children}</Loading>}><Effect {...props} still moment={null} covered={false} show={nothing} obscure={obscure} settling={settling} followed={nothing} holdScreen={nothing} holdLandings={nothing} marks={null} save={momentSave} release={momentRelease} give={momentGive} moreGifts={momentMore} wallet={null} ink={NO_INK} {...(surface ? { surface } : {})} /></Suspense>;
}

export { useNarrow, useSheet } from '../media.ts';

/**
 * The words on a filled tab, `--kb-glass-ink-neon`, as the glass root resolves it now: the instance's key sets it there
 * (engine/ui/glass/apply.ts, on the document's root), and a change of key (high contrast) re-reads it. Empty where nothing
 * resolves it, and then no ink can be measured.
 */
const ON_INK = '--kb-glass-ink-neon';
const readOnInk = (): string => (typeof document === 'undefined' ? '' : getComputedStyle(document.documentElement).getPropertyValue(ON_INK).trim());
/* One observer of the root for the page, however many marks ask, started with the first and stopped with the last. */
const onInkWatchers = new Set<() => void>();
let onInkObserver: MutationObserver | null = null;
const watchOnInk = (changed: () => void) => {
  onInkWatchers.add(changed);
  if (!onInkObserver && typeof MutationObserver === 'function' && typeof document !== 'undefined') {
    onInkObserver = new MutationObserver(() => { for (const w of [...onInkWatchers]) w(); });
    onInkObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['style', 'class', 'data-kb-glass-key', 'data-kb-contrast', 'data-kb-mode'] });
  }
  return () => {
    onInkWatchers.delete(changed);
    if (onInkWatchers.size === 0) { onInkObserver?.disconnect(); onInkObserver = null; }
  };
};
export const useOnInk = (): string => useSyncExternalStore(watchOnInk, readOnInk, () => '');

/**
 * A play's ink, where its card chooses one (`CardUi.tag`), given all of this card's plays on the post in play order: lifted
 * to read on the glass where it is too dark to (`glassInk`, against `onInk` from `useOnInk`), and none where it cannot be read.
 */
export const inkOf = (ui: { readonly cards: readonly CardUi[] }, play: CardPlay, plays: readonly CardPlay[], onInk: string): string | undefined => {
  const chosen = ui.cards.find((c) => c.key === play.card)?.tag?.(play, plays.filter((o) => o.card === play.card));
  return chosen === undefined ? undefined : glassInk(chosen, onInk);
};
