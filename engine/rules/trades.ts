/**
 * The Trading Post's rules (docs/plans/2026-11-21-trading-post-design.md, sections 2 and 6): what an offer may hold, which held kinds a group matches, the greedy fill that
 * prefills a taker's picks, and whether hand-made picks fill an offer. Pure and plain: the SQL list's "only ones I can fill" filter runs the same fill
 * (supabase, Task 4), and `trade-fills.json` holds the two to the same answers, so every rule here is one a SQL function can write the same way:
 *
 *   1. Exact lines first, in line order: each takes up to its count from its own item (for packs, the packs of that kind, most recently bought first).
 *   2. Then group lines, narrowest first: ordered by how many of the caller's HELD kinds (before any line took from them) the group matches, fewest first, ties in line order.
 *      Each takes from the largest remaining stack, one stack at a time (ties by key, in plain code-unit order); for packs, the most recently bought first (ties by pack id).
 *   3. Keys are compared in plain code-unit order (`B` before `a`), which equals SQL's collation "C" for the ASCII keys a catalog uses: the SQL fill must
 *      compare keys `collate "C"`. A pack's `boughtAt` is compared as an instant (`Date.parse`), as SQL compares timestamptz, never as text.
 *   4. A line's `missing` is how many copies it is short by. Picks are listed per line, in the order taken.
 *
 * The fill is greedy, so overlapping groups can leave a line short that a different choice would fill; `picksProblem` accepts any picks that fill every line, so such an
 * offer is still taken with picks made by hand.
 */
import { ALIGNMENTS, type Alignment, type TradingSettings } from './types.ts';
import { PLAYS, RARITIES, type Play, type Rarity } from './cards.ts';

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

/** What a refusal can name: an exact item, or one particular pack by its id. */
export type Named = Item | { readonly item: 'pack'; readonly pack: string };

/** What the instance has: its card keys and gear keys, and, where given, its pack kinds; `name` gives an item's display name (the key where it gives none). */
export interface Catalog {
  readonly cards: readonly string[];
  readonly gear: readonly string[];
  readonly packKinds?: readonly string[];
  readonly name?: (item: Named) => string;
}

/** The plays a group can name: a card that is kept is never held to trade. */
const GROUP_PLAYS: readonly string[] = PLAYS.filter((p) => p !== 'keep');
const keyOf = (it: Named): string => (it.item === 'card' ? it.card : it.item === 'gear' ? it.gear : 'pack' in it ? it.pack : it.kind);
const quoted = (it: Named, name?: (item: Named) => string): string => `"${name?.(it) ?? keyOf(it)}"`;
const cap = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
const copies = (n: number): string => (n === 1 ? '1 copy' : `${n} copies`);

