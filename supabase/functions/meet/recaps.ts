/**
 * The recaps, run before the meeting (docs/plans/2026-12-04-staff-recap-plan.md, Task 6; design sections 5 and 7). Each persona in a posting office, the Boss included, in the roster's order and one at a time, writes
 * the end of its day: this file moves data between the database (`staff_day_record`, `staff_diary`, `apply_recap`, ...), the model and the engine's recap module (engine/system/recap.ts), which holds the weight, the
 * prompt and every bound. Nothing here is a rule of the game.
 *
 * **The window** is `[since, slot)`: `since` is where the persona's last written or quiet row ended (`staff_day_last`; a failed row is not one, so a failed day is read by the next), else the meeting's own first window;
 * never earlier than `CATCH_UP_DAYS` before the slot or the season's start, and never within a minute of the slot (a row's window ends after it starts).
 *
 * **A resumed run** (the same meeting id) skips a persona that already has its row (`staff_day_done`) before any read or call, so it never pays twice. The run's own record lists only the recaps this run made; the rows
 * themselves are the full account.
 *
 * **A quiet day makes no call.** The persona wrote no Act, left no note, drew no reaction and was answered by nobody: its row says so and everything stands. Only then are the persona's memory, diary, notes and the rest read.
 *
 * **A failure.** An answer the repair cannot save, a schema the provider refused, a prompt too long for the window and a transport failure after the models layer's own retries write the row `failed` (the persona's diary,
 * memory, stance and profile stay as they were) and the run goes on. A database error, a transport error and an unrecorded model call are facts about the infrastructure: thrown at once, as the meeting's parts loop throws them.
 *
 * Nothing private reaches a model: the record is built by a role that reads public relations only, and every character the answer names, by the
 * name its prompt showed, is checked against `public_characters`.
 */
import type { Instance, Persona } from '../../../engine/rules/types.ts';
import { ENGINE_DEFAULT_PRONOUNS, pronounsOr, taggedName, type PronounSet } from '../../../engine/rules/pronouns.ts';
import type { ArcRead } from '../../../engine/system/beats.ts';
import type { Career } from '../../../engine/system/career.ts';
import { CATCH_UP_DAYS } from '../../../engine/system/meeting.ts';
import type { Memory } from '../../../engine/system/memory.ts';
import type { Models } from '../../../engine/system/model.ts';
import type { PhaseAt } from '../../../engine/system/phases.ts';
import { phaseAt } from '../../../engine/system/phases.ts';
import { POSTING_OFFICES, type PostingOffice } from '../../../engine/system/pool.ts';
import {
  HISTORY_DAYS,
  RECAP_RULE,
  bossDid,
  characterNamed,
  dayWeight,
  namedPlays,
  ownActs,
  recapPrompt,
  diaryBodies,
  recordBodies,
  recapSchema,
  repairRecap,
  shownActs,
  shownIn,
  withCharacters,
  type BossDealings,
  type CrowdCounts,
  type DayRecord,
  type DiaryDay,
  type HistoryDay,
  type LooseEndFacts,
  type SeeOptions,
  type WeightFacts,
} from '../../../engine/system/recap.ts';
import type { Trim } from '../../../engine/system/validate.ts';
import { seeOf } from '../_shared/diary-reads.ts';
import { picturesOf } from '../_shared/pictures/words.ts';
import { DatabaseError, TransportError, type Db } from '../_shared/rpc.ts';
import { AnswerRejected, LEAST_ATTEMPT_MS, LedgerWriteFailed, NotSent } from '../_shared/models/index.ts';
import { TransportFailure } from '../_shared/models/transport.ts';

const DAY = 86_400_000;
/** The most tokens a recap's answer may take: an entry of six items, four loose ends, three changes and a profile come to well under this. */
export const RECAP_TOKENS = 3_500;
/**
 * How long a run may spend on recaps before the rest are deferred. The cron's `pg_net` call waits 150 s (migration 0047, `schedule_meeting`), which is also the free plan's wall clock, and one request carries the recaps and then
 * the meeting's parts (the moves part alone is up to 6 000 tokens, a strong-tier call): 150 s - 60 s leaves 90 s for the parts and the close where the recaps end on time, and the recaps of an ordinary day (a steady call each, seconds) fit well
 * inside 60 s. A persona left over writes no row, so its next window widens as a failed one's would, up to `CATCH_UP_DAYS`; so the run goes oldest-recap first (`runRecaps`), and the persona left over today is first tomorrow.
 * The budget is checked when a persona's recap starts; `RECAP_DEADLINE_MS` ends a call that began inside it.
 */
