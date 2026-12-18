/**
 * The Cards page at /guide/cards (docs/plans/2026-12-17-card-browser-design.md, section 3; the bench in docs/research/2026-12-17-card-browser/,
 * layout B): every card in the instance, in print or not, with a finder over them and each card's info dialog. It is the Guide tab's second
 * page and where the Strategy Guide's cards marker and the Vending Machine's "Every card" link lead.
 *
 * The cards are `facesOf` the instance's rules, each with whether the machine sells it now (`saleOf` over the machine's live slots) and whether
 * it is in print (its rules' `retired`). The finder is the page's query (`finderFrom` and `finderQuery`, cards/finder.ts): each change writes the
 * query with `replace`, so a search does not fill the back button's history, and a stale or hand-typed query opens a narrower or a full view, never
 * an error. A page of a few hundred cards stays cheap: a keystroke filters one array once, the grid's faces load their pictures lazily, and the
 * phone's row draws the cards in view and two beyond.
 *
 * On the Main board the cards are a grid at the hand's fan size. On the Phone board they are the hand's swipe row: the same poses and the same
 * settling as the hand's (`swipePose`, `swipeMiddle`, `swipeRest` and `swipeFlick` of cards/arc.ts, at its `SWIPE_STEP`, so a change to the hand's
 * row is a change to this one), the card nearest the middle standing up with its name, its kicker and its summary under the row, a previous and a
 * next button and a slider. Because every card stands one step from the next, the card at index `i` is in the middle when the row is scrolled to
 * `i * SWIPE_STEP`, so the row needs no measuring. A press on a card that is not in the middle only brings it there; a press on the middle card, or
 * Read the whole card, opens the dialog. Left and Right turn the row from a card, and Home and End go to its ends.
 *
 * The dialog is the Vending Machine's card info (`CardInfo`) with the machine's slot left out: its kicker is the card's kind and rarity, its price
 * line says what the machine charges or where else the card is to be had (`CardPrice`), and its steps go to the card before and after in the
 * shown list. Escape or Close shuts it and the focus goes back to the button of the card it stood at. Nothing here is computed from what the
 * reader holds or from any private fact: the page reads the instance's cards and packs and the machine's public slots.
 *
 * Signed out the board is hidden, and so is this page, as the guide is: the sign-in prompt stands in its place.
 */
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import { ALIGNMENTS } from '../../rules/types.ts';
import { RARITIES, inPrint as rulesInPrint, type Play } from '../../rules/cards.ts';
import { packsHolding } from '../../rules/packs.ts';
import { motionReduced } from '../appearance.ts';
import { SWIPE_STEP, swipeMiddle, swipeRest } from '../cards/arc.ts';
import { CardInfo } from '../cards/CardInfo.tsx';
import { facesOf, rarityName, saleOf, withCardEconomy, type CardFace } from '../cards/faces.ts';
import { NO_FINDER, PLAYS_ORDER, findCards, finderFrom, finderQuery, type Findable, type Finder } from '../cards/finder.ts';
import { useMachine } from '../cards/machine.ts';
import { CardPrice, packNames } from '../cards/priceLine.tsx';
import { Postcard, cardLabel } from '../cards/Postcard.tsx';
import { animatePoses, clearPose, useSwipeTouch, writePose } from '../cards/swipeRow.ts';
import { SIZES } from '../cards/template.ts';
import { useKayfa } from '../context.tsx';
import { ButtonRow, GlassButton } from '../glass/Button.tsx';
import { CalmRegion } from '../glass/Calm.tsx';
import { Layers } from '../glass/layer.tsx';
import { Overlay } from '../glass/Overlay.tsx';
import { PageHead } from '../glass/PageHead.tsx';
import { Pane } from '../glass/Pane.tsx';
import { useBoard } from '../glass/useBoard.ts';
import { SignInPrompt, useSignedIn } from '../mini.tsx';
import { useLocation, useNavigate } from '../router.tsx';
import { PageTitle } from '../title.ts';
import '../characters/characters.css';
import './card-browser.css';

