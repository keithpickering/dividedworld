/**
 * The Vending Machine, as the Vending board draws it (docs/research/2026-10-29-two-worlds/07-vending.html;
 * the cards plan's Task 2): a glass page under the menu bar, with the wallet and the hand on its
 * left, the drawn machine in the middle and the line about the empty slots on its right. Each slot
 * is a button that selects a card ("Buy Stick Around, 1.00 orb, common Cast": its rarity and play after its price; the selected one adds ", selected"),
 * the price display says what is picked, and the buy button spends it. Slots with no card yet are
 * sealed and wait for a future postcard.
 *
 * There is no list of what is in the machine: it would grow with every card added (the owner's
 * answer on #75, the cards plan's Task 2). Each stocked slot carries an info button ("About Whoops!"), drawn over the shelf's right end (a gap
 * element holds its place there), that opens an Overlay with the card's face, its price in words ("1.00 to buy", or why it cannot be bought) and its rules. It is a
 * sibling of the slot's button, never inside it, so opening it selects nothing and spends nothing;
 * a sealed slot has none.
 *
 * Buying spends solid orbs only: the wallet, never the ghost estimate. A purchase the wallet cannot
 * pay is refused here before the server is asked, and the server refuses it again if the wallet was
 * spent between the preview and the press, each in plain words ("Whoops! costs 1.00 and your wallet
 * holds 0.62"), since this is an out-of-character screen. On success the wallet's orbs drain the
 * cascade's way backwards (engine/ui/orbs/fill.ts: a spend runs from the last changed orb down), the
 * card drops into the tray and flies to the hand, and the count in the hand's link moves when it
 * lands. Under reduced motion there is no drop and no flight: the card is in the hand at once, and
 * the wallet shows what is left.
 *
 * The machine is a drawing and the drawing is the instance's: the engine lays out its parts and
 * marks each decorative one `data-kb-art` (hidden from a screen reader and, being the instance's
 * printing, outside the rendered type measurement; a code printed on a slot is an attribute the
 * stylesheet writes out, so a button's visible text is the card's name alone and the name it is
 * given, "Buy Stick Around, 1.00 orb, common Cast", contains it), and the instance's stylesheet
 * (instances/divided-world/ui/vending/vending.css) gives them their colors, their words and their glow. What
 * a player reads and presses is real text in the glass's tokens, so a card, a price and a refusal
 * are said once, in words.
 *
 * What is bought is private: nothing here is sent to anyone, and a lost answer is read again from
 * the wallet and the hand rather than guessed at (player.tsx's buyCard). A purchase with no answer
 * is kept (useOnce.ts, the one press plan's Task 6): the screen says trying again is safe, and the
 * next press asks what came of it before it sends anything. While one is unanswered its slot stays
 * pickable and Buy pressable though it has sold out, left the machine or costs more than the wallet
 * holds, since the press may only be there to learn that the purchase was made.
 *
 * The slots are the machine's as the server shows them now (`api.machine`, in its order): a card on sale, a pack on sale (drawn as the foil
 * pack the instance gives it, with what is in it and its odds beside the machine when it is selected), a slot that is sold out (greyed, saying
 * why: an admin's choice, or the Boss's Pull in its plain words), and a place with nothing in it, sealed. A hidden slot is not listed. A price the
 * Boss moved shows the admin's price struck through beside the new one, and each move in force is said in plain words beside the machine
 * (machine-words.ts): the glass never speaks as the Boss. Buying a pack opens the reveal (PackOpening.tsx): the cards are in the hand from the
 * purchase, and the reveal only shows them. While the first look has not answered the machine says nothing of what is on it; a machine that cannot be
 * read says so plainly and offers to try again.
 */
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { animate, motion } from 'motion/react';
import { isFixed, packHit, type PackRules } from '../../rules/packs.ts';
import { motionReduced } from '../appearance.ts';
import { CardInfo } from '../cards/CardInfo.tsx';
import { Postcard, PostcardBack, cardLabel } from '../cards/Postcard.tsx';
import { facesOf, orbs, unknownFace, withCardEconomy, type CardFace } from '../cards/faces.ts';
import { useMachine } from '../cards/machine.ts';
import type { PackArtLook } from '../cards/types.ts';
import { signInHref } from '../account/next.ts';
import { useKayfa } from '../context.tsx';
import type { InstanceUi } from '../types.ts';
import type { Answer, BoardName, Bought, Id, Opened, Slot, SlotMove } from '../data/api.ts';
import { didNotGo, SAFE_AGAIN, standing, wentThrough } from '../once-words.ts';
import { useHeard, useOnce, useWaitingOn, type Earlier } from '../useOnce.ts';
import { backHref, boardPlace } from '../glass/back.ts';
import { GlassButton } from '../glass/Button.tsx';
import { Overlay } from '../glass/Overlay.tsx';
import { Pane } from '../glass/Pane.tsx';
import { Reading } from '../glass/Reading.tsx';
import { Orbs } from '../orbs/Orbs.tsx';
import { cascade, CASCADE_BEAT_MS } from '../orbs/fill.ts';
import { usePlayer } from '../player.tsx';
import { searchOf, useLocation } from '../router.tsx';
import { GlassLink } from '../glass/Link.tsx';
import './vending.css';
import { CalmRegion } from '../glass/Calm.tsx';
import { sentence, useRefusalNames } from '../glass/RefusalLine.tsx';
import { Layers } from '../glass/layer.tsx';
import { deliveryMs, landing, pulse, toHand, useFeel, type ActiveFeel, type Rect } from '../glass/motion.ts';
import { PackArt } from './PackArt.tsx';
import { PackContents, PackOdds } from './PackOdds.tsx';
import { PackOpening, useWarmOpening } from './PackOpening.tsx';
import { fixedNames, oddsGroups, packCards, packLine, packSize, moveWords, priceNote, soldWhy, unsoldOnTheirOwn } from './machine-words.ts';
import { PageTitle } from '../title.ts';

