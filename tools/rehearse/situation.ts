/**
 * Holds a saved staff meeting again (docs/plans/2026-12-28-staff-meeting-plan.md, Task 2). `runMeeting` reads everything through `db.rpc`, so the meeting is held by the real
 * code, with a `Db` that answers from the saved meeting (engine/rehearsal/situation.ts). Each answer has the shape of its SQL function in supabase/migrations. A function this
 * file does not know throws, naming itself, so a meeting that starts reading something new fails here and is not held with a section quietly empty. Every answer is a copy.
 *
 * **What a saved meeting does not hold, answered with the real function's own empty, never invented.** So these are missing from a held meeting's prompt, however full the
 * real one was:
 *   - `meeting_context`: the arc (no beat, nothing held back), the plot so far, the lead-ins, the handoff facts, a predecessor's handoff, a standing nomination, the moves
 *     awaiting an inheritance, the rules in force, and which characters are capped or held by a group move.
 *   - `character_groups`: no character's group.
 *   - `staff_word_answers`: no answer to the Boss's last word. `staff_mood_latest`: no mood. `site_activity`: no posts (it only bears on whether a meeting is held).
 *   - `staff_notes_recent` and the other reads a recap makes: never asked, since `staff_day_done` answers that each recap is written already, so none is paid for.
 *   - `instance_settings`: the instance's own numbers, not what an admin has tuned on the deployed board.
 *   - `order_unspent`: not saved. A Mod is taken to have spent none of its last allowance.
 *
 *   - `trophy_award_facts`: who has a given trophy. The database names holders for belts only, and the bare keys in a saved `given` name nobody, so no trophy is answered as
 *     already given: a repeat award of a trophy that is no belt is not caught.
 *   - `digest_boss_reactions` with a swapped Boss: the saved ones are on the saved Boss's posts, and the new one's are not saved, so none are answered.
 *
 * **A swapped Boss keeps the careers as saved**: nothing adds the chair to the new Boss's or takes it from the old one's, so each reads of its own past as it did. **A Mod's
 * allowance is taken as unspent** (above), so the prompt says it returns to the Boss's bank.
 *
 * Read as of the meeting's slot, as the real functions were then: the diary's days, and the careers, which were saved after all four meetings (a record that begins after the
 * slot is left out, and one that ends after it is still open). A persona whose saved career begins after the slot is not offered as a successor. The meeting is held whatever its cause was (`meeting_cause_facts` says no earlier meeting closed). Feeds and
 * the calendar answer nothing, and the clock stands at the slot.
 */
import { careerAt, type BoardFacts, type Situation } from '../../engine/rehearsal/situation.ts';
import type { Instance } from '../../engine/rules/types.ts';
import type { Career } from '../../engine/system/career.ts';
import { DIGEST_PARTS } from '../../engine/system/digest.ts';
import type { Models } from '../../engine/system/model.ts';
import { runMeeting } from '../../supabase/functions/meet/core.ts';
import type { Db } from '../../supabase/functions/_shared/rpc.ts';

export interface HeldMeeting {
  readonly situation: string;
  readonly boss: string;
  /** `runMeeting`'s own status; `failed` where it threw. */
  readonly status: string;
  /** What apply_meeting was given; null where it was never called. */
  readonly payload: Readonly<Record<string, any>> | null;
  /** Why the meeting is not `ok`; null where it is. */
  readonly error: string | null;
  /** The record the row closed with where apply_meeting was never called (fail_meeting's): a failed meeting's parts and trims. */
  readonly closed?: Readonly<Record<string, any>>;
  /** Set where `runMeeting` threw: a fault of the run, not something the model's answers did. */
  readonly threw?: true;
}

interface Order { readonly boards?: readonly string[]; readonly allowance?: number; readonly order?: string | null }
interface Day { readonly day?: readonly { readonly slot: string }[]; readonly looseEnds?: readonly unknown[] }
interface Board { readonly id: string; readonly name: string }
interface Pitch { readonly at: string; readonly state: string }

export interface StandIn {
  readonly db: Db;
  /** The Boss in the chair. */
  readonly boss: string;
  /** What apply_meeting was given, once it has been. */
  readonly applied: () => Record<string, any> | null;
  /** The record fail_meeting was given, once it has been. */
  readonly closed: () => Record<string, any> | null;
}

