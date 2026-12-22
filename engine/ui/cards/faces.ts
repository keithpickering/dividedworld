/**
 * What every screen that shows a card (the Vending Machine, the hand, the hand's sheet) needs to
 * know about it, joined once: the rules' name, alignment and prices, and the instance's face and
 * words (`CardUi`). A card the instance gives no `CardUi` still has a face here, in the glass's
 * plain tokens, so a rule without art is bought, held and played all the same.
 *
 * A card's face has no buy price: that is its slot's at the machine, which changes with an admin's hand, so a screen that shows one
 * reads the card's on-sale slot from `KayfaApi.machine` (`saleOf`) and shows none where there is none. What playing the card on a very
 * long post costs on top of a price is the rules' own, read from the settings the screen was given, the
 * server's economy laid over the compiled one (`withCardEconomy`): it says whether the price reads "1.00" or "1.00+" and how
 * much more a long post can cost. A card whose rules refuse the probe is shown at its price alone.
 */
import type { Slot } from '../data/api.ts';
import { playOf, withheld, type CardRules, type Play, type Rarity } from '../../rules/cards.ts';
import type { Alignment, Settings } from '../../rules/types.ts';
import type { ArtCopy, CardArt, CardUi } from './types.ts';
import { cardFacts, factsWords, type CardFacts } from './facts.ts';

/** A post long enough that any length-based price has reached its most. */
const VERY_LONG = 1_000_000;

/** The art a face carries: a card with no `CardUi` has only the color and ink of the glass's tokens. */
export type FaceArt = Pick<CardArt, 'color' | 'ink'> & Partial<Pick<CardArt, 'canvas' | 'canvasSet' | 'mark' | 'credit' | 'tagline'>>;

export interface CardFace {
  readonly key: string;
  readonly name: string;
  readonly alignment: Alignment;
  /** The alignment as a tag reads it: "Sweet", "Salty". */
  readonly tag: string;
  /** What playing it on a very long post costs on top of its price at the machine, in hundredths; 0 for a card whose play costs nothing more. */
  readonly extra: number;
  /** How many of it one post takes (1 unless the rules say more). */
  readonly stack: number;
  readonly art: FaceArt;
  readonly tagline: string;
  /** The face line, for a large face: `summary` under the settings; the face's `says` where the instance gave none. */
  readonly summary: string;
  /** The card's info screen: undefined on a face with no card of its own (`unknownFace`, a withdrawn card). */
  readonly facts?: CardFacts;
  /** What a screen reader is told about the card: `factsWords(facts)`, or a plain face's words. */
  readonly says: string;
  /** How rare it is: drawn as the corner gem, whose shape says it (never its color alone). */
  readonly rarity: Rarity;
  /** How it is played, as the rules name it (`set`); the face says `kind`. */
  readonly play: Play;
  /** How it is played as every screen says it, in the instance's words ("Reversal"): `playWord` of the play. */
  readonly kind: string;
  /** A card the instance no longer has: its face is plain, claiming no alignment, rarity or way to play (its `alignment`, `tag`, `rarity` and `play` are placeholders, never drawn or said). */
  readonly unknown?: true;
}

/**
 * The corner gem's shape for each rarity, so a rarity is told by its shape and its name, never by color alone. The
 * legendary star has eight points, because a four-pointed one read as the uncommon diamond at a gem's size; it is the
 * one glyph here that is also an emoji, so it carries the text selector (U+FE0E) and no phone draws it in color.
 */
const GEMS: Readonly<Record<Rarity, string>> = { common: '●', uncommon: '◆', rare: '★', legendary: '✴\uFE0E' };
export const gemOf = (rarity: Rarity): string => GEMS[rarity] ?? GEMS.common;
/** A rarity's name, as a gem's title says it: "Uncommon". */
export const rarityName = (rarity: Rarity): string => rarity.charAt(0).toUpperCase() + rarity.slice(1);
/** The instance's words for how a card is played (`UiCopy.cardKinds`): what its kind tag says for each play. */
export type CardKinds = Readonly<Record<'cast' | 'set' | 'use', string>>;
/** A play's word on a card's face: the instance's kind word where it gave one ("Move", "Reversal", "Gimmick"), else the play capitalized ("Cast", "Set", "Use", "Keep"). */
export const playWord = (play: Play, kinds?: CardKinds): string => {
  const said = (kinds as Partial<Record<string, string>> | undefined)?.[play];
  return said ?? play.charAt(0).toUpperCase() + play.slice(1);
};

/** Hundredths of an orb as the screens say them: 100 is "1.00". */
export const orbs = (hundredths: number): string => (hundredths / 100).toFixed(2);

/** The instance's look for a card's back (`InstanceUi.cardBack`): what a card the machine no longer has is drawn on. */
export interface BackLook { readonly mark?: string; readonly canvas?: string; readonly canvasSet?: readonly ArtCopy[] }

/** `art` of a face with no card of its own: the instance's back (its picture, else its mark), and the glass's neon for the rest. Never a real card's art. */
const backArt = (back: BackLook | undefined): FaceArt => ({
  color: 'var(--kb-glass-neon)', ink: 'var(--kb-glass-ink-neon)',
  ...(back?.canvas ? { canvas: back.canvas, ...(back.canvasSet ? { canvasSet: back.canvasSet } : {}) } : {}), ...(back?.mark ? { mark: back.mark } : {}),
});

