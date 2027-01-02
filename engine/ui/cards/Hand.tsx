/**
 * What is in the hand's drawer (the HUD opens it; engine/ui/frame/Hud.tsx): the player's cards as
 * postcards, each a button by its name ("Stick Around, Sweet postcard"), and, on the Phone board's
 * sheet, the heading with the count, the line that says what the card in view does, and the
 * Vending Machine link. The Main board's layout shows the cards, on the arc that rises through
 * the HUD's seam (engine/ui/cards/arc.ts says where each one stands; the hand-arc design, section 2);
 * the sheet's other parts are hidden there by its stylesheet, not left out, so one drawer serves
 * both layouts.
 *
 * Both boards also draw a strip, `Filter your hand` (the hand-finder design,
 * docs/plans/2026-12-18-hand-finder-design.md, sections 2.1 to 2.6): chips in a Type group and a Flavor group, each
 * only where the hand holds two values or more. On the Main board the strip ends with Find, a button with a magnifier, so
 * it stands there whenever a card is held; on the Phone board it is only the chips, and not drawn where neither group is. A pressed chip leaves the
 * cards that do not match out of the hand, and the rest are laid out again as if they were all the player held; the
 * armed card stays, the sealed packs step aside (the strip says how many), and a filter that leaves nothing says so,
 * with a button that lets every chip go. The chips are kept while the page is open, across a close and an arming, and a
 * chip whose value the hand no longer holds is let go, so a card that brings the value back does not press it again. On the Main board the strip floats above the whole hand's
 * arc, placed by the whole hand so a press does not move it (frame.css); on the Phone board it is a row under the
 * heading, and a change of chips brings the first card drawn to the middle.
 *
 * On the Main board, typing finds a card (the design, section 2.3). With the focus anywhere in the drawer, a character
 * typed (not Space, nor one with Ctrl, Meta or Alt) opens a search box in the strip, before Find, holding it, and the
 * hand draws only the cards that match, as the chips do and together with them; Find opens the same box with the text as
 * it is. In the box, Escape lets the text go, closes it and focuses the first card (the next Escape is the hand's); Down
 * and Enter go to the first card whose name matches, else the first drawn, and Enter on the only card that matches presses
 * it. A press on a chip leaves the focus in the box, and a blank box closes as the focus leaves it. The text goes when the hand opens again, and when the layout becomes the
 * Phone board's, which has no box; the chips stay.
 *
 * On the Main board one card stands for each kind held, however many copies, in the order `handOrder`
 * gives (grouped by how a card is played). A kind held more than once says how many ("Whoops!, Salty
 * postcard, 5 in hand", and a x5 on the card). Rows further back stand lower in the stack and, within a
 * row, a card overlaps the one to its left. The card under the pointer or the focus, and the armed
 * one, stands upright and rises above the rest (frame.css), so any card can be read. The keys are the
 * list's: Left and Right move focus along the cards and stop at the ends, Home and End go to the
 * first and the last. Tab and Shift+Tab go through the strip and the cards and wrap: from the last card to the strip's
 * first control and from the strip's last control to the first card (with no strip, the cards wrap on themselves; with
 * no card drawn, `Show every card` stands in their place), so the hand is one place to stand in and Esc, or the hand
 * button, is the way out. A button that holds the focus and leaves the hand gives it to the first card left.
 *
 * The Phone board's sheet draws the same cards, one for each kind held in the same order, on one row that the player
 * swipes sideways, a card standing 66px from the next (`SWIPE_STEP`) so each overlaps its neighbor, half a step more
 * where a group changes (`data-kb-group-start`). The card nearest the row's middle (`data-kb-middle`) is the one being
 * read: it stands up, larger and above the rest, and the others turn and drop the further they stand from it and stand pushed
 * out from it, so that as the middle passes from a card to its neighbor the two are apart when they change which is above
 * (`swipePose`). A card left of the middle says so (`data-kb-side="left"`, and "right" on the other side), because the
 * next card covers its right edge: its count stands at its left there, and at the right on every other card (frame.css).
 * The row brings the nearest card to the middle once a swipe comes to rest (`settle`), and every card can come to it, the first and the
 * last included; after a flick (`swipeFlick`) it brings the next card the flick went toward (`swipeRest`), so it never turns back against one. The pose follows the scroll continuously: where the browser has view timelines, each card's pose is an animation
 * on one, drawn from the scroll on the frame the scroll is drawn (`animatePoses`); elsewhere it is written as custom properties on
 * the cards within the row's width and two steps beyond it, at most once a frame (`Hand`'s `pose`), and a card that leaves that
 * range gets the edge pose once, so the cost of a scroll does not grow with the hand. A pointer press on a card that is not in the middle
 * brings it there and does nothing else; a press on the middle card, and any click with no pointer (a keyboard or a
 * reader, whose focus has already brought the card there), is the caller's to answer, as on the Main board. Every
 * card's rules in plain words (`face.says`) are its button's description, and the one in the middle is also
 * written, in a sentence (`CardUi.summary`), in the sheet's line. Left and Right focus the neighbor, Home and End the
 * ends, none wrapping; Tab is the dialog's (Hud.tsx), and reaches the strip. The HUD keeps the Hand mounted while its drawer is hidden, where nothing has a
 * layout, so the row is measured, the opening card (`opening`, the armed one, else the first) put in the middle at once and the pose
 * written each time `open` becomes true, in a layout effect of the commit that takes `hidden` off; while it is closed nothing is measured.
 *
 * While it is closed the Hand also decodes its cards' art and its packs' pictures once the page is idle, and again for what a new card
 * or a switch between the boards brings, so the art is ready when the drawer first opens. It decodes the images themselves, not copies
 * made off the page, so the browser decodes the file it chose from `srcset`.
 *
 * A pack the account holds and has not opened (`api.sealedPacks`; the starter pack design, sections 6 and 7) stands first, before every
 * card group, as a button with the pack's art at a card's size, named "Starter Pack, sealed: open it". It is a place like a card's: on the arc
 * (`placesOf`), in the phone's row where it can reach the middle, and in the list's keys; it cannot be armed and the sheet's count leaves it out.
 * Pressing it opens it (`api.openPack`) and then the reveal (engine/ui/vending/PackOpening.tsx) over the hand, with a fixed pack's no hit; when
 * the reveal closes the hand's cards and packs are read again and focus goes to the first place. A refusal says its words in the sheet's line,
 * on either board, and leaves the pack where it was.
 *
 * A card is a button, and pressing it is the caller's to answer (engine/ui/cards/play.tsx): `armed` is
 * the key of the card that waits to be played, and `onPick` is what pressing a card does. An armed
 * card's name ends ", armed: pick a post", and it carries that as a floating tag and pulses; the sheet's line then says, for Whoops!,
 * "Whoops! is armed. Every post it can land on now shows a dashed + mark beside its date, named Play Whoops! on that post.
 * Press it to play Whoops! there". With neither, pressing a card shows its rules
 * in the sheet's line.
 */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type MouseEvent, type RefObject, type TouchEvent } from 'react';
