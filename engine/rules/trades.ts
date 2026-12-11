/**
 * The Trading Post's rules (docs/plans/2026-11-21-trading-post-design.md, sections 2 and 6): what an offer may hold, which held kinds a group matches, the greedy fill that
 * prefills a taker's picks, and whether hand-made picks fill an offer. Pure and plain: the SQL list's "only ones I can fill" filter runs the same fill
 * (supabase, Task 4), and `trade-fills.json` holds the two to the same answers, so every rule here is one a SQL function can write the same way:
 *
 *   1. Exact lines first, in line order: each takes up to its count from its own item (for packs, the packs of that kind, most recently bought first).
 *   2. Then group lines, narrowest first: ordered by how many of the caller's HELD kinds (before any line took from them) the group matches, fewest first, ties in line order.
 *      Each takes from the largest remaining stack, one stack at a time (ties by key, in plain code-unit order); for packs, the most recently bought first (ties by pack id).
 *   3. A line's `missing` is how many copies it is short by. Picks are listed per line, in the order taken.
 *
 * The fill is greedy, so overlapping groups can leave a line short that a different choice would fill; `picksProblem` accepts any picks that fill every line, so such an
 * offer is still taken with picks made by hand.
 */
import type { Alignment, TradingSettings } from './types.ts';
import type { Play, Rarity } from './cards.ts';

/** A card, a piece of gear or a sealed pack, named exactly; a pack here is a kind (the want side) and a particular pack on the give side. */
export type Item =
  | { readonly item: 'card'; readonly card: string }
  | { readonly item: 'gear'; readonly gear: string }
  | { readonly item: 'pack'; readonly kind: string };

/** The card plays a group can name: the three an offer's groups read (`Move`, `Reversal` and `Gimmick` are the instance's words for them). */
export type GroupPlay = Extract<Play, 'cast' | 'set' | 'use'>;

/** A group of kinds, read from columns the engine already has; a column left out matches every value. */
export type Group =
  | { readonly item: 'card'; readonly alignment?: Alignment; readonly play?: GroupPlay; readonly rarity?: Rarity }
  | { readonly item: 'gear'; readonly rarity?: Rarity }
  | { readonly item: 'pack'; readonly kind?: string };

/** One line of what an offer gives: an exact card or gear with a count, or one particular sealed pack (count 1). */
export type GiveLine =
  | { readonly item: 'card'; readonly card: string; readonly n: number }
  | { readonly item: 'gear'; readonly gear: string; readonly n: number }
  | { readonly item: 'pack'; readonly pack: string };

/** One line of what an offer wants: an exact item and a count, or any `n` of a group. */
export type WantLine = { readonly exact: Item; readonly n: number } | { readonly group: Group; readonly n: number };

/** A held kind, with the columns a group reads. */
export type HeldKind =
  | { readonly item: 'card'; readonly alignment: Alignment; readonly play: GroupPlay; readonly rarity: Rarity }
  | { readonly item: 'gear'; readonly rarity: Rarity }
  | { readonly item: 'pack'; readonly kind: string };

/** What the caller holds free to trade: copies by kind, and sealed packs one by one with their kind and when each was bought (an ISO time). */
export interface Holdings {
  readonly cards: readonly { readonly card: string; readonly alignment: Alignment; readonly play: GroupPlay; readonly rarity: Rarity; readonly count: number }[];
  readonly gear: readonly { readonly gear: string; readonly rarity: Rarity; readonly count: number }[];
  readonly packs: readonly { readonly id: string; readonly kind: string; readonly boughtAt: string }[];
}

/** Copies taken for one line: `n` copies of a card or gear, or one sealed pack (`n` 1). */
export type Pick =
  | { readonly item: 'card'; readonly card: string; readonly n: number }
  | { readonly item: 'gear'; readonly gear: string; readonly n: number }
  | { readonly item: 'pack'; readonly pack: string; readonly n: number };

/** What the instance has: its card keys and gear keys, and, where given, its pack kinds. */
export interface Catalog {
  readonly cards: readonly string[];
  readonly gear: readonly string[];
  readonly packKinds?: readonly string[];
}

