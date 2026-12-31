/**
 * A Boss's hidden memory (system design, section 4; the seasonal Boss design, sections 3-4): its
 * current hobby and where it came from, its opinion of each character, its grudges, the wheelhouse
 * it has learned and the real-world subjects it leaves alone. It drives the Boss's moves and never
 * reaches a client; a new version is stored at every meeting (`staff_memory`, append-only).
 *
 * It is written by a model, so it is repaired the way every answer is (validate.ts): a bound
 * overshot by a little is trimmed and recorded. Three things are repaired here that the generic
 * rules cannot say:
 *
 * - An opinion's score is clamped into -5..5.
 * - A character the answer names must satisfy `isPublic`, which the caller builds by looking up
 *   every character id the answer names in `characters_public` (debuted and public now), so it is
 *   not limited to the ones today's digest named: a returning Boss keeps an opinion of a character
 *   it read in an earlier season, because the repair never drops one for being absent from the
 *   digest. A name that is not public (retired, hidden, or never a character) is dropped and
 *   recorded. Nothing private is read to keep or refresh an opinion: the Boss does not know who
 *   owns a mask, and its grudges land on masks.
 * - Memory is read at every meeting, so each list is capped by a setting (`memoryOpinions`,
 *   `memoryGrudges`, `memoryRealWorld`; `memoryWheelhouse` stays in the caps' shape, unread, and the
 *   wheelhouse itself is never written: a stored one is dropped here). A list over its cap keeps its first
 *   N entries (the prompt asks the model to order each list most important first) and records one
 *   trim. That is trimming at any overshoot, never rejection: dropping the tail of a memory list
 *   invents nothing.
 *
 * The answer is the whole new memory: the meeting reads the latest memory as input, so nothing
 * omitted is merged back in from an earlier version.
 *
 * Pure: nothing is changed in place.
 */
import { repair, type Repaired, type Rule, type Trim } from './validate.ts';

/**
 * The longest a staff note may be, in characters: the same 280 the database check on `staff_notes.body` holds
 * (supabase/migrations/0085_staff_notes.sql; a test reads the file and compares). A note is a persona's own thought, written with
 * a pool post; the Boss's meeting reads its recent ones as context and never acts on their words.
 */
export const noteMost = 280;