/**
 * Who holds which office, and whose order row is whose. With `boss` another than the saved one the two offices swap, and the order rows with them, since an order and its boards
 * belong to the office; one named who holds no office takes the chair, and the saved Boss becomes a member.
 */
function seated(situation: Situation, boss: string): { offices: Record<string, string>; orders: Record<string, unknown> } {
  const offices: Record<string, string> = { ...situation.offices };
  const orders: Record<string, unknown> = { ...situation.orders };
  const was = situation.boss;
  if (boss !== was) {
    offices[was] = offices[boss] ?? 'member';
    offices[boss] = 'boss';
    for (const [to, from] of [[was, boss], [boss, was]] as const) {
      if (situation.orders[from] === undefined) delete orders[to];
      else orders[to] = situation.orders[from];
    }
  }
  return { offices, orders };
}

/** Monday 00:00 UTC of the week `at` falls in, as `pitches_left` counts a week. */
function weekOf(at: number): number {
  const d = new Date(at);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
}

const WEEK = 7 * 86_400_000;

/** `heldBack` is the kinds the Boss's arc holds back, which a saved meeting does not say; left out, none. */
export function standIn(o: { situation: Situation; facts: BoardFacts; instance: Instance; boss?: string; heldBack?: readonly string[] }): StandIn {
  const { situation: s, facts, instance } = o;
  const boss = o.boss ?? s.boss;
  const { offices, orders } = seated(s, boss);
  const slot = Date.parse(s.slot);
  let applied: Record<string, any> | null = null;
  let closed: Record<string, any> | null = null;
  const list = <T>(key: string): readonly T[] => ((s.digest[key] as { list?: readonly T[] } | undefined)?.list ?? []);
  const days = (staff: unknown): Day => (s.days[String(staff)] ?? {}) as Day;
  const ids = (given: unknown): string[] => (Array.isArray(given) ? given.map((x) => String(x).toLowerCase()) : []);
  const characters = new Map(s.characters.map((c) => [c.id.toLowerCase(), c]));

  /** Whether a persona had a seat or had led by the slot, as far as its saved career says; one with no saved career is taken to have. */
  const onStaff = (key: string): boolean => {
    const career = facts.careers[key] as Career | undefined;
    const since = [...(career?.led ?? []), ...(career?.offices ?? [])].map((r) => Date.parse(r.since));
    return since.length === 0 || since.some((at) => at < slot);
  };

  /** `meeting_context`: the boards are the digest's own (the same open boards that are not The System's), by name; the Mods are the personas in the mod office, by key. */
  const context = () => ({
    season: s.season,
    boss,
    arc: { beats: [], heldBack: o.heldBack ?? [] },
    plot: { last: null, initiatives: [] },
    leadIns: [],
    handoffFacts: null,
    predecessor: null,
    nomination: null,
    lastSlot: s.since,
    boards: list<Board>('boards').map((b) => ({ id: b.id, name: b.name })).sort((a, b) => a.name.localeCompare(b.name, 'en') || a.id.localeCompare(b.id, 'en')).slice(0, 50),
    // boss_roster's order is the instance's roster, and it lists only who is on staff.
    successors: instance.system.roster.map((p) => p.key).filter((key) => key !== boss && onStaff(key)),
    inheritanceDue: [],
    mods: Object.keys(offices).filter((key) => offices[key] === 'mod').sort().map((key) => {
      const row = orders[key] as Order | undefined;
      return { key, since: s.since, allowance: row?.allowance ?? 0, granted: row?.allowance ?? null, boards: row?.boards ?? [], order: row?.order ?? null };
    }),
    rules: [],
    groups: { conferred: facts.conferred, characters: [] },
    machine: facts.machine,
  });

  const answers: Readonly<Record<string, (args: Record<string, unknown>) => unknown>> = {
    instance_settings: () => ({ economy: instance.settings.economy, systemEnabled: true }),
    begin_meeting: () => ({ status: 'begun', meeting: s.meeting ?? 1 }),
    meeting_context: context,
    pool_context: () => ({ season: s.season, boss, predecessor: null, offices, characters: {}, boards: {}, lockouts: [] }),
    staff_day_last: () => null,
    staff_day_done: () => true,
    meeting_cause_facts: () => ({ lastOk: null, waiting: (s.digest['requests'] as { requestsWaiting?: number } | undefined)?.requestsWaiting ?? 0, defied: [] }),
    site_activity: () => ({ posts: 0, medianDay: 0 }),
    close_unheld: () => ({ status: 'closed', meeting: s.meeting ?? 1 }),
    fail_meeting: (a) => {
      closed = structuredClone((a['record'] ?? {}) as Record<string, any>);
      return { status: 'closed' };
    },
    digest_characters: (a) => ids(a['ids']).flatMap((id) => characters.get(id) ?? []),
    staff_memory_latest: (a) => s.memory[String(a['staff'])] ?? null,
    staff_career: (a) => careerAt(facts.careers[String(a['of_staff'])] as Career | undefined, slot),
    bank_now: () => s.bank,
    staff_diary: (a) => (days(a['of_staff']).day ?? []).filter((d) => Date.parse(d.slot) < Date.parse(String(a['at']))).slice(-Number(a['days'])),
    staff_loose_ends: (a) => days(a['of_staff']).looseEnds ?? [],
    staff_mood_latest: () => null,
    staff_word_answers: () => ({}),
    pitches_left: (a) => {
      const starts = weekOf(Date.parse(String(a['at'])));
      const written = list<Pitch>('pitches').filter((p) => p.state === 'written' && Date.parse(p.at) >= starts && Date.parse(p.at) < starts + WEEK).length;
      return Math.max(0, Math.floor(instance.settings.pool.pitchesWeekly) - written);
    },
    pitch_boards: () => facts.pitchBoards,
    character_groups: () => [],
    boss_trophies: () => [...(s.trophies as readonly { key: string }[])].sort((a, b) => a.key.localeCompare(b.key, 'en')),
    public_characters: (a) => ids(a['ids']).filter((id) => characters.has(id)).sort(),
    trophy_award_facts: (a) => {
      const named = (a['awards'] as readonly { character: string }[]).map((x) => x.character.toLowerCase());
      return { barred: named.filter((id) => characters.get(id)?.staff !== false), given: [] };
    },
    apply_meeting: (a) => {
      applied = structuredClone(a['payload'] as Record<string, any>);
      return { status: 'applied' };
    },
  };
  for (const part of DIGEST_PARTS) {
    (answers as Record<string, () => unknown>)[part.fn] = () => {
      const saved = part.fn === 'digest_boss_reactions' && boss !== s.boss ? { list: [], named: [] } : s.digest[part.key];
      if (saved === undefined) throw new Error(`the saved meeting "${s.key}" has no digest part "${part.key}"`);
      return saved;
    };
  }

  const db: Db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      if (!Object.hasOwn(answers, fn)) throw new Error(`the stand-in database has no ${fn}`);
      return structuredClone(answers[fn]!(args)) as T;
    },
  };
  return { db, boss, applied: () => applied, closed: () => closed };
}

const noFeed = (async () => new Response('', { status: 200 })) as unknown as typeof fetch;

/** No deadline is set here: `handler.ts` sets one on the models it builds, so a held meeting has only what its models have. */
export async function playMeeting(o: { situation: Situation; facts: BoardFacts; instance: Instance; models: Models; boss?: string; heldBack?: readonly string[] }): Promise<HeldMeeting> {
  const stand = standIn(o);
  const held = (status: string, error: string | null): HeldMeeting => {
    const closed = stand.closed();
    return { situation: o.situation.key, boss: stand.boss, status, payload: stand.applied(), error, ...(closed ? { closed } : {}) };
  };
  try {
    const at = Date.parse(o.situation.slot);
    const outcome = await runMeeting(stand.db, o.models, o.instance, o.situation.slot, () => at, noFeed, {}, o.models);
    return held(outcome.status, outcome.status === 'ok' ? null : 'error' in outcome ? outcome.error : `the meeting closed ${outcome.status}`);
  } catch (e) {
    return { ...held('failed', e instanceof Error ? e.message : String(e)), threw: true };
  }
}
