/**
 * The trial (docs/plans/2026-12-28-staff-meeting-plan.md, Task 7; design section 6): the setups compared, the runs to hold, the pairs the owner picks between without knowing
 * which is which, how the picks are scored and what is counted in the words. Pure.
 */
import { seededRng } from '../../engine/ui/chance.ts';

export interface Setup {
  readonly key: string;
  readonly prompts: 'old' | 'new';
  readonly talk: boolean;
  readonly decides: 'strong' | 'steady' | 'light';
}
const setup = (key: string, prompts: Setup['prompts'], talk: boolean, decides: Setup['decides']): Setup => Object.freeze({ key, prompts, talk, decides });
export const SETUPS: readonly Setup[] = Object.freeze([
  setup('opus-old', 'old', false, 'strong'),
  setup('opus', 'new', false, 'strong'),
  setup('sonnet', 'new', false, 'steady'),
  setup('haiku-talk-old', 'old', true, 'light'),
  setup('haiku-talk', 'new', true, 'light'),
  setup('haiku-talk-sonnet', 'new', true, 'steady'),
]);
/** The setup the cheaper ones are set against: the one players will have by then. */
export const YARDSTICK: string = 'opus';
/** The cheaper setups, the ones that could replace it. */
const RIVALS: readonly string[] = SETUPS.filter((s) => s.decides !== 'strong').map((s) => s.key);
/** Every setup the first trial scores against the yardstick. */
const SCORED: readonly string[] = SETUPS.filter((s) => s.key !== YARDSTICK).map((s) => s.key);

export interface Run {
  readonly setup: string;
  readonly situation: string;
  readonly repeat: number;
  readonly boss: string;
}
/** By repeat, then situation, then setup, so a run the cap stops has every setup about equally far. The Boss turns with situation and repeat, never with the setup. */
export function trialRuns(o: { setups: readonly Setup[]; situations: readonly string[]; roster: readonly string[]; repeats: number }): Run[] {
  const runs: Run[] = [];
  for (let repeat = 0; repeat < o.repeats; repeat++) {
    o.situations.forEach((situation, s) => {
      for (const { key } of o.setups) runs.push({ setup: key, situation, repeat, boss: o.roster[(s + repeat) % o.roster.length]! });
    });
  }
  return runs;
}

/**
 * The meetings held beside `trialRuns`', so that no meeting is shown in two pairs: a situation has four pairs, and with three repeats one yardstick meeting would be in
 * two of them, which tells whoever recognizes it that side of both. So each situation gets one more repeat of the yardstick and of one rival to face it, the rivals taking
 * turns.
 */
export function extraRuns(o: { situations: readonly string[]; roster: readonly string[]; repeats: number }): Run[] {
  return o.situations.flatMap((situation, s) =>
    [YARDSTICK, RIVALS[s % RIVALS.length]!].map((key) => ({ setup: key, situation, repeat: o.repeats, boss: o.roster[(s + o.repeats) % o.roster.length]! })));
}

export interface Shown {
  readonly moves: readonly string[];
  readonly closing: string | null;
}
export interface Pair {
  readonly id: string;
  readonly situation: string;
  readonly boss: string;
  readonly left: Shown;
  readonly right: Shown;
}
export type PairKey = Readonly<Record<string, { readonly left: string; readonly right: string }>>;

type Held = Run & { readonly shown: Shown };

