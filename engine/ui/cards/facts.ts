/**
 * The rows every card's info screen shares (rarity, flavor, type, where it lands, how long it lasts, how many one reach takes, whether it can be
 * set face down, the extra Aura to play) and the sentence a screen reader is given for them. The rows come from the rules, so they cannot drift from
 * what the game does; a card's `CardUi` supplies words only where the rules cannot (`landsOn`, `lasts`, `max`, `extra`), and always wins. This names no card.
 */
import { faceUpOnly, instant, playOf, reachesOf, type CardRules, type Reach } from '../../rules/cards.ts';
import type { Settings, Span } from '../../rules/types.ts';
import { alignmentTag, gemOf, playWord, rarityName, type CardKinds } from './faces.ts';
import type { CardUi } from './types.ts';

export type FactKey = 'rarity' | 'alignment' | 'type' | 'landsOn' | 'lasts' | 'max' | 'faceDown' | 'extra';
export interface Fact {
  readonly key: FactKey;
  /** Sentence case; the screen draws it in capitals. */
  readonly label: string;
  readonly value: string;
  /** The rarity row only: the gem's glyph (`gemOf`). */
  readonly gem?: string;
  /** The face-down row only, where its value is 'Can set' or 'Set only'. */
  readonly explain?: string;
}
export interface CardFacts { readonly rows: readonly Fact[]; readonly effect: string }

export const FACT_LABELS: Readonly<Record<FactKey, string>> = {
  rarity: 'Rarity', alignment: 'Flavor', type: 'Type', landsOn: 'Lands on', lasts: 'Lasts', max: 'Max', faceDown: 'Face down', extra: 'Extra Aura to play',
};

/** A span as a lowercase phrase: "a day", "a week", "an hour", "7 days". Not characters/format.ts's spanWords, which says "1 day". */
function spanWords(span: Span): string {
  if (span.count === 1) return `${span.unit === 'hour' ? 'an' : 'a'} ${span.unit}`;
  return `${span.count} ${span.unit}s`;
}
/** The card's own span, capitalized, with a week said as a week whether it is 7 days or 1 week: "A week", "3 days". */
function spanCapitalized(span: Span): string {
  const week = (span.unit === 'day' && span.count === 7) || (span.unit === 'week' && span.count === 1);
  const said = week ? 'a week' : spanWords(span);
  return said.charAt(0).toUpperCase() + said.slice(1);
}

const NOUN: Readonly<Record<Reach, string>> = { post: 'post', character: 'character', thread: 'thread', board: 'board' };
const ONE_REACH: Readonly<Record<Reach, string>> = { post: 'Any post', character: 'A character, from any of its posts', thread: 'A thread, from its title', board: 'A board' };
const USE_REACH: Readonly<Partial<Record<Reach, string>>> = { post: 'Your own post', character: 'Your own character', thread: 'A thread your character started' };

function landsOnOf(rules: CardRules): string {
  const play = playOf(rules);
  const reaches = reachesOf(rules);
  if (play === 'set') return 'Your own post';
  const first = reaches[0];
  if (first === undefined) throw new Error(`card "${rules.key}" has no reaches, so its landing cannot be worded: give its ui a landsOn`);
  if (play === 'use') {
    const said = USE_REACH[first];
    if (said === undefined) throw new Error(`card "${rules.key}" is a use card that reaches a ${first}, which has no words: give its ui a landsOn`);
    return said;
  }
  if (reaches.length === 1) return ONE_REACH[first];
  const said = reaches.map((r) => `a ${NOUN[r]}`).join(' or ');
  return said.charAt(0).toUpperCase() + said.slice(1);
}

function lastsOf(rules: CardRules, ui: CardUi, settings: Settings): string {
  if (ui.lasts) return ui.lasts(settings);
  if (playOf(rules) === 'set') return `Until it springs, or ${spanWords(settings.setLasts)} (then back to your hand)`;
  if (instant(rules)) return 'Instant';
  if (rules.lasts) return spanCapitalized(rules.lasts);
  throw new Error(`card "${rules.key}" has no way to say how long it lasts: no rules.lasts, and its ui gives no lasts`);
}

function maxOf(rules: CardRules): string {
  if (instant(rules)) return '\u2014';
  const reaches = reachesOf(rules);
  if (playOf(rules) !== 'set' && reaches.length === 0) throw new Error(`card "${rules.key}" has no reaches, so its max cannot be worded: give its ui a max`);
  const nouns = playOf(rules) === 'set' ? 'post' : reaches.map((r) => NOUN[r]).join(' or ');
  return `${rules.stack ?? 1} per ${nouns}`;
}

function faceDownOf(rules: CardRules, ui: CardUi, settings: Settings): Pick<Fact, 'value' | 'explain'> {
  if (playOf(rules) === 'set') return { value: 'Set only', explain: 'Everyone sees a card back on your post. It springs once, the first time what EFFECT names happens.' };
  if (playOf(rules) === 'use' || faceUpOnly(rules)) return { value: 'No' };
  const reaches = reachesOf(rules);
  const where = reaches.includes('post') ? 'the quoting post' : reaches.includes('character') ? 'the quoting post\'s character' : 'the quoting post\'s thread';
  const note = ui.setNote === undefined ? '' : ` ${ui.setNote}`;
  return {
    value: 'Can set',
    explain: `Set it face down on your own post instead. It springs on the next quote of that post and lands on ${where} at no extra cost, using up the card.${note} If nobody quotes it within ${spanWords(settings.setLasts)}, it comes back to your hand.`,
  };
}

export function cardFacts(rules: CardRules, ui: CardUi, settings: Settings, kinds?: CardKinds): CardFacts {
  if (!ui.effect) throw new Error(`card "${rules.key}" has no effect words (CardUi.effect)`);
  const faceDown = faceDownOf(rules, ui, settings);
  const row = (key: FactKey, value: string, more: Partial<Fact> = {}): Fact => ({ key, label: FACT_LABELS[key], value, ...more });
  return {
    rows: [
      row('rarity', rarityName(rules.rarity), { gem: gemOf(rules.rarity) }),
      row('alignment', alignmentTag(rules.alignment)),
      row('type', playWord(playOf(rules), kinds)),
      row('landsOn', ui.landsOn ?? landsOnOf(rules)),
      row('lasts', lastsOf(rules, ui, settings)),
      row('max', ui.max ?? maxOf(rules)),
      row('faceDown', faceDown.value, faceDown.explain === undefined ? {} : { explain: faceDown.explain }),
      row('extra', ui.extra ? ui.extra(settings) : 'None'),
    ],
    effect: ui.effect(settings),
  };
}

/** What a screen reader is told: each row as "Label: value.", its explanation after it, then the effect. */
export function factsWords(facts: CardFacts): string {
  const parts = facts.rows.map((r) => `${r.label}: ${/[.!?]$/.test(r.value) ? r.value : `${r.value}.`}${r.explain === undefined ? '' : ` ${r.explain}`}`);
  return [...parts, `Effect: ${facts.effect}`].join(' ');
}
