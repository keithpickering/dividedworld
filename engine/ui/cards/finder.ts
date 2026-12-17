import type { Alignment } from '../../rules/types.ts';
import type { Play, Rarity } from '../../rules/cards.ts';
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

const FLAVORS: readonly Alignment[] = ['sweet', 'salty', 'pepperoni'];
const PLAYS_ORDER: readonly Play[] = ['cast', 'set', 'use', 'keep'];
const RARITIES_ORDER: readonly Rarity[] = ['common', 'uncommon', 'rare', 'legendary'];

/** The values of a comma-separated list that `known` has, once each, in `known`'s order. */
function list<T extends string>(value: string | null, known: readonly T[]): T[] {
  const named = new Set((value ?? '').split(','));
  return known.filter((k) => named.has(k));
}

/** The finder a query names (a URLSearchParams string, with or without its leading "?"). */
export function finderFrom(query: string): Finder {
  const params = new URLSearchParams(query);
  return {
    q: params.get('q') ?? '',
    flavors: list(params.get('flavor'), FLAVORS),
    plays: list(params.get('kind'), PLAYS_ORDER),
    rarities: list(params.get('rarity'), RARITIES_ORDER),
    onSale: params.get('sale') === '1',
    hideOutOfPrint: params.get('print') === '1',
  };
}

/** The query a finder writes: '' for NO_FINDER; otherwise the keys in the table's order, each only when it narrows. */
export function finderQuery(finder: Finder): string {
  const parts: string[] = [];
  const q = finder.q.trim();
  if (q) parts.push(new URLSearchParams({ q }).toString());
  const add = (key: string, values: readonly string[]) => { if (values.length) parts.push(`${key}=${values.map(encodeURIComponent).join(',')}`); };
  add('flavor', FLAVORS.filter((v) => finder.flavors.includes(v)));
  add('kind', PLAYS_ORDER.filter((v) => finder.plays.includes(v)));
  add('rarity', RARITIES_ORDER.filter((v) => finder.rarities.includes(v)));
  if (finder.onSale) parts.push('sale=1');
  if (finder.hideOutOfPrint) parts.push('print=1');
  return parts.join('&');
}

/** A text lowercased with everything but letters, digits and white space removed. */
const stripped = (text: string): string => text.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, '');

const byName = (a: Findable, b: Findable): number => a.face.name.localeCompare(b.face.name, 'en', { sensitivity: 'base' });

/** The cards the finder shows, in the order shown. */
export function findCards(cards: readonly Findable[], finder: Finder): readonly Findable[] {
  const words = stripped(finder.q).split(/\s+/).filter(Boolean);
  const kept = cards.filter((c) => {
    const f = c.face;
    if (f.unknown) return false;
    if (finder.flavors.length && !finder.flavors.includes(f.alignment)) return false;
    if (finder.plays.length && !finder.plays.includes(f.play)) return false;
    if (finder.rarities.length && !finder.rarities.includes(f.rarity)) return false;
    if (finder.onSale && !c.onSale) return false;
    if (finder.hideOutOfPrint && !c.inPrint) return false;
    const text = stripped([f.name, f.tag, f.kind, f.rarity, f.tagline, f.summary, f.describe].join(' '));
    return words.every((w) => text.includes(w));
  });
  if (!words.length) return kept.sort(byName);
  const named = (c: Findable) => { const n = stripped(c.face.name); return words.every((w) => n.includes(w)); };
  return [...kept.filter(named).sort(byName), ...kept.filter((c) => !named(c)).sort(byName)];
}