function shuffled<T>(of: readonly T[], rng: () => number): T[] {
  const out = [...of];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** No vowels, so no id spells a setup or a word; a letter first, so none reads as a number. */
const LETTERS = 'bcdfghjkmnpqrstvwxz';
const SIGNS = `${LETTERS}23456789`;

/**
 * One repeat for each rival, out of those it has: as many different ones as can be, then as near `want` as can be. A situation has few rivals and repeats, so every
 * choice is tried.
 */
function repeatsFor(has: readonly (readonly number[])[], want: readonly number[]): number[] {
  let best: number[] = [];
  let top = -1;
  const walk = (chosen: number[]): void => {
    if (chosen.length === has.length) {
      const worth = new Set(chosen.filter((r) => r >= 0)).size * (has.length + 1) + chosen.filter((r, i) => r === want[i]).length;
      if (worth > top) [best, top] = [chosen, worth];
      return;
    }
    const open = has[chosen.length]!;
    for (const r of open.length ? open : [-1]) walk([...chosen, r]);
  };
  walk([]);
  return best;
}

/**
 * The pairs of the judging page, and which side is which, each of `against` set against the yardstick. Whoever picks must not be able to work the sides out, so: each rival has the yardstick on its left in half
 * its pairs; a situation's four pairs show four different meetings of the yardstick (`extraRuns`); where only three were held, the one shown twice is in the first and the
 * last of the page's four rounds; and an id says nothing and belongs to these words alone, so picks from another page match nothing.
 */
export function blindPairs(held: readonly Held[], seed: number, against: readonly string[] = RIVALS): { readonly pairs: readonly Pair[]; readonly key: PairKey } {
  const rng = seededRng(`trial-pairs ${seed}`);
  const at = new Map(held.map((h) => [JSON.stringify([h.setup, h.situation, h.repeat]), h]));
  const find = (setupKey: string, situation: string, repeat: number): Held | undefined => at.get(JSON.stringify([setupKey, situation, repeat]));
  const situations = shuffled([...new Set(held.map((h) => h.situation))], rng);
  const repeats = [...new Set(held.map((h) => h.repeat))].sort((a, b) => a - b);
  const rivals = shuffled(against, rng);

  type Meeting = { readonly rival: string; readonly yard: Held; readonly other: Held };
  const rounds: Meeting[][] = rivals.map(() => []);
  situations.forEach((situation, s) => {
    // Turning the rivals with the situation puts each in each round equally often.
    const order = rivals.map((_, round) => rivals[(s + round) % rivals.length]!);
    const [twice, ...once] = shuffled(repeats, rng);
    const want = order.map((_, round) => (round === 0 || round === order.length - 1 ? twice! : once[(round - 1) % once.length]!));
    const has = order.map((rival) => repeats.filter((r) => find(YARDSTICK, situation, r) && find(rival, situation, r)));
    repeatsFor(has, want).forEach((repeat, round) => {
      if (repeat < 0) return;
      const rival = order[round]!;
      rounds[round]!.push({ rival, yard: find(YARDSTICK, situation, repeat)!, other: find(rival, situation, repeat)! });
    });
  });

  const meetings = rounds.flatMap((round) => shuffled(round, rng));
  const yardLeft = new Set<Meeting>();
  for (const rival of rivals) {
    const mine = shuffled(meetings.filter((m) => m.rival === rival), rng);
    for (const m of mine.slice(0, Math.floor((mine.length + (rng() < 0.5 ? 1 : 0)) / 2))) yardLeft.add(m);
  }

  const key: Record<string, { left: string; right: string }> = {};
  const pairs = meetings.map((m): Pair => {
    const [left, right] = yardLeft.has(m) ? [m.yard, m.other] : [m.other, m.yard];
    const words = { situation: left.situation, boss: left.boss, left: left.shown, right: right.shown };
    const draw = seededRng(`${seed} ${JSON.stringify(words)}`);
    const sign = (from: string): string => from[Math.floor(draw() * from.length)]!;
    let id: string;
    do id = sign(LETTERS) + sign(SIGNS) + sign(SIGNS) + sign(SIGNS) + sign(SIGNS);
    while (Object.hasOwn(key, id));
    key[id] = { left: left.setup, right: right.setup };
    return { id, ...words };
  });
  return { pairs, key };
}

export type Pick = 'left' | 'right' | 'tie';
export interface Score {
  readonly setup: string;
  readonly wins: number;
  readonly ties: number;
  readonly losses: number;
  readonly replaces: boolean;
}

/**
 * The line of picks, as the page writes it and as both it and the tool read it back (trial-page.ts puts these into its script). A line comes back through a phone and a
 * chat: capitals, line breaks, quotes, words around it, a full-width sign or an unseen character are all let through.
 */
export const LINE = Object.freeze({
  sign: '=',
  gap: ' ',
  unseen: '[\\u00ad\\u200b-\\u200f\\u2060\\ufeff]',
  entry: '([\\w-]+)\\s*[=:]\\s*(left|right|tie)(?![\\w-])',
});

export function readPicks(line: string): Readonly<Record<string, Pick>> {
  const clean = line.normalize('NFKC').replace(new RegExp(LINE.unseen, 'g'), '');
  // fromEntries makes every id an own key, `__proto__` among them.
  return Object.fromEntries([...clean.matchAll(new RegExp(LINE.entry, 'gi'))].map(([, id, pick]) => {
    // A phone capitalizes the first letter of what is typed; the page's ids have no capitals.
    return [id!.charAt(0).toLowerCase() + id!.slice(1), pick!.toLowerCase() as Pick];
  }));
}

export function writePicks(picks: Readonly<Record<string, Pick>>): string {
  return Object.entries(picks).map(([id, pick]) => `${id}${LINE.sign}${pick}`).join(LINE.gap);
}

/** One row for each of `rivals`. A pair nobody picked counts for the yardstick: a cheaper setup has to be chosen to replace it. */
export function score(picks: Readonly<Record<string, Pick>>, key: PairKey, rivals: readonly string[] = SCORED): Score[] {
  return rivals.map((rival) => {
    let [pairs, wins, ties] = [0, 0, 0];
    for (const [id, sides] of Object.entries(key)) {
      if (sides.left !== rival && sides.right !== rival) continue;
      pairs++;
      const pick = Object.hasOwn(picks, id) ? picks[id] : undefined;
      if (pick === 'tie') ties++;
      else if (pick && sides[pick] === rival) wins++;
    }
    return { setup: rival, wins, ties, losses: pairs - wins - ties, replaces: pairs > 0 && (wins + ties) * 2 >= pairs };
  });
}

/** The listed words the text holds as whole words, in any case, each once, in the list's order. */
export function leaks(text: string, words: readonly string[]): string[] {
  return words.filter((word) => new RegExp(`(?<![\\p{L}\\p{N}_])${word.replace(/[\\^$.*+?()[\]{}|]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'iu').test(text));
}

/** How alike the texts are: of the different runs of `run` words among them, the share that more than one text has. */
export function sameness(texts: readonly string[], run = 5): number {
  const inTexts = new Map<string, number>();
  for (const text of texts) {
    const words = text.toLowerCase().replace(/['’]/g, '').match(/[\p{L}\p{N}]+/gu) ?? [];
    const runs = new Set<string>();
    for (let i = 0; i + run <= words.length; i++) runs.add(words.slice(i, i + run).join(' '));
    for (const r of runs) inTexts.set(r, (inTexts.get(r) ?? 0) + 1);
  }
  return inTexts.size ? [...inTexts.values()].filter((n) => n > 1).length / inTexts.size : 0;
}