/** The newest `most` of a persona's notes (given oldest first, as `staff_notes_recent` returns them), oldest first, each trimmed to `noteMost`. */
export function recentNotes(notes: readonly string[], most: number): string[] {
  const kept = notes.map((n) => n.trim().slice(0, noteMost)).filter((n) => n !== '');
  return most > 0 ? kept.slice(-most) : [];
}

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A real calendar day written YYYY-MM-DD. */
const isIsoDay = (v: string): boolean => {
  if (!ISO_DAY.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

export const SCORE_MIN = -5;
export const SCORE_MAX = 5;

export interface Opinion {
  readonly character: string;
  /** -5 (loathes) to 5 (adores). */
  readonly score: number;
  readonly note: string;
  /** The Act it rests on, one the day's record showed; absent on an entry from before the diary. */
  readonly act?: string;
  /** The ISO day it was set or last revised; absent on an entry from before the diary. */
  readonly at?: string;
}

export interface Grudge {
  readonly character: string;
  readonly note: string;
  readonly act?: string;
  readonly at?: string;
}

export interface Memory {
  /** Where its current hobby came from: a character it thinks is cool, or an outside subject. */
  readonly hobby: { readonly name: string; readonly since: string; readonly from: string };
  readonly opinions: readonly Opinion[];
  readonly grudges: readonly Grudge[];
  /** Never written now: a stored version from before the diary may still carry it, and `repairMemory` drops it. */
  readonly wheelhouse?: readonly string[];
  /** Real-world subjects it leaves alone. */
  readonly realWorld: readonly string[];
  /** Part 4's threads on thin ice; empty in Part 1. */
  readonly marks: readonly string[];
}

const text = (maxLength: number): Rule => ({ type: 'string', maxLength, minLength: 1 });

/** The bounds the meeting's prompt states and `MEMORY_RULE` holds: a hobby's name and a mark, in characters. */
export const MEMORY_MOST = { hobbyName: 80, mark: 120 } as const;

/** What a profile holds, and so the most a profile answer's lists and strings are cut to. Here, beside the rule, so the recap's rule needs no load-time import of the meeting (which reads the recap's renderers). */
export const PROFILE_MOST = { interests: 8, interest: 40, favorites: 6, mood: 80, signature: 500 } as const;

/** The longest a recap's answer may name a character, in characters: a name with its pronouns (five sets in full) and, for one already held, the id beside it, all of which its prompt shows (recap.ts, `withCharacters` makes it the id). */
export const CHARACTER_MOST = 260;

/** The profile a persona's recap answers (interests, favorites, a mood and a signature), as the provider's schema is cut from it. */
export const PROFILE_RULE: Rule = {
  type: 'object',
  fields: {
    interests: { type: 'list', of: { type: 'string', maxLength: PROFILE_MOST.interest, minLength: 1 } },
    favorites: { type: 'list', of: { type: 'string', maxLength: CHARACTER_MOST } },
    mood: { type: 'string', maxLength: PROFILE_MOST.mood },
    signature: { type: 'string', maxLength: PROFILE_MOST.signature },
  },
};

/**
 * The rule `models()` repairs a memory answer with, and the provider's schema is cut from (the meeting's property budget is pinned, so it
 * carries no field more than the answer needs). The score's range is held by `repairMemory`.
 */
export const MEMORY_RULE: Rule = {
  type: 'object',
  fields: {
    hobby: { type: 'object', fields: { name: text(MEMORY_MOST.hobbyName), since: text(40), from: text(120) } },
    opinions: { type: 'list', of: { type: 'object', fields: { character: text(64), score: { type: 'number' }, note: { type: 'string', maxLength: 300 } } } },
    grudges: { type: 'list', of: { type: 'object', fields: { character: text(64), note: { type: 'string', maxLength: 300 } } } },
    wheelhouse: { type: 'list', of: text(120) },
    realWorld: { type: 'list', of: text(120) },
    marks: { type: 'list', of: text(MEMORY_MOST.mark), optional: true },
  },
};

const entry = (fields: Readonly<Record<string, Rule>>): Rule => ({
  type: 'object',
  fields: { ...fields, act: { type: 'string', maxLength: 64, optional: true }, at: { type: 'string', maxLength: 40, optional: true } },
});
/**
 * What `repairMemory` repairs with: `MEMORY_RULE` where a memory from before the diary has a wheelhouse and no dates, and one after it has dates, a
 * cited Act and no wheelhouse. Never sent to a provider, so its optional fields cost no schema budget.
 */
const REPAIR_RULE: Rule = {
  type: 'object',
  fields: {
    ...(MEMORY_RULE as Extract<Rule, { type: 'object' }>).fields,
    opinions: { type: 'list', of: entry({ character: text(64), score: { type: 'number' }, note: { type: 'string', maxLength: 300 } }) },
    grudges: { type: 'list', of: entry({ character: text(64), note: { type: 'string', maxLength: 300 } }) },
    wheelhouse: { type: 'list', of: text(120), optional: true },
  },
};

/** The settings that cap each list. */
export interface MemoryCaps {
  readonly memoryOpinions: number;
  readonly memoryGrudges: number;
  readonly memoryWheelhouse: number;
  readonly memoryRealWorld: number;
}

export type RepairedMemory =
  | { readonly ok: true; readonly memory: Memory; readonly trims: readonly Trim[] }
  | { readonly ok: false; readonly path: string; readonly predicate: string; readonly trims: readonly Trim[] };

/** The Boss's own answer, repaired. */
export function repairMemory(raw: unknown, isPublic: (character: string) => boolean, caps: MemoryCaps): RepairedMemory {
  const made: Repaired = repair(raw, REPAIR_RULE);
  if (!made.ok) return made;
  const trims: Trim[] = [...made.trims];
  const { wheelhouse: _gone, ...given } = made.value as Omit<Memory, 'marks'> & { marks?: string[] };

  // An entry's `at` is kept only as a real YYYY-MM-DD day and its `act` only as a uuid; otherwise the field is dropped and recorded.
  const checked = <T extends { act?: string; at?: string }>(path: string, e: T): T => {
    const { act, at, ...rest } = e;
    const out: Record<string, unknown> = { ...rest };
    if (act !== undefined) {
      if (UUID.test(act)) out.act = act;
      else trims.push({ path: `${path}.act`, predicate: 'uuid', before: 1, after: 0 });
    }
    if (at !== undefined) {
      if (isIsoDay(at)) out.at = at;
      else trims.push({ path: `${path}.at`, predicate: 'isoDay', before: 1, after: 0 });
    }
    return out as T;
  };
  // An opinion: its score rounded and clamped, and a character not public dropped. A trim's `before` and
  // `after` are the score for a clamp, and 1 and 0 for a drop.
  // A character named twice keeps its first entry; the later ones are dropped before the cap.
  const opinions: Opinion[] = [];
  const opined = new Set<string>();
  given.opinions.forEach((o, i) => {
    const path = `opinions[${i}]`;
    if (!isPublic(o.character)) {
      trims.push({ path, predicate: 'publicCharacter', before: 1, after: 0 });
      return;
    }
    if (opined.has(o.character)) {
      trims.push({ path, predicate: 'uniqueCharacter', before: 1, after: 0 });
      return;
    }
    opined.add(o.character);
    const score = Math.min(SCORE_MAX, Math.max(SCORE_MIN, Math.round(o.score)));
    if (score !== o.score) trims.push({ path: `${path}.score`, predicate: `between(${SCORE_MIN}, ${SCORE_MAX})`, before: o.score, after: score });
    opinions.push(checked(path, { ...o, score }));
  });
  const grudges: Grudge[] = [];
  const grudged = new Set<string>();
  given.grudges.forEach((g, i) => {
    const path = `grudges[${i}]`;
    if (!isPublic(g.character)) trims.push({ path, predicate: 'publicCharacter', before: 1, after: 0 });
    else if (grudged.has(g.character)) trims.push({ path, predicate: 'uniqueCharacter', before: 1, after: 0 });
    else {
      grudged.add(g.character);
      grudges.push(checked(path, g));
    }
  });

  const cap = <T,>(path: string, list: readonly T[], max: number): readonly T[] => {
    if (list.length <= max) return list;
    trims.push({ path, predicate: `atMost(${max})`, before: list.length, after: max });
    return list.slice(0, max);
  };
  return {
    ok: true,
    memory: {
      ...given,
      opinions: cap('opinions', opinions, caps.memoryOpinions),
      grudges: cap('grudges', grudges, caps.memoryGrudges),
      realWorld: cap('realWorld', given.realWorld, caps.memoryRealWorld),
      marks: given.marks ?? [],
    },
    trims,
  };
}

/**
 * What a persona's recap may change in its memory (staff recap design, section 1): an entry set or revised, an entry
 * dropped, the hobby replaced, the real-world list answered whole. Everything it does not name stays as it was.
 */
export interface MemoryChanges {
  readonly opinions?: readonly { readonly character: string; readonly score: number; readonly note: string; readonly act?: string }[];
  readonly grudges?: readonly { readonly character: string; readonly note: string; readonly act?: string }[];
  readonly dropOpinions?: readonly string[];
  readonly dropGrudges?: readonly string[];
  readonly hobby?: Memory['hobby'];
  readonly realWorld?: readonly string[];
}

/**
 * The rule the recap's memory changes are repaired with. The counts (`changesMost`, the caps) are held by `applyChanges`,
 * which trims and records them; a bound overshot by a little never costs the answer.
 */
export const CHANGES_RULE: Rule = {
  type: 'object',
  fields: {
    opinions: { type: 'list', optional: true, of: { type: 'object', fields: { character: text(CHARACTER_MOST), score: { type: 'number' }, note: { type: 'string', maxLength: 300 }, act: { type: 'string', maxLength: 64, optional: true } } } },
    grudges: { type: 'list', optional: true, of: { type: 'object', fields: { character: text(CHARACTER_MOST), note: { type: 'string', maxLength: 300 }, act: { type: 'string', maxLength: 64, optional: true } } } },
    dropOpinions: { type: 'list', optional: true, of: text(CHARACTER_MOST) },
    dropGrudges: { type: 'list', optional: true, of: text(CHARACTER_MOST) },
    hobby: { type: 'object', optional: true, fields: { name: text(MEMORY_MOST.hobbyName), since: text(40), from: text(120) } },
    realWorld: { type: 'list', optional: true, of: text(120) },
  },
};

/**
 * A memory with a recap's changes applied. Pure. A set replaces the entry for its character or adds one, stamped
 * `at: o.day`; its `act` stays only where `o.shown` holds it (else the entry stands without it and the drop is
 * recorded). Sets and drops together past `changesMost` keep the first ones, in the order opinions, grudges, drops, and
 * record one trim. A character not public is dropped and recorded as `repairMemory` does, a score is rounded and
 * clamped, and a list past its cap loses its oldest-set entries (an entry with no `at` is the oldest, and of one day an entry set in this run goes last). Every entry the
 * changes do not name is returned as it was. With no memory the base is empty, its hobby the changes' or a placeholder.
 */
export function applyChanges(
  memory: Memory | null,
  changes: MemoryChanges,
  o: { day: string; shown: ReadonlySet<string>; isPublic: (character: string) => boolean; caps: MemoryCaps; changesMost: number },
): { memory: Memory; trims: Trim[] } {
  const trims: Trim[] = [];
  const { wheelhouse: _gone, ...base } = memory ?? { hobby: changes.hobby ?? { name: 'none yet', since: o.day, from: 'nothing in particular' }, opinions: [], grudges: [], realWorld: [], marks: [] } as Memory;

  // The changes, in the order that decides which are kept: the index each had in its own list is its path.
  type Op =
    | { kind: 'opinion'; i: number; set: NonNullable<MemoryChanges['opinions']>[number] }
    | { kind: 'grudge'; i: number; set: NonNullable<MemoryChanges['grudges']>[number] }
    | { kind: 'dropOpinion'; character: string }
    | { kind: 'dropGrudge'; character: string };
  // Before counting: a character set twice in one list keeps its first set (recorded, as `repairMemory` does), and a drop of
  // a character neither held nor set (and public) in this list does nothing, so neither spends a slot. A set and a drop of the same
  // character end in the drop: drops come after sets, on purpose.
  const firstSets = <T extends { character: string }>(list: readonly T[] | undefined, name: string): { set: T; i: number }[] => {
    const seen = new Set<string>();
    const kept: { set: T; i: number }[] = [];
    (list ?? []).forEach((set, i) => {
      if (seen.has(set.character)) trims.push({ path: `${name}[${i}]`, predicate: 'uniqueCharacter', before: 1, after: 0 });
      else {
        seen.add(set.character);
        kept.push({ set, i });
      }
    });
    return kept;
  };
  const opinionSets = firstSets(changes.opinions, 'opinions');
  const grudgeSets = firstSets(changes.grudges, 'grudges');
  const drops = (list: readonly string[] | undefined, held: readonly { character: string }[], sets: readonly { set: { character: string } }[]): string[] =>
    [...new Set(list ?? [])].filter((c) => held.some((e) => e.character === c) || sets.some((s) => s.set.character === c && o.isPublic(c)));
  const ops: Op[] = [
    ...opinionSets.map(({ set, i }): Op => ({ kind: 'opinion', i, set })),
    ...grudgeSets.map(({ set, i }): Op => ({ kind: 'grudge', i, set })),
    ...drops(changes.dropOpinions, base.opinions, opinionSets).map((character): Op => ({ kind: 'dropOpinion', character })),
    ...drops(changes.dropGrudges, base.grudges, grudgeSets).map((character): Op => ({ kind: 'dropGrudge', character })),
  ];
  if (ops.length > o.changesMost) trims.push({ path: 'changes', predicate: `atMost(${o.changesMost})`, before: ops.length, after: o.changesMost });

  let opinions: Opinion[] = [...base.opinions];
  let grudges: Grudge[] = [...base.grudges];
  const fresh = new Set<object>(); // the entries set in this run
  const put = <T extends { character: string }>(list: T[], entry: T): T[] => {
    fresh.add(entry);
    const at = list.findIndex((e) => e.character === entry.character);
    if (at < 0) return [...list, entry];
    return list.map((e, i) => (i === at ? entry : e));
  };
  // The act is kept only when the day's record showed it; the entry stands either way.
  const cited = (path: string, act: string | undefined): { act?: string } => {
    if (act === undefined) return {};
    if (o.shown.has(act)) return { act };
    trims.push({ path: `${path}.act`, predicate: 'shownAct', before: 1, after: 0 });
    return {};
  };

  for (const op of ops.slice(0, o.changesMost)) {
    if (op.kind === 'opinion') {
      const path = `opinions[${op.i}]`;
      if (!o.isPublic(op.set.character)) {
        trims.push({ path, predicate: 'publicCharacter', before: 1, after: 0 });
        continue;
      }
      const score = Math.min(SCORE_MAX, Math.max(SCORE_MIN, Math.round(op.set.score)));
      if (score !== op.set.score) trims.push({ path: `${path}.score`, predicate: `between(${SCORE_MIN}, ${SCORE_MAX})`, before: op.set.score, after: score });
      opinions = put(opinions, { character: op.set.character, score, note: op.set.note, ...cited(path, op.set.act), at: o.day });
    } else if (op.kind === 'grudge') {
      const path = `grudges[${op.i}]`;
      if (!o.isPublic(op.set.character)) {
        trims.push({ path, predicate: 'publicCharacter', before: 1, after: 0 });
        continue;
      }
      grudges = put(grudges, { character: op.set.character, note: op.set.note, ...cited(path, op.set.act), at: o.day });
    } else if (op.kind === 'dropOpinion') opinions = opinions.filter((e) => e.character !== op.character);
    else grudges = grudges.filter((e) => e.character !== op.character);
  }

  // A list past its cap loses the entries set longest ago (none dated is the oldest; of the same day, one set in this run
  // is the newest and goes last, then the earlier in the list). Days are ISO strings, so they compare as strings.
  const older = (a: { e: { at?: string }; i: number }, b: { e: { at?: string }; i: number }): number => {
    const x = a.e.at ?? '';
    const y = b.e.at ?? '';
    if (x !== y) return x < y ? -1 : 1;
    const f = Number(fresh.has(a.e)) - Number(fresh.has(b.e));
    return f || a.i - b.i;
  };
  const cap = <T extends { at?: string }>(path: string, list: T[], max: number): T[] => {
    if (list.length <= max) return list;
    trims.push({ path, predicate: `atMost(${max})`, before: list.length, after: max });
    const drop = new Set(list.map((e, i) => ({ e, i })).sort(older).slice(0, list.length - max).map((x) => x.e));
    return list.filter((e) => !drop.has(e));
  };
  let realWorld: readonly string[] = changes.realWorld ?? base.realWorld;
  if (realWorld.length > o.caps.memoryRealWorld) {
    trims.push({ path: 'realWorld', predicate: `atMost(${o.caps.memoryRealWorld})`, before: realWorld.length, after: o.caps.memoryRealWorld });
    realWorld = realWorld.slice(0, o.caps.memoryRealWorld);
  }
  return {
    memory: {
      ...base,
      hobby: changes.hobby ?? base.hobby,
      opinions: cap('opinions', opinions, o.caps.memoryOpinions),
      grudges: cap('grudges', grudges, o.caps.memoryGrudges),
      realWorld,
      marks: base.marks,
    },
    trims,
  };
}