/** The page's address. */
export const CARDS_PATH = '/guide/cards';

/** A card's name on its button: as the hand says it, and that it is out of print where it is. */
const labelOf = (item: Findable, size: 'fan' | 'phone'): string => `${cardLabel(item.face, size)}${item.inPrint ? '' : ', out of print'}`;

/** The cards' kicker: "Salty · Cast · Common". */
const kickerOf = (item: Findable): string => `${item.face.tag} · ${item.face.kind} · ${rarityName(item.face.rarity)}${item.inPrint ? '' : ' · Out of print'}`;

/** The value in the list if it is not there, else the list without it. */
const toggled = <T,>(list: readonly T[], value: T): readonly T[] => (list.includes(value) ? list.filter((v) => v !== value) : [...list, value]);

/** A chip: a toggle button, pressed while its value narrows the cards. */
function Chip({ on, onPress, children }: { readonly on: boolean; readonly onPress: () => void; readonly children: string }) {
  return <GlassButton size="s" kind={on ? 'primary' : 'secondary'} aria-pressed={on} onClick={onPress}>{children}</GlassButton>;
}

function Group({ name, children }: { readonly name: string; readonly children: ReactNode }) {
  return (
    <div className="kb-cb-group" role="group" aria-label={name}>
      <span className="kb-cb-group-name" aria-hidden="true">{name}</span>
      <ButtonRow>{children}</ButtonRow>
    </div>
  );
}

/** The page's one ref callback: a card's element, by its key (null when it goes). */
type SetRef = (key: string, el: HTMLElement | null) => void;

/** A grid card: drawn again only when its own card or the page's stable callbacks change, so a keystroke that leaves the shown cards alone draws none. */
const GridCard = memo(function GridCard({ item, onOpen, setRef }: { readonly item: Findable; readonly onOpen: (face: CardFace) => void; readonly setRef: SetRef }) {
  const key = item.face.key;
  const ref = useCallback((el: HTMLElement | null) => setRef(key, el), [key, setRef]);
  const click = useCallback(() => onOpen(item.face), [item.face, onOpen]);
  return (
    <li className="kb-cb-card">
      <Postcard as="button" type="button" ref={ref} face={item.face} size="fan" lazy aria-label={labelOf(item, 'fan')} onClick={click} />
      {!item.inPrint && <span className="kb-cb-oop" aria-hidden="true">Out of print</span>}
    </li>
  );
});

/** The desktop's grid: every card at the fan size, its picture loading when it nears the window. */
function Grid({ items, onOpen, setRef }: { readonly items: readonly Findable[]; readonly onOpen: (face: CardFace) => void; readonly setRef: SetRef }) {
  return (
    /* The fan's width comes from the card template's sizes, so the grid's columns follow it. */
    <ul className="kb-cb-grid" aria-label="The cards" style={{ '--kb-cb-fan': `${SIZES.fan}px` } as CSSProperties}>
      {items.map((item) => <GridCard key={item.face.key} item={item} onOpen={onOpen} setRef={setRef} />)}
    </ul>
  );
}

/** Past this many cards away a turn of the row is at once, not eased: a drag of the slider crosses the row, and the cards between are not drawn. */
const EASED_UP_TO = 3;
/** The cards drawn beyond the ones in view, each side of the middle. */
const BEYOND = 2;