/** A face that is the instance's card back with `words` and nothing else: no rarity, alignment or play word is drawn or said (`unknown`). */
const plainFace = (key: string, words: string, back: BackLook | undefined): CardFace => ({
  key, name: words, alignment: 'sweet', tag: '', extra: 0, stack: 1, tagline: '', summary: '', says: words,
  art: backArt(back), rarity: 'common', play: 'set', kind: '', unknown: true,
});

/** A card a pack gave that this instance does not have, drawn on the instance's card back. It borrows no art from any card. */
export const unknownFace = (key: string, back: BackLook | undefined): CardFace => plainFace(key, 'A card this machine no longer has', back);

/** A card of an opening that was withdrawn and refunded (`refund` in hundredths): the back with the glass's plain slip, "Withdrawn: refunded 1.00 orb.". */
export const refundedFace = (key: string, back: BackLook | undefined, refund: number): CardFace =>
  plainFace(key, `Withdrawn: refunded ${orbs(refund)} ${refund === 100 ? 'orb' : 'orbs'}.`, back);

/** The alignment as a tag reads it. */
export const alignmentTag = (alignment: Alignment): string => alignment.charAt(0).toUpperCase() + alignment.slice(1);

/** A price as a screen says it: "1.00", or "1.00+" where playing the card on a long post costs more (`CardFace.extra`). */
export const priceOf = (price: number, extra: number): string => `${orbs(price)}${extra > 0 ? '+' : ''}`;

/**
 * The slot that sells a card now: its on-sale slot. A card with no slot, a hidden one (which the machine does not list), a sold out one,
 * or no look at the machine yet has none, and a screen shows no price for it.
 */
export const saleOf = (slots: readonly Slot[] | null | undefined, card: string): Slot | null =>
  slots?.find((s) => 'card' in s.item && s.item.card === card && s.availability === 'onSale') ?? null;

/**
 * What a card's price cell says: the on-sale slot's price (with the card's "+" where playing it can cost more), "Sold out" for a
 * slot that is sold out, "Not on sale" for a card with no slot the machine lists (a hidden one, or none), "Price unavailable" where the
 * machine could not be read, and nothing while the first read has not answered.
 */
export function priceWords(look: { readonly slots: readonly Slot[] | null; readonly status: 'loading' | 'ready' | 'failed' }, card: string, extra: number): string {
  if (look.status === 'failed') return 'Price unavailable';
  if (look.slots === null) return '';
  const sale = saleOf(look.slots, card);
  if (sale) return priceOf(sale.price, extra);
  return look.slots.some((s) => 'card' in s.item && s.item.card === card && s.availability === 'soldOut') ? 'Sold out' : 'Not on sale';
}

/** The face a card with no `CardUi` has: the tokens' own, no picture. */
const PLAIN: FaceArt = { color: 'var(--kb-glass-neon)', ink: 'var(--kb-glass-ink-neon)' };

export function extraOf(rules: CardRules, settings: Settings): number {
  try {
    return Math.max(0, rules.playPrice(settings, { reach: 'post', act: '', kind: 'post', length: VERY_LONG, text: '', links: [] }, {}, []));
  } catch {
    return 0;
  }
}

/** The most characters (code points) a face line may run: what the large card's plate holds at its smaller type. */
export const FACE_LINE_MOST = 120;
/** The most a face line may run and still be set at the sheet's full size; a longer one is set smaller (`data-kb-line`). */
export const FACE_LINE_ROOMY = 85;
/** The face line under `settings`: `summary` called where it is a function. */
export function faceLineOf(ui: Pick<CardUi, 'summary'>, settings: Settings): string {
  return typeof ui.summary === 'function' ? ui.summary(settings) : ui.summary;
}

/** One card's face, from its rules and what the instance gave it. */
export function faceOf(rules: CardRules, ui: CardUi | undefined, settings: Settings, kinds?: CardKinds): CardFace {
  /* A card with a `CardUi` always has facts (its `effect` is required); one with none, a pack, has no table and says nothing. */
  const facts = ui ? cardFacts(rules, ui, settings, kinds) : undefined;
  const says = facts ? factsWords(facts) : '';
  return {
    key: rules.key,
    name: rules.name,
    alignment: rules.alignment,
    tag: alignmentTag(rules.alignment),
    extra: extraOf(rules, settings),
    stack: rules.stack ?? 1,
    art: ui?.art ?? PLAIN,
    tagline: ui?.art.tagline ?? '',
    summary: ui ? faceLineOf(ui, settings) : says,
    ...(facts ? { facts } : {}),
    says,
    rarity: rules.rarity,
    play: playOf(rules),
    kind: playWord(playOf(rules), kinds),
  };
}

/**
 * The settings a card's rules are read with on a screen: the compiled ones, with the economy numbers the server prices with now laid over
 * them (`ScreenSettings.cardEconomy`, 0039_card_economy.sql), so a number an admin has tuned shows as the server will use it. A
 * key the server did not give, or gave as anything but a number, is the compiled economy's.
 */
export function withCardEconomy(settings: Settings, cardEconomy: Readonly<Record<string, unknown>> | undefined): Settings {
  const tuned = Object.entries(cardEconomy ?? {}).filter((e): e is [string, number] => typeof e[1] === 'number' && Number.isFinite(e[1]));
  return tuned.length === 0 ? settings : { ...settings, economy: { ...settings.economy, ...Object.fromEntries(tuned) } };
}

/** Every card the instance sells, in the order its rules list them. */
export function facesOf(cards: readonly CardRules[], uis: readonly CardUi[], settings: Settings, kinds?: CardKinds): readonly CardFace[] {
  return cards.filter((rules) => !withheld(rules, settings)).map((rules) => faceOf(rules, uis.find((u) => u.key === rules.key), settings, kinds));
}