export const RECAP_BUDGET_MS = 60_000;
/**
 * When the recaps' calls must have ended, counted from the run's start (handler.ts sets it on their models): the budget and one shortest attempt, so a recap begun late in the budget can still be asked, and a provider
 * that hangs in the recaps leaves the meeting 50 seconds of its own for its parts (`MEETING_DEADLINE_MS`). A recap whose call there is no time to send is deferred, as one the budget never reached is.
 */
export const RECAP_DEADLINE_MS = RECAP_BUDGET_MS + LEAST_ATTEMPT_MS;
/** A persona's newest row that is not failed, as `staff_day_last` answers. */
type LastRow = { until: string; at: string };

/** Errors that are facts about the database or the ledger, never about the model: thrown at once. */
export const isInfrastructure = (e: unknown): boolean => e instanceof DatabaseError || e instanceof TransportError || e instanceof LedgerWriteFailed;

/** One persona's recap as the run's record keeps it. `predicate` says why a failed one failed; `trims` are the bounds the repair cut or dropped. */
export interface RecapRun {
  readonly staff: string;
  /** Absent on a deferred persona. */
  readonly weight?: 'quiet' | 'ordinary' | 'pivotal';
  /**
   * `done`: another run wrote this persona's row for this meeting between the check and the write. `deferred`: the run's budget was spent before this persona's turn or its call, so no row was written (it is not a `staff_days`
   * outcome) and the next window reads the day.
   */
  readonly outcome: 'written' | 'quiet' | 'failed' | 'done' | 'deferred';
  readonly predicate?: string;
  readonly trims?: readonly Trim[];
}

/** What `meeting_context()` holds that a recap reads. */
export interface RecapContext {
  readonly season: { readonly startsAt: number; readonly endsAt: number };
  readonly boss: string | null;
  readonly arc?: ArcRead;
}

export interface RecapArgs {
  readonly meeting: number;
  readonly slotAt: number;
  /** Where the meeting's own window starts (`windowStart` with the last good slot, as the digest's): the site's count is read over it. */
  readonly sinceAt: number;
  readonly context: RecapContext;
  /** The offices `pool_context` lists, by persona key. */
  readonly offices: Readonly<Record<string, string>>;
  /** The meeting's phase now: the phase at the window's start is compared with it. */
  readonly phase: PhaseAt;
  /** Whether the meeting is in the farewell window. */
  readonly farewell: boolean;
  /** The clock the meeting has, and the time it began (its `now`): with them, a persona that would start after `budgetMs` is deferred. Absent, there is no deadline. */
  readonly clock?: () => number;
  readonly startedAt?: number;
  readonly budgetMs?: number;
  /** The site's activity over the meeting's window (`siteReader`), shared with the run that holds the meeting so it is read once. Absent, the recaps make their own. */
  readonly site?: () => Promise<SiteActivity>;
}

export interface SiteActivity { readonly posts: number; readonly medianDay: number }

/** The site's public posts over the meeting's own window, read once however many ask: the recaps' weight and the run's cause both compare it with the median day. */
export function siteReader(db: Db, season: { readonly startsAt: number }, sinceAt: number, slotAt: number): () => Promise<SiteActivity> {
  let site: Promise<SiteActivity> | null = null;
  return () => (site ??= db.rpc<SiteActivity>('site_activity', { since: new Date(sinceAt).toISOString(), until: new Date(slotAt).toISOString(), season_start: new Date(season.startsAt).toISOString() }));
}

/**
 * Where a window of the meeting's own starts: the last good meeting's slot, else a day before the slot or the season's start; at most `CATCH_UP_DAYS` back, never before the season, and a minute before the slot at the
 * latest. The meeting's digest and a persona with no row of its own take it.
 */