/** The phone's row: the hand's swipe row over the shown cards. `middle` is the index of the card in the middle, and the row tells `onMiddle` when its scroll moves it. */
function PhoneRow({ items, middle, onMiddle, onOpen, setRef }: {
  readonly items: readonly Findable[];
  readonly middle: number;
  readonly onMiddle: (index: number) => void;
  readonly onOpen: (face: CardFace) => void;
  readonly setRef: SetRef;
}) {
  const list = useRef<HTMLUListElement>(null);
  const n = items.length;
  /* The cards that stand in view each side of the middle; the row draws these and BEYOND more. */
  const [half, setHalf] = useState(Math.ceil(390 / 2 / SWIPE_STEP));
  const reach = half + BEYOND;
  const lo = Math.max(0, middle - reach);
  const hi = Math.min(n - 1, middle + reach);
  const frame = useRef(0);
  /* The cards' pose animations, where the browser draws the pose from a view timeline (`animatePoses`); null while the pose is written as the row scrolls. */
  const animated = useRef<Animation[] | null>(null);
  const settleNow = useRef<() => void>(() => {});
  /* The finger's touch, its flick and the settle's timer: the hand's (cards/swipeRow.ts). */
  const { touching, flick, settleTimer, onScroll: scheduleSettle, onTouchStart, onTouchMove, onTouchEnd } = useSwipeTouch(list, () => settleNow.current());
  /* The middle when a pointer press began, for the click that ends it: the press's own focus moves the row before the click. */
  const pressedMiddle = useRef<number | null>(null);
  /* A key turned the row from a card: the new middle's button takes the focus once it is drawn. */
  const refocus = useRef(false);
  const latest = useRef({ n, middle, onMiddle, reach });
  latest.current = { n, middle, onMiddle, reach };

  /* The poses of the drawn cards: each one's distance from the row's middle, in steps. Where the browser draws the pose from a view timeline there is nothing to write. */
  const pose = useCallback(() => {
    const el = list.current;
    if (!el || animated.current) return;
    const { n: count, middle: now, reach: r } = latest.current;
    const spot = el.scrollLeft / SWIPE_STEP;
    const to = Math.min(count - 1, now + r);
    for (let i = Math.max(0, now - r); i <= to; i++) { const li = el.children[i] as HTMLElement | undefined; if (li) writePose(li, i - spot); }
  }, []);
  /* The drawn cards' pose animations (the hand's `animatePoses`), made for the cards from `lo` to `hi` only, and made again when that range moves, with the old ones ended. */
  useLayoutEffect(() => {
    const el = list.current;
    if (!el || n === 0) return;
    const lis = Array.from({ length: Math.max(0, hi - lo + 1) }, (_, k) => el.children[lo + k] as HTMLElement | undefined).filter((li): li is HTMLElement => li !== undefined);
    const made = animatePoses(lis);
    animated.current = made;
    if (made) for (const li of lis) clearPose(li);
    return () => {
      for (const a of made ?? []) a.cancel();
      animated.current = null;
      for (const li of lis) clearPose(li);
    };
  }, [lo, hi, n, items]);
  useLayoutEffect(pose);

  /* The row measures how many cards stand in view when it is drawn and when the window resizes. */
  useLayoutEffect(() => {
    const measure = () => { const w = list.current?.clientWidth || 390; setHalf(Math.ceil(w / 2 / SWIPE_STEP)); };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  /* The row follows `middle` where a button, the slider or the dialog set it: eased for a card or two, at once for more. */
  useLayoutEffect(() => {
    const el = list.current;
    if (!el || typeof el.scrollTo !== 'function') return;
    const spot = Math.max(0, Math.min(latest.current.n - 1, Math.round(el.scrollLeft / SWIPE_STEP)));
    if (spot === middle) return;
    el.scrollTo({ left: middle * SWIPE_STEP, behavior: motionReduced() || Math.abs(spot - middle) > EASED_UP_TO ? 'instant' : 'smooth' });
  }, [middle]);

  useLayoutEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    list.current?.querySelector<HTMLElement>(`li[data-kb-index="${middle}"] > button`)?.focus({ preventScroll: true });
  });

  /* The cards (their centers, in the row's own scroll coordinates) near the row's middle, from the first of them, for the arc's helpers. */
  const nearby = (el: HTMLElement): { readonly first: number; readonly centers: readonly number[] } => {
    const first = Math.max(0, Math.floor(el.scrollLeft / SWIPE_STEP) - 1);
    const last = Math.min(latest.current.n - 1, first + 3);
    return { first, centers: Array.from({ length: Math.max(0, last - first + 1) }, (_, k) => (first + k) * SWIPE_STEP) };
  };

  /* Bring the card nearest the middle there once a scroll has come to rest; after a flick, the next card the flick went toward. */
  const settle = useCallback(() => {
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = null;
    const el = list.current;
    if (touching.current || !el || typeof el.scrollTo !== 'function') return;
    const { first, centers } = nearby(el);
    const toward = flick.current;
    flick.current = 0;
    const rest = swipeRest(centers, el.scrollLeft, toward);
    if (rest < 0) return;
    const left = (first + rest) * SWIPE_STEP;
    if (Math.abs(el.scrollLeft - left) < 1) return;
    el.scrollTo({ left, behavior: motionReduced() ? 'instant' : 'smooth' });
  }, [flick, settleTimer, touching]);
  settleNow.current = settle;

  /* A scroll frame: the middle and the poses at the next frame, and the settle once the scroll has stood still. */
  const onScroll = () => {
    if (!frame.current) {
      const next = globalThis.requestAnimationFrame ?? ((f: FrameRequestCallback) => globalThis.setTimeout(f, 16) as unknown as number);
      frame.current = next(() => {
        frame.current = 0;
        const el = list.current;
        if (!el || latest.current.n === 0) return;
        const { first, centers } = nearby(el);
        const near = swipeMiddle(centers, el.scrollLeft);
        if (near >= 0) latest.current.onMiddle(first + near);
        pose();
      });
    }
    scheduleSettle();
  };
  /* The browser's word that a scroll has ended, where it gives one, settles at once; the timers go with the row. */
  useEffect(() => {
    const el = list.current;
    el?.addEventListener('scrollend', settle);
    return () => {
      el?.removeEventListener('scrollend', settle);
      if (settleTimer.current) clearTimeout(settleTimer.current);
      if (frame.current) (globalThis.cancelAnimationFrame ?? globalThis.clearTimeout)(frame.current);
      frame.current = 0;
    };
  }, [settle, settleTimer]);

  const onKeys = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.defaultPrevented || e.nativeEvent.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
    if (!(e.target as HTMLElement).closest('li > button')) return;
    const to = e.key === 'ArrowRight' ? Math.min(middle + 1, n - 1) : e.key === 'ArrowLeft' ? Math.max(middle - 1, 0) : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (to < 0) return;
    e.preventDefault();
    refocus.current = true;
    onMiddle(to);
  };

  return (
    <ul
      className="kb-cb-row" aria-label="The cards" ref={list}
      style={{ '--kb-cb-step': `${SWIPE_STEP}px`, '--kb-cb-card': `${SIZES.phone}px` } as CSSProperties}
      onScroll={onScroll} onKeyDown={onKeys}
      onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd}
    >
      {items.map((item, i) => {
        const drawn = i >= lo && i <= hi;
        return (
          <li
            key={item.face.key} className="kb-cb-card" data-kb-index={i}
            data-kb-middle={i === middle ? '' : undefined}
            aria-hidden={drawn ? undefined : true}
            data-kb-side={drawn ? (i < middle ? 'left' : i > middle ? 'right' : undefined) : undefined}
            style={drawn ? ({ '--kb-cb-z': 1000 - Math.abs(i - middle) } as CSSProperties) : undefined}
          >
            {drawn && (
              <Postcard
                as="button" type="button" ref={(el: HTMLElement | null) => setRef(item.face.key, el)} face={item.face} size="phone" aria-label={labelOf(item, 'phone')}
                onFocus={() => onMiddle(i)}
                onPointerDown={(e: PointerEvent) => { if (e.isPrimary) pressedMiddle.current = middle; }}
                onPointerCancel={() => { pressedMiddle.current = null; }}
                onClick={(e) => {
                  const was = pressedMiddle.current ?? middle;
                  pressedMiddle.current = null;
                  /* A pointer's press on a card that is not in the middle brings it there and does nothing else; a key's or a reader's click acts. */
                  if (e.detail !== 0 && was !== i) { onMiddle(i); return; }
                  onOpen(item.face);
                }}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** The dialog's way to the card before and after in the shown list; at an end its button stays and says it cannot be pressed. */
function Steps({ at, count, onPrevious, onNext }: { readonly at: number; readonly count: number; readonly onPrevious: (() => void) | null; readonly onNext: (() => void) | null }) {
  return (
    <div className="kb-cb-steps">
      <GlassButton size="s" aria-disabled={onPrevious === null ? true : undefined} {...(onPrevious ? { onClick: onPrevious } : {})}>Previous card</GlassButton>
      <span className="kb-cb-steps-at kb-num">{at + 1} of {count}</span>
      <GlassButton size="s" aria-disabled={onNext === null ? true : undefined} {...(onNext ? { onClick: onNext } : {})}>Next card</GlassButton>
    </div>
  );
}

function Cards() {
  const { instance, ui, settings } = useKayfa();
  const { board } = useBoard();
  const location = useLocation();
  const navigate = useNavigate();
  const { slots, status } = useMachine();

  /* Every card the instance has, as a face, with whether the machine sells it now and whether it is in print. */
  const faces = useMemo(() => facesOf(instance.cards, ui.cards, withCardEconomy(instance.settings, settings.cardEconomy), ui.copy.cardKinds), [instance, ui.cards, ui.copy.cardKinds, settings.cardEconomy]);
  const items = useMemo((): readonly Findable[] => {
    const rules = new Map(instance.cards.map((c) => [c.key, c]));
    return faces.map((face) => ({ face, onSale: saleOf(slots, face.key) !== null, inPrint: rulesInPrint(rules.get(face.key) ?? {}) }));
  }, [faces, instance.cards, slots]);
  const listed = useMemo(() => items.filter((c) => !c.face.unknown), [items]);

  const queryText = location.query.toString();
  const finder = useMemo(() => finderFrom(queryText), [queryText]);
  /* While the machine is read, or when it cannot be, On sale has no slots to go by: while it is read no list is drawn (the list a player first sees is the one On sale narrowed, never an empty one that fills), and where it cannot be read On sale narrows nothing. */
  const reading = finder.onSale && status === 'loading';
  const unread = finder.onSale && status === 'failed';
  const shown = useMemo(() => findCards(items, unread ? { ...finder, onSale: false } : finder), [items, finder, unread]);

  /* The card the dialog stands at, by key; the phone row's middle card, by index. */
  const [openKey, setOpenKey] = useState<string | null>(null);
  const openRef = useRef<string | null>(null);
  /* The card the dialog last stood at: what it gives focus back to once it has closed (openKey is already null by then). */
  if (openKey !== null) openRef.current = openKey;
  const [middleAt, setMiddleAt] = useState(0);
  const count = useRef(shown.length);
  count.current = shown.length;
  /* The middle is always a card the list has. */
  const setMiddle = useCallback((to: number) => setMiddleAt(Math.max(0, Math.min(to, count.current - 1))), []);
  const middle = Math.min(middleAt, Math.max(0, shown.length - 1));
  const buttons = useRef(new Map<string, HTMLElement>());
  const setRef = useCallback<SetRef>((key, el) => { if (el) buttons.current.set(key, el); else buttons.current.delete(key); }, []);
  const statusLine = useRef<HTMLParagraphElement>(null);

  /* The search box holds what was typed (a trailing space stays there; the query drops it). */
  const [typed, setTyped] = useState(finder.q);
  useEffect(() => { setTyped((was) => (was.trim() === finder.q.trim() ? was : finder.q)); }, [finder.q]);
  /* A change of the finder is written as the query, in place of the address, and sends the phone's row back to its first card. */
  const write = (next: Finder) => {
    const query = finderQuery(next);
    navigate(query === '' ? CARDS_PATH : `${CARDS_PATH}?${query}`, { replace: true });
    setMiddle(0);
  };

  /* The groups: a chip for each flavor, kind and rarity some card has. */
  const groups = useMemo(() => ({
    flavors: ALIGNMENTS.flatMap((a) => { const f = listed.find((c) => c.face.alignment === a); return f ? [{ value: a, name: f.face.tag }] : []; }),
    plays: PLAYS_ORDER.flatMap((p) => { const f = listed.find((c) => c.face.play === p); return f ? [{ value: p, name: f.face.kind }] : []; }),
    rarities: RARITIES.filter((r) => listed.some((c) => c.face.rarity === r)),
    retired: listed.some((c) => !c.inPrint),
  }), [listed]);

  const phone = board === 'phone';
  const openAt = openKey === null ? -1 : shown.findIndex((c) => c.face.key === openKey);
  const opened = openAt < 0 ? null : shown[openAt]!;
  const step = (to: number) => {
    const item = shown[to];
    if (!item) return;
    setOpenKey(item.face.key);
    setMiddle(to);
  };
  const open = useCallback((face: CardFace) => setOpenKey(face.key), []);
  /* A card the shown list no longer holds closes its dialog for good, and the focus goes to the status line, which says what the list is now. */
  useEffect(() => {
    if (openKey === null || openAt >= 0) return;
    setOpenKey(null);
    statusLine.current?.focus({ preventScroll: true });
  }, [openKey, openAt]);
  /* The dialog opens with the focus on Close and the sheet at its top. The overlay's own first focus is the first control that is not Close, which here is a step button at the
     foot of the words: on the phone's sheet that scrolls the face up under the sticky bar. Only the opening does this: stepping keeps the focus on the step pressed. */
  const isOpen = opened !== null;
  useLayoutEffect(() => {
    if (!isOpen) return;
    const dialog = document.querySelector<HTMLElement>('.kb-cb-dialog');
    dialog?.querySelector<HTMLElement>('.kb-glass-dialog-close')?.focus({ preventScroll: true });
    const sheet = dialog?.closest<HTMLElement>('.kb-glass-overlay');
    if (sheet) sheet.scrollTop = 0;
    dialog?.querySelectorAll<HTMLElement>('.kb-glass-dialog-scroll').forEach((el) => { el.scrollTop = 0; });
  }, [isOpen]);
  const openedKey = opened?.face.key ?? null;
  const packs = useMemo(
    () => (openedKey === null ? [] : packNames(packsHolding(openedKey, instance.packs, instance.cards, instance.settings), ui.packs ?? {})),
    [openedKey, instance.packs, instance.cards, instance.settings, ui.packs],
  );
  const inView = shown[middle];

  return (
    <div className="kb-cb">
      <PageHead title="Cards" lead="Every card in the game, on sale or not, with what each one does. Press a card to read it whole." />
      <Pane as="section" className="kb-cb-finder" aria-label="Find a card">
        <label className="kb-glass-field kb-cb-search">
          <span>Search the cards</span>
          <input
            type="search" className="kb-glass-input" value={typed} autoComplete="off" spellCheck={false}
            onChange={(e) => { setTyped(e.target.value); write({ ...finder, q: e.target.value }); }}
          />
        </label>
        <div className="kb-cb-chips">
          <Group name="Flavor">{groups.flavors.map((f) => <Chip key={f.value} on={finder.flavors.includes(f.value)} onPress={() => write({ ...finder, flavors: toggled(finder.flavors, f.value) })}>{f.name}</Chip>)}</Group>
          <Group name="Type">{groups.plays.map((p) => <Chip key={p.value} on={finder.plays.includes(p.value as Play)} onPress={() => write({ ...finder, plays: toggled(finder.plays, p.value as Play) })}>{p.name}</Chip>)}</Group>
          <Group name="Rarity">{groups.rarities.map((r) => <Chip key={r} on={finder.rarities.includes(r)} onPress={() => write({ ...finder, rarities: toggled(finder.rarities, r) })}>{rarityName(r)}</Chip>)}</Group>
          <div className="kb-cb-group" role="group" aria-label="Show">
            <ButtonRow>
              <Chip on={finder.onSale} onPress={() => write({ ...finder, onSale: !finder.onSale })}>On sale</Chip>
              {groups.retired && <Chip on={finder.hideOutOfPrint} onPress={() => write({ ...finder, hideOutOfPrint: !finder.hideOutOfPrint })}>Hide out of print</Chip>}
            </ButtonRow>
          </div>
        </div>
        <p className="kb-cb-status kb-num" role="status" tabIndex={-1} ref={statusLine}>{shown.length} of {listed.length} cards</p>
        {reading && <p className="kb-cb-machine" role="status">Checking what the machine sells.</p>}
        {unread && <p className="kb-cb-machine" role="status">The machine can't be read right now, so On sale narrows nothing.</p>}
      </Pane>

      {reading ? null : phone ? <PhoneRow items={shown} middle={middle} onMiddle={setMiddle} onOpen={open} setRef={setRef} /> : <Grid items={shown} onOpen={open} setRef={setRef} />}

      {shown.length === 0 && !reading && (
        <CalmRegion className="kb-cb-none">
          <p>No card matches.</p>
          <GlassButton onClick={() => write(NO_FINDER)}>Show every card</GlassButton>
        </CalmRegion>
      )}

      {phone && inView && (
        <CalmRegion className="kb-cb-says">
          <h2 className="kb-cb-says-name">{inView.face.name}</h2>
          <p className="kb-cb-says-kicker">{kickerOf(inView)}</p>
          <p className="kb-cb-says-summary">{inView.face.summary}</p>
          <div className="kb-cb-turn">
            <input
              type="range" className="kb-cb-slider" min={0} max={shown.length - 1} step={1} value={middle} aria-label="Card in view" aria-valuetext={inView.face.name}
              onChange={(e) => setMiddle(Number(e.target.value))}
            />
            <GlassButton size="s" aria-disabled={middle === 0 ? true : undefined} onClick={() => { if (middle > 0) setMiddle(middle - 1); }}>Show the previous card</GlassButton>
            <GlassButton size="s" aria-disabled={middle >= shown.length - 1 ? true : undefined} onClick={() => { if (middle < shown.length - 1) setMiddle(middle + 1); }}>Show the next card</GlassButton>
          </div>
          <GlassButton kind="primary" onClick={() => open(inView.face)}>Read the whole card</GlassButton>
        </CalmRegion>
      )}

      <Layers>
        {opened && (
          <Overlay
            title={opened.face.name} surface="settings" className="kb-cb-dialog" kicker={`${opened.face.kind} · ${rarityName(opened.face.rarity)}`}
            focusFirst="close" onClose={() => setOpenKey(null)} returnFocusTo={() => (openRef.current === null ? null : buttons.current.get(openRef.current) ?? null)}
          >
            <CardInfo
              face={opened.face}
              price={<CardPrice face={opened.face} look={{ slots, status }} inPrint={opened.inPrint} packs={packs} />}
              steps={<Steps at={openAt} count={shown.length} onPrevious={openAt > 0 ? () => step(openAt - 1) : null} onNext={openAt < shown.length - 1 ? () => step(openAt + 1) : null} />}
            />
          </Overlay>
        )}
      </Layers>
    </div>
  );
}

/** The Cards page at /guide/cards. */
export function CardBrowser() {
  const { api } = useKayfa();
  const signedIn = useSignedIn(api);
  if (signedIn === false) return <div className="kb-cb"><CalmRegion className="kb-cb-empty"><PageTitle page="Cards" /><SignInPrompt /></CalmRegion></div>;
  if (signedIn === null) return <div className="kb-cb" aria-busy="true" />;
  return <Cards />;
}