const whole = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 1;
const isExact = (l: WantLine): l is { readonly exact: Item; readonly n: number } => 'exact' in l;
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The first thing wrong with an offer, in plain words, or null. */
export function offerProblem(give: readonly GiveLine[], want: readonly WantLine[], settings: TradingSettings, catalog: Catalog): string | null {
  const sides: [string, readonly (GiveLine | WantLine)[]][] = [['give', give], ['want', want]];
  for (const [side, lines] of sides) {
    if (lines.length === 0) return `the ${side} side has no lines; an offer ${side === 'give' ? 'gives' : 'asks for'} at least one`;
    if (lines.length > settings.linesMost) return `the ${side} side has ${lines.length} lines; an offer holds at most ${settings.linesMost}`;
  }
  const countOf = (l: GiveLine | WantLine): number => ('n' in l ? l.n : 1);
  for (const [, lines] of sides) if (!lines.every((l) => whole(countOf(l)))) return 'every count is a whole number, at least 1';
  for (const [side, lines] of sides) {
    const copies = lines.reduce((sum, l) => sum + countOf(l), 0);
    if (copies > settings.copiesMost) return `the ${side} side has ${copies} copies; an offer holds at most ${settings.copiesMost}`;
  }
  const named = (it: { readonly item: string; readonly card?: string; readonly gear?: string; readonly kind?: string }): string | null => {
    if (it.item === 'card' && it.card !== undefined && !catalog.cards.includes(it.card)) return `card "${it.card}" is not in the catalog`;
    if (it.item === 'gear' && it.gear !== undefined && !catalog.gear.includes(it.gear)) return `gear "${it.gear}" is not in the catalog`;
    if (it.item === 'pack' && it.kind !== undefined && catalog.packKinds !== undefined && !catalog.packKinds.includes(it.kind)) return `pack kind "${it.kind}" is not in the catalog`;
    return null;
  };
  const given = new Set<string>();
  for (const l of give) {
    const bad = l.item === 'pack' ? null : named(l);
    if (bad !== null) return bad;
    const key = l.item === 'pack' ? `pack ${l.pack}` : l.item === 'card' ? `card "${l.card}"` : `gear "${l.gear}"`;
    if (given.has(key)) return l.item === 'pack' ? `pack ${l.pack} is given twice; a pack is given at most once` : `${key} is given on two lines; give it on one`;
    given.add(key);
  }
  const wanted = new Set<string>();
  for (const l of want) {
    if (!isExact(l)) continue;
    const bad = named(l.exact);
    if (bad !== null) return bad;
    const key = l.exact.item === 'card' ? `card "${l.exact.card}"` : l.exact.item === 'gear' ? `gear "${l.exact.gear}"` : `pack kind "${l.exact.kind}"`;
    if (wanted.has(key)) return `the want side names ${key} twice; name it once`;
    wanted.add(key);
  }
  return null;
}

/** Whether a held kind is in a group: the same item, and every column the group names equal. */
export function matches(group: Group, kind: HeldKind): boolean {
  if (group.item !== kind.item) return false;
  if (group.item === 'card' && kind.item === 'card') {
    return (group.alignment === undefined || group.alignment === kind.alignment) && (group.play === undefined || group.play === kind.play) && (group.rarity === undefined || group.rarity === kind.rarity);
  }
  if (group.item === 'gear' && kind.item === 'gear') return group.rarity === undefined || group.rarity === kind.rarity;
  if (group.item === 'pack' && kind.item === 'pack') return group.kind === undefined || group.kind === kind.kind;
  return false;
}

interface Stack { readonly kind: HeldKind; readonly pick: (n: number) => Pick; readonly key: string; left: number }
interface PackLeft { readonly id: string; readonly kind: string; readonly boughtAt: string; taken: boolean }

const newestFirst = (a: PackLeft, b: PackLeft): number => cmp(b.boughtAt, a.boughtAt) || cmp(a.id, b.id);