/** The slots the machine has: three rows of two, more when the machine holds more than that. */
const MIN_SLOTS = 6;

/** How many slots the machine has for this many items. */
const slotsFor = (items: number) => Math.max(MIN_SLOTS, Math.ceil(items / 2) * 2);

/** A slot's code on the machine's front: A1, A2, B1 ... two to a row. */
const codeOf = (i: number) => `${String.fromCharCode(65 + Math.floor(i / 2))}${(i % 2) + 1}`;

/** "orb" for one orb exactly, "orbs" for any other amount: the slot's name says "1.00 orb". */
const orbWord = (hundredths: number) => (hundredths === 100 ? 'orb' : 'orbs');

/** What the instance gives a pack to draw itself with (`InstanceUi.packs`). */
interface PackLook { readonly name: string; readonly art?: PackArtLook }

/** One slot of the machine as the screen draws it: a card or a pack, on sale or sold out, with the price it shows now. */
interface Item {
  readonly slot: Slot;
  readonly code: string;
  readonly name: string;
  /** The price the slot shows now, in hundredths. */
  readonly price: number;
  /** The admin's price, where a Boss move has changed it: it is shown struck through beside the new one. */
  readonly was: number | null;
  readonly face: CardFace | null;
  readonly pack: PackRules | null;
  readonly look: PackLook | null;
  readonly sold: boolean;
  readonly color: string;
  readonly ink: string;
}

/** What a button says of what the slot sells, after its price: "common Cast", "a pack of 5 postcards". */
const whatOf = (it: Item) => (it.pack ? `a pack of ${packSize(it.pack)} postcards` : `${it.face!.rarity} ${it.face!.kind}`);

/** What a sold out slot's info says in place of a price to buy: the slot's own words (`soldWhy`), as a sentence ("Sold out", "Pulled by the Boss until Nov 9"). */
const soldSaid = (move: SlotMove | null): string => { const why = soldWhy(move); return `${why.charAt(0).toUpperCase()}${why.slice(1)}`; };

/** The slot's accessible name: what it sells, its price, and (where the Boss changed it) how; a sold out slot says why instead. */
function nameOf(it: Item, selected: boolean): string {
  if (it.sold) {
    const why = soldWhy(it.slot.move);
    return `${it.name}, sold out${why === 'sold out' ? '' : `: ${why}`}`;
  }
  return `Buy ${it.name}, ${orbs(it.price)} ${orbWord(it.price)}${priceNote(it.slot.move, it.price)}, ${whatOf(it)}${selected ? ', selected' : ''}`;
}

interface Outcome {
  readonly tone: 'refusal' | 'done';
  readonly text: string;
}

/** A card bought on its own, on its way to the hand: its place in the order bought and its card. */
interface Fly {
  readonly id: number;
  readonly key: string;
}

/**
 * The cards on their way to the hand, each its own flight (a second buy while one flies sends both): the count of buys so far, and the ones that have
 * not landed. How long a delivery takes is the feel's (`deliveryMs`), not a number of this file's.
 */
interface Drop {
  readonly n: number;
  readonly flying: readonly Fly[];
}

/** A DOMRect as the plain rect the presets take. */
const rectOf = (r: DOMRect): Rect => ({ x: r.x, y: r.y, width: r.width, height: r.height });

/**
 * One card flying from the tray to the hand (design 2026-11-07, "The reveal's motion", 6): it drops into the tray on its side (`enter`, landing), rests half of
 * `screen`, then flies by `toHand` from its own box to the hand link's, both measured when the flight starts, so a page scrolled or resized since the buy is
 * flown over as it stands. `onLanded` is told when it has arrived. The machine only draws this under a feel; under Off the card is in the hand at once.
 */