const whole = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 1;
const isExact = (l: WantLine): l is { readonly exact: Item; readonly n: number } => 'exact' in l;
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** The first thing wrong with an offer, in plain words, or null. */
export function offerProblem(give: readonly GiveLine[], want: readonly WantLine[], settings: TradingSettings, catalog: Catalog): string | null {
  const sides: [string, string, readonly (GiveLine | WantLine)[]][] = [['give', 'give', give], ['ask', 'ask for', want]];
  for (const [, verb, lines] of sides) {
    if (lines.length === 0) return verb === 'give' ? 'Add at least one thing to give.' : 'Ask for at least one thing.';
    if (lines.length > settings.linesMost) return `You can ${verb} at most ${settings.linesMost} lines; this has ${lines.length}.`;
  }
  const countOf = (l: GiveLine | WantLine): number => ('n' in l ? l.n : 1);
  for (const [, , lines] of sides) if (!lines.every((l) => whole(countOf(l)))) return 'Each count is a whole number, 1 or more.';
  for (const [, verb, lines] of sides) {
    const total = lines.reduce((sum, l) => sum + countOf(l), 0);
    if (total > settings.copiesMost) return `You can ${verb} at most ${settings.copiesMost} copies; this has ${total}.`;
  }
  const noSuch = (what: string, key: string): string => `There's no ${what} called "${key}".`;
  const unknown = (it: Item): string | null => {
    if (it.item === 'card' && !catalog.cards.includes(it.card)) return noSuch('card', it.card);
    if (it.item === 'gear' && !catalog.gear.includes(it.gear)) return noSuch('gear', it.gear);
    if (it.item === 'pack' && catalog.packKinds !== undefined && !catalog.packKinds.includes(it.kind)) return noSuch('pack', it.kind);
    return null;
  };
  const unknownGroup = (g: Group): string | null => {
    if (g.item === 'card' && (g.play as string | undefined) === 'keep') return 'Keep cards can\'t be asked for by type.';
    const column = (what: string, value: string | undefined, known: readonly string[]): string | null => (value === undefined || known.includes(value) ? null : noSuch(what, value));
    if (g.item === 'card') return column('alignment', g.alignment, ALIGNMENTS) ?? column('card type', g.play, GROUP_PLAYS) ?? column('rarity', g.rarity, RARITIES);
    if (g.item === 'gear') return column('rarity', g.rarity, RARITIES);
    if (g.item === 'pack') return g.kind === undefined || catalog.packKinds === undefined ? null : column('pack', g.kind, catalog.packKinds);
    return noSuch('kind of thing', String((g as { item: unknown }).item));
  };
  const given = new Set<string>();
  for (const l of give) {
    const it: Named = l.item === 'pack' ? { item: 'pack', pack: l.pack } : l.item === 'card' ? { item: 'card', card: l.card } : { item: 'gear', gear: l.gear };
    const bad = it.item === 'pack' && 'pack' in it ? null : unknown(it as Item);
    if (bad !== null) return bad;
    const key = `${it.item} ${keyOf(it)}`;
    if (given.has(key)) return it.item === 'pack' ? 'The same pack is on two give lines.' : `${quoted(it, catalog.name)} is on two give lines; use one line.`;
    given.add(key);
  }
  const wanted = new Set<string>();
  for (const l of want) {
    const bad = isExact(l) ? unknown(l.exact) : unknownGroup(l.group);
    if (bad !== null) return bad;
    if (!isExact(l)) continue;
    const key = `${l.exact.item} ${keyOf(l.exact)}`;
    if (wanted.has(key)) return `${quoted(l.exact, catalog.name)} is on two ask lines; use one line.`;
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

/** `boughtAt` is a valid ISO instant from the database; one that cannot be read sorts as the oldest, which keeps the order consistent. */
const instant = (iso: string): number => { const t = Date.parse(iso); return Number.isNaN(t) ? -Infinity : t; };
const newestFirst = (a: PackLeft, b: PackLeft): number => {
  const [x, y] = [instant(a.boughtAt), instant(b.boughtAt)];
  return x === y ? cmp(a.id, b.id) : x < y ? 1 : -1;
};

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

/** What is wrong with one pick taken by itself (its count; a pack is one copy), in plain words, or null: the shape the action checks before any call and `picksProblem` checks again. */
export function pickShapeProblem(p: Readonly<Record<string, unknown>>): string | null {
  if (!whole(p.n)) return 'Each pick is a whole number of copies, 1 or more.';
  if (p.item === 'pack' && p.n !== 1) return 'A pack is picked as one copy.';
  return null;
}

/** Whether `picks` fill each line of `want` exactly and are held, with no copy used twice: null where they do, else the first thing wrong, in plain words. */
export function picksProblem(want: readonly WantLine[], picks: readonly (readonly Pick[])[], holdings: Holdings, name?: (item: Named) => string): string | null {
  if (picks.length !== want.length) return `Every line needs its picks; this has picks for ${picks.length} of ${want.length} lines.`;
  const packById = new Map(holdings.packs.map((p) => [p.id, p]));
  const cardKind = new Map(holdings.cards.map((c) => [c.card, c]));
  const gearKind = new Map(holdings.gear.map((g) => [g.gear, g]));
  const used = new Map<string, number>();
  for (const [i, line] of want.entries()) {
    let filled = 0;
    for (const p of picks[i]!) {
      const shape = pickShapeProblem(p);
      if (shape !== null) return shape;
      const it: Named = p.item === 'card' ? { item: 'card', card: p.card } : p.item === 'gear' ? { item: 'gear', gear: p.gear } : { item: 'pack', pack: p.pack };
      const c = p.item === 'card' ? cardKind.get(p.card) : undefined;
      const g = p.item === 'gear' ? gearKind.get(p.gear) : undefined;
      const k = p.item === 'pack' ? packById.get(p.pack) : undefined;
      const q = k ? `a "${name?.({ item: 'pack', kind: k.kind }) ?? k.kind}" pack` : p.item === 'pack' ? 'that pack' : quoted(it, name);
      const kind: HeldKind | undefined = c ? { item: 'card', alignment: c.alignment, play: c.play, rarity: c.rarity } : g ? { item: 'gear', rarity: g.rarity } : k ? { item: 'pack', kind: k.kind } : undefined;
      if (isExact(line)) {
        const ex = line.exact;
        const fits = ex.item === 'card' ? p.item === 'card' && p.card === ex.card : ex.item === 'gear' ? p.item === 'gear' && p.gear === ex.gear : k !== undefined && k.kind === ex.kind;
        const asks = ex.item === 'pack' ? `a "${name?.(ex) ?? ex.kind}" pack` : quoted(ex, name);
        if (!fits) return `Line ${i + 1} asks for ${asks}; ${q} does not fill it.`;
      } else if (p.item !== line.group.item || (kind !== undefined && !matches(line.group, kind))) {
        return `${cap(q)} is not in the group line ${i + 1} asks for.`;
      }
      const held = c?.count ?? g?.count ?? (k ? 1 : 0);
      if (held === 0) return `You do not hold ${q}.`;
      const total = (used.get(`${p.item} ${keyOf(it)}`) ?? 0) + p.n;
      used.set(`${p.item} ${keyOf(it)}`, total);
      if (p.item === 'pack' && total > 1) return `${cap(q)} can only be picked once.`;
      if (total > held) return `You hold ${held} of ${q}; this picks ${total}.`;
      filled += p.n;
    }
    if (filled !== line.n) return `Line ${i + 1} is filled with ${copies(filled)}; it asks for ${line.n}.`;
  }
  return null;
}