/** The greedy fill: for each want line, the picks that fill it from `holdings` and the copies it is short by. See the header for the order. */
export function fillOffer(want: readonly WantLine[], holdings: Holdings): { picks: Pick[][]; missing: number[] } {
  const stacks: Stack[] = [
    ...holdings.cards.filter((c) => c.count > 0).map((c): Stack => ({ kind: { item: 'card', alignment: c.alignment, play: c.play, rarity: c.rarity }, key: `card ${c.card}`, left: c.count, pick: (n) => ({ item: 'card', card: c.card, n }) })),
    ...holdings.gear.filter((g) => g.count > 0).map((g): Stack => ({ kind: { item: 'gear', rarity: g.rarity }, key: `gear ${g.gear}`, left: g.count, pick: (n) => ({ item: 'gear', gear: g.gear, n }) })),
  ];
  const packs: PackLeft[] = holdings.packs.map((p) => ({ ...p, taken: false })).sort(newestFirst);
  const heldPackKinds = new Set(holdings.packs.map((p) => p.kind));
  const picks: Pick[][] = want.map(() => []);
  const missing: number[] = want.map((l) => l.n);

  const takeFromStacks = (line: number, ofStack: (s: Stack) => boolean): void => {
    while (missing[line]! > 0) {
      const best = stacks.filter((s) => s.left > 0 && ofStack(s)).sort((a, b) => b.left - a.left || cmp(a.key, b.key))[0];
      if (best === undefined) return;
      const n = Math.min(best.left, missing[line]!);
      best.left -= n;
      missing[line]! -= n;
      picks[line]!.push(best.pick(n));
    }
  };
  const takePacks = (line: number, ofKind: (kind: string) => boolean): void => {
    for (const p of packs) {
      if (missing[line]! === 0) return;
      if (p.taken || !ofKind(p.kind)) continue;
      p.taken = true;
      missing[line]! -= 1;
      picks[line]!.push({ item: 'pack', pack: p.id, n: 1 });
    }
  };

  want.forEach((l, i) => {
    if (!isExact(l)) return;
    const it = l.exact;
    if (it.item === 'card') takeFromStacks(i, (s) => s.key === `card ${it.card}`);
    else if (it.item === 'gear') takeFromStacks(i, (s) => s.key === `gear ${it.gear}`);
    else takePacks(i, (k) => k === it.kind);
  });

  // How many held kinds each group line matches, counted on the holdings as given and before any line took from them.
  const width = (g: Group): number => {
    if (g.item === 'pack') return [...heldPackKinds].filter((k) => matches(g, { item: 'pack', kind: k })).length;
    if (g.item === 'card') return holdings.cards.filter((c) => c.count > 0 && matches(g, { item: 'card', alignment: c.alignment, play: c.play, rarity: c.rarity })).length;
    return holdings.gear.filter((x) => x.count > 0 && matches(g, { item: 'gear', rarity: x.rarity })).length;
  };
  const groupLines = want.flatMap((l, i) => (isExact(l) ? [] : [{ i, g: l.group, w: width(l.group) }])).sort((a, b) => a.w - b.w || a.i - b.i);
  for (const { i, g } of groupLines) {
    if (g.item === 'pack') takePacks(i, (k) => matches(g, { item: 'pack', kind: k }));
    else takeFromStacks(i, (s) => matches(g, s.kind));
  }
  return { picks, missing };
}

/** Whether `picks` fill each line of `want` exactly and are held, with no copy used twice: null where they do, else the first thing wrong, in plain words. */
export function picksProblem(want: readonly WantLine[], picks: readonly (readonly Pick[])[], holdings: Holdings): string | null {
  if (picks.length !== want.length) return `there are ${picks.length} sets of picks for ${want.length} lines`;
  const packById = new Map(holdings.packs.map((p) => [p.id, p]));
  const cardKind = new Map(holdings.cards.map((c) => [c.card, c]));
  const gearKind = new Map(holdings.gear.map((g) => [g.gear, g]));
  const used = new Map<string, number>();
  for (const [i, line] of want.entries()) {
    let filled = 0;
    for (const p of picks[i]!) {
      if (!whole(p.n)) return 'every pick is a whole number of copies, at least 1';
      const name = p.item === 'card' ? `card "${p.card}"` : p.item === 'gear' ? `gear "${p.gear}"` : `pack ${p.pack}`;
      if (p.item === 'pack' && p.n !== 1) return `${name} is picked ${p.n} times; a pack is one copy`;
      const kind: HeldKind | undefined = p.item === 'card' ? (cardKind.get(p.card) && { item: 'card', ...pickCols(cardKind.get(p.card)!) }) : p.item === 'gear' ? (gearKind.get(p.gear) && { item: 'gear', rarity: gearKind.get(p.gear)!.rarity }) : (packById.get(p.pack) && { item: 'pack', kind: packById.get(p.pack)!.kind });
      let fits: boolean;
      let what: string;
      if (isExact(line)) {
        const it = line.exact;
        fits = it.item === 'card' ? p.item === 'card' && p.card === it.card : it.item === 'gear' ? p.item === 'gear' && p.gear === it.gear : p.item === 'pack' && kind !== undefined && kind.item === 'pack' && kind.kind === it.kind;
        what = `an exact line for ${it.item === 'card' ? `card "${it.card}"` : it.item === 'gear' ? `gear "${it.gear}"` : `a sealed pack of kind "${it.kind}"`}`;
      } else {
        fits = p.item === line.group.item && (kind === undefined || matches(line.group, kind));
        what = 'a group line';
      }
      if (!fits) return `line ${i + 1} is ${what}; ${name} ${isExact(line) ? 'does not fill it' : 'is not in the group'}`;
      const total = (used.get(name) ?? 0) + p.n;
      used.set(name, total);
      const held = p.item === 'card' ? cardKind.get(p.card)?.count ?? 0 : p.item === 'gear' ? gearKind.get(p.gear)?.count ?? 0 : packById.has(p.pack) ? 1 : 0;
      if (p.item === 'pack' && total > 1) return `${name} is picked twice; a pack is one copy`;
      if (total > held) return `${name} is picked ${total} times; ${held} is held`;
      filled += p.n;
    }
    if (filled !== line.n) return `line ${i + 1} is filled with ${filled} copies; it asks for ${line.n}`;
  }
  return null;
}
const pickCols = (c: Holdings['cards'][number]) => ({ alignment: c.alignment, play: c.play, rarity: c.rarity });