function Flying({ face, feel, hand, onLanded }: { readonly face: CardFace; readonly feel: NonNullable<ActiveFeel>; readonly hand: () => HTMLElement | null; readonly onLanded: () => void }) {
  const outer = useRef<HTMLSpanElement>(null);
  const tilt = useRef<HTMLSpanElement>(null);
  const landed = useRef(onLanded);
  landed.current = onLanded;
  useEffect(() => {
    const el = outer.current;
    if (!el) return;
    let live = true;
    let done = false;
    /* Told once: by the flight's end, or by this card's own fallback if the end is never reported (so a second buy never holds this card back). */
    const land = () => { if (live && !done) { done = true; landed.current(); } };
    let flight: { readonly stop: () => void; readonly then: (f: () => void) => unknown } | undefined;
    const start = setTimeout(() => {
      const from = rectOf(el.getBoundingClientRect());
      const link = hand()?.getBoundingClientRect();
      /* A link that is not on the page: the flight goes to the window's top edge, above where the card stands. */
      const to = link ? rectOf(link) : { x: from.x + from.width / 2, y: -1, width: 0, height: 0 };
      const { transition, ...values } = toHand(feel, from, to, 0).animate as { transition: never } & Record<string, never>;
      flight = animate(el, values, transition);
      if (tilt.current) { const { times: _times, ...straight } = transition as Record<string, unknown>; animate(tilt.current, { rotate: 0 }, straight as never); }
      flight.then(land);
    }, feel.enter + feel.screen / 2);
    const fallback = setTimeout(land, deliveryMs(feel) + 400);
    return () => { live = false; clearTimeout(start); clearTimeout(fallback); flight?.stop(); };
    // One flight per card: it reads the feel and the link as they stand when it starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <motion.span ref={outer} className="kb-vending-drop" aria-hidden="true" initial={{ y: -150, opacity: 0 }} animate={{ y: 0, opacity: 1, transition: landing(feel, feel.enter) }}>
      <motion.span ref={tilt} className="kb-vending-drop-tilt" initial={{ rotate: -78 }}>
        <Postcard face={face} size="slot" />
      </motion.span>
    </motion.span>
  );
}

/** A pack that has been bought and is being turned over: the slot it came from and what the purchase's answer said it held, in pull order. */
interface Opening {
  readonly slot: Id;
  readonly name: string;
  readonly art: PackArtLook | undefined;
  readonly cards: readonly string[];
  readonly note: string | null;
  /** Whether the pack's last card is a hit (`packHit`). */
  readonly hit: boolean;
}

/** An earlier purchase as its outcome names it: what was bought is kept with the press, since its slot may be gone or not read yet. */
const purchaseOf = (e: Pick<Earlier, 'note'>): string => (typeof e.note === 'string' ? `${e.note} purchase` : 'purchase');

/** What the screen holds, with the account it was held for. */
interface Kept {
  readonly for: Id | null;
  readonly pickedId: Id | null;
  readonly busy: boolean;
  readonly outcome: Outcome | null;
  /* The wallet the drain starts from, until it has played. */
  readonly drainFrom: number | null;
  readonly drop: Drop | null;
  readonly opening: Opening | null;
}

/** Nothing held yet for `account`. */
const emptyFor = (account: Id | null): Kept => ({ for: account, pickedId: null, busy: false, outcome: null, drainFrom: null, drop: null, opening: null });

/** One of `list` by `random` (0 up to, never including, 1); with no list, `fallback`. */
export function pick(list: readonly string[] | undefined, fallback: string, random: () => number): string {
  if (list === undefined || list.length === 0) return fallback;
  return list[Math.min(list.length - 1, Math.floor(random() * list.length))]!;
}

/** The art of a slot's item: a card's face at the slot's size, or the pack's foil. */
function SlotArt({ it }: { readonly it: Item }) {
  if (it.face) return <Postcard face={it.face} size="slot" />;
  return <PackArt name={it.name} count={packSize(it.pack!)} {...(it.look?.art ? { art: it.look.art } : {})} />;
}

/** "In this pack": the pack's small backs, all the same, and what opening does. */
function InPack({ pack, count, line, back }: { readonly pack: PackRules; readonly count: number; readonly line: string; readonly back: InstanceUi['cardBack'] }) {
  return (
    <Pane as="section" solid cut="none" className="kb-vending-inpack" aria-label="In this pack">
      <p className="kb-vending-inpack-head" aria-hidden="true" data-kb-art />
      <div className="kb-vending-backs" aria-hidden="true" data-kb-key={pack.key}>
        {Array.from({ length: count }, (_, i) => <PostcardBack key={i} size="slot" {...(back ?? {})} />)}
      </div>
      <p className="kb-vending-inpack-line">{line}</p>
    </Pane>
  );
}

function Machine({ items, askable, status, picked, onPick, onAbout, onBuy, busy, drop, feel, hand, cards, onLanded, shopName, marquees, random, retry, slotRef, inPack }: {
  readonly items: readonly Item[];
  /** The slots a press of which got no answer: pickable though sold out. */
  readonly askable: ReadonlySet<string>;
  readonly status: 'loading' | 'ready' | 'failed';
  readonly picked: Item | null;
  readonly onPick: (id: Id) => void;
  readonly onAbout: (id: Id, button: HTMLElement) => void;
  readonly onBuy: () => void;
  readonly busy: boolean;
  readonly drop: Drop | null;
  readonly feel: ActiveFeel;
  readonly hand: () => HTMLElement | null;
  readonly cards: readonly CardFace[];
  readonly onLanded: (id: number) => void;
  readonly shopName: string;
  readonly marquees: readonly string[] | undefined;
  readonly random: () => number;
  readonly retry: () => void;
  readonly slotRef: (id: Id, el: HTMLButtonElement | null) => void;
  readonly inPack: React.ReactNode;
}) {
  /* The sign is decoration: one name, picked when the screen opens and kept while it is open. */
  const [sign] = useState(() => pick(marquees, shopName, random));
  const total = slotsFor(items.length);
  const pickedWords = picked ? `Selected: ${picked.code}, ${picked.name}, ${orbs(picked.price)}` : 'Nothing selected';
  return (
    <div className="kb-vending-machine" role="group" aria-label={shopName} data-kb-enter="pane">
      <div className="kb-vending-body" aria-hidden="true" data-kb-art />
      <div className="kb-vending-marquee" aria-hidden="true" data-kb-art data-kb-enter="figure"><span className="kb-vending-sign" style={{ '--kb-sign-chars': sign.length } as CSSProperties}>{sign}</span></div>

      {/* Over the machine's drawn body the Try again keeps an opaque face (`data-kb-over`), as the slots' controls do. */}
      <div className="kb-vending-front" {...(status === 'ready' ? {} : { 'data-kb-over': '' })}>
        <Reading what="the machine" busy={status === 'loading'} failed={status === 'failed' ? 'The machine can\'t be read right now.' : null} onRetry={retry} lines={12}>
          <div className="kb-vending-slots">
            {Array.from({ length: total }, (_, i) => {
                const it = items[i];
                const code = codeOf(i);
                if (!it) {
                  return (
                    <div key={code} className="kb-vending-cell" data-kb-enter="group">
                      <div className="kb-vending-slot kb-vending-slot--sealed" role="img" aria-label={`Empty slot ${code}, waiting for a future postcard`}>
                        <span className="kb-vending-sealed" aria-hidden="true" data-kb-art />
                      </div>
                      <div className="kb-vending-shelf" aria-hidden="true" data-kb-art data-kb-enter="row">
                        <span className="kb-vending-slot-code" data-kb-enter="tag"><span className="kb-vending-slot-words" data-kb-text={code} /></span>
                      </div>
                    </div>
                  );
                }
                const selected = picked?.slot.id === it.slot.id;
                const struck = it.was !== null && it.was !== it.price;
                const why = soldWhy(it.slot.move);
                return (
                  <div key={it.slot.id} className="kb-vending-cell" data-kb-enter="group" data-kb-sold={it.sold ? '' : undefined} data-kb-pack={it.pack ? '' : undefined} style={{ '--kb-card-color': it.color, '--kb-card-ink': it.ink, '--kb-slot-ink': it.ink } as CSSProperties}>
                    {/* The info control and Buy stand over the machine's drawn body (`data-kb-over`: an opaque face, not the air's; measured with elementsFromPoint at 1440 and 390). The slot holds the code and price plate, so the plate is what lights (the glass language design, section 8): the slot is a lit host, the plate under its keys and its press. */}
                    <button
                      ref={(el) => slotRef(it.slot.id, el)}
                      type="button"
                      className={`kb-vending-slot${it.sold ? '' : ' kb-glass-lit-host'}`}
                      aria-label={nameOf(it, selected)}
                      {...(it.sold && !askable.has(it.slot.id) ? { 'aria-disabled': true } : { 'aria-pressed': selected })}
                      data-kb-alignment={it.face?.alignment}
                      onClick={() => { if (!it.sold || askable.has(it.slot.id)) onPick(it.slot.id); }}
                    >
                      <span className="kb-vending-slot-art">
                        <SlotArt it={it} />
                        {it.sold && <span className="kb-vending-stripe" aria-hidden="true" data-kb-art data-kb-stripe={why === 'sold out' ? 'Sold out' : 'Pulled'} />}
                      </span>
                      {/* The shelf edge, where a real machine prices its rows. Its words are the stylesheet's (an attribute written out as content, on a child of the plate's own, since the lit state owns the plate's ::before), so the button's visible text is the card's name alone and the name it is given contains it. A sold out slot's chip says so and nothing else: the code and "sold out" together would not leave the info control its place on the shelf, and a wrapped shelf makes every row taller. The gap stands where the info control does, so the shelf wraps as it did when the control stood in it. */}
                      <span className="kb-vending-shelf" data-kb-enter="row">
                        <span className={`kb-vending-slot-code${it.sold ? '' : ' kb-glass-lit'}`} aria-hidden="true" data-kb-art data-kb-enter="tag">
                          {it.sold ? null : <span className="kb-vending-slot-hit" aria-hidden="true" />}
                          <span className="kb-vending-slot-words" data-kb-text={it.sold ? 'Sold out' : struck ? `${code} · ` : `${code} · ${orbs(it.price)}`} />
                          {struck && !it.sold && <><s className="kb-vending-slot-was" data-kb-text={orbs(it.was!)} /><span className="kb-vending-slot-now" data-kb-text={orbs(it.price)} /></>}
                        </span>
                        <span className="kb-vending-about-gap" aria-hidden="true" />
                      </span>
                    </button>
                    <GlassButton
                      size="s"
                      data-kb-over=""
                      data-kb-enter="control"
                      className="kb-vending-about"
                      aria-label={`About ${it.name}`}
                      onClick={(e) => onAbout(it.slot.id, e.currentTarget)}
                    >
                      <span aria-hidden="true" data-kb-art>i</span>
                    </GlassButton>
                  </div>
                );
              })}
          </div>
        </Reading>
      </div>

      <div className="kb-vending-panel">
        <div className="kb-vending-lcd" role="status" aria-label={pickedWords} data-kb-enter="figure">
          <span className="kb-visually-hidden">{pickedWords}</span>
          <span className="kb-vending-lcd-name" aria-hidden="true" data-kb-art>{picked ? `${picked.code} · ${picked.name}` : 'Pick a slot'}</span>
          <span className="kb-vending-lcd-price kb-num" aria-hidden="true" data-kb-art>{picked ? orbs(picked.price) : '0.00'}</span>
        </div>
        {inPack ?? <div className="kb-vending-aura-in" aria-hidden="true" data-kb-art><span className="kb-vending-aura-slot" /><span className="kb-vending-aura-label" /></div>}
        <GlassButton kind="primary" tone="salty" data-kb-over="" data-kb-enter="control" className="kb-vending-buy" busy={busy} disabled={!picked} onClick={onBuy}>
          <span className="kb-vending-buy-word kb-glass-display-face">Buy</span>{' '}
          {picked && <span className="kb-vending-buy-card">{picked.name} · {orbs(picked.price)}</span>}
        </GlassButton>
      </div>

      <div className="kb-vending-tray">
        <span className="kb-vending-tray-label" aria-hidden="true" data-kb-art />
        {feel && drop?.flying.map((fly) => {
          const face = cards.find((c) => c.key === fly.key);
          return face ? <Flying key={fly.id} face={face} feel={feel} hand={hand} onLanded={() => onLanded(fly.id)} /> : null;
        })}
        <span className="kb-vending-tray-to" aria-hidden="true" data-kb-art />
        {picked && <span className="kb-visually-hidden">Push {picked.name} to your hand</span>}
      </div>
    </div>
  );
}

export function Vending() {
  const { api, instance, settings, ui, chance } = useKayfa();
  useWarmOpening();
  const names = useRefusalNames();
  const player = usePlayer();
  const location = useLocation();
  /*
   * What the machine sells is its slots as the server shows them now (api.machine), in the grid's order, at the price each has, so a price an admin
   * has tuned is the one shown and a Boss's move is already in the slot's availability and price. A hidden slot is not in the machine.
   */
  const { slots, status, look } = useMachine();
  const cardFaces = useMemo(() => facesOf(instance.cards, ui.cards, withCardEconomy(instance.settings, settings.cardEconomy), ui.copy.cardKinds), [instance, ui.cards, ui.copy.cardKinds, settings.cardEconomy]);
  const items = useMemo(() => (slots ?? []).flatMap((slot): Omit<Item, 'code'>[] => {
    const sold = slot.availability === 'soldOut';
    const was = slot.move?.kind === 'repriceSlot' ? slot.move.was : null;
    if ('card' in slot.item) {
      const key = slot.item.card;
      const face = cardFaces.find((f) => f.key === key);
      return face ? [{ slot, name: face.name, price: slot.price, was, face, pack: null, look: null, sold, color: face.art.color, ink: face.art.ink }] : [];
    }
    const key = slot.item.pack;
    const pack = instance.packs.find((p) => p.key === key);
    if (!pack) return [];
    const look = ui.packs?.[key] ?? null;
    return [{ slot, name: look?.name ?? key, price: slot.price, was, face: null, pack, look, sold, color: look?.art.color ?? 'var(--kb-glass-ready)', ink: look?.art.ink ?? 'var(--kb-glass-ink-ready)' }];
  }).map((it, i): Item => ({ ...it, code: codeOf(i) })), [slots, cardFaces, instance.packs, ui.packs]);
  /*
   * What the screen holds (the pick, the answer in words, the drain, the card in flight, the pack being opened, the press
   * in progress) is kept with the account it was made for and read in render against the account
   * signed in now, as player.tsx keeps its rows: another account's pick and answer read as nothing
   * in the very commit the account changes, so a held answer for the last player is never worded
   * under the next one's wallet.
   */
  const account = player.session.account;
  const feel = useFeel(ui.glass.motion);
  /* The Your hand link, which every flight to the hand is measured against when it starts. */
  const handLinkEl = useRef<HTMLAnchorElement>(null);
  const [kept, setKept] = useState<Kept>(() => emptyFor(null));
  const empty = useMemo(() => emptyFor(account), [account]);
  const mine = kept.for === account ? kept : empty;
  const { pickedId, busy, outcome, drainFrom, drop, opening } = mine;
  /*
   * The account the screen is on now: an answer for another one is dropped, and a change is that account's own. The render-time
   * keying above already hides a stale answer; this keeps it from also replacing what the account signed in now has picked
   * (a test holds A's answer past B's pick), so it is the write's own guard and not only defense in depth.
   */
  const showing = useRef<Id | null>(null);
  showing.current = account;
  const change = (for_: Id | null, patch: (m: Kept) => Partial<Kept>) => {
    if (showing.current !== for_) return;
    setKept((k) => { const m = k.for === for_ ? k : emptyFor(for_); return { ...m, ...patch(m) }; });
  };
  /* Two presses in one tick both see `busy` false, so the guard is a ref too: the accounts with a purchase out. */
  const pressed = useRef(new Set<Id>());
  /* The slot whose info is open, and the info button that opened it: it is where focus returns. */
  const [about, setAbout] = useState<Id | null>(null);
  const aboutButton = useRef<HTMLElement | null>(null);
  /* Each slot's button, so focus can be given back to the slot a pack was bought from. */
  const slotButtons = useRef(new Map<Id, HTMLButtonElement>());
  const slotRef = (id: Id, el: HTMLButtonElement | null) => { if (el) slotButtons.current.set(id, el); else slotButtons.current.delete(id); };

  /* The names of the boards a move's demand is about, read once there is a demand to name one for. */
  const [boards, setBoards] = useState<readonly BoardName[]>([]);
  const wantsBoards = items.some((it) => it.slot.move?.demand != null);
  useEffect(() => {
    if (!wantsBoards) return;
    let live = true;
    void api.boardNames().then((b) => { if (live) setBoards(b); }, () => { /* The words then say "its board". */ });
    return () => { live = false; };
  }, [api, wantsBoards]);

  const wallet = player.wallet;
  const balance = wallet?.balance ?? 0;
  const cap = wallet?.cap ?? 0;
  const heldNow = player.cards.reduce((n, c) => n + c.held, 0);
  /* On their way, the cards have not reached the hand: the count moves when they land. */
  const held = heldNow - (drop?.flying.length ?? 0);
  /* The purchases with no answer, by the slot pressed: that slot stays pickable, whatever it has become, so it can be pressed again. */
  const once = useOnce();
  const unanswered = useWaitingOn([{ kind: 'buy', about: 'machine' }]);
  const askable = new Set(unanswered.map((k) => k.said));
  const waiting = unanswered.length > 0;
  /* Each slot as it was last drawn, for one that has left the machine while its press is unanswered. */
  const drawn = useRef(new Map<Id, Item>());
  for (const it of items) drawn.current.set(it.slot.id, it);
  const listed = items.find((it) => it.slot.id === pickedId);
  const picked = (listed ? (!listed.sold || askable.has(listed.slot.id) ? listed : null) : pickedId !== null && askable.has(pickedId) ? drawn.current.get(pickedId) : null) ?? null;
  const aboutItem = items.find((it) => it.slot.id === about) ?? null;
  const short = picked !== null && balance < picked.price;
  const shortWords = picked ? `${picked.name} costs ${orbs(picked.price)} and your wallet holds ${orbs(balance)}. Only solid Aura can be spent; the ghost estimate cannot.` : '';
  const after = picked && !short ? balance - picked.price : null;
  /* How many cards buying the picked slot puts in the hand. */
  const arrives = picked?.pack ? packSize(picked.pack) : 1;

  /* The drain, once played, is forgotten, so a later change of the wallet starts from where it stands. */
  useEffect(() => {
    if (drainFrom === null) return;
    const t = setTimeout(() => change(account, () => ({ drainFrom: null })), cascade(drainFrom, balance, cap).length * CASCADE_BEAT_MS + 600);
    return () => clearTimeout(t);
  }, [drainFrom, balance, cap, account]);

  /* A card that never reports landing (a browser without animation events) still reaches the hand. */
  useEffect(() => {
    if (drop === null) return;
    const t = setTimeout(() => change(account, () => ({ drop: null })), (feel ? deliveryMs(feel) : 0) + 400);
    return () => clearTimeout(t);
  }, [drop, account]);

  /* The machine and the wallet as they stand, for the check a press makes after what is older has been asked after. */
  const now = useRef({ items, balance });
  now.current = { items, balance };
  /** Why the slot cannot be bought now, in the screen's words; null where it can. */
  const cannotBuy = (it: Item): string | null => {
    const slot = now.current.items.find((i) => i.slot.id === it.slot.id);
    if (!slot) return `${it.name} is not in the machine anymore.`;
    if (slot.sold) return `${it.name} is ${soldWhy(slot.slot.move)}.`;
    return now.current.balance < it.price ? `${it.name} costs ${orbs(it.price)} and your wallet holds ${orbs(now.current.balance)}. Only solid Aura can be spent; the ghost estimate cannot.` : null;
  };

  /**
   * The pack's cards are in the hand: the outcome line, and the reveal that only shows them. A pack found to have landed has no balance to
   * say and no drain to play, since the wallet was read again after the press that got no answer.
   */
  function opened(it: Item, rules: PackRules, contents: readonly string[], text: string, drainedFrom: number | null) {
    /* The reveal returns focus to the slot it was bought from, so the slot has it as the reveal opens. */
    slotButtons.current.get(it.slot.id)?.focus();
    /* A card the pack gave that the machine does not sell on its own: said once the hit is turned, plainly. */
    const hitKey = contents[contents.length - 1];
    const alone = (key: string) => slots?.some((s) => 'card' in s.item && s.item.card === key && s.availability === 'onSale') ?? false;
    const hit = hitKey === undefined || !packHit(rules) ? undefined : cardFaces.find((f) => f.key === hitKey);
    const note = hit && !alone(hit.key) ? `${hit.name} isn't sold on its own; this is one of the ways to get it.` : null;
    change(account, () => ({
      busy: false, outcome: { tone: 'done', text }, opening: { slot: it.slot.id, name: it.name, art: it.look?.art, cards: contents, note, hit: packHit(rules) },
      ...(drainedFrom === null || motionReduced() ? {} : { drainFrom: drainedFrom }),
    }));
  }

  async function buy() {
    if (!picked || !account || busy || pressed.current.has(account)) return;
    const it = picked;
    pressed.current.add(account);
    change(account, () => ({ busy: true, outcome: null }));
    /*
     * A slot that cannot be bought is refused here, in `send` and not by `blocked`, so it is judged after the older presses are asked
     * after and the answer still says what came of them.
     */
    let refusedHere = false;
    let before = now.current.balance;
    const send = (): Promise<Answer<Bought | Opened>> => {
      const why = cannotBuy(it);
      if (why !== null) { refusedHere = true; return Promise.resolve({ ok: false, error: why }); }
      before = now.current.balance;
      return it.pack ? player.buyPack(it.slot) : player.buyCard(it.slot);
    };
    const press = await once<Bought | Opened>({ kind: 'buy', about: 'machine', said: it.slot.id, note: it.name, changed: 'send', send });
    pressed.current.delete(account);
    /* The answer is the account's that pressed: for anyone signed in now it is not shown. */
    if (press.how === 'gone') { change(account, () => ({ busy: false })); return; }
    /* Read again whatever came: a price that moved, or a slot that sold out, is shown as it is now. */
    void look();
    if (press.how === 'landed') {
      const value = press.value;
      if (it.pack && 'contents' in value) opened(it, it.pack, value.contents, `${it.name} opened: its ${value.contents.length} cards are in your hand.`, null);
      else change(account, () => ({ busy: false, outcome: { tone: 'done', text: `${it.name} is in your hand.` } }));
      return;
    }
    /* What came of the older presses, said ahead of this one's own outcome; this slot's own is left out where it has been bought now or got no answer again. */
    const earlier = press.how === 'answered' || press.how === 'stopped' ? press.earlier : [];
    const sent = press.how === 'answered' && !refusedHere && (press.answer.ok || press.answer.uncertain === true);
    const older = earlier.filter((e) => !sent || e.said !== it.slot.id).map((e) => (e.landed ? wentThrough(purchaseOf(e)) : didNotGo(purchaseOf(e))));
    const say = (own: string | null) => change(account, () => ({
      busy: false,
      outcome: own === null && older.length === 0 ? null : { tone: 'refusal', text: [...older, ...(own === null ? [] : [own])].join(' ') },
    }));
    if (press.how === 'stopped') { say(SAFE_AGAIN); return; }
    /* `changed: 'send'` and no `blocked`: neither of these happens. */
    if (press.how !== 'answered') { say(null); return; }
    const bought = press.answer;
    if (!bought.ok) {
      /* A press that is kept has its line from `waiting` below, so it survives the screen being left. */
      const own = bought.uncertain && press.kept ? (older.length > 0 ? SAFE_AGAIN : null) : older.length > 0 ? sentence(bought.error, names) : bought.error;
      say(own);
      return;
    }
    if (it.pack && 'contents' in bought.value) {
      const { contents, balance: left } = bought.value;
      opened(it, it.pack, contents, [...older, `${it.name} opened: its ${contents.length} cards are in your hand. ${orbs(left)} is left, solid.`].join(' '), before);
      return;
    }
    const left = 'balance' in bought.value ? bought.value.balance : now.current.balance;
    const text = [...older, `${it.name} is in your hand. ${orbs(left)} is left, solid.`].join(' ');
    change(account, (m) => ({
      busy: false,
      outcome: { tone: 'done', text },
      ...(motionReduced() ? {} : { drainFrom: before, drop: { n: (m.drop?.n ?? 0) + 1, flying: [...(m.drop?.flying ?? []), { id: (m.drop?.n ?? 0) + 1, key: it.face!.key }] } }),
    }));
  }

  /* What the page found by asking on its own. No pack is opened: the reveal opens on a player's press. */
  useHeard('buy', (came) => {
    change(account, () => ({ outcome: came.landed ? { tone: 'done', text: wentThrough(purchaseOf(came)) } : { tone: 'refusal', text: didNotGo(purchaseOf(came)) } }));
    if (came.landed) void player.refresh();
    void look();
    return true;
  });

  /* A press with no answer is said as long as it is kept, so the line is there again after the screen is left and opened. */
  const older = outcome !== null && unanswered.some((k) => standing(outcome.text, true, purchaseOf(k)) === null);
  const line: Outcome | null = (older ? null : outcome) ?? (waiting && !busy ? { tone: 'refusal', text: SAFE_AGAIN } : null);

  if (!player.sessionKnown || (player.session.signedIn && !player.loaded)) {
    return (
      <div className="kb-vending">
        <CalmRegion className="kb-vending-wait">
          <Reading what="the Vending Machine" busy failed={null} lines={12} />
        </CalmRegion>
      </div>
    );
  }
  if (!player.session.signedIn) {
    return (
      <div className="kb-vending">
        <CalmRegion as="p" className="kb-vending-signin">
          The Vending Machine is for players. <GlassLink to={signInHref(location.path, searchOf(location.query))}>Sign in</GlassLink> to spend your Aura here.
        </CalmRegion>
      </div>
    );
  }

  const handLink = backHref(boardPlace());
  const walletName = after !== null && picked
    ? `Wallet: ${orbs(balance)} of ${orbs(cap)}; buying ${picked.name} leaves ${orbs(after)}`
    : `Wallet: ${orbs(balance)} of ${orbs(cap)}`;

  /* The pack picked: its odds beside the machine, and what is in it by the price. */
  const pack = picked?.pack ?? null;
  const packOf = (it: Item | null) => (it?.pack ? { odds: isFixed(it.pack) ? [] : oddsGroups(it.pack, instance.cards, instance.settings), line: packLine(it.pack, instance.cards, instance.settings) } : null);
  const picks = packOf(picked);
  /* The cards a pack can give that the machine is not selling now: "Main Event isn't sold on its own." */
  const unsold = (p: PackRules) => isFixed(p) ? null : unsoldOnTheirOwn(packCards(p, instance.cards, instance.settings).filter((k) => !slots?.some((s) => 'card' in s.item && s.item.card === k)).map((k) => cardFaces.find((f) => f.key === k)?.name ?? k));
  /* Every Boss move in force, in plain words, in the machine's order. */
  const moves = items.flatMap((it) => {
    const move = it.slot.move;
    if (!move) return [];
    const board = move.demand && typeof move.demand.params['board'] === 'string' ? boards.find((b) => b.id === move.demand!.params['board'])?.name ?? null : null;
    const key = it.face?.key;
    const carrier = key ? items.find((o) => o.pack && !isFixed(o.pack) && !o.sold && packCards(o.pack, instance.cards, instance.settings).includes(key)) : undefined;
    return [{ id: it.slot.id, ...moveWords(move, { name: it.name, price: it.price, board, inPacks: move.kind === 'pullSlot' && carrier !== undefined, packsWord: `${carrier?.name ?? 'packs'}s` }) }];
  });
  const emptied = status === 'ready' ? slotsFor(items.length) - items.length : 0;

  return (
    <div className="kb-vending-frame">
    <div className="kb-vending">
      <aside className="kb-vending-side">
        <CalmRegion className="kb-vending-head">
          <p className="kb-vending-eyebrow">Spend Aura</p>
          <PageTitle page="Vending Machine" />
          <h1 className="kb-vending-title kb-glass-display" data-kb-enter="title">Vending Machine</h1>
        </CalmRegion>
        <Pane as="section" className="kb-vending-wallet" aria-label="Your wallet">
          <CalmRegion className="kb-vending-wallet-in">
            <p className="kb-vending-label">Wallet · solid only</p>
            <div className="kb-vending-orbs">
              <Orbs settled={balance} pending={after !== null && picked ? -picked.price : 0} cap={cap} cascadeFrom={drainFrom} figures={false} label={walletName} />
            </div>
            <p className="kb-vending-sum kb-num">
              {orbs(balance)}{after !== null ? <> → <b>{orbs(after)}</b></> : null}
            </p>
            <p className="kb-vending-fine">
              {!picked ? 'Pick a slot to see what it costs.' : picked.face && picked.face.extra > 0
                ? `Playing it on a long post costs up to ${orbs(picked.face.extra)} more, never more than ${orbs(picked.price + picked.face.extra)} in all.`
                : picked.pack ? 'Opening it costs nothing more.' : 'Playing it costs nothing more.'}
            </p>
            {short && !line && <p className="kb-vending-fine">{shortWords}</p>}
            {/*
              * Each on the page from the start and empty until it speaks, so a screen reader hears the outcome (WCAG 4.1.3; #89 P2-1): a
              * purchase made politely, a refusal at once.
              */}
            <p className="kb-vending-fine kb-vending-outcome" role="status" aria-live="polite" data-kb-enter="none" data-kb-tone="done">{line?.tone === 'refusal' ? '' : line?.text ?? ''}</p>
            {/* refusal-line: shows sentence() itself */}
            <p className="kb-vending-fine kb-vending-outcome" role="alert" data-kb-enter="none" data-kb-tone="refusal">{line?.tone === 'refusal' ? sentence(line.text, names) : ''}</p>
            <p className="kb-vending-fine">No other player sees what you buy until you play it.</p>
          </CalmRegion>
        </Pane>
        {/* Every card there is, in print or not, whether or not the machine sells it now (the Cards page). */}
        <CalmRegion as="p" className="kb-vending-cards"><GlassLink to="/guide/cards">Every card</GlassLink></CalmRegion>
        {/* A spend stays filled: Salty's fill says the press costs (the glass screens plan, "What the owner decided for this step"). */}
        <GlassButton ref={handLinkEl} to={handLink} kind="primary" tone="salty" data-kb-enter="control" className="kb-vending-hand">
          <span className="kb-vending-hand-word kb-glass-display-face">Your hand</span>{' '}
          <span className="kb-vending-hand-count kb-num">{picked && !short ? `${held} → ${held + arrives}` : held}</span>
        </GlassButton>
      </aside>

      <Machine
        items={items} askable={askable} status={status} picked={picked} busy={busy} drop={drop} shopName={ui.copy.shopName} marquees={ui.copy.marquees} random={chance.random}
        onPick={(id) => change(account, () => ({ pickedId: id, outcome: null }))}
        onAbout={(id, button) => { aboutButton.current = button; setAbout(id); }}
        onBuy={() => void buy()}
        feel={feel} hand={() => handLinkEl.current} cards={cardFaces}
        onLanded={(id) => { change(account, (m) => ({ drop: m.drop && m.drop.flying.length > 1 ? { ...m.drop, flying: m.drop.flying.filter((f) => f.id !== id) } : null })); if (feel && handLinkEl.current) animate(handLinkEl.current, pulse(feel).animate as never); }}
        retry={() => void look()} slotRef={slotRef}
        inPack={pack && picks ? <InPack pack={pack} count={packSize(pack)} line={picks.line} back={ui.cardBack} /> : null}
      />

      {/* The column's words stand in one calm, as an aside's do (the smoke is taken away under them). */}
      <CalmRegion className="kb-vending-right">
        {pack && picked && picks && (
          <aside className="kb-vending-about-pack" aria-label={`About the ${picked.name}`}>
            {isFixed(pack) ? <PackContents name={picked.name} cards={fixedNames(pack, instance.cards)} /> : (
              <>
                <PackOdds name={picked.name} groups={picks.odds} />
                <p className="kb-vending-note">{unsold(pack) ? `${unsold(pack)} ` : ''}Within a rarity, every card is equally likely.</p>
              </>
            )}
          </aside>
        )}
        {moves.length > 0 && (
          <section className="kb-vending-moves" aria-labelledby="kb-vending-moves-head">
            <h2 id="kb-vending-moves-head" className="kb-vending-moves-head">The Boss&apos;s moves</h2>
            {moves.map((m) => <p key={m.id} className="kb-vending-move"><b>{m.lead}</b> {m.rest}</p>)}
          </section>
        )}
        {emptied > 0 && (
          <div className="kb-vending-empty-line">
            <p className="kb-vending-empty-line-row">{emptied} {emptied === 1 ? 'slot' : 'slots'} empty</p>
            <p className="kb-vending-empty-line-says">More postcards arrive in later seasons.</p>
          </div>
        )}
      </CalmRegion>

      <Layers>
      {aboutItem && (
        <Overlay
          title={aboutItem.name} surface="vending" className={aboutItem.face ? 'kb-vending-about-dialog kb-vending-about-dialog--card' : 'kb-vending-about-dialog'}
          kicker={aboutItem.face ? `Slot ${aboutItem.code} · ${aboutItem.face.kind}` : undefined}
          focusFirst="close" onClose={() => setAbout(null)} returnFocusTo={() => aboutButton.current}
        >
          {aboutItem.face ? (
            /* The card's info: its face at the sheet's size beside its rules (the face above them on the phone), the price in words. */
            <CardInfo
              face={aboutItem.face}
              price={<>
                {aboutItem.sold ? soldSaid(aboutItem.slot.move) : <>{orbs(aboutItem.price)} to buy</>}
                {!aboutItem.sold && aboutItem.face.extra > 0 && <span className="kb-vending-about-extra"> · more to play on a long post</span>}
              </>}
            />
          ) : aboutItem.pack ? (
            <div className="kb-vending-about-body">
              <p className="kb-vending-about-price kb-num">{orbs(aboutItem.price)}</p>
              <p className="kb-vending-about-says">{packLine(aboutItem.pack, instance.cards, instance.settings)}</p>
              {isFixed(aboutItem.pack) ? <PackContents name={aboutItem.name} cards={fixedNames(aboutItem.pack, instance.cards)} /> : (
                <>
                  <PackOdds name={aboutItem.name} groups={oddsGroups(aboutItem.pack, instance.cards, instance.settings)} />
                  <p className="kb-vending-about-says">{unsold(aboutItem.pack) ? `${unsold(aboutItem.pack)} ` : ''}Within a rarity, every card is equally likely.</p>
                </>
              )}
            </div>
          ) : null}
        </Overlay>
      )}
      {opening && (
        <PackOpening
          handLink={() => handLinkEl.current}
          hit={opening.hit} name={opening.name} {...(opening.art ? { art: opening.art } : {})} note={opening.note}
          cards={opening.cards.map((k) => cardFaces.find((f) => f.key === k) ?? unknownFace(k, ui.cardBack))}
          onClose={() => change(account, () => ({ opening: null }))}
          returnFocusTo={() => slotButtons.current.get(opening.slot) ?? null}
        />
      )}
      </Layers>
    </div>
    </div>
  );
}