export function windowStart(season: { readonly startsAt: number }, lastSlot: string | null, slotAt: number): number {
  const first = Math.max(season.startsAt, slotAt - DAY);
  const lastOk = lastSlot ? Date.parse(lastSlot) : null;
  return Math.min(Math.max(lastOk ?? first, slotAt - CATCH_UP_DAYS * DAY, season.startsAt), slotAt - 60_000);
}

/** A persona's newest written day as of `at` and its mood: what the Boss's meeting reads of a Mod, a member and itself after the recaps. */
export async function readDayAndMood(db: Db, key: string, at: string): Promise<{ day: DiaryDay | null; mood: string | null }> {
  const days = await db.rpc<DiaryDay[]>('staff_diary', { of_staff: key, days: 1, at });
  const mood = await db.rpc<string | null>('staff_mood_latest', { of_staff: key });
  return { day: days.at(-1) ?? null, mood: mood === null || mood === '' ? null : mood };
}

const totalOf = (c: CrowdCounts): number => c.excitedPositive + c.excitedNegative + c.calmPositive + c.boredNegative;

/** Who played each play on these posts, by the play's Act, as the board shows it (`post_plays`, at most 200 posts a call): the record names a card's player and gives no id. */
async function castersOf(db: Db, posts: readonly string[]): Promise<ReadonlyMap<string, string | null>> {
  const casters = new Map<string, string | null>();
  for (let i = 0; i < posts.length; i += 200) for (const p of (await db.rpc<{ plays: { id: string; character: string | null }[] }>('post_plays', { posts: posts.slice(i, i + 200) })).plays) casters.set(p.id, p.character);
  return casters;
}

/**
 * Runs every posting persona's recap for this meeting, the one whose last row (`staff_day_last`) is oldest first, a persona with no row before any, and roster order among ties, so a deadline never defers the same persona every
 * day and loses its older days to `CATCH_UP_DAYS`. Each outcome is pushed each outcome onto `into` as it is made (so a run that dies keeps the recaps it made on the record the close writes). A persona outside a
 * posting office (benched, waiting, or not on the roster's offices) is not asked.
 */
