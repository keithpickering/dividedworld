import { ALIGNMENTS, type Alignment } from '../../rules/types.ts';
import { RARITIES, type Play, type Rarity } from '../../rules/cards.ts';
import type { CardFace } from './faces.ts';

/** What the finder narrows by. Every list is in canonical order with no repeats. */
export interface Finder {
  readonly q: string;
  readonly flavors: readonly Alignment[];
  readonly plays: readonly Play[];
  readonly rarities: readonly Rarity[];
  readonly onSale: boolean;
  readonly hideOutOfPrint: boolean;
}
export const NO_FINDER: Finder = { q: '', flavors: [], plays: [], rarities: [], onSale: false, hideOutOfPrint: false };

/** A card as the finder sees it. */
export interface Findable { readonly face: CardFace; readonly onSale: boolean; readonly inPrint: boolean }

/** The finder's order for the ways of playing, which is the design's (section 3.4), not `PLAYS`' (cast, use, set, keep). */
export const PLAYS_ORDER: readonly Play[] = ['cast', 'set', 'use', 'keep'];

/** The values of a comma-separated list that `known` has, once each, in `known`'s order. */
function knownValues<T extends string>(value: string | null, known: readonly T[]): T[] {
  const named = new Set((value ?? '').split(','));
  return known.filter((k) => named.has(k));
}

/** The finder a query names (a URLSearchParams string, with or without its leading "?"). */
export function finderFrom(query: string): Finder {
  const params = new URLSearchParams(query);
  return {
    q: params.get('q') ?? '',
    flavors: knownValues(params.get('flavor'), ALIGNMENTS),
    plays: knownValues(params.get('kind'), PLAYS_ORDER),
    rarities: knownValues(params.get('rarity'), RARITIES),
    onSale: params.get('sale') === '1',
    hideOutOfPrint: params.get('print') === '1',
  };
}

/** The query a finder writes: '' for NO_FINDER; otherwise the keys in the table's order, each only when it narrows. */
export function finderQuery(finder: Finder): string {
  const parts: string[] = [];
  const q = finder.q.trim();
  if (q) parts.push(new URLSearchParams({ q }).toString());
  const add = (key: string, values: readonly string[]) => { if (values.length) parts.push(`${key}=${values.join(',')}`); };
  add('flavor', ALIGNMENTS.filter((v) => finder.flavors.includes(v)));
  add('kind', PLAYS_ORDER.filter((v) => finder.plays.includes(v)));
  add('rarity', RARITIES.filter((v) => finder.rarities.includes(v)));
  if (finder.onSale) parts.push('sale=1');
  if (finder.hideOutOfPrint) parts.push('print=1');
  return parts.join('&');
}

/** A text lowercased with everything but letters, digits and white space removed. */
const stripped = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '');

/** The words a search looks for; punctuation alone is no word. */
export const wordsOf = (q: string): readonly string[] => stripped(q).match(/\S+/g) ?? [];

/** Whether a card's name holds every one of `words`: what puts it first here, and which card the hand's search goes to. */
export const nameHolds = (face: CardFace, words: readonly string[]): boolean => {
  const name = stripped(face.name);
  return words.every((w) => name.includes(w));
};

const collator = new Intl.Collator('en', { sensitivity: 'base' });
const byName = (a: Findable, b: Findable): number => collator.compare(a.face.name, b.face.name);

/** The cards the finder shows, in the order shown. */
export function findCards(cards: readonly Findable[], finder: Finder): readonly Findable[] {
  const words = wordsOf(finder.q);
  const named: Findable[] = [];
  const rest: Findable[] = [];
  for (const c of cards) {
    const f = c.face;
    if (f.unknown) continue;
    if (finder.flavors.length && !finder.flavors.includes(f.alignment)) continue;
    if (finder.plays.length && !finder.plays.includes(f.play)) continue;
    if (finder.rarities.length && !finder.rarities.includes(f.rarity)) continue;
    if (finder.onSale && !c.onSale) continue;
    if (finder.hideOutOfPrint && !c.inPrint) continue;
    if (nameHolds(f, words)) { named.push(c); continue; }
    const text = stripped([f.name, f.tag, f.kind, f.rarity, f.tagline, f.summary, f.facts?.effect].join(' '));
    if (words.every((w) => text.includes(w))) rest.push(c);
  }
  return [...named.sort(byName), ...rest.sort(byName)];
}