import { flushSync } from 'react-dom';
import type { HeldCard, SealedPack, Unsealed } from '../data/api.ts';
import { useKayfa } from '../context.tsx';
import { packHit } from '../../rules/packs.ts';
import { PackArt } from '../vending/PackArt.tsx';
import { PackOpening, useWarmOpening } from '../vending/PackOpening.tsx';
import { packSize } from '../vending/machine-words.ts';
import { Layers } from '../glass/layer.tsx';
import { Pane } from '../glass/Pane.tsx';
import { useBoard } from '../glass/useBoard.ts';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { LitSwap, waitAttrs } from '../glass/press.tsx';
import { waitsLit } from '../wait.ts';
import { Postcard, cardLabel } from './Postcard.tsx';
import { refundedFace, unknownFace, type CardFace } from './faces.ts';
import { useSealedPacks } from './sealed.ts';
import { Chip, Group } from './FinderChips.tsx';
import { NO_HAND_FILTER, filterHand, filtering, firstNamed, handChips, prunedFilter, type HandChip, type HandChips, type HandFilter } from './hand-filter.ts';
import { CalmRegion } from '../glass/Calm.tsx';
import { sentence, useRefusalNames } from '../glass/RefusalLine.tsx';
import { isEditable } from '../glass/keys.ts';
import { SIZES } from './template.ts';
import { SWIPE_STEP, arcSlots, handOrder, placesOf, swipeMiddle, swipeRest } from './arc.ts';
import { animatePoses, clearPose, useSwipeTouch, writePose } from './swipeRow.ts';

/** An armed card's tag, and the end of its name: while it is being played they say where. */
const tagOf = (playing: { readonly seq: number } | null): string => (playing ? `Playing · post #${playing.seq}` : 'Armed · pick a post');
const nameEnd = (playing: { readonly seq: number } | null): string => (playing ? `, playing on post ${playing.seq}` : ', armed: pick a post');

/** Frames an eased scroll may stand still before the row stops saying it is on its way (a scroll cut off, or a card out of reach). */
const AIM_IDLE_FRAMES = 20;
/** A scrollLeft the row can reach: within its scroll range (a row with no layout has no range to clamp to). */
const reachable = (ul: HTMLElement, left: number): number => Math.max(0, Math.min(left, ul.scrollWidth > 0 ? ul.scrollWidth - ul.clientWidth : left));