export async function runRecaps(db: Db, models: Models, tuned: Instance, a: RecapArgs, into: RecapRun[]): Promise<RecapRun[]> {
  const { settings } = tuned;
  const { season } = a.context;
  const slotIso = new Date(a.slotAt).toISOString();
  const instanceSet: PronounSet = pronounsOr(settings.pronouns, ENGINE_DEFAULT_PRONOUNS);
  const see = seeOf(tuned, a.slotAt);
  const bossPersona = tuned.system.roster.find((p) => p.key === a.context.boss);
  const caps = { threadsMost: settings.recap.threadsMost, postsMost: settings.recap.postsMost, repliesMost: settings.recap.repliesMost };
  // The meeting's own window, where the site's count is read from: once for the whole run (the run's own reader when it passes one), and only when a persona was not quiet. It may span several days after missed meetings, so `dayWeight` is given the site's posts
  // per day of it (posts over the whole days it holds, at least one), which compares like with like against the median day.
  const windowDays = Math.max(1, Math.floor((a.slotAt - a.sinceAt) / DAY));
  const siteActivity = a.site ?? siteReader(db, season, a.sinceAt, a.slotAt);

  // Each posting persona's last row is read once, here, and handed to its recap: the order is by that row's `at`, a persona with no row first, and the sort is stable so the roster's order settles ties.
  const posting: { persona: Persona; office: PostingOffice; last: LastRow | null }[] = [];
  for (const persona of tuned.system.roster) {
    const office = a.offices[persona.key];
    if (!(POSTING_OFFICES as readonly string[]).includes(office ?? '')) continue;
    posting.push({ persona, office: office as PostingOffice, last: await db.rpc<LastRow | null>('staff_day_last', { of_staff: persona.key }) });
  }
  posting.sort((x, y) => (x.last ? Date.parse(x.last.at) : -Infinity) - (y.last ? Date.parse(y.last.at) : -Infinity) || 0);

  for (const { persona, office, last } of posting) {
    if (await db.rpc<boolean>('staff_day_done', { meeting: a.meeting, of_staff: persona.key })) continue;
    // The deadline is checked before the persona's first read: a persona left over writes no row and its next window widens.
    if (a.clock && a.startedAt !== undefined && a.clock() - a.startedAt >= (a.budgetMs ?? RECAP_BUDGET_MS)) { into.push({ staff: persona.key, outcome: 'deferred' }); continue; }
    into.push(await oneRecap(persona, office, last));
  }
  return into;

  async function oneRecap(persona: Persona, office: PostingOffice, last: LastRow | null): Promise<RecapRun> {
    const key = persona.key;
    const since = windowStart(season, last?.until ?? null, a.slotAt);
    const sinceIso = new Date(since).toISOString();
    // What the Boss did to this persona since its last entry travels on the record: the standing word, a beat or allowance change, the rulings on its requests (`boss_dealings`).
    const record: DayRecord = { ...(await db.rpc<DayRecord>('staff_day_record', { of_staff: key, since: sinceIso, until: slotIso, caps })), boss: await db.rpc<BossDealings | null>('boss_dealings', { of_staff: key, since: sinceIso, at: slotIso }) };
    const word = !!record.boss?.word;
    const counts = record.crowd.counts;
    const window = { since: sinceIso, until: slotIso, counts };

    // What the weight reads, a quiet day first: it is decided by the record alone, and a quiet day reads nothing more.
    const facts: WeightFacts = { reactions: totalOf(counts), wrote: record.wrote, notes: record.notes, answered: record.answered, bossDid: bossDid(record.boss), phaseChanged: false, beatUnlocked: false, seasonBegan: false, farewell: false, sitePosts: 0, siteMedianDay: 0, history: [] };
    if (dayWeight(facts, settings) === 'quiet') {
      await db.rpc('apply_recap', { meeting: a.meeting, of_staff: key, day: { ...window, weight: 'quiet', outcome: 'quiet' }, memory: null, profile: null });
      return { staff: key, weight: 'quiet', outcome: 'quiet' };
    }

    const history = await db.rpc<HistoryDay[]>('staff_days_recent', { of_staff: key, at: slotIso, most: HISTORY_DAYS });
    const sitePart = await siteActivity();
    const unlocked = persona.key === a.context.boss && (a.context.arc?.beats ?? []).some((b) => b.unlockedAt != null && Date.parse(b.unlockedAt) >= since && Date.parse(b.unlockedAt) < a.slotAt);
    const phaseThen = phaseAt(season, since, settings, bossPersona).phase;
    const weight = dayWeight({
      ...facts, phaseChanged: phaseThen !== a.phase.phase, beatUnlocked: unlocked, seasonBegan: season.startsAt >= since && season.startsAt < a.slotAt, farewell: a.farewell,
      sitePosts: sitePart.posts / windowDays, siteMedianDay: sitePart.medianDay, history: history.map((d) => d.counts),
    }, settings);

    let memory = await db.rpc<Memory | null>('staff_memory_latest', { staff: key });
    if (memory === null && persona.inheritsMemoryOf) memory = await db.rpc<Memory | null>('staff_memory_latest', { staff: persona.inheritsMemoryOf });
    const diary = await db.rpc<DiaryDay[]>('staff_diary', { of_staff: key, days: settings.recap.diaryDays, at: slotIso });
    const loose = await db.rpc<LooseEndFacts[]>('staff_loose_ends', { of_staff: key, at: slotIso, days: settings.recap.looseEndDays });
    const notes = await db.rpc<string[]>('staff_notes_recent', { of_staff: key, since: last ? new Date(Date.parse(last.at)).toISOString() : null, most: settings.pool.notesRead });
    const career = await db.rpc<Career>('staff_career', { of_staff: key });
    // Every character the prompt names: those of its memory and of its record (the answers to its Acts, the posts shown in its threads).
    const mentioned = [...new Set([
      ...(memory ? [...memory.opinions.map((o) => o.character), ...memory.grudges.map((g) => g.character)] : []),
      ...record.acts.flatMap((x) => x.answers.map((r) => r.character)),
      ...record.threads.flatMap((t) => t.shown.map((p) => p.character)),
    ])];
    const faces = mentioned.length ? await db.rpc<Record<string, { name: string; pronouns: PronounSet | null }>>('character_faces', { ids: mentioned }) : {};
    const face = (id: string) => { const f = faces[id] ?? faces[id.toLowerCase()]; return f ? { name: f.name.slice(0, 60), pronouns: pronounsOr(f.pronouns, instanceSet) } : null; };
    const names = (id: string): string => { const f = face(id); return f ? taggedName(f.name, f.pronouns) : 'someone'; };

    const { system, message } = recapPrompt({
      ...see, pictures: await picturesOf(db, [...recordBodies(record), ...diaryBodies(diary)]),
      persona, office, offices: tuned.system.offices, realWorld: tuned.system.realWorld, pronouns: pronounsOr(persona.pronouns, instanceSet), career, record, memory, diary, loose,
      stance: diary.at(-1) ?? null, history, notes, notesRead: settings.pool.notesRead, limits: settings.recap, names, word,
    });

    // The record names a card's player and gives no id, so who played its cards is read here, before the call: a read that fails after it would lose a paid answer, and a play may leave the board while the model answers.
    const plays = namedPlays(record, see, persona.name);
    const showed = shownIn({ record, diary, memory, see, self: persona.name, face, casters: plays.length ? await castersOf(db, [...new Set(plays.map((p) => p.post))]) : new Map() });

    const failed = (predicate: string): RecapRun => ({ staff: key, weight, outcome: 'failed', predicate });
    let answered;
    try {
      answered = await models.chat({
        duty: 'recap', tier: weight === 'pivotal' ? 'strong' : 'steady', staff: key, meeting: a.meeting,
        system, messages: [{ role: 'user', content: message }], schema: recapSchema({ word }), rules: RECAP_RULE, maxTokens: RECAP_TOKENS,
      });
    } catch (e) {
      if (isInfrastructure(e)) throw e;
      if (e instanceof NotSent) return { staff: key, outcome: 'deferred' };
      // Retries exhausted, an answer that could not be used, a schema the provider refused or a prompt too long: the day is failed and the next window reads it.
      if (e instanceof AnswerRejected) return await fail(failed(e.predicate));
      if (e instanceof TransportFailure) return await fail(failed('transport'));
      throw e;
    }

    // Each character the answer names is looked for among those its prompt showed.
    const answer = withCharacters(answered.value, (raw) => characterNamed(raw, showed, memory));
    const ids = [...new Set(answer.named.flatMap((n) => (n.id === null ? [] : [n.id.toLowerCase()])))];
    const publicNow = new Set(ids.length ? (await db.rpc<string[]>('public_characters', { ids })).map((x) => x.toLowerCase()) : []);
    // A loose end's Act is the persona's own, and so is an `about` (apply_recap refuses any other): the repair holds that one rule, and the loose ends' Acts count as shown, so a persona that carries one may cite it too.
    const carried = new Set(loose.map((e) => e.act));
    const repaired = repairRecap(answer.value, {
      shown: new Set([...shownActs(record), ...carried]), own: ownActs(record), carried, isPublic: (id) => publicNow.has(id.toLowerCase()),
      settings, day: slotIso.slice(0, 10), memory, word,
    });
    if (!repaired.ok) return await fail(failed(repaired.predicate));
    const wrote = await db.rpc<boolean>('apply_recap', {
      meeting: a.meeting, of_staff: key,
      day: { ...window, weight, outcome: 'written', stance: repaired.stance, about: repaired.about, reason: repaired.reason, entry: repaired.entry, loose: repaired.loose,
        // The answer to the Boss's word, with the meeting that wrote it: only where a word stood and the answer gave one.
        ...(record.boss?.word && repaired.word ? { word: { meeting: record.boss.word.meeting, ...repaired.word } } : {}) },
      memory: repaired.memory ?? null, profile: repaired.profile ?? null,
    });
    // False: another run of this meeting wrote this persona's row first (the apply keeps the first), so this answer was paid for and not kept.
    return { staff: key, weight, outcome: wrote === false ? 'done' : 'written', ...(repaired.trims.length ? { trims: repaired.trims } : {}) };

    /** A failed day's row, written whatever the weight, with the window and counts it read. */
    async function fail(run: RecapRun): Promise<RecapRun> {
      await db.rpc('apply_recap', { meeting: a.meeting, of_staff: key, day: { ...window, weight, outcome: 'failed' }, memory: null, profile: null });
      return run;
    }
  }
}