/** The first index in the ascending `xs` that is at least `x`. */
function firstAtLeast(xs: readonly number[], x: number): number {
  let lo = 0;
  let hi = xs.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (xs[mid]! < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** The caret after what the box holds, so the next character typed is added to it. */
const focusAtEnd = (box: HTMLInputElement) => {
  box.focus();
  box.setSelectionRange(box.value.length, box.value.length);
};

/** The search box and Find, which the Main board's strip ends with. */
interface Search {
  readonly boxRef: RefObject<HTMLInputElement | null>;
  /** Whether the box is drawn. */
  readonly searching: boolean;
  readonly onText: (q: string) => void;
  readonly onFind: () => void;
  readonly onKeys: (e: KeyboardEvent) => void;
  readonly onBlur: (e: FocusEvent<HTMLInputElement>) => void;
}

/** The status's words: how many of the hand's cards are drawn, and the sealed packs set aside. */
const statusWords = (shown: number, total: number, sealed: number): string =>
  `${shown} of ${total} shown${sealed > 0 ? ` · ${sealed} sealed pack${sealed === 1 ? '' : 's'} hidden` : ''}`;

/**
 * The strip: on the Main board a glass pane floating above the whole hand's arc, on the Phone board a calm row
 * of the sheet. Its status is on the page before it has anything to say, so that a screen reader hears it change.
 * On the Phone board it carries the longest words it can say (`data-kb-longest`), so the stylesheet keeps their room before it says any.
 */
function FilterStrip({ main, open, stripRef, chips, filter, onFilter, onKeys, onPress, keepFocus, arcTop, shown, total, sealed, search }: {
  readonly main: boolean;
  readonly open: boolean;
  readonly stripRef: RefObject<HTMLDivElement | null>;
  readonly chips: HandChips;
  /** The filter with what the hand no longer holds taken out, which is what the chips show as pressed. */
  readonly filter: HandFilter;
  readonly onFilter: (filter: HandFilter) => void;
  readonly onKeys: (e: KeyboardEvent) => void;
  readonly onPress: (e: MouseEvent) => void;
  readonly keepFocus: { readonly onFocus: (e: FocusEvent) => void; readonly onBlur: (e: FocusEvent) => void };
  readonly arcTop: number;
  /** The cards drawn while the filter narrows; null while it does not. */
  readonly shown: number | null;
  readonly total: number;
  /** The sealed packs in the hand, which step aside while the filter narrows. */
  readonly sealed: number;
  readonly search: Search;
}) {
  /* A list stays in the chips' own order (the canonical one), whatever order they are pressed in. */
  const toggled = <T extends string>(all: readonly HandChip<T>[], on: readonly T[], value: T): readonly T[] =>
    all.map((c) => c.value).filter((v) => (v === value ? !on.includes(v) : on.includes(v)));
  const parts = (
    <>
      <p className="kb-hand-shown kb-num" role="status" data-kb-longest={main ? undefined : statusWords(total, total, sealed)}>
        {shown !== null && statusWords(shown, total, sealed)}
      </p>
      {chips.plays.length > 0 && (
        <Group className="kb-hand-group" name="Type">
          {chips.plays.map((c) => <Chip key={c.value} on={filter.plays.includes(c.value)} onPress={() => onFilter({ ...filter, plays: toggled(chips.plays, filter.plays, c.value) })}>{c.name}</Chip>)}
        </Group>
      )}
      {chips.flavors.length > 0 && (
        <Group className="kb-hand-group" name="Flavor">
          {chips.flavors.map((c) => <Chip key={c.value} on={filter.flavors.includes(c.value)} onPress={() => onFilter({ ...filter, flavors: toggled(chips.flavors, filter.flavors, c.value) })}>{c.name}</Chip>)}
        </Group>
      )}
      {main && search.searching && (
        <input
          ref={search.boxRef}
          type="search"
          className="kb-glass-input kb-hand-search"
          aria-label="Find a card in your hand"
          autoComplete="off"
          spellCheck={false}
          value={filter.q}
          onChange={(e) => search.onText(e.target.value)}
          onKeyDown={search.onKeys}
          onBlur={search.onBlur}
        />
      )}
      {main && (
        <GlassButton size="s" className="kb-hand-find" aria-label="Find a card" onClick={search.onFind}>
          <svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 16 16"><circle cx="6.5" cy="6.5" r="4.5" /><path d="M10 10 L14 14" /></svg>
        </GlassButton>
      )}
    </>
  );
  const shared = { ref: stripRef, className: 'kb-hand-finder', role: 'group', 'aria-label': 'Filter your hand', onKeyDown: onKeys, onMouseDown: onPress, ...keepFocus };
  return main
    ? <Pane {...shared} solid cut="none" live={open} style={{ '--kb-hand-arc-top': `${arcTop}px` } as CSSProperties}>{parts}</Pane>
    : <CalmRegion {...shared}>{parts}</CalmRegion>;
}

/** A sealed pack's place is keyed apart from every card's. */
const packKey = (p: SealedPack): string => `pack:${p.pack}`;

/** A sealed pack that is being opened: the pack, the cards its answer gave in pull order, and the button it was pressed on, which the reveal rises from. */
interface Opened { readonly pack: SealedPack; readonly contents: readonly string[]; readonly refunds: Unsealed['refunds'] }

export interface HandProps {
  readonly held: readonly HeldCard[];
  /** The sealed packs to draw; with none given the hand reads them itself and reads them again whenever `held` changes. */
  readonly sealed?: readonly SealedPack[];
  /** The caller's reads of the player's rows again, once a pack's reveal closes (the hand's cards, the HUD's count of packs). */
  readonly onOpened?: () => Promise<unknown>;
  /** The HUD's hand button, which the opened cards fly to. */
  readonly handLink?: () => HTMLElement | null;
  readonly faces: readonly CardFace[];
  /** The key of the card that is armed, if any. */
  readonly armed?: string | null;
  /** The post the armed card is being played on, while a compose is open on one: its tag and its name say so in place of "pick a post". */
  readonly playing?: { readonly seq: number } | null;
  /** What pressing a card does; with none, it shows the card's rules. */
  readonly onPick?: (face: CardFace) => void;
  readonly onClose: () => void;
  /** Where the Vending Machine is. */
  readonly vendingHref: string;
  /** On the Phone board: true under Off, where bringing a card to the middle is at once. */
  readonly instant?: boolean;
  /** On the Phone board: the key of the card to stand in the middle when the sheet opens (the armed one); none is the first card. Read at the moment `open` becomes true. */
  readonly opening?: string | null;
  /** Whether the sheet is shown. The HUD keeps the Hand mounted while its drawer is hidden, where nothing has a layout, so the phone measures, centers and poses when this becomes true. A Hand rendered alone is open. */
  readonly open?: boolean;
}

export function Hand({ held, sealed: given, onOpened, handLink, faces, armed = null, playing = null, onPick, onClose, vendingHref, instant = false, opening = null, open = true }: HandProps) {
  const idBase = useId();
  /* The Main board's layout stands full-size cards on the arc; the Phone board's sheet holds smaller ones in a row. */
  const { board } = useBoard();
  const main = board === 'main';
  const { api, instance, ui } = useKayfa();
  const names = useRefusalNames();
  const own = useSealedPacks(given === undefined, held);
  const sealed = given ?? own.sealed;
  useWarmOpening((sealed?.length ?? 0) > 0);
  /* Every kind held, and what the chips leave of them. The chips drawn are the whole hand's. Kept between renders: a swipe on the phone draws the hand again at each card. */
  const arc = useMemo(() => handOrder(held, faces), [held, faces]);
  const [filter, setFilter] = useState<HandFilter>(NO_HAND_FILTER);
  /* Whether the Main board's strip draws the search box. */
  const [searching, setSearching] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  const chips = useMemo(() => handChips(arc), [arc]);
  const pruned = useMemo(() => prunedFilter(filter, arc), [filter, arc]);
  /* A chip the hand no longer holds is let go for good. An empty hand lets none go: it may only be one that is being read. */
  const letGo = arc.length > 0 && pruned.flavors.length + pruned.plays.length < filter.flavors.length + filter.plays.length;
  /* The text goes as the hand opens again, not as it closes: the closing drawer still plays its exit over the cards it showed. The Phone board has no box, so
     no text stays there to narrow the hand unseen. Both are written before the commit, so what reads the cards after it (the HUD's focus on opening) reads them all. */
  if (wasOpen !== open) setWasOpen(open);
  const dropText = ((open && !wasOpen) || !main) && (searching || filter.q !== '');
  if (dropText) setSearching(false);
  if (letGo || dropText) setFilter({ ...(letGo ? pruned : filter), q: dropText ? '' : filter.q });
  const narrowed = filtering(pruned);
  const drawn = useMemo(() => filterHand(arc, pruned, armed), [arc, pruned, armed]);
  /* The Main board's strip holds Find too, so it stands there whenever a card is held. */
  const stripped = chips.plays.length > 0 || chips.flavors.length > 0 || (main && arc.length > 0);
  /* The places in order: each sealed pack, then each card's kind. A filter sets the packs aside, having no type or flavor to match. */
  const packs = narrowed ? [] : sealed;
  const np = packs.length;
  const groups = placesOf(np, drawn.map((c) => c.group));
  const order = [...packs.map(packKey), ...drawn.map((c) => c.face.key)];
  const slots = arcSlots(groups);
  const shown = order.length;
  /* The top of the whole hand's arc, whatever is drawn, which the strip stands above on the Main board. */
  const wholeTop = main && stripped
    ? Math.min(...(narrowed ? arcSlots(placesOf(sealed.length, arc.map((c) => c.group))) : slots).map((s) => s.y))
    : 0;
  /* Rows further back stand lower; within a row a card is above the one to its left. */
  const byDepth = order.map((key, i) => ({ key, i })).sort((p, q) => slots[q.i]!.row - slots[p.i]!.row || p.i - q.i);
  const stack = new Map(byDepth.map(({ key }, z) => [key, z + 1] as const));
  const count = held.reduce((n, h) => n + h.held, 0);
  const [viewed, setViewed] = useState<string | null>(null);
  /* A pack that was opened and whose reveal is showing; the refusal an open met, in plain words, until the next press; the pressed button. */
  const [opened, setOpened] = useState<Opened | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const pressed = useRef<HTMLElement | null>(null);
  /* A refusal is not kept past the sheet: it goes when the sheet closes. */
  useEffect(() => { if (!open) setRefusal(null); }, [open]);
  const opening$ = useRef(false);
  /* Which pack that is, set and cleared with the guard: it is drawn busy and the others held. */
  const [openingPack, setOpeningPack] = useState<string | null>(null);
  /* The Phone board's middle card, by key: the one the row's scroll puts nearest its middle (`pose`). */
  const [middle, setMiddle] = useState<string | null>(opening);
  const list = useRef<HTMLUListElement>(null);
  const middleAt = Math.max(0, order.indexOf(middle ?? ''));
  const middleKey = order[middleAt];
  const inView = faces.find((f) => f.key === (main ? armed ?? viewed ?? drawn[0]?.face.key : middleKey));
  /* The pack in the middle of the phone's row, whose words the sheet's line says in a card's place. */
  const packInView = main ? undefined : sealed.find((p) => packKey(p) === middleKey);
  const lookOf = (p: SealedPack) => ui.packs?.[p.kind];
  const nameOf = (p: SealedPack) => lookOf(p)?.name ?? p.kind;
  const rulesOf = (p: SealedPack) => instance.packs.find((r) => r.key === p.kind);

  /* The phone's pose. `centers` is each card's center in the row's own coordinates, measured when the sheet opens, on resize and when
     the cards change while it is open (never from a transformed box, and never while it is hidden, where every box is 0); `posed` is the range of cards that has a live pose. */
  const centers = useRef<readonly number[]>([]);
  const posed = useRef<{ lo: number; hi: number } | null>(null);
  const frame = useRef(0);
  /* The frame watching an eased scroll's way to its card (`aimAt`). */
  const watch = useRef(0);
  /* The key of the card that was the middle when the pointer press began, for the click that ends it. */
  const pressedMiddle = useRef<string | null>(null);
  /* The cards' pose animations, where the browser draws the pose from a view timeline (`animatePoses`); null while the pose is written as the row scrolls. */
  const animated = useRef<Animation[] | null>(null);
  /* Whether a finger is on the row, so it is not settled under it; the timer that settles it once a scroll stands still; and the
     scrollLeft the row was last sent to (a card a tap or the focus brought, or the settle's own), which a settle keeps to until a touch or a wheel frees the row. */
  const aim = useRef<number | null>(null);
  /* The handlers the row's listeners call, the latest render's (they read `instant`). */
  const settleNow = useRef<() => void>(() => {});
  /* The finger's touch, its flick and the settle's timer, shared with the Cards page's phone row (swipeRow.ts). */
  const { touching, flick, settleTimer, onScroll: scheduleSettle, free, onTouchStart, onTouchMove, onTouchEnd } = useSwipeTouch(list, () => settleNow.current(), () => aimAt(null));
  /* The finger's places on the row since it touched, and the row's scrollLeft then, for the flick it gives as it lifts; and that flick, the way the
     next settle rests the row (`swipeRest`), until it is spent on that settle or a finger, a wheel or a card brought to the middle takes the row. */
  /* The cards' elements, listed with the centers (`measure`), so a scroll frame does not query or build a list of the whole hand. */
  const items = useRef<readonly HTMLLIElement[]>([]);
  const cardsOf = () => [...(list.current?.querySelectorAll<HTMLLIElement>('li.kb-hand-card') ?? [])];
  const measure = useCallback(() => {
    items.current = cardsOf();
    centers.current = items.current.map((li) => li.offsetLeft + li.offsetWidth / 2);
  }, []);
  const pose = useCallback(() => {
    const ul = list.current;
    const xs = centers.current;
    if (!ul || xs.length === 0) return;
    const lis = items.current;
    const mid = ul.scrollLeft + ul.clientWidth / 2;
    const reach = 2 * SWIPE_STEP;
    /* The visible cards and two steps beyond, found by search, so a scroll costs the cards in view and not the hand. */
    const lo = firstAtLeast(xs, ul.scrollLeft - reach);
    const hi = firstAtLeast(xs, ul.scrollLeft + ul.clientWidth + reach + 1e-6) - 1;
    if (hi < lo) return;
    const near = lo + swipeMiddle(xs.slice(lo, hi + 1), mid);
    const key = lis[near]?.dataset.kbCard ?? null;
    setMiddle((was) => (was === key ? was : key));
    /* Where the browser draws the pose from the scroll, only the middle is the Hand's. */
    if (animated.current) return;
    for (let i = lo; i <= hi; i++) writePose(lis[i]!, (xs[i]! - mid) / SWIPE_STEP);
    /* A card that leaves the range gets the edge pose, once; the first pass gives it to everything outside. */
    const before = posed.current;
    const edge = (i: number) => { if (lis[i]) writePose(lis[i]!, i < lo ? -5 : 5); };
    if (!before) { for (let i = 0; i < lo; i++) edge(i); for (let i = hi + 1; i < lis.length; i++) edge(i); }
    else {
      /* The span from the old range to the new: a card in it outside the new range was in the old one or was jumped over. */
      const to = Math.max(before.hi, hi);
      for (let i = Math.min(before.lo, lo); i <= to; i++) if (i < lo || i > hi) edge(i);
    }
    posed.current = { lo, hi };
  }, []);
  /* At most once a frame, however many scroll events the frame brings. */
  const queue = () => {
    if (frame.current) return;
    const next = globalThis.requestAnimationFrame ?? ((f: FrameRequestCallback) => globalThis.setTimeout(f, 16) as unknown as number);
    frame.current = next(() => { frame.current = 0; pose(); });
  };
  /* Where the row is on its way to (`aim`), and the row's own word that it is: `data-kb-aiming` stands on it until it lands, is taken by a finger or a wheel, or the sheet goes,
     so a press that must not meet a moving row (a spec's, a reader's) can wait on the row and not on a guess at the ease. */
  const aimAt = (to: number | null) => {
    aim.current = to;
    const ul = list.current;
    ul?.toggleAttribute('data-kb-aiming', to !== null);
    if (watch.current) (globalThis.cancelAnimationFrame ?? globalThis.clearTimeout)(watch.current);
    watch.current = 0;
    if (to === null || !ul) return;
    /* The row's way there is watched, so the word cannot outlive the ease: a scroll the browser cancels, or drops with no movement, sends no scroll event
       and so no settle. Each frame the row is judged again, against where it can reach: it has landed, or it has not moved for AIM_IDLE_FRAMES (cut off, or the
       target is out of reach), and the word goes. A hidden tab runs no animation frames, so the word waits there until the tab is visible; no ease is on screen to press against meanwhile. */
    const next = globalThis.requestAnimationFrame ?? ((f: FrameRequestCallback) => globalThis.setTimeout(f, 16) as unknown as number);
    let last = ul.scrollLeft;
    let still = 0;
    const look = () => {
      watch.current = 0;
      if (aim.current === null || list.current !== ul) return;
      if (Math.abs(ul.scrollLeft - reachable(ul, aim.current)) < 1) { aimAt(null); return; }
      if (ul.scrollLeft === last) { if (++still >= AIM_IDLE_FRAMES) { aimAt(null); return; } } else { still = 0; last = ul.scrollLeft; }
      watch.current = next(look);
    };
    watch.current = next(look);
  };
  /* Bring a card to the middle: instantly under Off or when asked, else eased. */
  const center = (key: string, now = false) => {
    const ul = list.current;
    const li = cardsOf().find((c) => c.dataset.kbCard === key);
    if (!ul || !li || typeof ul.scrollTo !== 'function') return;
    flick.current = 0;
    const left = reachable(ul, li.offsetLeft + li.offsetWidth / 2 - ul.clientWidth / 2);
    const at = now || instant;
    /* An eased scroll is on its way there until it lands; an instant one is there already. */
    aimAt(at || Math.abs(ul.scrollLeft - left) < 1 ? null : left);
    ul.scrollTo({ left, behavior: at ? 'instant' : 'smooth' });
  };
  /*
   * Bring the card nearest the middle there once a scroll has come to rest, eased (at once under Off), and nothing while a finger is on
   * the row. The row has no CSS snap: WebKit on iOS slows the swipe of any scroller with snap points to UIKit's fast deceleration, so
   * a hard flick carried a few cards, and the browsers' own snap is not needed for a row whose stops the Hand knows. A row on its way
   * to a card (`aim`) keeps to it: a scroll that ends short of it goes on there, and is not turned back to a nearer card. A flick the finger gave
   * as it lifted (`flick`) rests the row on the next card that way and is spent: while the nearest card was the rule, a quick flick whose
   * momentum ended short of half a step went back to the card it left, against the flick, and the cards swung one way and then the other.
   */
  const settle = () => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = null;
    const ul = list.current;
    const xs = centers.current;
    if (touching.current || !ul || xs.length === 0 || typeof ul.scrollTo !== 'function') return;
    const mid = ul.scrollLeft + ul.clientWidth / 2;
    const left = reachable(ul, aim.current ?? xs[swipeRest(xs, mid, flick.current)]! - ul.clientWidth / 2);
    flick.current = 0;
    if (Math.abs(ul.scrollLeft - left) < 1) { aimAt(null); return; }
    aimAt(instant ? null : left);
    ul.scrollTo({ left, behavior: instant ? 'instant' : 'smooth' });
  };
  /* A scroll frame: the pose and the middle at the next frame, and the settle once the scroll has stood still for SETTLE_AFTER. */
  const onScroll = () => {
    queue();
    scheduleSettle();
  };
  settleNow.current = settle;
  const cardsSignature = order.join('|');
  /* The addresses of the art already decoded ahead; and, while the sheet is closed, the decode of what is new once the page is idle. */
  const decoded = useRef(new Set<string>());
  useEffect(() => {
    if (open) return;
    let cancel: (() => void) | null = null;
    const run = () => {
      cancel = null;
      for (const img of list.current?.querySelectorAll<HTMLImageElement>('img.kb-postcard-art, img.kb-pack-picture') ?? []) {
        const address = img.currentSrc || img.src;
        if (!address || decoded.current.has(address)) continue;
        decoded.current.add(address);
        if (typeof img.decode !== 'function') continue;
        /* `currentSrc` is '' while the chosen copy is still loading (at first load, and again just after `sizes` changes), so `src`, the
           original, stood in for it. Once the decode settles the stand-in goes, and the copy it resolved with is kept: with the original left
           in the set, the next time the image was caught loading (a board switch, which also rejects a decode still waiting) it would be passed over. */
        const stoodIn = !img.currentSrc;
        img.decode().then(() => {
          if (!stoodIn || !img.currentSrc) return;
          decoded.current.delete(address);
          decoded.current.add(img.currentSrc);
        }, () => { if (stoodIn) decoded.current.delete(address); });
      }
    };
    /* One callback waits at a time, however many pictures load before it runs. */
    const ask = () => {
      if (cancel) return;
      if (typeof globalThis.requestIdleCallback === 'function') {
        const drop = globalThis.cancelIdleCallback.bind(globalThis);
        const id = globalThis.requestIdleCallback(run, { timeout: 2000 });
        cancel = () => drop(id);
      } else {
        const timer = setTimeout(run, 200);
        cancel = () => clearTimeout(timer);
      }
    };
    ask();
    /* By the HTML standard an image keeps its old `currentSrc` until a newly chosen copy has loaded, so a callback that ran before then passed the image
       over; it is looked at again when the copy lands. A load does not bubble, so it is heard on its way down. */
    const ul = list.current;
    ul?.addEventListener('load', ask, true);
    return () => {
      ul?.removeEventListener('load', ask, true);
      cancel?.();
    };
  }, [open, cardsSignature, board]);
  /* Measure and pose when the cards change while the sheet is open (closed, it has no layout; the opening below does it). */
  useLayoutEffect(() => {
    if (main || !open || shown === 0) return;
    posed.current = null;
    aimAt(null);
    measure();
    pose();
  }, [main, cardsSignature]);
  /* Each time the sheet opens, with the layout the same commit's removal of `hidden` gave it: measure, put the opening card (read now; none is the first card)
     in the middle at once, then pose. A change of the opening or of the cards while it stays open leaves the row where it is. */
  useLayoutEffect(() => {
    if (main || !open || shown === 0) return;
    posed.current = null;
    measure();
    const key = opening && order.includes(opening) ? opening : order[0]!;
    center(key, true);
    pose();
    // The opening and the cards are read at the open, not followed.
  }, [main, open]);
  /* The row is measured again when the window resizes while the sheet is open. */
  useLayoutEffect(() => {
    if (main || !open) return;
    /* A resize takes the aim on purpose: it was measured against the old layout, and a mobile URL bar showing or hiding resizes the window mid-ease; the row is measured again and settles on the card nearest the middle. */
    const onResize = () => { aimAt(null); measure(); posed.current = null; queue(); };
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      if (frame.current) (globalThis.cancelAnimationFrame ?? globalThis.clearTimeout)(frame.current);
      frame.current = 0;
    };
  }, [main, open]);

  /* The pose animations, made each time the sheet opens or its cards change while it is open, and ended when it closes or goes. */
  useLayoutEffect(() => {
    if (main || !open || shown === 0) return;
    const made = animatePoses(cardsOf());
    animated.current = made;
    if (made) for (const li of cardsOf()) clearPose(li);
    return () => {
      for (const a of made ?? []) a.cancel();
      animated.current = null;
    };
  }, [main, open, cardsSignature]);
  /* A chip the player presses on the phone brings the first card it leaves to the middle, past the sealed packs that come back before it. It runs after the effects above have measured the new cards, and
     only for the player's own change: the sheet's opening has its own card (`opening`), and a mount, a change of board or a chip the hand lets go leaves the row as it is. */
  const pickedChips = useRef(false);
  const pickChips = (next: HandFilter) => {
    pickedChips.current = true;
    setFilter(next);
  };
  useLayoutEffect(() => {
    if (!pickedChips.current) return;
    pickedChips.current = false;
    if (!main && open && order[np] !== undefined) center(order[np]);
  }, [filter]);
  /* The card, strip's control or `Show every card` that holds the focus. The browser drops the focus to the body when it leaves the page (the armed card put back while a
     chip leaves it out, a chip whose last card goes), and an open hand is a modal the focus stays in: the first place drawn takes it, else the button. */
  const focused = useRef<Element | null>(null);
  const none = useRef<HTMLDivElement>(null);
  const nothing = narrowed && drawn.length === 0;
  /** The first place's button, a pack's or a card's, else `Show every card`. */
  const firstPlace = () => list.current?.querySelector<HTMLElement>('li.kb-hand-card > button') ?? none.current?.querySelector<HTMLElement>('button');
  useLayoutEffect(() => {
    if (!open || focused.current === null || focused.current.isConnected) return;
    focused.current = null;
    if (document.activeElement === null || document.activeElement === document.body) firstPlace()?.focus(main ? undefined : { preventScroll: true });
  });
  /* Focus that leaves for another element is not the hand's to bring back; a removed element names none. */
  const keepFocus = {
    onFocus: (e: FocusEvent) => { focused.current = e.target; },
    onBlur: (e: FocusEvent) => { if (e.relatedTarget) focused.current = null; },
  };
  /* The browser's word that a scroll has ended, where it gives one, settles at once; and the settle's timer goes with the sheet. */
  useLayoutEffect(() => {
    const ul = list.current;
    if (main || !open || !ul) return;
    const onEnd = () => settleNow.current();
    ul.addEventListener('scrollend', onEnd);
    ul.addEventListener('wheel', free, { passive: true });
    return () => {
      ul.removeEventListener('scrollend', onEnd);
      ul.removeEventListener('wheel', free);
      if (settleTimer.current) clearTimeout(settleTimer.current);
      settleTimer.current = null;
      touching.current = false;
      aimAt(null);
    };
  }, [main, open, shown === 0]);

  /* The keys: arrows and Home/End move along the cards and stop at the ends. On the Main board Tab and Shift+Tab go on to the strip and wrap through it, or
     wrap the cards on themselves where there is no strip; on the phone they are the dialog's own. */
  /* On the phone a pointer press on a side place only brings it to the middle, judged by what stood in the middle when the press began (its focus moves the row before the click); a keyboard's or a reader's click (no pointer) acts. True: the press was only that. */
  const onlyCenters = (e: { readonly detail: number }, key: string): boolean => {
    if (main || e.detail === 0) return false;
    const was = pressedMiddle.current ?? middleKey;
    pressedMiddle.current = null;
    if (was === key) return false;
    center(key);
    return true;
  };
  /* Open a sealed pack, then show its reveal. A refusal leaves it where it was and says why; a lost answer is read for, since the pack may be open. */
  const openIt = async (p: SealedPack, el: HTMLElement) => {
    if (opening$.current) return;
    opening$.current = true;
    setOpeningPack(p.pack);
    pressed.current = el;
    try {
      const answer = await api.openPack(p.pack);
      if (!answer.ok) {
        /* Whatever the refusal, the rows are read again: a pack opened in another tab goes with its message. */
        setRefusal(answer.error);
        await settleRows();
        return;
      }
      setRefusal(null);
      setOpened({ pack: p, contents: answer.value.contents, refunds: answer.value.refunds });
    } catch {
      setRefusal('The pack could not be opened. Try again.');
    } finally {
      opening$.current = false;
      setOpeningPack(null);
    }
  };
  /* The rows read again after an opening: the caller's (the cards, the HUD's packs), and this hand's own packs where it reads them. */
  const settleRows = async () => {
    await onOpened?.();
    if (given === undefined) await own.reload();
  };
  /** The first card's button, past any sealed pack, else `Show every card`. */
  const focusFirstCard = () => (list.current?.querySelector<HTMLElement>('li.kb-hand-card:not([data-kb-pack]) > button') ?? none.current?.querySelector<HTMLElement>('button'))
    ?.focus(main ? undefined : { preventScroll: true });
  /* Let every chip and the text go, and stand on the first card, past the sealed packs that come back before it. */
  const showEvery = () => {
    flushSync(() => {
      setSearching(false);
      pickChips(NO_HAND_FILTER);
    });
    focusFirstCard();
  };
  /* What a press on a card does, and Enter in the box on the only card that matches. */
  const press = (face: CardFace) => {
    setRefusal(null);
    setViewed(face.key);
    onPick?.(face);
  };
  /* The reveal closed: read the rows again, then focus the first place (the pack that held it is gone). */
  const closeReveal = () => {
    setOpened(null);
    void settleRows().then(() => setTimeout(() => firstPlace()?.focus({ preventScroll: true }), 0));
  };
  /* The search box (the design, section 2.3). */
  const boxRef = useRef<HTMLInputElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  /* Draw the box, with `q` in it where one is given, and put the caret at its end. */
  const openSearch = (q?: string) => {
    flushSync(() => {
      setSearching(true);
      if (q !== undefined) setFilter((was) => ({ ...was, q }));
    });
    focusAtEnd(boxRef.current!);
  };
  const closeSearch = () => {
    setSearching(false);
    setFilter((was) => ({ ...was, q: '' }));
  };
  /* A character typed anywhere in the drawer opens the box with it. The listener stands on the drawer itself (the HUD's, which a press on the strip's
     words focuses), so nothing outside it, nor a pack's reveal, which is portaled out, can reach it. */
  const typing = main && open && arc.length > 0;
  useEffect(() => {
    if (!typing) return;
    const drawer = bar.current!.closest('.kb-hand-drawer') ?? bar.current!.parentElement!;
    const onType = (event: Event) => {
      const e = event as globalThis.KeyboardEvent;
      if (e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.key === ' ' || e.key.length !== 1 || isEditable(e.target)) return;
      e.preventDefault();
      /* The card that holds the focus may leave the hand as the text narrows it: the box takes the focus, not the first card. */
      focused.current = null;
      openSearch(e.key);
    };
    drawer.addEventListener('keydown', onType);
    return () => drawer.removeEventListener('keydown', onType);
    // `openSearch` writes through setters and a ref, so the first one made serves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typing]);
  const onBoxKeys = (e: KeyboardEvent) => {
    /* While an IME composes, every key is its own, Escape too. */
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') {
      /* Prevented, so the HUD's Escape, which would close the hand, passes it over. */
      e.preventDefault();
      flushSync(closeSearch);
      focusFirstCard();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'Enter') return;
    e.preventDefault();
    /* The only card drawn is pressed, unless it stands there only because it is armed. */
    const only = drawn.length === 1 && filterHand(drawn, pruned, null).length === 1 ? drawn[0]! : null;
    if (e.key === 'Enter' && only && onPick) {
      press(only.face);
      return;
    }
    const key = firstNamed(drawn, filter.q) ?? drawn[0]?.face.key;
    const card = cardsOf().find((li) => li.dataset.kbCard === key)?.querySelector<HTMLElement>(':scope > button');
    if (card) card.focus(); else focusFirstCard();
  };
  /* A press on a chip or Find leaves the focus in the box. Were a blank box blurred and closed by the press, the chips, which the strip holds from its right, would
     move out from under the pointer before the click. The mousedown is what moves the focus, for a mouse and for a touch alike. */
  const onStripPress = (e: MouseEvent) => {
    if (boxRef.current && document.activeElement === boxRef.current && (e.target as Element).closest('button')) e.preventDefault();
  };
  const onBoxBlur = (e: FocusEvent<HTMLInputElement>) => {
    /* A window that alone loses the focus leaves the box the active element. */
    if (!e.relatedTarget && document.activeElement === e.target) return;
    if (e.target.value.trim() === '') closeSearch();
  };
  const strip = useRef<HTMLDivElement>(null);
  /* The strip's controls in order: the chips, the box, Find. */
  const stripButtons = () => [...(strip.current?.querySelectorAll<HTMLElement>('button, input') ?? [])];
  /* Tab from the end of the strip goes into what is drawn under it, and from its start to the far end of that. */
  const onStripKeys = (e: KeyboardEvent) => {
    if (!main || e.key !== 'Tab' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const buttons = stripButtons();
    if (e.target !== buttons.at(e.shiftKey ? 0 : -1)) return;
    const under = [...(list.current?.querySelectorAll<HTMLButtonElement>('li.kb-hand-card > button') ?? none.current?.querySelectorAll('button') ?? [])];
    const to = under.at(e.shiftKey ? -1 : 0);
    if (!to) return;
    e.preventDefault();
    to.focus();
  };
  /* `Show every card` stands where the cards would, so Tab goes from it round the strip. */
  const onNoneKeys = (e: KeyboardEvent) => {
    if (!main || e.key !== 'Tab' || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
    const to = stripButtons().at(e.shiftKey ? -1 : 0);
    if (!to) return;
    e.preventDefault();
    to.focus();
  };
  const onKeys = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.defaultPrevented || e.nativeEvent.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
    const buttons = [...(list.current?.querySelectorAll<HTMLButtonElement>('li.kb-hand-card > button') ?? [])];
    const from = (e.target as HTMLElement).closest('button');
    const at = from ? buttons.indexOf(from) : -1;
    if (at < 0) return;
    const to = e.key === 'ArrowRight' ? Math.min(at + 1, buttons.length - 1)
      : e.key === 'ArrowLeft' ? Math.max(at - 1, 0)
      : e.key === 'Home' ? 0
      : e.key === 'End' ? buttons.length - 1
      : main && e.key === 'Tab' && !e.shiftKey && at === buttons.length - 1 ? 0
      : main && e.key === 'Tab' && e.shiftKey && at === 0 ? buttons.length - 1
      : -1;
    if (to < 0) return;
    /* Past either end of the cards Tab goes to the strip, where one stands. */
    if (main && e.key === 'Tab' && stripped) {
      e.preventDefault();
      const chipButtons = stripButtons();
      chipButtons.at(e.shiftKey ? -1 : 0)?.focus();
      return;
    }
    e.preventDefault();
    /* On the phone `center()` scrolls the row; on the Main board the browser brings an off-screen card into view. */
    if (main) buttons[to]!.focus(); else buttons[to]!.focus({ preventScroll: true });
  };
  return (
    <>
      <div className="kb-hand-bar" ref={bar}>
        <h2 className="kb-hand-head kb-glass-display">Hand <CalmRegion as="span" className="kb-hand-head-count kb-num">· {count}</CalmRegion></h2>
        <GlassButton size="s" className="kb-hand-close" aria-label="Close the hand" onClick={onClose}>
          <svg aria-hidden="true" focusable="false" width="16" height="16" viewBox="0 0 16 16"><path d="M3 3 L13 13 M13 3 L3 13" /></svg>
        </GlassButton>
      </div>
      {stripped && <FilterStrip
        main={main} open={open} stripRef={strip} chips={chips} filter={pruned} onFilter={pickChips} onKeys={onStripKeys} keepFocus={keepFocus}
        arcTop={wholeTop} shown={narrowed ? drawn.length : null} total={arc.length} sealed={sealed.length} onPress={onStripPress}
        search={{ boxRef, searching, onText: (q) => setFilter((was) => ({ ...was, q })), onFind: () => openSearch(), onKeys: onBoxKeys, onBlur: onBoxBlur }}
      />}
      {arc.length === 0 && sealed.length === 0 ? (
        <Pane as="p" solid cut="none" live={open} className="kb-hand-empty">No postcards in your hand. The Vending Machine sells them.</Pane>
      ) : nothing ? (
        <Pane ref={none} solid cut="none" live={open} className="kb-hand-empty kb-hand-none" onKeyDown={onNoneKeys} {...keepFocus}>
          <p>No card in your hand matches.</p>
          <GlassButton size="s" onClick={showEvery}>Show every card</GlassButton>
        </Pane>
      ) : (
        <ul
          className="kb-hand-cards"
          ref={list}
          onKeyDown={onKeys}
          {...keepFocus}
          style={main ? undefined : ({ '--kb-hand-step': `${SWIPE_STEP}px`, '--kb-hand-card': `${SIZES.phone}px` } as CSSProperties)}
          onScroll={main ? undefined : onScroll}
          onTouchStart={main ? undefined : onTouchStart}
          onTouchMove={main ? undefined : onTouchMove}
          onTouchEnd={main ? undefined : onTouchEnd}
          onTouchCancel={main ? undefined : onTouchEnd}
        >
          {packs.map((p, i) => {
            const key = packKey(p);
            const slot = slots[i]!;
            const says = `${idBase}-${key}`;
            const isMiddle = !main && i === middleAt;
            const name = nameOf(p);
            const rules = rulesOf(p);
            const style = main
              ? ({ '--kb-fan-x': `${slot.x}px`, '--kb-fan-y': `${slot.y}px`, '--kb-fan-turn': `${slot.deg}deg`, '--kb-fan-z': stack.get(key) } as CSSProperties)
              : ({ '--kb-fan-z': isMiddle ? order.length + 1 : order.length - Math.abs(i - middleAt) } as CSSProperties);
            const look = lookOf(p);
            return (
              <li
                key={key}
                className="kb-hand-card"
                data-kb-card={key}
                data-kb-pack=""
                data-kb-row={main ? slot.row : undefined}
                data-kb-group-start={!main && i > 0 && groups[i] !== groups[i - 1] ? '' : undefined}
                data-kb-middle={isMiddle ? '' : undefined}
                data-kb-side={main ? undefined : i < middleAt ? 'left' : i > middleAt ? 'right' : undefined}
                style={style}
              >
                <button
                  type="button"
                  className="kb-hand-pack-button"
                  aria-label={`${name}, sealed: open it`}
                  aria-describedby={says}
                  {...(waitsLit() ? waitAttrs(openingPack === p.pack, openingPack !== null) : {})}
                  onFocus={main ? undefined : () => center(key)}
                  onPointerDown={main ? undefined : () => { pressedMiddle.current = middleKey ?? null; }}
                  onPointerCancel={main ? undefined : () => { pressedMiddle.current = null; }}
                  onClick={(e) => {
                    if (onlyCenters(e, key)) return;
                    void openIt(p, e.currentTarget);
                  }}
                >
                  <LitSwap on={openingPack === p.pack} className="kb-hand-pack-wait">
                    <PackArt name={name} count={rules ? packSize(rules) : 0} {...(look?.art ? { art: look.art } : {})} width={main ? 150 : 104} />
                  </LitSwap>
                </button>
                <span id={says} className="kb-visually-hidden">A sealed {name}. Press it to open it{rules ? `: ${packSize(rules)} cards go into your hand` : ''}.</span>
              </li>
            );
          })}
          {drawn.map(({ face, held: n }, i) => {
            const slot = slots[np + i]!;
            const at = np + i;
            const isArmed = armed === face.key;
            const says = `${idBase}-${face.key}`;
            const isMiddle = !main && at === middleAt;
            const style = main
              ? ({ '--kb-fan-x': `${slot.x}px`, '--kb-fan-y': `${slot.y}px`, '--kb-fan-turn': `${slot.deg}deg`, '--kb-fan-z': stack.get(face.key) } as CSSProperties)
              /* The middle card above every other, the rest lower the further they stand from it. */
              : ({ '--kb-fan-z': isMiddle ? order.length + 1 : order.length - Math.abs(at - middleAt) } as CSSProperties);
            return (
              <li
                key={face.key}
                className="kb-hand-card"
                data-kb-card={face.key}
                data-kb-row={main ? slot.row : undefined}
                data-kb-group-start={!main && at > 0 && groups[at] !== groups[at - 1] ? '' : undefined}
                data-kb-middle={isMiddle ? '' : undefined}
                data-kb-side={main ? undefined : at < middleAt ? 'left' : at > middleAt ? 'right' : undefined}
                data-armed={isArmed ? '' : undefined}
                style={style}
              >
                <Postcard
                  as="button"
                  type="button"
                  face={face}
                  size={main ? 'fan' : 'phone'}
                  armed={isArmed}
                  aria-label={`${cardLabel(face, main ? 'fan' : 'phone')}${n > 1 ? `, ${n} in hand` : ''}${isArmed ? nameEnd(playing) : ''}`}
                  aria-describedby={says}
                  aria-pressed={onPick ? isArmed : undefined}
                  onFocus={main ? undefined : () => center(face.key)}
                  onPointerDown={main ? undefined : () => { pressedMiddle.current = middleKey ?? null; }}
                  /* A canceled press (a swipe takes it) has no click of its own to clear this. A pointer leaving the card must not clear it: a touch pointer leaves when the finger lifts, before the tap's click. */
                  onPointerCancel={main ? undefined : () => { pressedMiddle.current = null; }}
                  onClick={(e) => {
                    if (onlyCenters(e, face.key)) return;
                    press(face);
                  }}
                />
                {n > 1 && <span className="kb-hand-times kb-num" aria-hidden="true">×{n}</span>}
                {isArmed && <span className="kb-hand-armed kb-glass-skew-tag" aria-hidden="true"><span className="kb-glass-upright">{tagOf(playing)}</span></span>}
                <span id={says} className="kb-visually-hidden">{face.says}</span>
              </li>
            );
          })}
        </ul>
      )}
      {shown > 0 && (refusal !== null || inView || packInView) && (
        /* refusal-line: shows sentence() itself */
        <CalmRegion as="p" className="kb-hand-says" {...(refusal !== null ? { role: 'alert', 'data-kb-refusal': '' } : {})}>
          {refusal !== null
            ? sentence(refusal, names)
            : packInView
              ? <><b>{nameOf(packInView)}.</b> Sealed. Press it to open it{rulesOf(packInView) ? `: its ${packSize(rulesOf(packInView)!)} cards go into your hand` : ''}.</>
              : inView && armed === inView.key
                ? <>{inView.name} is armed. Every post it can land on now shows a dashed <b>+ mark</b> beside its date, named Play {inView.name} on that post. Press it to play {inView.name} there.</>
                : inView ? <><b>{inView.name}.</b> {inView.summary}</> : null}
        </CalmRegion>
      )}
      <CalmRegion className="kb-hand-vending"><ButtonRow align="center"><GlassButton to={vendingHref}>Vending Machine</GlassButton></ButtonRow></CalmRegion>
      {opened && (
        /* The reveal is a layer of its own; the drawer's keys (the phone's Tab trap) are not its. */
        <div style={{ display: 'contents' }} onKeyDown={(e) => e.stopPropagation()}>
          <Layers>
            <PackOpening
              hit={((r) => (r ? packHit(r) : false))(rulesOf(opened.pack))}
              name={nameOf(opened.pack)}
              {...(lookOf(opened.pack)?.art ? { art: lookOf(opened.pack)!.art } : {})}
              note={null}
              cards={opened.contents.map((k, i) => { const refund = opened.refunds.find((r) => r.index === i); return refund ? refundedFace(k, ui.cardBack, refund.refund) : faces.find((f) => f.key === k) ?? unknownFace(k, ui.cardBack); })}
              riseFrom={() => pressed.current}
              {...(handLink ? { handLink } : {})}
              returnFocusTo={() => pressed.current}
              onClose={closeReveal}
            />
          </Layers>
        </div>
      )}
    </>
  );
}
