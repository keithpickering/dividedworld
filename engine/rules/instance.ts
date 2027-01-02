/**
 * What makes an instance whole: the checks the engine runs on what an instance hands it,
 * before it is trusted to settle anything. Each returns problems as sentences; [] is whole.
 */
import { ACT_KINDS, ALIGNMENTS, QUADRANTS } from './types.ts';
import { LOCAL_PREFIX } from './emoji.ts';
import { barWordsProblems, groupsProblems } from './groups.ts';
import { providersProblems } from './providers.ts';
import { ALERT_KINDS } from './alerts.ts';
import { JOBS } from './jobs.ts';
import type { AnonymousPoster, Beat, DeveloperPersona, EconomyRead, Instance, Persona, ReactionKind, Settings, QuizQuestion, ServerContent, Span, StockLines, SystemContent } from './types.ts';
import { calendarProblems } from '../system/calendar.ts';
import { DIGEST_MOST } from '../system/digest.ts';
import { CATCH_UP_DAYS } from '../system/meeting.ts';
import { BEAT_KEY, conditionProblem, dueProblem } from '../system/conditions.ts';
import { ANNOUNCE_MOST, LEAD_IN_BRIEF_MOST, MOOD_MOST, PITCH_MOST, PUSH_MOST } from '../system/beats.ts';
import { MOVE_KINDS } from '../system/moves.ts';
import { DUTIES } from '../system/duties.ts';
import { ADOPTION_LINE_MOST } from '../system/adoption.ts';
import { CONCESSION_MOST } from '../system/quiz.ts';
import { CHATTER_WORDS_MOST } from '../system/chatter.ts';
import { spriteProblems, type Sprite } from '../system/sprites.ts';
import { ANNOUNCING_MOST } from '../system/prompt.ts';
import { PHASES, PHASE_CAPS, PHASE_KEYS } from '../system/phases.ts';
import { POSTING_OFFICES, TRIGGERS as POOL_TRIGGERS } from '../system/pool.ts';
import { paceProblem } from '../system/summons.ts';
import { PRONOUN_FORMS, STAFF_TOKENS, STOCK_LINE_KEYS, STOCK_LINE_TOKENS } from '../system/stock.ts';
import { pronounProblems } from './pronouns.ts';
import { BEYOND_POST, DISCIPLINE_KINDS, GIMMICK_KINDS, INT4_MAX, PLAYS, RARITIES, REACHES, TRIGGERS, atOrBelow, faceUpOnly, inPrint, instant, spanMs, withheld } from './cards.ts';
import type { CardRules, Rarity } from './cards.ts';
import { isFixed, type Pull, type SlotSeed } from './packs.ts';
import { eventRarity, type EventLine } from './cosmetics.ts';

/**
 * What a Mod Bot's bribe may cost, in hundredths of an orb, for every bot in every instance: dear enough to be a
 * choice, cheap enough that a character can pay it from a wallet.
 */
export const BRIBE_BOUNDS = { least: 25, most: 500 } as const;

const SPAN_UNITS: readonly Span['unit'][] = ['day', 'week', 'month'];
/** A card's time up may count hours: a use card for a day and a half. So may how long a poll lasts (`pollLastsMin`, `pollLastsMax`); no other setting does. */
const LASTS_UNITS: readonly Span['unit'][] = ['hour', ...SPAN_UNITS];
/** A grace may be minutes long (editGrace), and so may presence's window; nothing else is. */
const GRACE_UNITS: readonly Span['unit'][] = ['minute', ...SPAN_UNITS];
/** The most of a unit a span counts, as settings_spans_hold (0007) holds it: past any instance's life, inside span_interval's integer. */
export const SPAN_MOST = 1000;
const isWhole = (n: unknown, min: number): n is number => Number.isSafeInteger(n) && (n as number) >= min;
const isSpan = (s: unknown, units: readonly Span['unit'][] = SPAN_UNITS): s is Span =>
  typeof s === 'object' && s !== null && units.includes((s as Span).unit) && isWhole((s as Span).count, 1) && (s as Span).count <= SPAN_MOST;
/**
 * Five fields of numbers, `*`, ranges, lists and steps, each inside its own range (minute,
 * hour, day of month, month, day of week with 0 and 7 both Sunday): what pg_cron and every
 * other cron read. Names (MON, JAN) are refused on purpose, so the setting reads one way only.
 */
const CRON_RANGES: readonly (readonly [number, number])[] = [[0, 59], [0, 23], [1, 31], [1, 12], [0, 7]];
function cronFieldOk(field: string, [lo, hi]: readonly [number, number]): boolean {
  return field.split(',').every((part) => {
    const m = /^(\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/.exec(part);
    if (!m) return false;
    if (m[4] !== undefined && Number(m[4]) < 1) return false;
    if (m[1] === '*') return true;
    const a = Number(m[2]);
    const b = m[3] === undefined ? a : Number(m[3]);
    return a >= lo && b <= hi && a <= b;
  });
}
const isCron = (v: unknown): boolean => {
  if (typeof v !== 'string') return false;
  const fields = v.trim().split(/\s+/);
  return fields.length === 5 && fields.every((f, i) => cronFieldOk(f, CRON_RANGES[i]!));
};

/** An object of named numbers: the economy's shape, and a card's screen settings'. */
function namedNumbers(v: unknown): string | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return 'an object of named numbers';
  const bad = Object.entries(v).filter(([, n]) => typeof n !== 'number' || !Number.isFinite(n)).map(([k]) => k);
  return bad.length ? `an object of named numbers, and ${bad.map((k) => `"${k}"`).join(', ')} is not a number` : null;
}

/**
 * The hints setting (engine/rules/hints.ts): a least of whole reactions, a share above one half (so no two quadrants can both
 * lead), a split of at most one half (both sides cannot each hold more than half), and a window that may count minutes.
 */
function hintsRule(v: unknown): string | null {
  const shape = 'an object giving least (a whole number of reactions, at least 1), share (above 0.5, at most 1), split (above 0, at most 0.5) and window (a span: a unit of minute, day, week or month and a whole count from 1 to 1000)';
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return shape;
  const h = v as Record<string, unknown>;
  const num = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);
  return isWhole(h.least, 1) && num(h.share) && h.share > 0.5 && h.share <= 1 && num(h.split) && h.split > 0 && h.split <= 0.5 && isSpan(h.window, GRACE_UNITS) ? null : shape;
}

/** The toast defaults: a list of alert kinds, each named once (none at all is a choice: nothing toasts until a player says so). */
function toastDefaultsRule(v: unknown): string | null {
  const shape = `a list of the kinds of alert that toast (${ALERT_KINDS.join(', ')}), each named once`;
  if (!Array.isArray(v)) return shape;
  const unknown = v.filter((k) => !(ALERT_KINDS as readonly unknown[]).includes(k));
  if (unknown.length) return `${shape}; ${unknown.map((k) => JSON.stringify(k)).join(', ')} ${unknown.length === 1 ? 'is' : 'are'} not one`;
  return new Set(v).size === v.length ? null : `${shape}; one is named twice`;
}

/** The phases setting: each phase holds its numbers as whole numbers, at least 1. */
function phasesRule(v: unknown): string | null {
  const shape = 'an object of honeymoon, reign and meltdown, each holding its numbers (honeymoon and meltdown also their days) as whole numbers, at least 1';
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return shape;
  const given = v as Record<string, Record<string, unknown> | undefined>;
  for (const p of PHASES) {
    const phase = given[p];
    if (typeof phase !== 'object' || phase === null || Array.isArray(phase)) return `${shape}; "${p}" is missing`;
    for (const key of PHASE_KEYS[p]) if (!isWhole(phase[key], 1)) return `${shape}; "${p}.${key}" is not`;
    const extra = strayAt(phase, `phases.${p}`);
    if (extra !== undefined) return `${shape}; "${p}.${extra}" is not a number a phase holds`;
  }
  return null;
}
/** The recap settings (the staff recap design, sections 1, 4 and 7): each factor a number above 1, every other field a whole number, the ceilings below. SQL's settings_held holds the same, in the same words. */
const RECAP_FACTORS = ['pivotalSiteFactor', 'pivotalCrowdFactor'] as const;
const RECAP_WHOLE: { readonly [k: string]: number | undefined } = { pivotalCrowdLeast: undefined, diaryDays: 30, itemsMost: 12, looseEndsMost: 8, changesMost: 10, looseEndDays: 30, threadsMost: undefined, postsMost: undefined, repliesMost: undefined };
function recapRule(v: unknown): string | null {
  const shape = 'an object of pivotalSiteFactor and pivotalCrowdFactor, each a number above 1, and of pivotalCrowdLeast, diaryDays, itemsMost, looseEndsMost, changesMost, looseEndDays, threadsMost, postsMost and repliesMost, each a whole number, at least 1 (diaryDays and looseEndDays at most 30, itemsMost at most 12, looseEndsMost at most 8, changesMost at most 10)';
  if (!isPlain(v)) return shape;
  for (const k of RECAP_FACTORS) if (typeof v[k] !== 'number' || !(v[k] > 1)) return `${shape}; "${k}" is not`;
  for (const [k, most] of Object.entries(RECAP_WHOLE)) if (!isWhole(v[k], 1) || (most !== undefined && v[k] > most)) return `${shape}; "${k}" is not`;
  return null;
}
const whole = (min: number, what: string, most?: number) => (v: unknown): string | null => (isWhole(v, min) && (most === undefined || v <= most) ? null : `a whole number of ${what}, at least ${min}${most === undefined ? '' : ` and at most ${most}`}`);

/** A setting that gives each reach beyond a post (character, thread, board) one value, and nothing else. */
function perReach(path: 'reachRarity' | 'reachLasts', holds: (v: unknown) => boolean, shape: string) {
  return (v: unknown): string | null => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return shape;
    const given = v as Record<string, unknown>;
    return strayAt(given, path) === undefined && BEYOND_POST.every((r) => r in given && holds(given[r])) ? null : shape;
  };
}

/**
 * The pool's settings (`Settings.pool`): exactly the fields of PoolSettings, each held as its own words say. Mirrors `setting_pool` in
 * supabase/migrations/0077_settings_held.sql, and supabase/tests/0079-settings-held.sql lists its poisons and goods.
 */
const POOL_WHOLE = { weekly: 1, threadsWeekly: 0, pitchesWeekly: 0, priorityDays: 1, notesRead: 1, chatterThreadPosts: 1 } as const;
const POOL_KEYS = [...Object.keys(POOL_WHOLE), 'holdback', 'cardRarityMost', 'strengths', 'sessions', 'turns', 'charsPerDay', 'readMost', 'chatterCron', 'backoff'].sort();
/** A whole number from `least` to `most`. */
const inRange = (n: unknown, least: number, most: number): n is number => isWhole(n, least) && n <= most;
/** The bounds of a persona's visits (`pool.sessions`, and a persona's `habits`): visits a day, minutes a visit, and the hours of the day. */
export const SESSION_BOUNDS = { perDay: { least: 0, most: 8 }, minutes: { least: 10, most: 180 }, hour: { least: 0, most: 23 } } as const;
/** `minutes` is `{ least, most }`, whole, inside the bounds, the least not above the most. */
const minutesHeld = (m: unknown): boolean => {
  if (typeof m !== 'object' || m === null || Array.isArray(m)) return false;
  const o = m as Record<string, unknown>;
  const { least, most } = SESSION_BOUNDS.minutes;
  return strayAt(o, 'pool.sessions.minutes') === undefined && inRange(o.least, least, most) && inRange(o.most, least, most) && (o.least as number) <= (o.most as number);
};
/** What `pool.turns` holds, as the migration's `setting_pool` does. */
const turnsHeld = (t: unknown): boolean => {
  if (typeof t !== 'object' || t === null || Array.isArray(t)) return false;
  const o = t as Record<string, unknown>;
  return strayAt(o, 'pool.turns') === undefined && inRange(o.waitHours, 1, 168) && inRange(o.perThread, 1, 6) && inRange(o.perSession, isWhole(o.perThread, 1) ? o.perThread : 1, 12);
};
/** What `pool.sessions` holds, as the migration's `setting_pool` does. */
const sessionsHeld = (x: unknown): boolean => {
  if (typeof x !== 'object' || x === null || Array.isArray(x)) return false;
  const o = x as Record<string, unknown>;
  const w = o.waking;
  if (strayAt(o, 'pool.sessions') !== undefined || !inRange(o.perDay, SESSION_BOUNDS.perDay.least, SESSION_BOUNDS.perDay.most) || !minutesHeld(o.minutes)) return false;
  if (typeof w !== 'object' || w === null || Array.isArray(w) || strayAt(w as Record<string, unknown>, 'pool.sessions.waking') !== undefined) return false;
  const { from, to } = w as Record<string, unknown>;
  return inRange(from, SESSION_BOUNDS.hour.least, SESSION_BOUNDS.hour.most) && inRange(to, SESSION_BOUNDS.hour.least, SESSION_BOUNDS.hour.most);
};
/** The fields a persona's `habits` knows: a persona's, not the settings', so not in SETTING_FIELDS. */
export const HABIT_FIELDS: readonly string[] = ['perDay', 'minutes', 'hours'];
/** A persona's habits, or the words of what is wrong: the pool's bounds, with `hours` a non-empty list of whole hours, none twice. */
export function habitsProblem(h: unknown): string | null {
  if (typeof h !== 'object' || h === null || Array.isArray(h)) return 'habits are not an object';
  const o = h as Record<string, unknown>;
  const stray = Object.keys(o).find((k) => !HABIT_FIELDS.includes(k));
  if (stray !== undefined) return `"${stray}" is not one of the habits (${HABIT_FIELDS.join(', ')})`;
  if (o.perDay !== undefined && !inRange(o.perDay, SESSION_BOUNDS.perDay.least, SESSION_BOUNDS.perDay.most)) return `perDay is not a whole number from ${SESSION_BOUNDS.perDay.least} to ${SESSION_BOUNDS.perDay.most}`;
  if (o.minutes !== undefined && !minutesHeld(o.minutes)) return `minutes is not a least and a most, whole, from ${SESSION_BOUNDS.minutes.least} to ${SESSION_BOUNDS.minutes.most}, the least not above the most`;
  if (o.hours !== undefined) {
    const hours = o.hours;
    if (!Array.isArray(hours) || hours.length < 1 || !hours.every((n) => inRange(n, SESSION_BOUNDS.hour.least, SESSION_BOUNDS.hour.most))) return `hours is not a list of one or more whole UTC hours from ${SESSION_BOUNDS.hour.least} to ${SESSION_BOUNDS.hour.most}`;
    if (new Set(hours).size !== hours.length) return 'hours names an hour twice';
  }
  return null;
}
/** What `pool.backoff` holds, as the migration's `setting_pool` does: exactly `keep`, above 0 and at most 1. The database also accepts a row without it, for the release that writes it (the release-order design). */
const backoffHeld = (b: unknown): boolean => {
  if (typeof b !== 'object' || b === null || Array.isArray(b)) return false;
  const o = b as Record<string, unknown>;
  return strayAt(o, 'pool.backoff') === undefined && typeof o.keep === 'number' && o.keep > 0 && o.keep <= 1;
};
function poolRule(v: unknown): string | null {
  const shape = 'an object giving weekly, priorityDays, notesRead and chatterThreadPosts (whole numbers, at least 1), threadsWeekly (a whole number, at least 0), pitchesWeekly (a whole number from 0 to 7), holdback (from 0 to 0.5), cardRarityMost (common, uncommon, rare or legendary), strengths (a whole number, at least 1, for each of ' + POOL_TRIGGERS.filter((t) => t !== 'chain' && t !== 'mentioned').join(', ') + ', and optionally chain and mentioned) sessions (perDay, a whole number from 0 to 8; minutes, least and most, whole, from 10 to 180, the least not above the most; waking, from and to, whole UTC hours from 0 to 23), turns (waitHours, a whole number from 1 to 168; perThread, from 1 to 6; perSession, from perThread to 12), charsPerDay (a whole number from 0 to 20,000,000), readMost (a whole number from 1,000 to 200,000), chatterCron (a five-field cron expression, each field inside its range) and backoff (an object of exactly keep, a number above 0 and at most 1)';
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return shape;
  const given = v as Record<string, unknown>;
  const extra = strayAt(given, 'pool');
  if (extra !== undefined) return `${shape}; "${extra}" is not one of its fields`;
  for (const [k, least] of Object.entries(POOL_WHOLE)) if (!isWhole(given[k], least)) return `${shape}; "${k}" is not`;
  if (!inRange(given.pitchesWeekly, 0, 7)) return `${shape}; "pitchesWeekly" is not`;
  if (!(typeof given.holdback === 'number' && given.holdback >= 0 && given.holdback <= 0.5)) return `${shape}; "holdback" is not`;
  if (!RARITIES.includes(given.cardRarityMost as never)) return `${shape}; "cardRarityMost" is not`;
  if (!isCron(given.chatterCron)) return `${shape}; "chatterCron" is not`;
  if (!sessionsHeld(given.sessions)) return `${shape}; "sessions" is not`;
  if (!turnsHeld(given.turns)) return `${shape}; "turns" is not`;
  if (!inRange(given.charsPerDay, 0, 20_000_000)) return `${shape}; "charsPerDay" is not`;
  if (!inRange(given.readMost, 1_000, 200_000)) return `${shape}; "readMost" is not`;
  if (!backoffHeld(given.backoff)) return `${shape}; "backoff" is not`;
  const strengths = given.strengths;
  if (typeof strengths !== 'object' || strengths === null || Array.isArray(strengths)) return `${shape}; "strengths" is not`;
  const s = strengths as Record<string, unknown>;
  const stray = strayAt(s, 'pool.strengths');
  if (stray !== undefined) return `${shape}; "strengths.${stray}" is not a trigger`;
  // `mentioned` and `chain` are held only where they are set; every other trigger's strength is required.
  for (const t of POOL_TRIGGERS) if (((t !== 'mentioned' && t !== 'chain') || s[t] !== undefined) && !isWhole(s[t], 1)) return `${shape}; "strengths.${t}" is not`;
  return null;
}

/**
 * The Mod Bots' settings (`Settings.modBots`): exactly the fields of ModBotSettings, each held as its own words say. Mirrors `setting_modbots`
 * in supabase/migrations/0103_orders.sql (as 0362_patrol_weights.sql wrote it again, with `patrolPool`), and supabase/tests/0079-settings-held.sql lists its poisons and goods.
 */
const MOD_BOTS_WHOLE = { allowanceMost: 1, ruleDaysMost: 1, patrolsPerDay: 0, reportPrice: 0, reportsPerDay: 1, judgmentsPerDay: 1, filingLinesPerDay: 1, appealPrice: 0, tailHours: 1, filingGraceMinutes: 1, quizQuestionsPerDay: 0, quizWriteMinutes: 1, concessionsPerDay: 0, concessionWriteMinutes: 1 } as const;
/** The most characters a quiz persona's `quizBrief` may be. */
export const QUIZ_BRIEF_MOST = 300;
/** The fewest and most stock concessions a persona carries. */
const CONCESSIONS_LEAST = 3;
const CONCESSIONS_MOST = 8;
/** The most a patrol's judgment reads: a bounded read. */
export const PATROL_SAMPLE_MOST = 25;
/** The most posts a patrol draws its sample from: a bounded read. */
export const PATROL_POOL_MOST = 100;
const MOD_BOTS_KEYS = [...Object.keys(MOD_BOTS_WHOLE), 'patrolSample', 'patrolPool', 'visitHours', 'cap', 'filingCron'].sort();
function modBotsRule(v: unknown): string | null {
  const shape = `an object giving allowanceMost, ruleDaysMost, reportsPerDay, judgmentsPerDay, filingLinesPerDay, tailHours, filingGraceMinutes, quizWriteMinutes and concessionWriteMinutes (whole numbers, at least 1), patrolsPerDay, reportPrice, appealPrice, quizQuestionsPerDay and concessionsPerDay (whole numbers, at least 0), patrolSample (a whole number from 1 to ${PATROL_SAMPLE_MOST}), patrolPool (a whole number from patrolSample to ${PATROL_POOL_MOST}), visitHours (least and most, whole hours, at least 1, most not below least), cap (punishments and days, whole numbers, at least 1) and filingCron (a five-field cron expression, each field inside its range)`;
  const object = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
  if (!object(v)) return shape;
  const extra = strayAt(v, 'modBots');
  if (extra !== undefined) return `${shape}; "${extra}" is not one of its fields`;
  for (const [k, least] of Object.entries(MOD_BOTS_WHOLE)) if (!isWhole(v[k], least)) return `${shape}; "${k}" is not`;
  if (!isWhole(v.patrolSample, 1) || (v.patrolSample as number) > PATROL_SAMPLE_MOST) return `${shape}; "patrolSample" is not`;
  if (!isWhole(v.patrolPool, v.patrolSample as number) || (v.patrolPool as number) > PATROL_POOL_MOST) return `${shape}; "patrolPool" is not`;
  const pair = (name: 'visitHours' | 'cap', a: string, b: string): string | null => {
    const o = v[name];
    if (!object(o) || strayAt(o, `modBots.${name}`) !== undefined || !isWhole(o[a], 1) || !isWhole(o[b], 1)) return `${shape}; "${name}" is not`;
    return null;
  };
  const hours = pair('visitHours', 'least', 'most');
  if (hours) return hours;
  const vh = v.visitHours as { least: number; most: number };
  if (vh.most < vh.least) return `${shape}; "visitHours" is not`;
  const cap = pair('cap', 'punishments', 'days');
  if (cap) return cap;
  if (!isCron(v.filingCron)) return `${shape}; "filingCron" is not`;
  return null;
}

/**
 * The warn bar's settings (`Settings.warnBar`): a bar of whole points, three bands each from 1 to the bar's size, a decay span (minutes allowed, so
 * a test can set it short) and a ladder of ban days. Mirrors `setting_warnbar` in supabase/migrations/0104_warn_bar.sql, and
 * supabase/tests/0079-settings-held.sql lists its poisons and goods.
 */
const WARN_BAR_BANDS = ['minor', 'moderate', 'severe'] as const;
function warnBarRule(v: unknown): string | null {
  const shape = 'an object giving size (a whole number, at least 1), bands (minor, moderate and severe, whole numbers from 1 to size), decay (a span: a unit of minute, day, week or month and a whole count from 1 to 1000) and banDays (a list of one or more whole numbers of days, each at least 1)';
  const object = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
  if (!object(v)) return shape;
  const extra = strayAt(v, 'warnBar');
  if (extra !== undefined) return `${shape}; "${extra}" is not one of its fields`;
  if (!isWhole(v.size, 1)) return `${shape}; "size" is not`;
  const bands = v.bands;
  if (!object(bands) || strayAt(bands, 'warnBar.bands') !== undefined) return `${shape}; "bands" is not`;
  for (const b of WARN_BAR_BANDS) if (!isWhole(bands[b], 1) || (bands[b] as number) > v.size) return `${shape}; "bands.${b}" is not`;
  if (!isSpan(v.decay, GRACE_UNITS)) return `${shape}; "decay" is not`;
  if (!Array.isArray(v.banDays) || v.banDays.length < 1 || !v.banDays.every((d) => isWhole(d, 1))) return `${shape}; "banDays" is not`;
  return null;
}

/**
 * The member groups' settings (`Settings.apology`): exactly the fields of ApologySettings, each a whole number, at least 1; apologyStaleHours may be left out and is
 * at most 720. Mirrors `setting_apology` in supabase/migrations/0580_apology_return.sql, and supabase/tests/0079-settings-held.sql lists its poisons and goods.
 */
const APOLOGY_KEYS = ['apologyEveryHours', 'apologyJudgeBatch', 'apologyRulingMaxWords'] as const;
const APOLOGY_STALE_MOST = 720;
function apologyRule(v: unknown): string | null {
  const shape = 'an object giving apologyEveryHours (the hours between a character\'s apologies to one move), apologyJudgeBatch (the most apologies one run of the judge hears) and apologyRulingMaxWords (the most words of a ruling), each a whole number, at least 1, and optionally apologyStaleHours (the hours an apology waits for a ruling before the tick hands it back), a whole number from 1 to 720';
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return shape;
  const extra = strayAt(v as Record<string, unknown>, 'apology');
  if (extra !== undefined) return `${shape}; "${extra}" is not one of its fields`;
  for (const k of APOLOGY_KEYS) if (!isWhole((v as Record<string, unknown>)[k], 1)) return `${shape}; "${k}" is not`;
  const stale = (v as Record<string, unknown>).apologyStaleHours;
  if (stale !== undefined && !(isWhole(stale, 1) && stale <= APOLOGY_STALE_MOST)) return `${shape}; "apologyStaleHours" is not`;
  return null;
}

/** The Trading Post's settings (`Settings.trading`): offerHours 1 to 720, openMost 1 to 50, linesMost 1 to 20, copiesMost 1 to 500, each a whole number. Mirrors the `trading` branch of `settings_held`. */
const TRADING_BOUNDS = { offerHours: [1, 720], openMost: [1, 50], linesMost: [1, 20], copiesMost: [1, 500] } as const;
function tradingRule(v: unknown): string | null {
  const shape = 'an object giving offerHours (how long an offer stays open, 1 to 720), openMost (the most offers one account holds open, 1 to 50), linesMost (the most lines on a side, 1 to 20) and copiesMost (the most copies on a side, 1 to 500), each a whole number';
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return shape;
  const extra = strayAt(v as Record<string, unknown>, 'trading');
  if (extra !== undefined) return `${shape}; "${extra}" is not one of its fields`;
  for (const [k, [least, most]] of Object.entries(TRADING_BOUNDS)) {
    const n = (v as Record<string, unknown>)[k];
    if (!isWhole(n, least) || n > most) return `${shape}; "${k}" is not`;
  }
  return null;
}

/** The owed lines' settings (`Settings.owedLines`): graceMinutes 1 to 1440, perDay 0 to 10000, perRun 1 to 200, each a whole number. Mirrors the `owedLines` branch of `settings_held`. */
const OWED_LINES_BOUNDS = { graceMinutes: [1, 1440], perDay: [0, 10000], perRun: [1, 200] } as const;
function owedLinesRule(v: unknown): string | null {
  const shape = 'an object giving graceMinutes (the minutes an owed line waits for the staff run, 1 to 1440), perDay (the most voiced owed lines a day, 0 to 10000) and perRun (the most owed lines one run takes, 1 to 200), each a whole number';
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return shape;
  const extra = strayAt(v as Record<string, unknown>, 'owedLines');
  if (extra !== undefined) return `${shape}; "${extra}" is not one of its fields`;
  for (const [k, [least, most]] of Object.entries(OWED_LINES_BOUNDS)) {
    const n = (v as Record<string, unknown>)[k];
    if (!isWhole(n, least) || n > most) return `${shape}; "${k}" is not`;
  }
  return null;
}

/** The picture descriptions' limits (`Settings.pictures`): dollarsPerDay 0 to 100 with at most two decimals, perCharacterPerDay a whole number from 1 to 1000. Mirrors the `pictures` branch of `settings_held`. */
const PICTURE_KEYS = ['dollarsPerDay', 'perCharacterPerDay'] as const;
function picturesRule(v: unknown): string | null {
  const shape = 'an object giving dollarsPerDay (the most a day\'s picture descriptions may cost, a number from 0 to 100 with at most two decimals) and perCharacterPerDay (the most pictures one character may have tried in a day, a whole number from 1 to 1000)';
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return shape;
  const o = v as Record<string, unknown>;
  const extra = strayAt(o, 'pictures');
  if (extra !== undefined) return `${shape}; "${extra}" is not one of its fields`;
  const dollars = o.dollarsPerDay;
  // Cents are compared after rounding: 0.07 times 100 is not exactly 7 in floating point.
  if (typeof dollars !== 'number' || !(dollars >= 0 && dollars <= 100) || Math.round(dollars * 100) / 100 !== dollars) return `${shape}; "dollarsPerDay" is not`;
  const most = o.perCharacterPerDay;
  return isWhole(most, 1) && most <= 1000 ? null : `${shape}; "perCharacterPerDay" is not`;
}

/**
 * The staff requests' settings (`Settings.staffRequests`): exactly daysMost and meetingMost, each a whole number of at least 1. Mirrors
 * `setting_staffrequests` in supabase/migrations/0424_staff_requests.sql, and supabase/tests/0079-settings-held.sql lists its poisons and goods.
 */
const STAFF_REQUESTS_KEYS = ['daysMost', 'meetingMost'] as const;
function staffRequestsRule(v: unknown): string | null {
  const shape = 'an object giving daysMost (the most days a request waits for a ruling) and meetingMost (the most waiting requests one meeting rules on), each a whole number, at least 1';
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return shape;
  const extra = strayAt(v as Record<string, unknown>, 'staffRequests');
  if (extra !== undefined) return `${shape}; "${extra}" is not one of its fields`;
  for (const k of STAFF_REQUESTS_KEYS) if (!isWhole((v as Record<string, unknown>)[k], 1)) return `${shape}; "${k}" is not`;
  return null;
}

/** The code of conduct's numbers (`Settings.conduct`): the most open reports an account holds, and the admin address replies go to (null until the owner sets it). */
const CONDUCT_KEYS = ['openReportsMost', 'adminAddress'] as const;
function conductRule(v: unknown): string | null {
  const shape = 'an object giving openReportsMost (the most reports to admins one account holds open, a whole number, at least 1) and adminAddress (null, or an email address containing "@")';
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return shape;
  const extra = strayAt(v as Record<string, unknown>, 'conduct');
  if (extra !== undefined) return `${shape}; "${extra}" is not one of its fields`;
  const o = v as Record<string, unknown>;
  if (!isWhole(o['openReportsMost'], 1)) return `${shape}; "openReportsMost" is not`;
  const a = o['adminAddress'];
  if (a !== null && !(typeof a === 'string' && a.includes('@'))) return `${shape}; "adminAddress" is not`;
  return null;
}

/** The Pound's settings (`Settings.pound`), each a whole number in its bounds. Mirrors the `pound` branch of `settings_held`. */
const POUND_BOUNDS = { letterPrice: [1, 10000], fileHours: [1, 720], staleHours: [1, 720], lettersMost: [2, 20], rulingsPerDay: [0, 1000] } as const;
function poundRule(v: unknown): string | null {
  const shape = 'an object giving letterPrice (what a letter costs, in hundredths, 1 to 10000), fileHours (how long a file takes letters, 1 to 720), staleHours (how long a closed file waits for its ruling before it refunds, 1 to 720), lettersMost (the most letters a file holds, 2 to 20) and rulingsPerDay (the most rulings in a day, 0 to 1000), each a whole number';
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return shape;
  const extra = strayAt(v as Record<string, unknown>, 'pound');
  if (extra !== undefined) return `${shape}; "${extra}" is not one of its fields`;
  for (const [k, [least, most]] of Object.entries(POUND_BOUNDS)) {
    const n = (v as Record<string, unknown>)[k];
    if (!isWhole(n, least) || n > most) return `${shape}; "${k}" is not`;
  }
  return null;
}

/** The Pound's two waits (`Settings.poundWaits`), each left out or a span no longer than 60 days. Mirrors the `poundWaits` branch of `settings_held`. */
const WAIT_UNITS = ['hour', 'day', 'week'] as const;
const WAIT_MOST = { hour: SPAN_MOST, day: 60, week: 8 } as const;
function poundWaitsRule(v: unknown): string | null {
  const shape = 'an object giving takeBack (how long after a character is given up before its player can take it back) and giveUp (how long after it comes out of the Pound before it can be given up), each left out or a span: a unit of hour, day or week and a whole count of at least 1, at most 1000 hours, 60 days or 8 weeks';
  if (!isPlain(v)) return shape;
  const extra = strayAt(v, 'poundWaits');
  if (extra !== undefined) return `${shape}; "${extra}" is not one of its fields`;
  for (const [k, wait] of Object.entries(v)) {
    if (wait !== undefined && !(isSpan(wait, WAIT_UNITS) && wait.count <= WAIT_MOST[wait.unit as (typeof WAIT_UNITS)[number]])) return `${shape}; "${k}" is not`;
  }
  return null;
}

/** A multiple of 0.05 is the double its two-decimal writing parses to: `n % 0.05` is off for most of them, and an epsilon would take what SQL's exact numeric refuses. */
const isTwentieth = (n: unknown, least: number, most: number): boolean => typeof n === 'number' && n >= least && n <= most && Math.round(n * 20) / 20 === n;
const AURA_MULTIPLIER_FIELDS: { readonly [field: string]: (n: unknown) => boolean } = {
  reactionsPerPost: (n) => typeof n === 'number' && n > 0 && n <= 100,
  days: (n) => isWhole(n, 1) && n <= 90,
  typicalPosts: (n) => isWhole(n, 1) && n <= 1000,
  least: (n) => isTwentieth(n, 0.05, 1),
  most: (n) => isTwentieth(n, 1, 10),
};
/** The Aura multiplier's numbers (`Settings.auraMultiplier`): exactly the five fields, each in its bounds. Mirrors the `auraMultiplier` branch of `settings_held`. */
function auraMultiplierRule(v: unknown): string | null {
  const shape = 'an object giving reactionsPerPost (the average reactions a post at which the multiplier is 1, above 0 and at most 100), days (how many days are averaged, a whole number from 1 to 90), typicalPosts (how many posts at that average are mixed in, a whole number from 1 to 1000), least (a multiple of 0.05 from 0.05 to 1) and most (a multiple of 0.05 from 1 to 10), and no other field';
  if (!isPlain(v)) return shape;
  const extra = strayAt(v, 'auraMultiplier');
  if (extra !== undefined) return `${shape}; "${extra}" is not one of its fields`;
  for (const [k, holds] of Object.entries(AURA_MULTIPLIER_FIELDS)) if (!holds(v[k])) return `${shape}; "${k}" is not`;
  return null;
}

/**
 * The cosmetics' settings (`Settings.cosmetics`): exactly the fields of CosmeticsSettings, each held as its own words say. Every
 * weight is a positive whole number, and only an event's `none` may be 0.
 */
const COSMETICS_OUTCOMES = ['line', 'gear', 'card'] as const;
function cosmeticsRule(v: unknown): string | null {
  const shape = 'an object giving gear (wornMost, a whole number, at least 1; reach, a fraction of the portrait\'s width from 0 to 2), trophies (shownMost, a whole number, at least 1) and events (windowMinutes, a whole number from 1 to 1440; dayMost, a whole number, at least 1; outcomes, a positive whole weight for line, gear and card and an optional whole weight, at least 0, for none; gearRarity, cardRarity and eventRarity, each a positive whole weight for one or more of ' + RARITIES.join(', ') + ')';
  const object = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
  const exactly = (x: unknown, path: string, name: string): string | null => {
    const keys = SETTING_FIELDS[path]!;
    if (!object(x)) return name === 'cosmetics' ? shape : `"${name}" must be an object giving ${keys.join(', ')}`;
    const extra = strayAt(x, path);
    return extra === undefined ? null : `"${name}.${extra}" is not one of ${name}'s fields (${keys.join(', ')})`;
  };
  const weights = (x: unknown, path: string, name: string, zeroOk: readonly string[] = []): string | null => {
    const bad = exactly(x, path, name);
    if (bad) return bad;
    const o = x as Record<string, unknown>;
    if (!Object.keys(o).length) return `"${name}" must give at least one weight`;
    for (const [k, w] of Object.entries(o)) if (!isWhole(w, zeroOk.includes(k) ? 0 : 1)) return `"${name}.${k}" has a weight of ${JSON.stringify(w)}, and a weight is a positive whole number`;
    return null;
  };
  const top = exactly(v, 'cosmetics', 'cosmetics');
  if (top) return top;
  const c = v as Record<string, unknown>;
  const gear = exactly(c.gear, 'cosmetics.gear', 'gear');
  if (gear) return gear;
  const g = c.gear as Record<string, unknown>;
  if (!isWhole(g.wornMost, 1)) return `"gear.wornMost" must be a whole number, at least 1`;
  if (!(typeof g.reach === 'number' && g.reach >= 0 && g.reach <= 2)) return `"gear.reach" must be a number from 0 to 2`;
  const trophies = exactly(c.trophies, 'cosmetics.trophies', 'trophies');
  if (trophies) return trophies;
  if (!isWhole((c.trophies as Record<string, unknown>).shownMost, 1)) return `"trophies.shownMost" must be a whole number, at least 1`;
  const events = exactly(c.events, 'cosmetics.events', 'events');
  if (events) return events;
  const e = c.events as Record<string, unknown>;
  if (!isWhole(e.windowMinutes, 1) || e.windowMinutes > 1440) return `"events.windowMinutes" must be a whole number from 1 to 1440`;
  if (!isWhole(e.dayMost, 1)) return `"events.dayMost" must be a whole number, at least 1`;
  const outcomes = weights(e.outcomes, 'cosmetics.events.outcomes', 'events.outcomes', ['none']);
  if (outcomes) return outcomes;
  const o = e.outcomes as Record<string, unknown>;
  for (const k of COSMETICS_OUTCOMES) if (!(k in o)) return `"events.outcomes.${k}" is missing; it must be a positive whole weight`;
  return weights(e.gearRarity, 'cosmetics.events.gearRarity', 'events.gearRarity') ?? weights(e.cardRarity, 'cosmetics.events.cardRarity', 'events.cardRarity') ?? weights(e.eventRarity, 'cosmetics.events.eventRarity', 'events.eventRarity');
}

/** The `jobGraceMinutes` setting: some of the scheduled jobs (engine/rules/jobs.ts), each a grace of whole minutes from 1 to 1440; a job left out keeps its default. */
function jobGraceRule(v: unknown): string | null {
  const shape = 'an object giving some of the jobs (the names engine/rules/jobs.ts lists), each a grace of a whole number of minutes from 1 to 1440';
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return shape;
  for (const [key, minutes] of Object.entries(v)) {
    if (!SETTING_FIELDS.jobGraceMinutes!.includes(key)) return `${shape}; "${key}" is not a job`;
    if (!isWhole(minutes, 1) || (minutes as number) > 1440) return `${shape}; "${key}" is not a whole number of minutes from 1 to 1440`;
  }
  return null;
}

/** The fields of the `door` setting (the one-account plan, Task 3): the Door's header, its count of asks from one IP and of asks for one address from one IP, an hour, its minimum seconds and whether throwaway addresses are refused. */
const DOOR_FIELDS = ['ipHeader', 'perIp', 'perAddress', 'minSeconds', 'throwaway'] as const;
/** The fields of the `linkSignals` setting: the votes a link needs, its days, its share of the votes and its network's days. */
const LINK_SIGNAL_FIELDS = ['votes', 'days', 'share', 'networkDays'] as const;
/** The header a proxy sets the caller's address in: lowercase letters, digits and hyphens, 1 to 64 characters. */
const IP_HEADER = /^[a-z0-9-]{1,64}$/;

/** The `door` setting: every field held as its words say, and nothing else in the object. */
function doorRule(v: unknown): string | null {
  const shape = 'an object giving ipHeader (null, or a header name of 1 to 64 lowercase letters, digits and hyphens), perIp and perAddress (whole numbers from 1 to 1000), minSeconds (a whole number from 0 to 60) and throwaway (true or false)';
  if (!isPlain(v)) return shape;
  const extra = strayAt(v, 'door');
  if (extra !== undefined) return `${shape}; "${extra}" is not a door field`;
  if (!(v.ipHeader === null || (typeof v.ipHeader === 'string' && IP_HEADER.test(v.ipHeader)))) return `${shape}; "ipHeader" is not`;
  if (!inRange(v.perIp, 1, 1000) || !inRange(v.perAddress, 1, 1000)) return `${shape}; "perIp" or "perAddress" is not`;
  if (!inRange(v.minSeconds, 0, 60)) return `${shape}; "minSeconds" is not`;
  if (typeof v.throwaway !== 'boolean') return `${shape}; "throwaway" is not`;
  return null;
}

/** The `linkSignals` setting: every field held as its words say, and nothing else in the object. */
function linkSignalsRule(v: unknown): string | null {
  const shape = 'an object giving votes (a whole number from 1 to 10000), days and networkDays (whole numbers from 1 to 365) and share (a number above 0 and at most 1)';
  if (!isPlain(v)) return shape;
  const extra = strayAt(v, 'linkSignals');
  if (extra !== undefined) return `${shape}; "${extra}" is not a linkSignals field`;
  if (!inRange(v.votes, 1, 10000)) return `${shape}; "votes" is not`;
  if (!inRange(v.days, 1, 365) || !inRange(v.networkDays, 1, 365)) return `${shape}; "days" or "networkDays" is not`;
  if (!(typeof v.share === 'number' && v.share > 0 && v.share <= 1)) return `${shape}; "share" is not`;
  return null;
}

/**
 * The fields each strict setting knows, by dotted path from the settings: the one table the rules below read their known fields from
 * and `dropUnknownFields` drops against, so the rule that refuses a field and the drop that removes it cannot disagree
 * (docs/plans/2026-11-27-release-order-design.md, D4). A setting whose rule does not refuse an unknown field (the economy, a card's
 * settings, `hints`, `modelTiers`) has no entry. Every entry is a path of the settings (a persona's `habits` is HABIT_FIELDS).
 */
export const SETTING_FIELDS: { readonly [path: string]: readonly string[] } = {
  'phases.honeymoon': PHASE_KEYS.honeymoon,
  'phases.reign': PHASE_KEYS.reign,
  'phases.meltdown': PHASE_KEYS.meltdown,
  pool: POOL_KEYS,
  'pool.strengths': POOL_TRIGGERS,
  'pool.sessions': ['perDay', 'minutes', 'waking'],
  'pool.sessions.minutes': ['least', 'most'],
  'pool.sessions.waking': ['from', 'to'],
  'pool.turns': ['waitHours', 'perThread', 'perSession'],
  'pool.backoff': ['keep'],
  modBots: MOD_BOTS_KEYS,
  'modBots.visitHours': ['least', 'most'],
  'modBots.cap': ['punishments', 'days'],
  warnBar: ['size', 'bands', 'decay', 'banDays'],
  'warnBar.bands': WARN_BAR_BANDS,
  apology: [...APOLOGY_KEYS, 'apologyStaleHours'],
  owedLines: Object.keys(OWED_LINES_BOUNDS),
  staffRequests: STAFF_REQUESTS_KEYS,
  pictures: PICTURE_KEYS,
  conduct: CONDUCT_KEYS,
  trading: Object.keys(TRADING_BOUNDS),
  pound: Object.keys(POUND_BOUNDS),
  poundWaits: ['takeBack', 'giveUp'],
  auraMultiplier: Object.keys(AURA_MULTIPLIER_FIELDS),
  cosmetics: ['gear', 'trophies', 'events'],
  'cosmetics.gear': ['wornMost', 'reach'],
  'cosmetics.trophies': ['shownMost'],
  'cosmetics.events': ['windowMinutes', 'dayMost', 'outcomes', 'gearRarity', 'cardRarity', 'eventRarity'],
  'cosmetics.events.outcomes': [...COSMETICS_OUTCOMES, 'none'],
  'cosmetics.events.gearRarity': RARITIES,
  'cosmetics.events.cardRarity': RARITIES,
  'cosmetics.events.eventRarity': RARITIES,
  jobGraceMinutes: JOBS.map((j) => j.name),
  door: [...DOOR_FIELDS],
  linkSignals: [...LINK_SIGNAL_FIELDS],
  reachRarity: BEYOND_POST,
  reachLasts: BEYOND_POST,
};

/** Settings without the fields the code does not know, at each path the table names, and each dropped path (`modBots.quizWriteMinutes`). Pure: the input is not changed, and a missing field is not filled. */
export function dropUnknownFields(settings: Settings): { settings: Settings; dropped: string[] } {
  const copy = structuredClone(settings) as Settings;
  const dropped: string[] = [];
  for (const [path, known] of Object.entries(SETTING_FIELDS)) {
    const o = fieldsAt(copy, path);
    if (o === undefined) continue;
    for (const key of Object.keys(o)) if (!known.includes(key)) { delete o[key]; dropped.push(`${path}.${key}`); }
  }
  return { settings: copy, dropped };
}
/** The object at a dotted path, or undefined where the path leads to no object. */
function fieldsAt(root: unknown, path: string): Record<string, unknown> | undefined {
  let o: unknown = root;
  for (const k of path.split('.')) o = isPlain(o) ? o[k] : undefined;
  return isPlain(o) ? o : undefined;
}
const isPlain = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
/** The first key of an object that the table does not list for its path, or undefined. */
const strayAt = (o: Record<string, unknown>, path: string): string | undefined => Object.keys(o).find((k) => !SETTING_FIELDS[path]!.includes(k));

/** Every setting the engine reads, each with what it must be. */
const SETTINGS: { readonly [K in keyof Settings]-?: (v: unknown) => string | null } = {
  door: doorRule,
  linkSignals: linkSignalsRule,
  walletCap: (v) => (isWhole(v, 1) ? null : 'a whole number of hundredths, at least 1'),
  vote: (v) => (isWhole(v, 1) ? null : 'a whole number of hundredths, at least 1'),
  debateDays: whole(1, 'days', 365),
  halving: (v) => (typeof v === 'number' && v > 0 && v <= 1 ? null : 'a fraction above 0 and at most 1'),
  revealPerk: (v) => (typeof v === 'number' && v >= 0 && v <= 1 ? null : 'a number from 0 to 1'),
  reactionCap: (v) => (isWhole(v, 1) ? null : 'a whole number, at least 1'),
  postEffects: whole(1, 'effects', 16),
  crowdPayEach: (v) => (isWhole(v, 0) ? null : 'a whole number of hundredths, at least 0'),
  crowdFloor: (v) => (isWhole(v, 0) ? null : 'a whole number of hundredths, at least 0'),
  crowdPayMost: (v) => (isWhole(v, 1) ? null : 'a whole number, at least 1'),
  warmConnections: (v) => (isWhole(v, 0) && v <= 10 ? null : 'a whole number from 0 to 10'),
  charactersPerPlayer: (v) => (isWhole(v, 1) ? null : 'a whole number, at least 1'),
  settlementCron: (v) => (isCron(v) ? null : 'a five-field cron expression, each field inside its range'),
  viewCountCron: (v) => (isCron(v) ? null : 'a five-field cron expression, each field inside its range'),
  settlementLength: (v) => (isSpan(v) ? null : 'a span: a unit of day, week or month and a whole count from 1 to 1000'),
  seasonLength: (v) => (isSpan(v) ? null : 'a span: a unit of day, week or month and a whole count from 1 to 1000'),
  turnCooldown: (v) => (isSpan(v) ? null : 'a span: a unit of day, week or month and a whole count from 1 to 1000'),
  registrationMode: (v) => (v === 'open' || v === 'invite' || v === 'closed' ? null : '"open", "invite" or "closed"'),
  invitesPerPlayer: (v) => (isWhole(v, 1) ? null : 'a whole number, at least 1'),
  inviteLifetime: (v) => (isSpan(v) ? null : 'a span: a unit of day, week or month and a whole count from 1 to 1000'),
  editGrace: (v) => (isSpan(v, GRACE_UNITS) ? null : 'a span: a unit of minute, day, week or month and a whole count from 1 to 1000'),
  postMaxLength: (v) => (isWhole(v, 1) ? null : 'a whole number of characters, at least 1'),
  // As SQL's settings_held holds them (0395): a poll has at least two options, and a span here may count hours.
  pollOptionsMax: whole(2, 'options', 100),
  pollQuestionMax: whole(1, 'characters'),
  pollOptionMax: whole(1, 'characters'),
  pollLastsMin: (v) => (isSpan(v, LASTS_UNITS) ? null : 'a span: a unit of hour, day, week or month and a whole count from 1 to 1000'),
  pollLastsMax: (v) => (isSpan(v, LASTS_UNITS) ? null : 'a span: a unit of hour, day, week or month and a whole count from 1 to 1000'),
  titleMaxLength: (v) => (isWhole(v, 1) ? null : 'a whole number of characters, at least 1'),
  postsPerPage: (v) => (isWhole(v, 1) ? null : 'a whole number of posts, at least 1'),
  hotReplies: (v) => (isWhole(v, 1) ? null : 'a whole number of replies, at least 1'),
  // A name only: whether the database holds a configuration of that name is the settings trigger's check (supabase/migrations/0117_search.sql), which has the same words.
  searchLanguage: (v) => (typeof v === 'string' && /^[a-z][a-z0-9_]*$/.test(v) ? null : 'the name of a text search configuration this database holds (english or simple, for example)'),
  searchRankPool: (v) => (isWhole(v, 100) && (v as number) <= 100_000 ? null : 'a whole number of matches from 100 to 100,000'),
  presenceWindow: (v) => (isSpan(v, GRACE_UNITS) ? null : 'a span: a unit of minute, day, week or month and a whole count from 1 to 1000'),
  presenceNames: (v) => (isWhole(v, 1) ? null : 'a whole number of names, at least 1'),
  // At least 10, so no instance is polled into load; at most 300, so the window still means something.
  presencePollSeconds: (v) => (isWhole(v, 10) && (v as number) <= 300 ? null : 'a whole number of seconds from 10 to 300'),
  setLasts: (v) => (isSpan(v) ? null : 'a span: a unit of day, week or month and a whole count from 1 to 1000'),
  reachRarity: perReach('reachRarity', (r) => RARITIES.includes(r as never), 'an object giving character, thread and board each a rarity (common, uncommon, rare or legendary)'),
  reachLasts: perReach('reachLasts', (r) => isSpan(r), 'an object giving character, thread and board each a span: a unit of day, week or month and a whole count from 1 to 1000'),
  jobGraceMinutes: jobGraceRule,
  economy: namedNumbers,
  cardSettings: namedNumbers,
  systemEnabled: (v) => (typeof v === 'boolean' ? null : 'true or false'),
  oldVoice: (v) => (typeof v === 'boolean' ? null : 'true or false'),
  // Whether it names a fixed pack the instance has is packProblems's check, which sees the packs.
  startingPack: (v) => (v === null || (typeof v === 'string' && v !== '') ? null : 'the key of a fixed pack, or null for none'),
  cardWriteSettleSeconds: whole(0, 'seconds', 600),
  oldVoiceWindow: (v) => (isWhole(v, 64) && v <= 1_000_000 ? null : 'a whole number of tokens from 64 to 1,000,000'),
  oldVoiceTokenizer: (v) => (v === 'gpt2' || v === 'bytes' ? null : '"gpt2" or "bytes"'),
  oldVoicePromptFloor: whole(1, 'tokens'),
  cardWriteFullShare: (v) => (typeof v === 'number' && v >= 0 && v <= 1 ? null : 'a number from 0 to 1'),
  cardWriteTopUps: (v) => (isWhole(v, 0) && v <= 5 ? null : 'a whole number from 0 to 5'),
  cardWritePieceTokens: (v) => (isWhole(v, 16) && v <= 256 ? null : 'a whole number of tokens from 16 to 256'),
  cardWriteQuietSeconds: (v) => (isWhole(v, 60) && v <= 3600 ? null : 'a whole number of seconds from 60 to 3600'),
  pronouns: (v) => { const p = pronounProblems(v); return p.length ? p.join('; ') : null; },
  meetingCron: (v) => (isCron(v) ? null : 'a five-field cron expression, each field inside its range'),
  phases: phasesRule,
  hints: hintsRule,
  toastDefaults: toastDefaultsRule,
  inheritanceGraceDays: whole(0, 'days'),
  rosterRecentExcluded: whole(0, 'Bosses'),
  structuralHoldHours: whole(1, 'hours'),
  microEventDailyCalls: whole(0, 'calls'),
  /** How many threads the digest holds, per day of the meeting's window (a list holds the setting times the window's days, rounded up, at least one, within its ceiling). */
  digestThreads: whole(1, 'threads', DIGEST_MOST.threads),
  digestBoards: whole(1, 'boards', DIGEST_MOST.boards),
  digestBoardDays: whole(1, 'days', DIGEST_MOST.boardDays),
  /** A year at most: a stub is a pointer for a while, not a second index of where threads went. SQL's settings_held holds the same. */
  movedStubDays: whole(1, 'days', 365),
  /** A month at most (720 hours): the window before a season's end in which the Boss writes its farewell and its handoff. SQL's settings_held holds the same. */
  farewellWindowHours: whole(1, 'hours', 720),
  /** A week at most: how long a meeting's talking point is read by a persona's posts, counted from the meeting's slot. SQL's settings_held holds the same. */
  talkingPointsHours: whole(1, 'hours', 168),
  /** A meeting at least every CATCH_UP_DAYS days, the days a meeting's window reaches back (SQL's settings_held holds the same, 7). */
  meetingFloorDays: whole(1, 'days', CATCH_UP_DAYS),
  /** A bundle holds one to sixteen parts, as SQL's settings_held holds: a composed bundle is bounded by a setting, never by what a model proposes. */
  bundleMostParts: whole(1, 'parts', 16),
  bundleAuthoredMostParts: whole(1, 'parts', 16),
  /** How many top posts the digest quotes, per day of the meeting's window (a list holds the setting times the window's days, rounded up, at least one, within its ceiling). The same setting also caps, unscaled, the lists that are no window's flow: the standings, the moves, the quotes and the Boss's reactions. SQL's settings_held holds the same. */
  digestExcerpts: whole(1, 'posts', DIGEST_MOST.excerpts),
  /** How many conversations with waiting replies the digest shows, per day of the meeting's window (a list holds the setting times the window's days, rounded up, at least one, within its ceiling); zero shows none. SQL's settings_held holds the same. */
  digestConversations: whole(0, 'conversations', DIGEST_MOST.conversations),
  /** How many polls the digest shows, per day of the meeting's window (a list holds the setting times the window's days, rounded up, at least one, within its ceiling). SQL's settings_held holds the same. */
  digestPolls: whole(1, 'polls', DIGEST_MOST.polls),
  /** How many spun threads the digest shows, per day of the meeting's window (a list holds the setting times the window's days, rounded up, at least one, within its ceiling). SQL's settings_held holds the same. */
  digestSpins: whole(1, 'spun threads', DIGEST_MOST.spins),
  /** How many plays the digest shows, per day of the meeting's window (a list holds the setting times the window's days, rounded up, at least one, within its ceiling). SQL's settings_held holds the same. */
  digestPlays: whole(1, 'plays', DIGEST_MOST.plays),
  /** The span in days the digest's standouts count over, whatever the meeting's window (a whole number from 1 to the ceiling). SQL's settings_held holds the same. */
  digestStandoutDays: whole(1, 'days', DIGEST_MOST.standoutDays),
  digestExcerptChars: whole(1, 'characters', DIGEST_MOST.excerptChars),
  memoryOpinions: whole(1, 'opinions'),
  memoryGrudges: whole(1, 'grudges'),
  memoryWheelhouse: whole(1, 'subjects'),
  memoryRealWorld: whole(1, 'subjects'),
  pool: poolRule,
  modBots: modBotsRule,
  warnBar: warnBarRule,
  apology: apologyRule,
  owedLines: owedLinesRule,
  pictures: picturesRule,
  conduct: conductRule,
  staffRequests: staffRequestsRule,
  boardNameMaxLength: whole(1, 'characters'),
  moveExpiryMostDays: whole(1, 'days'),
  moveExpiryLeastHours: whole(1, 'hours'),
  demandCheckMinutes: whole(1, 'minutes', 1440),
  demandChecksPerTick: whole(1, 'moves', 1000),
  modelTiers: (v) => {
    const shape = 'an object naming a model id for "strong", for "steady" and for "light"';
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return shape;
    const t = v as Record<string, unknown>;
    return ['strong', 'steady', 'light'].every((k) => typeof t[k] === 'string' && (t[k] as string).trim() !== '') ? null : shape;
  },
  recap: recapRule,
  cosmetics: cosmeticsRule,
  trading: tradingRule,
  pound: poundRule,
  poundWaits: poundWaitsRule,
  auraMultiplier: auraMultiplierRule,
};

/**
 * Whether a Turn cooldown covers a settlement window, so that a Turn at any moment of a window leaves the next one past its close (#931).
 * Both in months, the counts compare: month addition keeps order, a day past a month's end clamped to its last day, so a Turn at or after
 * the window's opening plus M months is at or after the opening plus N months whenever M >= N. Otherwise they compare in days, a week 7, and
 * a month at its shortest (28 days) in the cooldown and its longest (31) in the window. SQL's turn_cooldown_covers (0399) is the same.
 */
export function cooldownCoversWindow(cooldown: Span, win: Span): boolean {
  if (cooldown.unit === 'month' && win.unit === 'month') return cooldown.count >= win.count;
  const days = (s: Span, month: number): number => s.count * (s.unit === 'week' ? 7 : s.unit === 'month' ? month : 1);
  return days(cooldown, 28) >= days(win, 31);
}

export function settingsProblems(settings: Settings): string[] {
  if (typeof settings !== 'object' || settings === null) return ['the settings are missing'];
  const out: string[] = [];
  for (const [key, rule] of Object.entries(SETTINGS) as [keyof Settings, (v: unknown) => string | null][]) {
    if (!(key in settings) || settings[key] === undefined) {
      // The optional settings (OPTIONAL_SETTINGS) may be left out: the readers give their defaults.
      if (!OPTIONAL_SETTINGS.includes(key as string)) out.push(`setting "${key}" is missing`);
      continue;
    }
    const why = rule(settings[key]);
    if (why) out.push(`setting "${key}" is ${JSON.stringify(settings[key])}; it must be ${why}`);
  }
  // The least a poll may last is no longer than the most (SQL's settings_held holds the same, against the other's row).
  const hours = { minute: 1 / 60, hour: 1, day: 24, week: 168, month: 720 } as const;
  if (isSpan(settings.pollLastsMin, LASTS_UNITS) && isSpan(settings.pollLastsMax, LASTS_UNITS)
      && settings.pollLastsMin.count * hours[settings.pollLastsMin.unit] > settings.pollLastsMax.count * hours[settings.pollLastsMax.unit]) {
    out.push(`setting "pollLastsMin" is ${JSON.stringify(settings.pollLastsMin)}; it must be a span no longer than pollLastsMax`);
  }
  // A character never Turns twice within one settlement window (#931): the cooldown covers the window, as SQL's settings_held holds it (0399).
  if (isSpan(settings.turnCooldown) && isSpan(settings.settlementLength) && !cooldownCoversWindow(settings.turnCooldown, settings.settlementLength)) {
    out.push(`setting "turnCooldown" is ${JSON.stringify(settings.turnCooldown)}; it must be a span no shorter than settlementLength (${spanWords(settings.settlementLength)}), a month counting 28 days in the cooldown and 31 in the window`);
  }
  // The Boss's word must not lapse between two meetings held on time: the floor's days and six hours of margin (SQL holds each row alone; this is the pair).
  if (isWhole(settings.meetingFloorDays, 1) && settings.meetingFloorDays <= CATCH_UP_DAYS && isWhole(settings.talkingPointsHours, 1)) {
    const least = settings.meetingFloorDays * 24 + 6;
    if (settings.talkingPointsHours < least) out.push(`setting "talkingPointsHours" is ${settings.talkingPointsHours}; it must be at least ${least} hours (meetingFloorDays * 24 + 6)`);
  }
  // No sentence relates the window to the floor: SQL's settings_held checks each row alone, and writeTokensMost computes the most from the pair, never
  // below 1, so no pair of valid rows stops the instance (design section 4; the owner's answer on #582).
  return out;
}

/** The settings an instance may leave out: their readers give the default, and a missing one is no problem. */
export const OPTIONAL_SETTINGS: readonly string[] = Object.freeze(['door', 'linkSignals', 'poundWaits', 'cardWritePieceTokens', 'cardWriteQuietSeconds', 'auraMultiplier', 'warmConnections', 'pictures']);

/** Every setting's key, the optional ones included: the one list the checks and settings_held's tests read. */
export const SETTING_KEYS: readonly string[] = Object.freeze(Object.keys(SETTINGS));

/** The door's numbers where an instance gives none (the one-account plan, Task 3). */
export const DEFAULT_DOOR: Required<NonNullable<Settings['door']>> = Object.freeze({ ipHeader: null, perIp: 10, perAddress: 3, minSeconds: 2, throwaway: true });
/** The link signals' numbers where an instance gives none. */
export const DEFAULT_LINK_SIGNALS: Required<NonNullable<Settings['linkSignals']>> = Object.freeze({ votes: 10, days: 14, share: 0.5, networkDays: 30 });
/** The door's numbers: the setting where it is given, the default where it is not. */
export function doorOf(settings: Settings): NonNullable<Settings['door']> {
  return settings.door ?? DEFAULT_DOOR;
}
/** The link signals' numbers: the setting where it is given, the default where it is not. */
export function linkSignalsOf(settings: Settings): NonNullable<Settings['linkSignals']> {
  return settings.linkSignals ?? DEFAULT_LINK_SIGNALS;
}
/** The tokens a piece asks for and the seconds a tail may go with no new words: each setting where it is given, its default where it is not. */
export function writePiecesOf(settings: Settings): { readonly tokens: number; readonly quietSeconds: number } {
  return { tokens: settings.cardWritePieceTokens ?? 75, quietSeconds: settings.cardWriteQuietSeconds ?? 300 };
}

function duplicates<T>(items: readonly T[], key: (t: T) => string): string[] {
  const seen = new Set<string>();
  const twice = new Set<string>();
  for (const item of items) {
    const k = key(item);
    if (seen.has(k)) twice.add(k);
    seen.add(k);
  }
  return [...twice];
}

/** The most a developer's name or tagline may be: a character's name, and what a profile's title holds (0043, 0062). */
export const DEVELOPER_NAME_MAX = 40;
export const DEVELOPER_TAGLINE_MAX = 40;

/** The staff key the developer persona is seeded under (supabase/migrations/0062_updates.sql): reserved, so no Boss or Mod Bot has it. */
export const DEVELOPER_STAFF_KEY = 'developer';

/** The developer persona an instance gets when it names none: plain, as the engine is. */
export const DEFAULT_DEVELOPER: DeveloperPersona = Object.freeze({ name: 'The developers', tagline: '' });

/** The staff key the anonymous poster is seeded under: reserved as the developer's is, so no Boss or Mod Bot has it. */
export const ANONYMOUS_STAFF_KEY = 'anonymous';

/** The poster a veil shows for a withheld author when an instance names none: plain, as the engine is. */
export const DEFAULT_ANONYMOUS: AnonymousPoster = Object.freeze({ name: 'Anonymous', tagline: '' });

/** Problems with a persona of the developer's shape (the developer, the anonymous poster), each a sentence naming what is wrong; none when it is left out. */
function personaShapeProblems(d: Instance['developer'], subject: string): string[] {
  if (d === undefined) return [];
  const out: string[] = [];
  if (typeof d.name !== 'string' || d.name.trim() === '') out.push(`${subject} has no name`);
  else {
    if (d.name !== d.name.trim()) out.push(`${subject} name has a space at its start or end; a character\'s name has none`);
    if (d.name.length > DEVELOPER_NAME_MAX) out.push(`${subject} name is ${d.name.length} characters; a character\'s name is at most ${DEVELOPER_NAME_MAX}`);
  }
  if (typeof d.tagline !== 'string') out.push(`${subject} tagline is not text`);
  else if (d.tagline.length > DEVELOPER_TAGLINE_MAX) out.push(`${subject} tagline is ${d.tagline.length} characters; the seed keeps at most ${DEVELOPER_TAGLINE_MAX} and cuts the rest in silence`);
  if (d.pronouns !== undefined) for (const p of pronounProblems(d.pronouns)) out.push(`${subject}'s pronouns: ${p}`);
  if (d.avatar !== undefined && (typeof d.avatar !== 'string' || d.avatar.trim() === '')) out.push(`${subject} avatar is blank; leave it out for none, or name the instance\'s picture`);
  return out;
}

/** Problems with `instance.developer`. */
const developerProblems = (d: Instance['developer']): string[] => personaShapeProblems(d, 'the developer');

/** Problems with `instance.anonymous`: the developer's checks again, with "the anonymous poster" as the subject. */
export const anonymousProblems = (a: Instance['anonymous']): string[] => personaShapeProblems(a, 'the anonymous poster');

/** Problems with the packs and the machine's slots, each a sentence naming what is wrong. */
function packProblems(instance: Instance): string[] {
  const out: string[] = [];
  const packs = Array.isArray(instance.packs) ? instance.packs : (out.push('the instance has no packs list'), []);
  const machine = Array.isArray(instance.machine) ? instance.machine : (out.push('the instance has no machine list'), []);
  for (const k of duplicates(packs, (p) => p.key)) out.push(`pack key "${k}" is used twice`);
  for (const pack of packs) {
    const name: unknown = pack.name;
    if (name !== undefined && (typeof name !== 'string' || !name.trim() || [...name].length > 60)) out.push(`pack "${pack.key}" has a name that is not 1 to 60 characters of text that is not blank`);
    const hasPulls = 'pulls' in pack && pack.pulls !== undefined;
    const hasContents = 'contents' in pack && pack.contents !== undefined;
    if (hasPulls && hasContents) { out.push(`pack "${pack.key}" has both pulls and contents; a pack is one or the other`); continue; }
    if (!hasPulls && !hasContents) { out.push(`pack "${pack.key}" has neither pulls nor contents`); continue; }
    if (isFixed(pack)) {
      if (!Array.isArray(pack.contents) || !pack.contents.length) out.push(`pack "${pack.key}" has no cards in its contents`);
      else for (const k of new Set(pack.contents)) {
        const card = instance.cards.find((c) => c.key === k);
        if (!card) out.push(`pack "${pack.key}" holds "${k}", and the instance has no such card`);
        else if (!inPrint(card)) out.push(`pack "${pack.key}" holds "${k}", which is out of print; no pack gives out a card that is out of print`);
        else if (withheld(card, instance.settings)) out.push(`pack "${pack.key}" holds "${k}", which this instance withholds`);
        else if (card.eventOnly) out.push(`pack "${pack.key}" holds "${k}", which is event-only; an event-only card is found only through its events`);
      }
      if ('leaves' in pack) out.push(`pack "${pack.key}" is fixed and has a leaves list; a fixed pack leaves nothing out`);
      continue;
    }
    if (!Array.isArray(pack.pulls) || !pack.pulls.length) { out.push(`pack "${pack.key}" has no pulls`); continue; }
    for (const k of pack.leaves ?? []) {
      const card = instance.cards.find((c) => c.key === k);
      if (!card) out.push(`pack "${pack.key}" leaves out "${k}", and the instance has no such card`);
      else if (!inPrint(card)) out.push(`pack "${pack.key}" leaves out "${k}", which is out of print; a card out of print is never reached, so there is nothing to leave out`);
    }
    (pack.pulls as readonly Pull[]).forEach((pull, i) => {
      const where = `pack "${pack.key}", pull ${i + 1}`;
      const weights = Object.entries(pull.weights ?? {});
      if (!weights.length) out.push(`${where} has no weights`);
      for (const [rarity, w] of weights) {
        if (!isWhole(w, 1)) out.push(`${where} has a weight of ${JSON.stringify(w)} for ${rarity}; a weight is a positive whole number`);
        const eligible = instance.cards.some((c) => inPrint(c) && !c.eventOnly && c.rarity === rarity && !(pack.leaves ?? []).includes(c.key));
        if (!eligible) out.push(`${where} names ${rarity}, and the pack has no eligible card of that rarity`);
      }
    });
  }
  const start = instance.settings?.startingPack;
  if (typeof start === 'string') {
    const named = packs.find((p) => p.key === start);
    if (!named) out.push(`setting "startingPack" is "${start}", and that is no pack of this instance's`);
    else if (!isFixed(named)) out.push(`setting "startingPack" is "${start}", which is a pull pack; the starting pack is a fixed pack`);
  }
  const names = (s: SlotSeed) => ('card' in s.item ? `card "${s.item.card}"` : `pack "${s.item.pack}"`);
  for (const slot of machine) {
    const who = `the slot for ${names(slot)}`;
    if ('card' in slot.item) {
      const card = instance.cards.find((c) => c.key === (slot.item as { card: string }).card);
      if (!card) out.push(`${who} names a card, and the instance has no such card`);
      else if (!inPrint(card)) out.push(`${who} names a card that is out of print; the machine sells no card that is out of print`);
      else if (card.eventOnly) out.push(`${who} names an event-only card; an event-only card is found only through its events`);
    }
    else if (!packs.some((p) => p.key === (slot.item as { pack: string }).pack)) out.push(`${who} names a pack, and the instance has no such pack`);
    if (!isWhole(slot.price, 1) || slot.price > INT4_MAX) out.push(`${who} has a price of ${JSON.stringify(slot.price)}; a price is a whole number of hundredths from 1 to ${INT4_MAX}`);
    if (!['onSale', 'soldOut', 'hidden'].includes(slot.availability)) out.push(`${who} has the availability ${JSON.stringify(slot.availability)}; it is onSale, soldOut or hidden`);
  }
  for (const k of duplicates(machine, names)) out.push(`two slots sell ${k}`);
  return out;
}

/** Problems with the gear, the trophy catalog, the event lines and the odds that draw from them, each a sentence naming what is wrong. */
function cosmeticsProblems(instance: Instance): string[] {
  const out: string[] = [];
  const gear = Array.isArray(instance.gear) ? instance.gear : (out.push('the instance has no gear list'), []);
  const catalog = instance.trophies;
  const lines: readonly EventLine[] = Array.isArray(instance.events?.lines) ? instance.events.lines : (out.push('the instance has no event lines list'), []);
  for (const k of duplicates(gear, (g) => g.key)) out.push(`gear key "${k}" is used twice`);
  // What gear_kinds holds (supabase/migrations/0205_gear.sql): a key of lower-case words.
  for (const g of gear) {
    if (typeof g.key !== 'string' || !/^[a-z][a-z0-9-]*$/.test(g.key)) out.push(`gear key "${String(g.key)}" is not lower-case words (letters, digits and hyphens, beginning with a letter)`);
    if (instance.cards.some((c) => c.key === g.key)) out.push(`gear key "${g.key}" is also a card's key; the log's lines name both`);
    if (!RARITIES.includes(g.rarity)) out.push(`gear "${g.key}" has the rarity ${JSON.stringify(g.rarity)}; a rarity is ${RARITIES.slice(0, -1).join(', ')} or ${RARITIES.at(-1)}`);
    if (g.pair !== undefined && g.pair !== true) out.push(`gear "${g.key}" has the pair setting ${JSON.stringify(g.pair)}; it is true or left out`);
  }
  if (typeof catalog !== 'object' || catalog === null || !Array.isArray(catalog.kinds)) out.push('the instance has no trophy catalog');
  else {
    for (const k of duplicates(catalog.kinds, (t) => t.key)) out.push(`trophy key "${k}" is used twice`);
    // What trophy_kinds holds (supabase/migrations/0206_trophies.sql): a key of lower-case words, never the admin page's `made-` prefix, a short name, short words.
    for (const t of catalog.kinds) {
      if (typeof t.key === 'string' && t.key.startsWith('made-')) out.push(`trophy key "${t.key}" begins "made-", which is the admin page's`);
      else if (typeof t.key !== 'string' || !/^[a-z][a-z0-9-]*$/.test(t.key)) out.push(`trophy key "${String(t.key)}" is not lower-case words (letters, digits and hyphens, beginning with a letter)`);
      if (typeof t.name !== 'string' || t.name.length < 1 || t.name.length > 60) out.push(`trophy "${t.key}" has a name of ${typeof t.name === 'string' ? t.name.length : 0} characters; a name is 1 to 60`);
      if (t.line !== undefined && t.line.length > 200) out.push(`trophy "${t.key}" has words of ${t.line.length} characters; at most 200`);
    }
    const kind = (key: string) => catalog.kinds.find((t) => t.key === key);
    const named = (who: string, key: string) => (kind(key) ? true : (out.push(`${who} "${key}", and the instance has no such kind`), false));
    (Array.isArray(catalog.seasonPlaces) ? catalog.seasonPlaces : []).forEach((key, i) => {
      if (named(`season place ${i + 1} names the trophy`, key) && kind(key)!.belt) out.push(`season place ${i + 1} is the belt "${key}"; a belt has one holder, and a place is given to each who earns it`);
    });
    if (!Array.isArray(catalog.seasonPlaces) || catalog.seasonPlaces.length !== 3) out.push('the trophy catalog names three season places: first, second and third');
    for (const key of catalog.boss ?? []) named('the Boss\'s trophies name', key);
    if (named('the trophy for a met demand names', catalog.demandMet) && kind(catalog.demandMet)!.belt) out.push(`the trophy for a met demand is the belt "${catalog.demandMet}"; every counted character gets it, and a belt has one holder`);
  }
  for (const k of duplicates(lines, (l) => l.key)) out.push(`event line key "${k}" is used twice`);
  for (const l of lines) {
    if (typeof l.text !== 'string' || l.text.trim() === '') out.push(`event line "${l.key}" has no text`);
    else if ((l.outcome === 'gear' || l.outcome === 'card') && !l.text.includes('{item}')) out.push(`event line "${l.key}" is a ${l.outcome} line and does not say {item}, the found item's name`);
    if (!(COSMETICS_OUTCOMES as readonly string[]).includes(l.outcome)) out.push(`event line "${l.key}" has the outcome ${JSON.stringify(l.outcome)}; an outcome is line, gear or card`);
  }
  // A line's rarity and the item it gives; an event is at least as rare as its item (RARITIES' order is the order of rarity).
  const cards = Array.isArray(instance.cards) ? instance.cards : [];
  for (const l of lines) {
    if (l.rarity !== undefined && !RARITIES.includes(l.rarity)) out.push(`event line "${l.key}" has the rarity ${JSON.stringify(l.rarity)}; a rarity is ${RARITIES.slice(0, -1).join(', ')} or ${RARITIES.at(-1)}`);
  }
  for (const l of lines) {
    if (l.item === undefined) continue;
    if (l.outcome === 'line') { out.push(`event line "${l.key}" is a line event and names the item "${l.item}"; only a gear or card event gives an item`); continue; }
    if (l.outcome !== 'gear' && l.outcome !== 'card') continue;
    const found = l.outcome === 'gear' ? gear.find((g) => g.key === l.item) : cards.find((c) => c.key === l.item);
    if (!found) out.push(`event line "${l.key}" names the ${l.outcome} "${l.item}", and the instance has no such ${l.outcome}`);
    else if (RARITIES.includes(eventRarity(l)) && RARITIES.indexOf(eventRarity(l)) < RARITIES.indexOf(found.rarity)) out.push(`event line "${l.key}" is ${eventRarity(l)} and names the ${found.rarity} ${l.outcome} "${l.item}"; an event is at least as rare as the item it gives`);
  }
  // An event-only item is found only through an event line; with the odds readable, that line must sit at a rarity eventRarity weighs.
  const weighed = cosmeticsRule(instance.settings?.cosmetics) === null ? instance.settings?.cosmetics?.events?.eventRarity : undefined;
  const findable = (l: EventLine) => !weighed || (weighed[eventRarity(l)] ?? 0) > 0;
  for (const g of gear) {
    if (!g.eventOnly) continue;
    const named = lines.filter((l) => l.outcome === 'gear' && l.item === g.key);
    if (!named.length) out.push(`gear "${g.key}" is event-only and no event line names it, so it could never be found`);
    else if (!named.some(findable)) out.push(`gear "${g.key}" is event-only and no event line at a rarity events.eventRarity weighs names it, so it could never be found`);
  }
  for (const c of cards) {
    if (!c.eventOnly || c.retired) continue;
    const named = lines.filter((l) => l.outcome === 'card' && l.item === c.key);
    if (!named.length) out.push(`card "${c.key}" is event-only and no event line names it, so it could never be found`);
    else if (!named.some(findable)) out.push(`card "${c.key}" is event-only and no event line at a rarity events.eventRarity weighs names it, so it could never be found`);
  }
  // Settings are checked on their own; the odds read here only once they hold.
  const events = instance.settings?.cosmetics?.events;
  if (cosmeticsRule(instance.settings?.cosmetics) === null && events) {
    for (const o of COSMETICS_OUTCOMES) if (!lines.some((l) => l.outcome === o)) out.push(`the events' outcome "${o}" has no event line, and a Random Event that picks it would have nothing to say`);
    for (const o of COSMETICS_OUTCOMES) {
      const mine = lines.filter((l) => l.outcome === o);
      if (mine.length && !mine.some((l) => (events.eventRarity[eventRarity(l)] ?? 0) > 0)) out.push(`the events' outcome "${o}" has no event line at a rarity events.eventRarity weighs, and a Random Event that picks it would have nothing to say`);
    }
    for (const rarity of Object.keys(events.gearRarity)) if (!gear.some((g) => g.rarity === rarity && !g.eventOnly)) out.push(`events.gearRarity names ${rarity}, and the instance has no gear of that rarity that can be drawn`);
    for (const rarity of Object.keys(events.cardRarity)) if (!instance.cards.some((c) => c.rarity === rarity && !c.eventOnly)) out.push(`events.cardRarity names ${rarity}, and the instance has no card of that rarity that can be drawn`);
  }
  return out;
}
/** The reaction kinds a player is offered: every kind but the retired ones, in list order. A retired kind stays in `reactions`, where the Acts that hold it, the settlement and the earn check still read it. */
export function offeredReactions(instance: Pick<Instance, 'reactions'>): readonly ReactionKind[] {
  return instance.reactions.filter((r) => r.retired !== true);
}
export function instanceProblems(instance: Instance): string[] {
  const out: string[] = [];
  const lists = ['classes', 'cards', 'reactions', 'boards', 'ranks', 'pipStyles'] as const;
  for (const key of lists) if (!Array.isArray(instance[key])) out.push(`the instance has no ${key} list`);
  if (out.length) return [...out, ...settingsProblems(instance.settings)];
  for (const k of duplicates(instance.reactions, (r) => r.key)) out.push(`reaction key "${k}" is used twice`);
  for (const e of duplicates(instance.reactions, (r) => r.emoji)) out.push(`reaction emoji "${e}" is used twice`);
  for (const r of instance.reactions) {
    if (r.key.startsWith(LOCAL_PREFIX)) out.push(`reaction key "${r.key}" starts with ${LOCAL_PREFIX}, which is kept for reactions a card adds to one post`);
    if (!QUADRANTS.includes(r.quadrant)) out.push(`reaction "${r.key}" has no quadrant (${JSON.stringify(r.quadrant)} is not one of ${QUADRANTS.join(', ')})`);
    if (r.retired !== undefined && r.retired !== true) out.push(`reaction "${r.key}" has retired ${JSON.stringify(r.retired)}; retired is true or left out`);
  }
  if (!instance.classes.length) out.push('the instance has no class');
  for (const k of duplicates(instance.classes, (c) => c.key)) out.push(`class key "${k}" is used twice`);
  /* A public class is a bar on the postbit (engine/ui/postbit/GroupBar.tsx), so its name fits one, as a group's badge does. */
  for (const c of instance.classes) for (const p of barWordsProblems(c.name, 'its name')) out.push(`class "${c.key}": ${p}`);
  for (const k of duplicates(instance.cards, (c) => c.key)) out.push(`card key "${k}" is used twice`);
  out.push(...leftProblems(instance));
  for (const c of instance.cards) {
    if (c.stack !== undefined && !isWhole(c.stack, 1)) out.push(`card "${c.key}" stacks ${JSON.stringify(c.stack)}; a stack is a whole number, at least 1`);
    out.push(...surfaceProblems(c));
    out.push(...playProblems(c, new Set(instance.reactions.map((r) => r.key)), new Set(instance.reactions.filter((r) => r.retired === true).map((r) => r.key))), ...reachProblems(c, instance.settings), ...drawProblems(c), ...driveProblems(c, instance.settings), ...needsMessageProblems(c), ...wrapsProblems(c));
  }
  if (!instance.boards.length) out.push('the instance has no board');
  for (const s of duplicates(instance.boards, (b) => b.slug)) out.push(`board slug "${s}" is used twice`);
  const systems = instance.boards.filter((b) => b.system === true);
  if (!systems.length) out.push('no board is The System\'s: exactly one board sets system: true, where The System posts');
  if (systems.length > 1) out.push(`${systems.length} boards are The System's (${systems.map((b) => b.slug).join(', ')}); exactly one is`);
  if (instance.boards.length && systems.length === instance.boards.length) out.push('the instance has no board for players: every board is The System\'s');
  out.push(...developerProblems(instance.developer), ...anonymousProblems(instance.anonymous), ...packProblems(instance), ...cosmeticsProblems(instance));
  out.push(...groupsProblems(instance.groups));
  out.push(...providersProblems(instance.providers));
  if (!instance.ranks.length) out.push('the instance has no rank');
  instance.ranks.forEach((r, i) => {
    if (typeof r.name !== 'string' || r.name.trim() === '') out.push('a rank has no name');
    if (!Number.isSafeInteger(r.from)) out.push(`rank "${r.name}" is from ${r.from}; a rank is from a whole number of hundredths`);
    else if (i === 0 && r.from !== 0) out.push(`the first rank is from 0, not ${r.from}`);
    else if (i > 0 && !(r.from > instance.ranks[i - 1]!.from)) out.push(`rank "${r.name}" is from ${r.from}, not above the rank before it`);
  });
  for (const k of duplicates(instance.pipStyles, (p) => p.key)) out.push(`pip style "${k}" is used twice`);
  if (!instance.pipStyles.some((p) => p.key === 'default')) out.push('there is no pip style "default", every character\'s until its player picks another');
  for (const p of instance.pipStyles) {
    if (typeof p.key !== 'string' || !/^[a-z][a-z0-9-]*$/.test(p.key)) out.push(`pip style key "${p.key}" is not lowercase words joined by hyphens`);
    for (const part of ['name', 'full', 'empty'] as const) if (typeof p[part] !== 'string' || p[part].trim() === '') out.push(`pip style "${p.key}" has no ${part}`);
  }
  out.push(...copyProblems(instance.copy, instance.cards.some((c) => c.duel !== undefined)));
  const settingsSay = settingsProblems(instance.settings);
  out.push(...settingsSay);
  // Every economy number a class or card reads is one the settings hold.
  const economy = instance.settings?.economy;
  if (economy && typeof economy === 'object' && !Array.isArray(economy)) {
    const check = (who: string, read: EconomyRead) => {
      const { key, whole = false, min = undefined, max = undefined } = typeof read === 'string' ? { key: read } : read;
      const n = economy[key];
      if (typeof n !== 'number' || !Number.isFinite(n)) return `${who} reads economy "${key}", which the settings do not hold`;
      if (whole && !Number.isSafeInteger(n)) return `${who} reads economy "${key}" as ${n}; it must be a whole number`;
      if (min !== undefined && n < min) return `${who} reads economy "${key}" as ${n}; it must be at least ${min}`;
      if (max !== undefined && n > max) return `${who} reads economy "${key}" as ${n}; it must be at most ${max}`;
      return null;
    };
    for (const c of instance.classes) for (const r of c.reads ?? []) { const why = check(`class "${c.key}"`, r); if (why) out.push(why); }
    for (const c of instance.cards) {
      for (const r of c.reads ?? []) { const why = check(`card "${c.key}"`, r); if (why) out.push(why); }
    }
  }
  // Every number a card reads for the screens is one the card settings hold, within the card's bounds.
  const held = instance.settings?.cardSettings;
  if (held && typeof held === 'object' && !Array.isArray(held)) {
    for (const c of instance.cards ?? []) {
      for (const r of c.screenReads ?? []) {
        const { key, whole = false, min = undefined, max = undefined } = typeof r === 'string' ? { key: r } : r;
        const n = held[key];
        const who = `card "${c.key}" reads card setting "${key}"`;
        if (typeof n !== 'number' || !Number.isFinite(n)) out.push(`${who}, which the settings do not hold`);
        else if (whole && !Number.isSafeInteger(n)) out.push(`${who} as ${n}; it must be a whole number`);
        else if (min !== undefined && n < min) out.push(`${who} as ${n}; it must be at least ${min}`);
        else if (max !== undefined && n > max) out.push(`${who} as ${n}; it must be at most ${max}`);
      }
    }
  }
  out.push(...systemProblems(instance));
  return out;
}

/** One string for each problem with the content an instance gives the server alone (types.ts ServerContent); empty when whole. A server that is not an object is a problem, never a throw. */
export function serverContentProblems(server: ServerContent): string[] {
  if (typeof server !== 'object' || server === null) return ['the server content is not an object'];
  return server.calendar === undefined ? [] : calendarProblems(server.calendar);
}

const CARD_KEY = /^[a-z][a-z0-9-]*$/;

/**
 * Cards that have left (card retirement design, section 1): a key is in one of the instance's cards, a card's `formerly` and its `withdrawn`,
 * never two; a `formerly` or `withdrawn` key is shaped like a card key; a refund is a positive whole number of hundredths. Out of print
 * is the card's own flag and needs nothing here; the packs and the machine refuse it in `packProblems`.
 */
function leftProblems(instance: Instance): string[] {
  const out: string[] = [];
  const withdrawn = Array.isArray(instance.withdrawn) ? instance.withdrawn : (out.push('the instance has no withdrawn list'), []);
  const cardKeys = new Set(instance.cards.map((c) => c.key));
  const formerly = instance.cards.flatMap((c) => (Array.isArray(c.formerly) ? c.formerly : []));
  for (const f of formerly) {
    if (typeof f.key !== 'string' || !CARD_KEY.test(f.key)) out.push(`formerly key "${String(f.key)}" is not lowercase words joined by hyphens`);
    if (typeof f.name !== 'string' || f.name.trim() === '') out.push(`formerly key "${String(f.key)}" has no name`);
  }
  for (const k of duplicates(formerly, (f) => f.key)) out.push(`key "${k}" is a card's formerly twice`);
  for (const k of new Set(formerly.map((f) => f.key))) if (cardKeys.has(k)) out.push(`key "${k}" is a card and was a card's formerly; a key that has been renamed away is never a card again`);
  for (const k of duplicates(withdrawn, (w) => w.key)) out.push(`withdrawn key "${k}" is used twice`);
  for (const w of withdrawn) {
    if (typeof w.key !== 'string' || !CARD_KEY.test(w.key)) out.push(`withdrawn key "${String(w.key)}" is not lowercase words joined by hyphens`);
    if (typeof w.name !== 'string' || w.name.trim() === '') out.push(`withdrawn "${w.key}" has no name`);
    if (!isWhole(w.refund, 1)) out.push(`withdrawn "${w.key}" refunds ${JSON.stringify(w.refund)}; a refund is a positive whole number of hundredths`);
    if (cardKeys.has(w.key)) out.push(`key "${w.key}" is a card and withdrawn; a withdrawn card is gone`);
    if (formerly.some((f) => f.key === w.key)) out.push(`key "${w.key}" is a card's formerly and withdrawn; a card has left one way`);
  }
  return out;
}

/** A surface card is a cast card on a post with a stack of 1 (surface design), and its limit is one of its screenReads, so the settings hold it within bounds. */
function surfaceProblems(c: CardRules): string[] {
  if (c.surface === undefined) return [];
  const out: string[] = [];
  const who = `card "${c.key}" has a surface`;
  if ((c.play ?? 'cast') !== 'cast') out.push(`${who}, and only a cast card does`);
  if (c.reaches !== undefined && !(c.reaches.length === 1 && c.reaches[0] === 'post')) out.push(`${who}, and a card that does reaches a post alone`);
  if ((c.stack ?? 1) !== 1) out.push(`${who} and a stack of ${JSON.stringify(c.stack)}; a surface card has a stack of 1`);
  if (!(c.screenReads ?? []).some((r) => (typeof r === 'string' ? r : r.key) === c.surface?.limitKey)) out.push(`${who} whose limit "${c.surface.limitKey}" is not one of its screenReads`);
  if (!isWhole(c.surface.mostLive, 1)) out.push(`${who} whose most live draws is ${JSON.stringify(c.surface.mostLive)}; it is a whole number, at least 1`);
  return out;
}

/**
 * A card's rarity, play, trap and gimmick, each refused naming the card (the card types design, sections 4 and 5). Only a set card has a
 * trap, only a use card has a gimmick, and each says its way out. seed_instance holds the same pairings.
 */
function playProblems(c: CardRules, reactionKeys: ReadonlySet<string> = new Set(), retiredKeys: ReadonlySet<string> = new Set()): string[] {
  const out: string[] = [];
  const who = `card "${c.key}"`;
  if (c.rarity === undefined) out.push(`${who} has no rarity; a rarity is ${RARITIES.slice(0, -1).join(', ')} or ${RARITIES.at(-1)}`);
  else if (!RARITIES.includes(c.rarity)) out.push(`${who} has the rarity ${JSON.stringify(c.rarity)}; a rarity is ${RARITIES.slice(0, -1).join(', ')} or ${RARITIES.at(-1)}`);
  const play = c.play ?? 'cast';
  if (!PLAYS.includes(play)) out.push(`${who} is played ${JSON.stringify(play)}; a card is cast, used, set or kept`);
  if (play === 'keep') out.push(`${who} is kept, and Keep is not built until it is designed`);
  if (c.trap !== undefined && play !== 'set') out.push(`${who} has a trap, and only a set card has one`);
  if (play === 'set' && c.trap === undefined) out.push(`${who} is a set card with no trap`);
  if (c.drawsEffect !== undefined && !(c.reaches === undefined || (Array.isArray(c.reaches) && c.reaches.includes('post')))) out.push(`${who} draws an effect and reaches no post; an effect is drawn on a post`);
  if (c.drawsEffect?.final === true && c.drawsEffect.cleared === undefined) out.push(`${who} says its clear is final and gives no cleared; a clear is read from cleared`);
  if (c.drawsEffect !== undefined && play === 'set') out.push(`${who} draws an effect and is a set card; a set card counts as a back and declares nothing`);
  const beyond = Array.isArray(c.reaches) && c.reaches.some((r) => r !== 'post');
  const postAlone = !beyond;
  // A cast earn reaches a character alone or a post alone (reaches left out is a post).
  const castEarn = play === 'cast' && c.gimmick?.kind === 'earn' && (c.reaches === undefined || (Array.isArray(c.reaches) && c.reaches.length === 1 && (c.reaches[0] === 'character' || c.reaches[0] === 'post')));
  if (c.gimmick !== undefined && play !== 'use' && !castEarn) out.push(`${who} has a gimmick, and only a use card has one, or a cast card on a character alone or a post alone an earn`);
  if (castEarn) out.push(...gimmickProblems(c.gimmick, who, reactionKeys, retiredKeys));
  if (castEarn && postAlone && c.lasts === undefined) out.push(`${who} has an earn with no time up (lasts); an earn on a cast card ends at its time`);
  if (play === 'use') {
    if (c.gimmick === undefined) out.push(`${who} is a use card with no gimmick`);
    else out.push(...gimmickProblems(c.gimmick, who, reactionKeys, retiredKeys));
    if (c.lasts === undefined) out.push(`${who} is a use card with no time up (lasts); a use card ends at its time`);
    const outside = Array.isArray(c.reaches) ? c.reaches.filter((r) => r !== 'post' && r !== 'character' && r !== 'thread') : [];
    if (outside.length) out.push(`${who} is a use card and reaches ${outside.map((r) => (r === 'board' ? 'a board' : JSON.stringify(r))).join(' and ')}; a use card reaches a post, a character or a thread`);
  }
  // A cast on a post may end (a skim, a veil); a set card does not, it springs and lands as a cast with its own time.
  if (c.lasts !== undefined && play !== 'use' && play !== 'cast' && !beyond) out.push(`${who} has a time up (lasts), and only a use card, a cast card or a card reaching beyond a post does`);
  if (c.lasts !== undefined && !isSpan(c.lasts, LASTS_UNITS)) out.push(`${who} lasts ${JSON.stringify(c.lasts)}; it must be a span: a unit of hour, day, week or month and a whole count from 1 to 1000`);
  const on = (c.trap?.trigger as { on?: unknown } | undefined)?.on;
  if (c.trap !== undefined && !TRIGGERS.includes(on as never)) out.push(`${who} springs on ${on === undefined || on === null ? 'nothing' : JSON.stringify(on)}; a set card springs on ${TRIGGERS.join(' or ')}`);
  const match = c.trap?.match;
  if (c.trap !== undefined && c.catches === undefined && match === undefined && on === 'cast') out.push(`${who} springs on a cast and names no card to catch (catches) or match (match)`);
  if (match !== undefined && c.catches !== undefined) out.push(`${who} names a card (catches) and has a match; a set card has one of the two`);
  if (match !== undefined && play === 'set' && on !== 'cast') out.push(`${who} has a match, and only a set card that springs on a cast does`);
  else if (match !== undefined && play === 'set') out.push(...matchProblems(match, who));
  if (c.catches !== undefined && typeof c.catches !== 'function') out.push(`${who} has a catch that is not a function`);
  else if (c.catches !== undefined && !(play === 'set' && on === 'cast')) out.push(`${who} has a catch, and only a set card that springs on a cast does`);
  if (c.gimmick?.kind === 'noQuote' && c.reaches !== undefined && !(Array.isArray(c.reaches) && c.reaches.length === 1 && c.reaches[0] === 'post')) out.push(`${who} stops quotes, and a card that stops quotes reaches a post alone`);
  if (c.gimmick?.kind === 'pierce') {
    if (play !== 'use') out.push(`${who} has a pierce and is not a use card`);
    if (!(Array.isArray(c.reaches) && c.reaches.length === 1 && c.reaches[0] === 'character')) out.push(`${who} has a pierce and reaches more than a character`);
    const upTo = c.gimmick.upTo;
    if (RARITIES.includes(upTo) && RARITIES.includes(c.rarity) && !atOrBelow(upTo, c.rarity)) out.push(`${who} has a pierce up to ${upTo}, rarer than the card`);
  }
  if (c.gimmick?.kind === 'ride' && postAlone === false) out.push(`${who} has a ride, and a card with a ride reaches a post alone`);
  if (c.trap?.outcome !== undefined) out.push(...outcomeProblems(c.trap.outcome, who, play, on));
  if (c.skim !== undefined) out.push(...skimProblems(c, who, play));
  if (c.refunds !== undefined) out.push(...refundsProblems(c, who, play));
  out.push(...veilProblems(c, who, play));
  out.push(...rewindProblems(c, who, play));
  if (c.scoresAs !== undefined) {
    if (c.scoresAs !== true) out.push(`${who} has scoresAs ${JSON.stringify(c.scoresAs)}; scoresAs is true or left out`);
    else {
      if (play !== 'cast') out.push(`${who} scores as a class, and only a cast card does`);
      if (!(Array.isArray(c.reaches) && c.reaches.length === 1 && c.reaches[0] === 'character')) out.push(`${who} scores as a class, and a card that does reaches a character alone`);
    }
  }
  if (c.duel !== undefined) out.push(...duelProblems(c, who, play));
  if (c.writes !== undefined && (typeof c.writes !== 'object' || c.writes === null || typeof c.writes.tokens !== 'function' || typeof c.writes.frame !== 'function')) out.push(`${who} has writes that are not a tokens function and a frame function`);
  else if (c.writes !== undefined && Array.isArray(c.reaches) && c.reaches.some((r) => r !== 'post')) out.push(`${who} writes, and a card that writes reaches a post alone`);
  // A card that writes is a cast card, cast face up: never a set card, which springs later, nor a use card; and decideSet refuses to set it face down.
  if (c.writes !== undefined && play !== 'cast') out.push(`${who} writes, and only a cast card does: it is cast face up, never set face down`);
  if (c.replies !== undefined) {
    if (c.replies !== true) out.push(`${who} replies ${JSON.stringify(c.replies)}; replies is true or left out`);
    else {
      if (play !== 'cast') out.push(`${who} replies, and only a cast card does`);
      if (!(c.reaches === undefined || (Array.isArray(c.reaches) && c.reaches.length === 1 && c.reaches[0] === 'post'))) out.push(`${who} replies, and a card that replies reaches a post alone`);
      if (c.stack !== undefined && c.stack !== 1) out.push(`${who} replies, and a card that replies has a stack of 1`);
      if (c.writes !== undefined) out.push(`${who} replies and writes; a card that replies does not write`);
    }
  }
  if (c.keeps !== undefined) {
    if (c.keeps !== true) out.push(`${who} keeps ${JSON.stringify(c.keeps)}; keeps is true or left out`);
    // A thread's play or a character's (docs/plans/2026-11-12-glitter-keeps-plan.md). SQL mirrors none of this (0348_post_under.sql).
    else if (!(play === 'cast' && Array.isArray(c.reaches) && c.reaches.length === 1 && ['thread', 'character'].includes(c.reaches[0] as string) && c.lasts !== undefined)) out.push(`${who} keeps, and only a cast card that reaches one thread or one character, with a time up, does`);
  }
  if (c.discipline !== undefined) out.push(...disciplineProblems(c, who, play));
  if (c.cuts !== undefined) out.push(...cutsProblems(c, who, play));
  if (c.setPhrase !== undefined && typeof c.setPhrase !== 'function') out.push(`${who} has a set phrase that is not a function`);
  else if (c.setPhrase !== undefined && play !== 'cast') out.push(`${who} has a set phrase, and only a cast card has one`);
  if (c.setAs !== undefined) out.push(...setAsProblems(c, who, play));
  return out;
}

/** `setAs` is a Move's, one that can be set face down, and its answer for the card's default configuration is one the card accepts (a card with no default is not asked). */
function setAsProblems(c: CardRules, who: string, play: string): string[] {
  if (typeof c.setAs !== 'function') return [`${who} has a setAs that is not a function`];
  if (play !== 'cast' || faceUpOnly(c)) return [`${who} has a setAs, and only a Move that can be set face down does`];
  try {
    const plain = c.validateConfig({});
    if (!plain.ok) return [];
    const set = c.validateConfig(c.setAs(plain.value));
    return set.ok ? [] : [`${who} has a setAs whose answer for its default configuration it refuses: ${set.why}`];
  } catch (e) {
    return [`${who} has a setAs that fails on its default configuration: ${e instanceof Error ? e.message : String(e)}`];
  }
}

/** The effects a discipline card holds apart from, as `who` names them (a card has a discipline, writes, replies and so on, never two of them). */
const NOT_WITH_DISCIPLINE: readonly [keyof CardRules, string][] = [
  ['writes', 'writes'], ['replies', 'replies'], ['keeps', 'keeps'], ['skim', 'a skim'], ['scoresAs', 'scoresAs'],
  ['gimmick', 'a gimmick'], ['draws', 'draws'], ['drive', 'a drive'], ['needsMessage', 'needsMessage'], ['surface', 'a surface'],
];

/**
 * A discipline (card notes, Part 5): one of four kinds on a cast card, with no other effect. A relief and an unban reach a character alone and are over when they land, so
 * they have no time up, no stack and no pin; a fall reaches a post alone, with a stack of 1 and no time up (a filing ends it); a watch reaches a character alone, with a time up
 * and a weight above 1 and at most 10. seed_instance holds the same.
 */
function disciplineProblems(c: CardRules, who: string, play: string): string[] {
  const d = c.discipline as unknown;
  if (typeof d !== 'object' || d === null) return [`${who} has a discipline that is not an object with a kind`];
  const e = d as Record<string, unknown>;
  if (!DISCIPLINE_KINDS.includes(e.kind as never)) return [`${who} has the discipline kind ${JSON.stringify(e.kind)}; a discipline is ${DISCIPLINE_KINDS.slice(0, -1).join(', ')} or ${DISCIPLINE_KINDS.at(-1)}`];
  const kind = e.kind as string;
  const a = `${kind === 'unban' ? 'an' : 'a'} ${kind}`;
  const out: string[] = [];
  if (play !== 'cast') out.push(`${who} has a discipline, and only a cast card does`);
  for (const [field, said] of NOT_WITH_DISCIPLINE) if (c[field] !== undefined) out.push(`${who} has ${a} and ${said}; a card with a discipline has no other effect`);
  const reaches: unknown = c.reaches;
  const only = (reach: string): boolean => (reach === 'post' && reaches === undefined) || (Array.isArray(reaches) && reaches.length === 1 && reaches[0] === reach);
  const reachWord = kind === 'fall' ? 'post' : 'character';
  if (!only(reachWord)) out.push(`${who} has ${a}, and ${a} reaches a ${reachWord} alone`);
  if (kind === 'relief') {
    if (e.points !== 'lightestBand' && e.points !== 'all') out.push(`${who} has a relief of ${JSON.stringify(e.points)}; relief takes the lightestBand or all`);
  }
  if (kind === 'relief' || kind === 'unban') {
    for (const [field, said] of [['lasts', 'a time up'], ['stack', 'a stack'], ['pins', 'pins']] as const) {
      if (c[field] !== undefined) out.push(`${who} has ${a} and ${said}; ${a} is over when it lands and has none`);
    }
  }
  if (kind === 'fall') {
    if (c.stack !== undefined && c.stack !== 1) out.push(`${who} has a fall, and a fall has a stack of 1`);
    if (c.lasts !== undefined) out.push(`${who} has a fall and a time up; a fall lasts until a filing spends it`);
  }
  if (kind === 'watch') {
    if (c.lasts === undefined) out.push(`${who} has a watch with no time up (lasts); a watch ends at its time`);
    const w = e.weight;
    if (typeof w !== 'number' || !Number.isFinite(w) || !(w > 1 && w <= WATCH_WEIGHT_MOST)) out.push(`${who} has a watch of weight ${JSON.stringify(w) ?? 'none'}; weight is a number above 1 and at most ${WATCH_WEIGHT_MOST}`);
  }
  return out;
}

/** The effects a card that cuts holds apart from, as `who` names them. */
const NOT_WITH_CUTS: readonly [keyof CardRules, string][] = [
  ['gimmick', 'a gimmick'], ['skim', 'a skim'], ['refunds', 'refunds'], ['discipline', 'a discipline'], ['writes', 'writes'], ['replies', 'replies'], ['keeps', 'keeps'],
  ['scoresAs', 'scoresAs'], ['draws', 'draws'], ['drive', 'a drive'], ['surface', 'a surface'], ['veil', 'a veil'], ['needsMessage', 'needsMessage'],
];

/**
 * A card that cuts (the Buzzkill design, section 3.1): a cast card on a post, a character or both, over when it lands, so no time up, with no other effect, and
 * naming the rarest Gimmick it may end (`upTo`), no rarer than the card. card_kinds_problem holds the same.
 */
function cutsProblems(c: CardRules, who: string, play: string): string[] {
  const upTo = (c.cuts as { upTo?: unknown } | null)?.upTo;
  const out: string[] = [];
  if (!RARITIES.includes(upTo as never)) out.push(`${who} has cuts up to ${JSON.stringify(upTo) ?? 'nothing'}; a rarity is ${RARITIES.slice(0, -1).join(', ')} or ${RARITIES.at(-1)}`);
  if (play !== 'cast') out.push(`${who} has cuts and is not a cast card`);
  if (RARITIES.includes(upTo as never) && RARITIES.includes(c.rarity) && !atOrBelow(upTo as never, c.rarity)) out.push(`${who} has cuts up to ${upTo}, rarer than the card`);
  const reaches: unknown = c.reaches;
  const outside = Array.isArray(reaches) ? reaches.filter((r) => r !== 'post' && r !== 'character') : [];
  if (outside.length) out.push(`${who} has cuts and reaches ${outside.map((r) => (r === 'thread' ? 'a thread' : r === 'board' ? 'a board' : JSON.stringify(r))).join(' and ')}; a card that cuts reaches a post or a character`);
  if (c.lasts !== undefined) out.push(`${who} has cuts and a time up (lasts); a card that cuts is over when it lands`);
  for (const [field, said] of [['stack', 'a stack'], ['pins', 'pins']] as const) {
    if (c[field] !== undefined) out.push(`${who} has cuts and ${said}; a card that cuts is over when it lands and has none`);
  }
  const other = NOT_WITH_CUTS.find(([field]) => c[field] !== undefined);
  if (other) out.push(`${who} has cuts and ${other[1]}; a card that cuts has no other effect`);
  return out;
}

/** The effects a duel card holds apart from, as `who` names them. */
const NOT_WITH_DUEL: readonly [keyof CardRules, string][] = [
  ['scoresAs', 'scoresAs'], ['skim', 'a skim'], ['gimmick', 'a gimmick'], ['discipline', 'a discipline'], ['cuts', 'cuts'], ['writes', 'writes'], ['replies', 'replies'],
  ['keeps', 'keeps'], ['draws', 'draws'], ['needsMessage', 'needsMessage'],
];

/** A duel: a cast card that reaches a character alone, with a stack of 1 and no other effect, and two whole numbers of days. */
function duelProblems(c: CardRules, who: string, play: string): string[] {
  const d = c.duel as unknown;
  if (typeof d !== 'object' || d === null || Array.isArray(d)) return [`${who} has a duel of ${JSON.stringify(d)}; a duel is an object of banDays and restDays`];
  const out: string[] = [];
  if (play !== 'cast') out.push(`${who} has a duel, and only a cast card does`);
  const reaches: unknown = c.reaches;
  if (!(Array.isArray(reaches) && reaches.length === 1 && reaches[0] === 'character')) out.push(`${who} has a duel, and a duel reaches a character alone`);
  for (const field of ['banDays', 'restDays'] as const) {
    const days = (d as Record<string, unknown>)[field];
    if (!(isWhole(days, 1) && days <= 365)) out.push(`${who} has a duel with ${field} of ${JSON.stringify(days) ?? 'none'}; ${field} is a whole number from 1 to 365`);
  }
  const extra = Object.keys(d).filter((k) => k !== 'banDays' && k !== 'restDays');
  if (extra.length) out.push(`${who} has a duel with ${extra.join(' and ')}; a duel is an object of banDays and restDays alone`);
  // A stack below 1 has its own problem.
  if (c.stack !== undefined && c.stack > 1) out.push(`${who} has a duel and a stack of ${JSON.stringify(c.stack)}; a duel has a stack of 1`);
  for (const [field, said] of NOT_WITH_DUEL) if (c[field] !== undefined) out.push(`${who} has a duel and ${said}; a duel has no other effect`);
  return out;
}

/** The most a watch may multiply a character's weight in a patrol's draw. */
const WATCH_WEIGHT_MOST = 10;

/** A ride's or a skim's share: a fraction of a vote, above 0 and at most 1. `said` is how the card's words name what holds it ("a ride", "an outcome of share"). */
function shareProblem(e: Record<string, unknown>, who: string, what: string, said: string): string | null {
  if (e.share === undefined) return `${who} has ${what} with no share; share is above 0 and at most 1`;
  if (typeof e.share !== 'number' || !(e.share > 0 && e.share <= 1)) return `${who} has ${said} ${JSON.stringify(e.share)}; share is above 0 and at most 1`;
  return null;
}

/** A cast trap's outcome (Part 6 of the card notes): a ride, a refund or a lockout, on a set card that springs on a cast, beside a named card or a match. */
function outcomeProblems(o: unknown, who: string, play: string, on: unknown): string[] {
  if (typeof o !== 'object' || o === null) return [`${who} has an outcome that is not an object`];
  if (play !== 'set' || on !== 'cast') return [`${who} has an outcome, and only a set card that springs on a cast does`];
  const e = o as Record<string, unknown>;
  const out: string[] = [];
  if (e.kind === 'refund') {
    const extra = Object.keys(e).find((k) => k !== 'kind');
    if (extra !== undefined) out.push(`${who} has a refund outcome with ${extra}; a refund outcome has a kind alone`);
  } else if (e.kind === 'lockout') {
    const extra = Object.keys(e).find((k) => k !== 'kind' && k !== 'hours');
    if (extra !== undefined) out.push(`${who} has a lockout outcome with ${extra}; a lockout outcome has hours alone`);
    const h = e.hours;
    // A number reads bare and anything else as its JSON, so "24" (a string) does not read as a valid 24.
    if (h === undefined) out.push(`${who} has a lockout outcome with no hours; a lockout is a whole number of hours from 1 to 168`);
    else if (typeof h !== 'number' || !Number.isInteger(h) || h < 1 || h > 168) out.push(`${who} locks out for ${typeof h === 'number' ? String(h) : JSON.stringify(h)} hours; a lockout is a whole number of hours from 1 to 168`);
  } else if (e.kind !== 'ride') out.push(`${who} has an outcome of kind ${JSON.stringify(e.kind)}; an outcome is ride, refund or lockout`);
  else {
    // `every` is a ride's alone; a refund names it as a key it does not take.
    if (e.every !== undefined && e.every !== true) out.push(`${who} has an outcome whose every is ${JSON.stringify(e.every)}; every is true or left out`);
    const why = shareProblem(e, who, 'an outcome', 'an outcome of share'); if (why) out.push(why);
  }
  return out;
}

/** Refunds: a use card on a post alone with a time up, with the flavors it hands back and how many casts it does. */
function refundsProblems(c: CardRules, who: string, play: string): string[] {
  const r = c.refunds as unknown;
  if (typeof r !== 'object' || r === null) return [`${who} has refunds that are not an object`];
  const { flavors, count } = r as { flavors?: unknown; count?: unknown };
  const out: string[] = [];
  if (play !== 'use') out.push(`${who} has refunds, and only a use card does`);
  if (!(Array.isArray(c.reaches) && c.reaches.length === 1 && c.reaches[0] === 'post')) out.push(`${who} has refunds, and a card with refunds reaches a post alone`);
  if (c.lasts === undefined) out.push(`${who} has refunds with no time up (lasts)`);
  if (!Array.isArray(flavors) || flavors.length === 0 || flavorsBad(flavors) || new Set(flavors).size !== flavors.length) out.push(`${who} has refunds whose flavors are ${JSON.stringify(flavors)}; flavors are one or more of sweet, salty and pepperoni`);
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > 10) out.push(`${who} has refunds whose count is ${JSON.stringify(count)}; count is a whole number from 1 to 10`);
  return out;
}

/** A skim: a cast card that reaches a post alone, lasts and does not write, with a share of a vote. */
function skimProblems(c: CardRules, who: string, play: string): string[] {
  const k = c.skim as unknown;
  if (typeof k !== 'object' || k === null) return [`${who} has a skim that is not an object`];
  const out: string[] = [];
  const why = shareProblem(k as Record<string, unknown>, who, 'a skim', 'a skim of');
  if (why) out.push(why);
  if (play !== 'cast') out.push(`${who} has a skim, and only a cast card does`);
  if (Array.isArray(c.reaches) && c.reaches.some((r) => r !== 'post')) out.push(`${who} has a skim, and a card with a skim reaches a post alone`);
  if (c.lasts === undefined) out.push(`${who} has a skim with no time up (lasts); a skim ends at its time`);
  if (c.writes !== undefined) out.push(`${who} has a skim and writes; a card with a skim does not write`);
  return out;
}

/** A veil or a reaction (card notes, Part 3): a cast card on a post alone; a veil ends at its time, a reaction neither writes nor is seeded, and a card has one of the two. */
function veilProblems(c: CardRules, who: string, play: string): string[] {
  const out: string[] = [];
  const postOnly = Array.isArray(c.reaches) && c.reaches.length === 1 && c.reaches[0] === 'post';
  const flags = [['veil', c.veil !== undefined], ['reaction', c.reaction !== undefined]] as const;
  for (const [name, has] of flags) {
    if (!has) continue;
    if (play !== 'cast') out.push(`${who} has a ${name}, and only a cast card does`);
    if (c.reaches !== undefined && !postOnly) out.push(`${who} has a ${name}, and a card with a ${name} reaches a post alone`);
  }
  if (c.veil !== undefined) {
    if (c.veil !== 'author' && c.veil !== 'totals') out.push(`${who} has a veil of ${JSON.stringify(c.veil)}; a veil is author or totals`);
    if (c.lasts === undefined) out.push(`${who} has a veil with no time up (lasts); a veil ends at its time`);
  }
  if (c.reaction !== undefined) {
    if ((c.reaction as unknown) !== true) out.push(`${who} has a reaction of ${JSON.stringify(c.reaction)}; a reaction is true or left out`);
    if (c.writes !== undefined) out.push(`${who} has a reaction and writes; a card with a reaction does not write`);
    if (c.seeded) out.push(`${who} has a reaction and is seeded; a card with a reaction is not`);
  }
  if (c.veil !== undefined && c.reaction !== undefined) out.push(`${who} has both a veil and a reaction; a card has one of the two`);
  return out;
}

/** A rewind (the Time Machine design, section 3): a cast card on a post alone, with a time up and a rarity to turn away, and none of what a rewind has no way to carry. It does draw an effect (`drawsEffect`), which `draws` (what the server draws) is not. */
function rewindProblems(c: CardRules, who: string, play: string): string[] {
  if (c.rewind === undefined) return [];
  const out: string[] = [];
  const has = `${who} has a rewind, and`;
  if (play !== 'cast') out.push(`${has} only a cast card does`);
  if (!(Array.isArray(c.reaches) && c.reaches.length === 1 && c.reaches[0] === 'post')) out.push(`${has} a card with a rewind reaches a post alone`);
  if (c.lasts === undefined) out.push(`${has} a card with a rewind has a time up (lasts); a rewind ends at its time`);
  if (typeof c.rewind !== 'object' || c.rewind === null || Array.isArray(c.rewind) || !RARITIES.includes((c.rewind as { upTo: Rarity }).upTo)) out.push(`${has} its upTo is one of ${RARITIES.slice(0, -1).join(', ')} or ${RARITIES.at(-1)}`);
  const carried = [['gimmick', c.gimmick], ['veil', c.veil], ['reaction', c.reaction], ['writes', c.writes], ['replies', c.replies], ['draws', c.draws], ['drive', c.drive], ['surface', c.surface]] as const;
  for (const [name, value] of carried) if (value !== undefined) out.push(`${has} a card with a rewind has no ${name}`);
  return out;
}

const flavorsBad = (v: unknown): boolean => !Array.isArray(v) || v.some((f) => !ALIGNMENTS.includes(f as never));

/** A cast trap's match: at least a flavor list or a rarity, each from the engine's lists. */
function matchProblems(match: { flavors?: unknown; upTo?: unknown }, who: string): string[] {
  const out: string[] = [];
  if (typeof match !== 'object' || match === null) return [`${who} has a match that is not an object`];
  if (match.flavors === undefined && match.upTo === undefined) out.push(`${who} has a match that names no flavor and no rarity`);
  if (match.flavors !== undefined && (flavorsBad(match.flavors) || (match.flavors as unknown[]).length === 0)) out.push(`${who} has a match of the flavors ${JSON.stringify(match.flavors)}; a flavor is ${ALIGNMENTS.join(', ')}`);
  if (match.upTo !== undefined && !RARITIES.includes(match.upTo as never)) out.push(`${who} has a match up to ${JSON.stringify(match.upTo)}; a rarity is ${RARITIES.slice(0, -1).join(', ')} or ${RARITIES.at(-1)}`);
  return out;
}

/** A use card's gimmick: one of the engine's kinds, each with the numbers it needs (the card types design, section 5). */
function gimmickProblems(g: unknown, who: string, reactionKeys: ReadonlySet<string>, retiredKeys: ReadonlySet<string> = new Set()): string[] {
  if (typeof g !== 'object' || g === null) return [`${who} has a gimmick that is not an object`];
  const e = g as Record<string, unknown>;
  const out: string[] = [];
  const list = (v: unknown): v is unknown[] => Array.isArray(v) && v.length > 0;
  if (e.kind === 'ward') {
    if (e.upTo === undefined && e.flavors === undefined && e.cards === undefined) out.push(`${who} has a ward that names no rarity, flavor or card`);
    if (e.upTo !== undefined && !RARITIES.includes(e.upTo as never)) out.push(`${who} has a ward up to ${JSON.stringify(e.upTo)}; a rarity is ${RARITIES.slice(0, -1).join(', ')} or ${RARITIES.at(-1)}`);
    if (e.flavors !== undefined && (!list(e.flavors) || flavorsBad(e.flavors))) out.push(`${who} has a ward of the flavors ${JSON.stringify(e.flavors)}; a flavor is ${ALIGNMENTS.join(', ')}`);
    if (e.cards !== undefined && (!list(e.cards) || e.cards.some((k) => typeof k !== 'string'))) out.push(`${who} has a ward of the cards ${JSON.stringify(e.cards)}; cards are named by key`);
  } else if (e.kind === 'earn') {
    const word = (v: unknown): string => JSON.stringify(v) ?? 'undefined';
    if ((e.by === undefined) === (e.flat === undefined)) out.push(`${who} has an earn with no size; an earn has by or flat, and not both`);
    else if (e.by !== undefined && (typeof e.by !== 'number' || !(e.by > 0 && e.by <= 1))) out.push(`${who} has an earn of ${word(e.by)}; by is above 0 and at most 1`);
    else if (e.flat !== undefined && (typeof e.flat !== 'number' || !(e.flat > 0 && e.flat <= 1))) out.push(`${who} has an earn of flat ${word(e.flat)}; flat is above 0 and at most 1`);
    if (e.acts !== undefined) {
      if (e.by !== undefined) out.push(`${who} has an earn with acts and by; only a flat earn names acts`);
      else if (!list(e.acts) || e.acts.some((k) => !ACT_KINDS.includes(k as never))) out.push(`${who} has an earn naming the acts ${word(e.acts)}; an act is a kind of Act`);
    }
    if ('group' in e) out.push(`${who} has an earn with a group; no earn has one, and of the flat earns on one vote the largest applies`);
    if (e.quadrants === undefined && e.reactions === undefined) out.push(`${who} has an earn that names no quadrant and no reaction`);
    if (e.quadrants !== undefined) {
      if (!list(e.quadrants)) out.push(`${who} has an earn naming no quadrant; a quadrant is ${QUADRANTS.join(', ')}`);
      else for (const q of e.quadrants) if (!QUADRANTS.includes(q as never)) out.push(`${who} has an earn naming the quadrant ${JSON.stringify(q)}; a quadrant is ${QUADRANTS.join(', ')}`);
    }
    if (e.reactions !== undefined) {
      if (!list(e.reactions)) out.push(`${who} has an earn naming no reaction`);
      else for (const r of e.reactions) {
        if (typeof r !== 'string' || !reactionKeys.has(r)) out.push(`${who} has an earn naming the reaction ${JSON.stringify(r)}, which the instance does not have`);
        else if (retiredKeys.has(r)) out.push(`${who} has an earn naming the reaction ${JSON.stringify(r)}, which is retired`);
      }
    }
  } else if (e.kind === 'price') {
    if (!list(e.flavors) || flavorsBad(e.flavors)) out.push(`${who} has a price with no flavors; name at least one of ${ALIGNMENTS.join(', ')}`);
    if (!Number.isSafeInteger(e.add) || (e.add as number) <= 0) out.push(`${who} has a price that adds ${JSON.stringify(e.add)}; add is a positive whole number`);
  } else if (e.kind === 'ride') {
    const why = shareProblem(e, who, 'a ride', 'a ride of');
    if (why) out.push(why);
  } else if (e.kind === 'cushion') {
    if (typeof e.share !== 'number' || !(e.share > 0 && e.share <= 1)) out.push(`${who} has a cushion of ${JSON.stringify(e.share) ?? 'undefined'}; share is above 0 and at most 1`);
  } else if (e.kind === 'pierce') {
    if (!RARITIES.includes(e.upTo as never)) out.push(`${who} has a pierce up to ${JSON.stringify(e.upTo)}; a rarity is ${RARITIES.slice(0, -1).join(', ')} or ${RARITIES.at(-1)}`);
  } else if (e.kind === 'noQuote') {
    // It has no numbers: a card that stops quotes stops them all, and what it reaches is playProblems'.
  } else {
    out.push(`${who} has a gimmick of kind ${JSON.stringify(e.kind)}; a gimmick is ${GIMMICK_KINDS.slice(0, -1).join(', ')} or ${GIMMICK_KINDS.at(-1)}`);
  }
  return out;
}

const spanWords = (s: Span): string => `${s.count} ${s.unit}${s.count === 1 ? '' : 's'}`;

/**
 * A card's reaches (the card mechanic's design, section 7), each refused naming the card: a list of the four reaches, each once;
 * none beyond its rarity's (`reachRarity`); a time up for every card beyond a post, at most its reach's bound (`reachLasts`); and
 * a Set on a post alone. seed_instance (supabase/migrations/0055_card_reach.sql) holds the same.
 */
function reachProblems(c: CardRules, settings: Settings): string[] {
  if (c.reaches === undefined) return c.pins !== undefined ? [`card "${c.key}" pins ${JSON.stringify(c.pins)}; only a card that reaches a thread pins, and pins is true or left out`] : [];
  const who = `card "${c.key}"`;
  const reaches: readonly unknown[] = c.reaches;
  if (!Array.isArray(reaches) || !reaches.length || reaches.some((r) => !REACHES.includes(r as never)) || new Set(reaches).size !== reaches.length) {
    return [`${who} reaches ${JSON.stringify(c.reaches)}; a card reaches a list of post, character, thread or board, each once`];
  }
  const out: string[] = [];
  const beyond = BEYOND_POST.filter((r) => c.reaches!.includes(r));
  if ((c.play ?? 'cast') === 'set' && beyond.length) out.push(`${who} is a set card, and a set card lands only on a post`);
  if (c.pins !== undefined && (c.pins !== true || !c.reaches.includes('thread'))) out.push(`${who} pins ${JSON.stringify(c.pins)}; only a card that reaches a thread pins, and pins is true or left out`);
  if (beyond.length && c.lasts === undefined && !instant(c)) out.push(`${who} reaches beyond a post with no time up (lasts); every effect beyond a post ends at its time`);
  const least = settings?.reachRarity;
  const longest = settings?.reachLasts;
  for (const r of beyond) {
    const floor = least?.[r];
    if (RARITIES.includes(floor) && RARITIES.includes(c.rarity) && !atOrBelow(floor, c.rarity)) out.push(`${who} reaches a ${r}, which takes a card of ${floor} or rarer; it is ${c.rarity}`);
    const bound = longest?.[r];
    if (c.lasts !== undefined && isSpan(c.lasts, LASTS_UNITS) && bound !== undefined && isSpan(bound) && spanMs(c.lasts) > spanMs(bound)) {
      out.push(`${who} lasts ${spanWords(c.lasts)}, longer than a ${r} effect may (reachLasts.${r}, ${spanWords(bound)})`);
    }
  }
  return out;
}

/** A drive's span counts hours, days or weeks, never months: SQL's span_interval takes a month as a calendar month and spanMs as 30 days, so a monthly close could differ between them. */
const DRIVE_UNITS: readonly Span['unit'][] = ['hour', 'day', 'week'];

/** The most days a drive may last after its latest play: a month's drive would never close in play, and the close is computed from the plays. */
const DRIVE_LASTS_MOST_DAYS = 30;

/** A card's draw: a real list of distinct keys the server can store on a play, each naming the card (Jimmy Wails plan, Task 1). */
function drawProblems(c: CardRules): string[] {
  if (c.draws === undefined) return [];
  const who = `card "${c.key}"`;
  if (!Array.isArray(c.draws)) return [`${who} draws ${JSON.stringify(c.draws)}; draws is a list of keys`];
  if (!c.draws.length) return [`${who} draws nothing; a card with a draw lists at least one key, or leaves draws out`];
  const out: string[] = [];
  for (const k of c.draws) if (typeof k !== 'string' || !/^[a-z0-9-]{1,40}$/.test(k)) out.push(`${who} draws ${JSON.stringify(k)}; a draw is lowercase letters, digits and hyphens, 1 to 40`);
  for (const k of duplicates(c.draws.filter((k) => typeof k === 'string'), (k) => k)) out.push(`${who} draws "${k}" twice`);
  return out;
}

/** A card that wraps another (design 1.4): one box to a post, on a post alone, since the gift it holds is cast on one. */
function wrapsProblems(c: CardRules): string[] {
  if (c.wraps === undefined) return [];
  const who = `card "${c.key}" wraps a card`;
  const out: string[] = [];
  if (c.wraps !== true) out.push(`card "${c.key}" wraps ${JSON.stringify(c.wraps)}; wraps is true or left out`);
  if (c.play !== undefined && c.play !== 'cast') out.push(`${who}, and a present is a cast card`);
  if (c.stack !== undefined && c.stack !== 1) out.push(`${who}, and a present stacks at most 1`);
  if (c.lasts !== undefined) out.push(`${who}, and a present has no time up: nothing returns the gift from a box that wears off`);
  const reaches = Array.isArray(c.reaches) ? c.reaches : ['post'];
  if (reaches.length !== 1 || reaches[0] !== 'post') out.push(`${who}, and a card that wraps reaches a post alone`);
  return out;
}

/** The longest the words a blank message is refused with may be: the same bound as a caster's own message (MESSAGE_MOST). */
const NEEDS_MESSAGE_MOST = 200;

/** A card that needs a message: the refusal's words are a sentence, and only a cast or a use carries a message to need. */
function needsMessageProblems(c: CardRules): string[] {
  if (c.needsMessage === undefined) return [];
  const who = `card "${c.key}"`;
  if (typeof c.needsMessage !== 'string') return [`${who} needsMessage ${JSON.stringify(c.needsMessage)}; it is the sentence a blank message is refused with`];
  if (c.needsMessage.trim() === '') return [`${who} needs a message, and its refusal is empty`];
  const out: string[] = [];
  if (c.needsMessage.length > NEEDS_MESSAGE_MOST) out.push(`${who} needsMessage is longer than ${NEEDS_MESSAGE_MOST} characters`);
  if ((c.play ?? 'cast') === 'set') out.push(`${who} needs a message, and only a cast or a use carries one`);
  return out;
}

/**
 * A card's drive: a Cast reaching a post alone, with a span of at most 30 days, gift amounts and an overhead that are economy numbers
 * in range. The amounts are read from the economy as it stands, since the economy may be tuned later (the SQL reads it again at each gift).
 */
function driveProblems(c: CardRules, settings: Settings): string[] {
  const d = c.drive;
  if (d === undefined) return [];
  const who = `card "${c.key}" has a drive`;
  const out: string[] = [];
  if ((c.play ?? 'cast') !== 'cast') out.push(`${who}, and only a cast card does`);
  const reaches = c.reaches ?? ['post'];
  if (!Array.isArray(reaches) || reaches.length !== 1 || reaches[0] !== 'post') out.push(`${who}, and a drive card reaches a post alone`);
  if (typeof d !== 'object' || d === null) return [...out, `${who} that is not an object of lasts, gifts and overhead`];
  if (!isSpan(d.lasts, DRIVE_UNITS)) out.push(`${who} that lasts ${JSON.stringify(d.lasts)}; it must be a span: a unit of hour, day or week and a whole count from 1 to 1000`);
  else if (spanMs(d.lasts) > DRIVE_LASTS_MOST_DAYS * 86_400_000) out.push(`${who} that lasts ${spanWords(d.lasts)}, longer than the ${DRIVE_LASTS_MOST_DAYS} days a drive may`);
  const economy = settings?.economy;
  const held = economy !== null && typeof economy === 'object' && !Array.isArray(economy) ? economy : {};
  const gifts: readonly unknown[] = Array.isArray(d.gifts) ? d.gifts : [];
  if (!Array.isArray(d.gifts) || !gifts.length) out.push(`${who} with no gift amounts (gifts); a drive lists the economy keys of at least one`);
  for (const k of duplicates(gifts.filter((k) => typeof k === 'string'), (k) => k)) out.push(`${who} that lists gift "${k}" twice`);
  for (const k of gifts) {
    const n = typeof k === 'string' ? held[k] : undefined;
    if (typeof n !== 'number' || !Number.isFinite(n)) out.push(`${who} gift ${JSON.stringify(k)}, which is not a number the economy holds`);
    else if (!isWhole(n, 1) || n > settings.walletCap) out.push(`${who} gift ${JSON.stringify(k)} of ${n}; a gift is a positive whole number of hundredths, at most the wallet's cap (${settings.walletCap})`);
  }
  const over = typeof d.overhead === 'string' ? held[d.overhead] : undefined;
  if (typeof over !== 'number' || !Number.isFinite(over)) out.push(`${who} overhead ${JSON.stringify(d.overhead)}, which is not a number the economy holds`);
  else if (!isWhole(over, 0) || over > 100) out.push(`${who} overhead of ${over}; it is a whole number from 0 to 100`);
  return out;
}

/** The longest a persona's title and signature may be: what the seed writes into a profile (0043 cuts them in silence). */
export const STAFF_TITLE_MAX = 40;
export const STAFF_SIGNATURE_MAX = 500;

/** Checks of `instance.system`, the content The System reads, each a sentence naming what is wrong. */
/** The most beats one persona's arc and mini-arcs hold together: each is read by the tick, so the pass is bounded by the persona's file and never by the instance's history. */
export const ARC_BEATS_MOST = 24;

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Problems with a persona's arc, mini-arcs, aftermath and held-back kinds (fangame split design, sections 1 to 3; arc announcements design, sections 2, 3, 6, 7 and 8b), each naming the
 * predicate that failed in parentheses. The beats are in one order, the arc's and then the mini-arcs': a `beatLanded` names a beat before it (so no two wait on each other), and a role from
 * another beat names a beat before it whose bundle makes it. The aftermath is a list of its own, in its own order, played by a successor: its conditions reach this persona's own beats through
 * `of: 'predecessor'`, which no other beat may use. `authoredMostParts` is `bundleAuthoredMostParts` and `titleMost` is `titleMaxLength`, each null where the settings are not whole enough to say.
 */
function arcProblems(who: string, p: Persona, authoredMostParts: number | null, titleMost: number | null): string[] {
  const out: string[] = [];
  const lists: [string, unknown][] = [['arc', p.arc], ['miniArcs', p.miniArcs], ['aftermath', p.aftermath], ['holdsBack', p.holdsBack]];
  for (const [name, list] of lists) if (list !== undefined && !Array.isArray(list)) out.push(`${who} has ${name} that is no list (isArray)`);
  const arc = Array.isArray(p.arc) ? p.arc : [];
  const minis = Array.isArray(p.miniArcs) ? p.miniArcs : [];
  const after = Array.isArray(p.aftermath) ? p.aftermath : [];
  // Each beat has a place: its list (the arc and mini-arcs are one order, the aftermath another) and its index in it.
  const own = [...arc.map((b) => ({ b, mini: false, after: false })), ...minis.map((b) => ({ b, mini: true, after: false }))];
  const beats = [...own, ...after.map((b) => ({ b, mini: false, after: true }))];
  if (beats.length > ARC_BEATS_MOST) out.push(`${who} has ${beats.length} beats between its arc, mini-arcs and aftermath, more than the ${ARC_BEATS_MOST} the tick reads for one persona (atMost(${ARC_BEATS_MOST}))`);
  const indexOf = (list: { b: Beat }[]) => {
    const m = new Map<string, number>();
    list.forEach(({ b }, i) => { if (isObj(b) && typeof b.key === 'string' && !m.has(b.key)) m.set(b.key, i); });
    return m;
  };
  // Arc and aftermath keys are separate namespaces: an aftermath beat's events are recorded as `after:<predecessor key>:<key>`, so a key may repeat across the two.
  const at = indexOf(own);
  const atAfter = indexOf(beats.filter((x) => x.after));
  for (const list of [own, beats.filter((x) => x.after)]) for (const k of duplicates(list.filter(({ b }) => isObj(b)), ({ b }) => String(b.key))) out.push(`${who}: beat "${k}" is used twice (isUnique)`);
  const bundleIn = (list: { b: Beat }[], i: number) => list[i]?.b.bundle;
  const afterList = beats.filter((x) => x.after);
  /** A role of a beat's bundle, `{role, beat}` or `{role, beat, of: 'predecessor'}`; the beat is in the beat's own list (for `of`, the persona's arc and mini-arcs), its bundle makes the role, and (for a part) it comes before. */
  const ref = (pre: string, r: Record<string, unknown>, from: number, mustPrecede: boolean, inAfter: boolean): string | null => {
    const beat = String(r['beat']);
    const role = String(r['role']);
    if (r['of'] !== undefined && r['of'] !== 'predecessor') return `${pre} names role "${role}" of beat "${beat}" with an of that is not the predecessor (oneOf(predecessor))`;
    const theirs = r['of'] === 'predecessor';
    if (theirs && !inAfter) return `${pre} names role "${role}" of beat "${beat}" of the predecessor, which only an aftermath beat may (aftermathOnly)`;
    const i = (theirs || !inAfter ? at : atAfter).get(beat);
    if (i === undefined) return `${pre} names role "${role}" of beat "${beat}", which is no beat of the persona (beatOfPersona)`;
    const parts = bundleIn(theirs || !inAfter ? own : afterList, i)?.parts;
    if (!Array.isArray(parts) || !parts.some((x) => x.role === role && x.kind === 'createBoard')) return `${pre} names role "${role}" of beat "${beat}", which that beat's bundle never makes (${theirs ? 'roleOfBeat' : 'roleMade'})`;
    if (mustPrecede && !theirs && i >= from) return `${pre} names role "${role}" of beat "${beat}", which is not before it (earlierBeat)`;
    return null;
  };
  /** One condition of a beat's unlock or a lead-in's: the catalog's check, then what the persona's own beats make of it. */
  const condition = (pre: string, c: unknown, i: number, from: number, inAfter: boolean) => {
    const bad = conditionProblem(c);
    if (bad) { out.push(`${pre} ${i + 1}: ${bad.said} (${bad.predicate})`); return; }
    const cond = c as Record<string, unknown>;
    if (cond['kind'] === 'beatLanded') {
      const theirs = cond['of'] === 'predecessor';
      if (theirs && !inAfter) { out.push(`${pre} ${i + 1} waits on "${String(cond['beat'])}" of the predecessor, which only an aftermath beat may (aftermathOnly)`); return; }
      const to = (theirs || !inAfter ? at : atAfter).get(String(cond['beat']));
      if (to === undefined) out.push(`${pre} ${i + 1} waits on "${String(cond['beat'])}", which is no beat of the persona (beatOfPersona)`);
      else if (!theirs && to >= from) out.push(`${pre} ${i + 1} waits on "${String(cond['beat'])}", which is not before it (earlierBeat)`);
    } else if (cond['kind'] === 'boardActivity') {
      for (const side of ['board', 'above', 'below']) {
        const r = cond[side];
        if (isObj(r)) { const why = ref(`${pre} ${i + 1}`, r, from, false, inAfter); if (why) out.push(why); }
      }
    }
  };
  /** Every condition a negated `beatLanded` holds from the season's first day: "not yet" is true until the beat lands. */
  const negated = (pre: string, conds: unknown[]) => {
    if (conds.length > 0 && conds.every((c) => isObj(c) && c['kind'] === 'beatLanded' && c['not'] !== undefined)) out.push(`${pre} has only conditions that a beat has not landed, which hold from the season's first day (notAllNegated)`);
  };
  const text = (pre: string, what: string, v: unknown, most: number | null): void => {
    if (typeof v !== 'string' || v.trim() === '') out.push(`${pre} has no ${what} (required)`);
    else if (most !== null && v.length > most) out.push(`${pre} has a ${what} of ${v.length} characters, more than ${most} (atMost(${most}))`);
  };
  const kinds = MOVE_KINDS.map((k) => k.key);
  beats.forEach(({ b, mini, after: inAfter }, k) => {
    const from = inAfter ? k - own.length : k;
    if (!isObj(b)) { out.push(`${who} has a beat that is no object (isObject)`); return; }
    const pre = `${who} beat "${String(b.key)}"`;
    if (typeof b.key !== 'string' || !BEAT_KEY.test(b.key)) out.push(`${pre} is not a key: lowercase letters, digits, hyphens and underscores, from a letter, at most 40 (isKey)`);
    if (typeof b.brief !== 'string' || b.brief.trim() === '') out.push(`${pre} has no brief: it is the Boss's private intent, shown once the beat unlocks (required)`);
    if (!Array.isArray(b.unlock) || b.unlock.length < 1) out.push(`${pre} has no unlock condition: it needs at least one (atLeast(1))`);
    else { b.unlock.forEach((c: unknown, i: number) => condition(`${pre} unlock`, c, i, from, inAfter)); negated(`${pre} unlock`, b.unlock); }
    if (b.due !== undefined) {
      if (inAfter) out.push(`${pre} is an aftermath beat and has a due point, which an aftermath beat never has (noDueOnAftermath)`);
      else if (mini) out.push(`${pre} is a mini-arc and has a due point, which a mini-arc never has (noDueOnMiniArc)`);
      else { const bad = dueProblem(b.due); if (bad) out.push(`${pre} due: ${bad.said} (${bad.predicate})`); }
    }
    if (b.repeatable !== undefined && b.repeatable !== false && !mini) out.push(`${pre} is repeatable, which only a mini-arc may be (miniArcOnly)`);
    if (b.announce !== undefined) {
      const a = b.announce;
      if (!isObj(a)) out.push(`${pre} has an announce that is no object (isObject)`);
      else {
        text(`${pre} announce`, 'titleHint', a.titleHint, null);
        text(`${pre} announce`, 'defaultTitle', a.defaultTitle, titleMost);
        text(`${pre} announce`, 'defaultBody', a.defaultBody, ANNOUNCE_MOST);
        text(`${pre} announce`, 'defaultPitch', a.defaultPitch, PITCH_MOST);
        text(`${pre} announce`, 'push', a.push, PUSH_MOST);
      }
    }
    if (b.leadIn !== undefined) {
      const l = b.leadIn;
      if (!isObj(l)) out.push(`${pre} has a leadIn that is no object (isObject)`);
      else {
        if (!Array.isArray(l.unlock) || l.unlock.length < 1) out.push(`${pre} leadIn has no condition: it needs at least one (nonEmpty)`);
        else { l.unlock.forEach((c: unknown, i: number) => condition(`${pre} leadIn unlock`, c, i, from, inAfter)); negated(`${pre} leadIn unlock`, l.unlock); }
        text(`${pre} leadIn`, 'brief', l.brief, LEAD_IN_BRIEF_MOST);
        text(`${pre} leadIn`, 'mood', l.mood, MOOD_MOST);
      }
    }
    const t = b.bundle;
    if (t === undefined) return;
    if (!isObj(t) || !Array.isArray(t.parts)) { out.push(`${pre} has a bundle that is no template with parts (isObject)`); return; }
    if (typeof t.name !== 'string' || t.name.trim() === '' || t.name.length > 120) out.push(`${pre} has a bundle with no name, or one over 120 characters (atMost(120))`);
    if (t.parts.length < 1) out.push(`${pre} has a bundle with no part (atLeast(1))`);
    if (authoredMostParts !== null && t.parts.length > authoredMostParts) out.push(`${pre} has a bundle of ${t.parts.length} parts, more than bundleAuthoredMostParts allows (atMost(${authoredMostParts}))`);
    const made = new Set<string>();
    for (const r of duplicates(t.parts, (x) => String(x?.role))) out.push(`${pre}: role "${r}" is used twice in its bundle (isUnique)`);
    for (const part of t.parts) {
      if (!isObj(part)) { out.push(`${pre} has a part that is no object (isObject)`); continue; }
      const at2 = `${pre} part "${String(part.role)}"`;
      if (typeof part.role !== 'string' || !BEAT_KEY.test(part.role)) out.push(`${at2} has a role that is not a key (isKey)`);
      if (!kinds.includes(String(part.kind))) out.push(`${at2} is "${String(part.kind)}", which is not a move kind (oneOf(${kinds.join(', ')}))`);
      const fixed = isObj(part.params) ? part.params : {};
      const slots = isObj(part.slots) ? part.slots : {};
      for (const [name, slot] of Object.entries(slots)) {
        if (name in fixed) out.push(`${at2} has slot "${name}", which is also a fixed param (notFixed)`);
        if (!isObj(slot) || slot.default === undefined || typeof slot.hint !== 'string' || slot.hint.trim() === '') out.push(`${at2} has slot "${name}" with no default or no hint (required)`);
      }
      for (const v of [...Object.values(fixed), ...Object.values(slots).map((x) => (isObj(x) ? x.default : undefined))]) {
        if (!isObj(v) || typeof v['role'] !== 'string') continue;
        if (Object.keys(v).length === 1) {
          if (!made.has(v['role'])) out.push(`${at2} names role "${v['role']}", which no earlier part of its bundle makes (roleMade)`);
        } else if (typeof v['beat'] === 'string' && (Object.keys(v).length === 2 || Object.keys(v).length === 3 && v['of'] !== undefined)) {
          const why = ref(at2, v, from, true, inAfter);
          if (why) out.push(why);
        }
      }
      if (part.kind === 'createBoard' && typeof part.role === 'string') made.add(part.role);
    }
  });
  const hb = Array.isArray(p.holdsBack) ? p.holdsBack : [];
  for (const h of hb) {
    if (!isObj(h)) { out.push(`${who} holdsBack has an entry that is no object (isObject)`); continue; }
    if (!kinds.includes(String(h.kind))) out.push(`${who} holdsBack "${String(h.kind)}" is not a move kind (oneOf(${kinds.join(', ')}))`);
    if (typeof h.until !== 'string' || !at.has(h.until)) out.push(`${who} holdsBack "${String(h.kind)}" until "${String(h.until)}", which is no beat of the persona (beatOfPersona)`);
  }
  for (const k of duplicates(hb.filter(isObj), (h) => String(h.kind))) out.push(`${who} holdsBack "${k}" is named twice (isUnique)`);
  return out;
}

/**
 * The copy's season titles (0439, 0440; the meetings title is optional) and the Banlist's pair (the outcome posts design, section 8; optional, but both or neither): each title has its words and names
 * its season, and fills no other token, since copy_of fills `{season}` alone. The ban entry's code line has its words, fills only the four tokens the ban gives it, and links the post it answers
 * (`{post}` once, inside a `[url=…]`). So do a duel's two lines, with their own tokens, which an instance
 * with a Banlist and a card with a `duel` (`duels`) must give.
 */
function copyProblems(copy: Instance['copy'], duels: boolean): string[] {
  const out: string[] = [];
  const at = copy as unknown as Partial<Record<string, unknown>> | undefined;
  const absent = (v: unknown): boolean => v === undefined || v === null;
  if (absent(at?.['banlistThreadTitle']) !== absent(at?.['banlistEntry'])) out.push('the copy for banlistThreadTitle and banlistEntry come as a pair: the Banlist needs both, or neither');
  for (const key of ['rosterThreadTitle', 'meetingsThreadTitle', 'banlistThreadTitle', 'poundThreadTitle'] as const) {
    const title = at?.[key];
    // The meetings title is optional (Copy.meetingsThreadTitle?; 0439 posts no minutes without it): absent is whole, present is held to the same words. The Banlist's is held in the pair above.
    if (key !== 'rosterThreadTitle' && absent(title)) continue;
    if (typeof title !== 'string' || title.trim() === '') { out.push(`the instance has no copy for ${key}`); continue; }
    if (!title.includes('{season}')) out.push(`the copy for ${key} does not say which season ({season})`);
    for (const [, token] of title.matchAll(/\{([^{}]*)\}/g)) if (token !== 'season') out.push(`the copy for ${key} uses {${token}}, which that title is never given (it may use {season})`);
  }
  // The Banlist's code lines: a ban from the bar's, and a duel's two. One that is present is held to its words, the tokens its ban gives it and one linked post.
  const line = (key: string, tokens: readonly string[]): void => {
    const entry = at?.[key];
    if (absent(entry)) return;
    if (typeof entry !== 'string' || entry.trim() === '') { out.push(`the instance has no copy for ${key}`); return; }
    const named = tokens.map((t) => `{${t}}`);
    for (const [, token] of entry.matchAll(/\{([^{}]*)\}/g)) if (!tokens.includes(token!)) out.push(`the copy for ${key} uses {${token}}, which that entry is never given (it may use ${named.slice(0, -1).join(', ')} and ${named.at(-1)})`);
    const linked = [...entry.matchAll(/\[url=([^\]]*)\]/gi)].filter((m) => m[1]!.includes('{post}')).length;
    if ((entry.match(/\{post\}/g) ?? []).length !== 1 || linked !== 1) out.push(`the copy for ${key} does not link the post ({post} once, inside a [url=…])`);
  };
  line('banlistEntry', ['character', 'days', 'rule', 'post']);
  const duelLines = ['banlistDuelLost', 'banlistDuelTied'] as const;
  for (const key of duelLines) line(key, ['character', 'days', 'card', 'against', 'amount', 'againstAmount', 'post']);
  // Both are needed where a duel can ban into a Banlist.
  if (duels && !absent(at?.['banlistEntry'])) for (const key of duelLines) if (absent(at?.[key])) out.push(`the instance has no copy for ${key}`);
  return out;
}

/**
 * What a move's thread title may fill, exactly what system_line_fill (0437) fills: the Boss and the move's plain words, the Boss's pronoun forms, the rule move's `{rule}`, a board's name
 * (`{board}`, where the move always has one: it is its required board, or `every board` for a rule), the kind's derived names, and its required params that are not a uuid (a number is
 * written as its digits). A uuid param is a raw id, and an optional one may be absent: neither is words, and a token for one would stay as written.
 */
function threadTitleTokens(kind: { key: string; params: unknown; uuids?: readonly string[]; derived?: readonly string[] }): { fills: Set<string>; raw: Map<string, string>; optional: Set<string> } {
  const fields = (kind.params as { fields?: Record<string, { optional?: boolean }> }).fields ?? {};
  const uuids = new Set(kind.uuids ?? []);
  const fills = new Set<string>(['boss', 'move', ...(kind.derived ?? [])]);
  const raw = new Map<string, string>();
  const optional = new Set<string>();
  for (const [name, rule] of Object.entries(fields)) {
    if (name === 'board') { if (rule.optional && kind.key !== 'setRule') optional.add(name); else fills.add(name); continue; }
    if (rule.optional) optional.add(name);
    else if (uuids.has(name)) raw.set(name, name === 'character' && (kind.derived ?? []).includes('characterName') ? ' (use {characterName})' : '');
    else fills.add(name);
  }
  if (kind.key === 'setRule') { fills.add('board'); fills.add('rule'); }
  return { fills, raw, optional };
}

/**
 * The words the staff board is titled with (0437, Task 8): each move kind's title names only a kind the engine has, is not blank, and fills only the tokens that kind is given; the
 * handover's title fills `{boss}` and `{season}` alone; each heading and the stock heading are said.
 */
function threadWordProblems(sys: SystemContent): string[] {
  const out: string[] = [];
  const titles: unknown = sys.threadTitles ?? {};
  if (typeof titles !== 'object' || titles === null || Array.isArray(titles)) out.push('system.threadTitles is not an object of move kinds to titles');
  else for (const [kind, title] of Object.entries(titles as Record<string, unknown>)) {
    const move = MOVE_KINDS.find((m) => m.key === kind);
    if (!move) { out.push(`system.threadTitles names "${kind}", which is not a move kind`); continue; }
    if (typeof title !== 'string' || title.trim() === '') { out.push(`the thread title for "${kind}" is blank`); continue; }
    const { fills, raw, optional } = threadTitleTokens(move);
    for (const [, token] of title.matchAll(/\{([^{}]*)\}/g)) {
      const t = token!;
      if (fills.has(t)) continue;
      const form = t.startsWith('boss.') ? t.slice('boss.'.length) : undefined;
      if (form !== undefined && (PRONOUN_FORMS as readonly string[]).includes(form)) continue;
      if (raw.has(t)) out.push(`the thread title for "${kind}" uses {${t}}, which is a raw id that reads as nothing${raw.get(t)}`);
      else if (optional.has(t)) out.push(`the thread title for "${kind}" uses {${t}}, which that move may not carry, so the token would stay as written`);
      else out.push(`the thread title for "${kind}" uses {${t}}, which that move's title is never given (it may use ${[...fills].map((x) => `{${x}}`).join(', ')}, and {boss.they} and the Boss's other pronoun forms)`);
    }
  }
  if (typeof sys.handoverThreadTitle !== 'string' || sys.handoverThreadTitle.trim() === '') out.push('system.handoverThreadTitle is empty; a handover opens its thread with it');
  else for (const [, token] of sys.handoverThreadTitle.matchAll(/\{([^{}]*)\}/g)) {
    if (token !== 'boss' && token !== 'season') out.push(`system.handoverThreadTitle uses {${token}}, which a handover is never given (it may use {boss} and {season})`);
  }
  for (const list of ['newcomers', 'announced', 'landed', 'reveals'] as const) {
    const heading = (sys.rosterHeadings as unknown as Partial<Record<string, unknown>> | undefined)?.[list];
    if (typeof heading !== 'string' || heading.trim() === '') out.push(`system.rosterHeadings has no heading for "${list}"`);
  }
  if (typeof sys.rosterStockHeading !== 'string' || sys.rosterStockHeading.trim() === '') out.push('system.rosterStockHeading is empty; an entry whose commentary fails opens under it');
  return out;
}

/**
 * One set of stock lines held to the engine's rules: every standing order has a non-empty list of non-blank lines, no key is for no standing
 * order, and a line carries only the tokens its key is given. `who` is the persona's key, or null for the instance's own set, which words each problem
 * (`stock line "moveMet"` or `bot-a's stock line "moveMet"`).
 */
function checkStockLines(set: StockLines | undefined, who: string | null): string[] {
  const out: string[] = [];
  const name = (key: string) => (who === null ? `stock line "${key}"` : `${who}'s stock line "${key}"`);
  for (const key of STOCK_LINE_KEYS) {
    const lines = set?.[key];
    if (!Array.isArray(lines) || !lines.length || lines.some((l) => typeof l !== 'string' || l.trim() === '')) { out.push(`${name(key)} is missing; every standing order needs at least one line`); continue; }
    for (const line of lines) {
      for (const [, token] of line.matchAll(/\{([^{}]*)\}/g)) {
        const [tokenName, form, ...extra] = token!.split('.');
        const given = STOCK_LINE_TOKENS[key];
        if (form !== undefined && given.includes(tokenName!) && (STAFF_TOKENS as readonly string[]).includes(tokenName!)) {
          if (extra.length || !(PRONOUN_FORMS as readonly string[]).includes(form)) out.push(`${name(key)} uses {${token}}, which is not a pronoun form ({${tokenName}} may take one of: ${PRONOUN_FORMS.join(', ')})`);
        } else if (!given.includes(token!)) {
          const staff = form !== undefined && (STAFF_TOKENS as readonly string[]).includes(tokenName!) ? '' : form !== undefined ? ` ({${tokenName}} is a name only; only ${STAFF_TOKENS.map((t) => `{${t}}`).join(' and ')} take a pronoun form)` : '';
          out.push(`${name(key)} uses {${token}}, which that line is never given (it may use ${given.map((t) => `{${t}}`).join(', ')})${staff}`);
        }
      }
    }
  }
  for (const key of Object.keys(set ?? {})) if (!(STOCK_LINE_KEYS as readonly string[]).includes(key)) out.push(`${name(key)} is for no standing order`);
  return out;
}

/** An agency's key: lower-case words joined by hyphens. */
const AGENCY_KEY = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/** Problems with `system.agency`, which may be left out: a staff character outside the roster, with a key no one else has, a name and tagline as a persona of the developer's shape, and a prompt. */
function agencyProblems(agency: SystemContent['agency'], rosterKeys: ReadonlySet<string>): string[] {
  if (agency === undefined) return [];
  if (!isPlain(agency)) return ['system.agency is not an object of key, name, tagline and selfPrompt'];
  const out = personaShapeProblems(agency, 'the agency');
  const key: unknown = agency.key;
  if (typeof key !== 'string' || !AGENCY_KEY.test(key)) out.push('the agency\'s key is not lower-case words joined by hyphens');
  else if (rosterKeys.has(key) || key === DEVELOPER_STAFF_KEY || key === ANONYMOUS_STAFF_KEY) out.push(`the agency's key "${key}" is taken: it is a roster key or one the engine reserves`);
  if (typeof agency.selfPrompt !== 'string' || agency.selfPrompt.trim() === '') out.push('the agency has no selfPrompt');
  return out;
}

/** Problems with `system.adoptionLines`, which may be left out: where given, both lines, each on one line of 1 to ADOPTION_LINE_MOST characters. */
function adoptionLineProblems(lines: SystemContent['adoptionLines']): string[] {
  if (lines === undefined) return [];
  if (!isPlain(lines)) return ['system.adoptionLines is not an object of a placed line and a nobody line'];
  return (['placed', 'nobody'] as const).filter((which) => {
    const line: unknown = lines[which];
    return typeof line !== 'string' || line.trim() === '' || line.length > ADOPTION_LINE_MOST || /[\n\v\f\r\u0085\u2028\u2029]/.test(line);
  }).map((which) => `system.adoptionLines.${which} is not one line of 1 to ${ADOPTION_LINE_MOST} characters`);
}

/** The largest a ready-made sprite may be on a side, and the most characters of its `about`, its `credit` and a persona's `draws`. */
const SPRITE_MOST = 64;
const SPRITE_ABOUT_MOST = 120;
const SPRITE_CREDIT_MOST = 80;
const DRAWS_MOST = 400;

function drawingProblems(drawing: unknown): string[] {
  if (drawing === undefined) return [];
  if (!isPlain(drawing) || !Array.isArray(drawing['sprites'])) return ['system.drawing is not { sprites }, a list of ready-made sprites'];
  const out: string[] = [];
  const names: string[] = [];
  (drawing['sprites'] as readonly unknown[]).forEach((given, i) => {
    const sprite = isPlain(given) ? given : {};
    const { name, about, credit } = sprite;
    // A drawing reads a sprite's name in either case (engine/system/canvas.ts), so two that differ only in case are one name.
    if (typeof name === 'string') names.push(name.toLowerCase());
    const who = `system.drawing's sprite ${typeof name === 'string' ? JSON.stringify(name) : `number ${i + 1}`}`;
    for (const why of spriteProblems(sprite as unknown as Sprite, SPRITE_MOST)) out.push(`${who}: ${why}`);
    if (typeof about !== 'string' || about.trim() === '' || about.length > SPRITE_ABOUT_MOST) out.push(`${who} has an about that is not text of 1 to ${SPRITE_ABOUT_MOST} characters`);
    if (credit !== undefined && (typeof credit !== 'string' || credit.trim() === '' || credit.length > SPRITE_CREDIT_MOST || /[\[\]\n\v\f\r\u0085\u2028\u2029]/.test(credit))) {
      out.push(`${who} has a credit that is not one line of 1 to ${SPRITE_CREDIT_MOST} characters with no [ or ]`);
    }
  });
  for (const name of duplicates(names, (n) => n)) out.push(`system.drawing has two sprites named ${JSON.stringify(name)}`);
  return out;
}

function systemProblems(instance: Instance): string[] {
  const sys: SystemContent | undefined = instance.system;
  if (typeof sys !== 'object' || sys === null) return ['the instance has no system content (system)'];
  const out: string[] = [];
  const roster = Array.isArray(sys.roster) ? sys.roster : [];
  if (!roster.length) out.push('the instance\'s roster is empty (system.roster)');
  const rosterKeys = new Set(roster.map((p) => p.key));
  // Each office that posts has a frame: a premise and answer rules the engine sets around a persona's own words (`personaPrompt`).
  const frames: Record<string, { premise?: unknown; answerRules?: unknown } | undefined> = sys.offices !== null && typeof sys.offices === 'object' ? sys.offices : {};
  for (const office of POSTING_OFFICES) {
    const frame = frames[office];
    if (frame === undefined || frame === null || typeof frame !== 'object') { out.push(`system.offices has no "${office}" frame`); continue; }
    for (const part of ['premise', 'answerRules'] as const) if (typeof frame[part] !== 'string' || frame[part].trim() === '') out.push(`system.offices.${office} has a blank ${part}`);
  }
  for (const k of duplicates(roster, (p) => p.key)) out.push(`persona key "${k}" is used twice`);
  out.push(...drawingProblems(sys.drawing));
  /* The developer persona's staff key is the engine's (0062): a roster member under it would be the character the persona is seeded as, or be left unmade. */
  if (rosterKeys.has(DEVELOPER_STAFF_KEY)) out.push(`persona key "${DEVELOPER_STAFF_KEY}" is reserved for the developer persona, which a model never plays`);
  if (rosterKeys.has(ANONYMOUS_STAFF_KEY)) out.push(`persona key "${ANONYMOUS_STAFF_KEY}" is reserved for the anonymous poster, which a model never plays`);
  const text = (v: unknown) => typeof v === 'string' && v.trim() !== '';
  for (const p of roster) {
    const who = `persona "${p.key}"`;
    for (const part of ['name', 'title', 'signature', 'selfPrompt', 'startingHobby', 'temperament', 'persuadedBy', 'takesTheCrowd', 'takesACard'] as const) if (!text(p[part])) out.push(`${who} has no ${part}`);
    if (typeof p.title === 'string' && p.title.length > STAFF_TITLE_MAX) out.push(`${who} has a title of ${p.title.length} characters; the seed keeps at most ${STAFF_TITLE_MAX} and cuts the rest in silence`);
    if (typeof p.signature === 'string' && p.signature.length > STAFF_SIGNATURE_MAX) out.push(`${who} has a signature of ${p.signature.length} characters; the seed keeps at most ${STAFF_SIGNATURE_MAX} and cuts the rest in silence`);
    for (const list of ['beats', 'petRules'] as const) if (!Array.isArray(p[list])) out.push(`${who} has no ${list}`);
    if (p.officeLines !== undefined && p.officeLines !== null && typeof p.officeLines === 'object') {
      for (const [office, line] of Object.entries(p.officeLines)) {
        if (!(POSTING_OFFICES as readonly string[]).includes(office)) out.push(`${who} has an office line for "${office}", which is not an office that posts (${POSTING_OFFICES.join(', ')})`);
        else if (!text(line)) out.push(`${who} has a blank office line for "${office}"`);
      }
    }
    /* How long it writes (staff voices design, section 3): `usual` one line for the prompt, `most` a whole number up to the engine's own bound, whatever the instance's postMaxLength. */
    if (p.length !== undefined) {
      const len: unknown = p.length;
      // Whatever is no { usual, most } (null, a string, a number, a list) has neither field, so it fails both.
      const l = (len ?? {}) as Record<string, unknown>;
      const usualOk = typeof l['usual'] === 'string' && l['usual'].trim() !== '' && l['usual'].length <= 80 && !/[\r\n]/.test(l['usual']);
      const mostOk = isWhole(l['most'], 100) && l['most'] <= CHATTER_WORDS_MOST;
      if (!usualOk || !mostOk) out.push(`${who} has a length that fails: it is { usual, most }, \`usual\` one line of at most 80 characters and \`most\` a whole number from 100 to ${CHATTER_WORDS_MOST}`);
    }
    if (p.announcing !== undefined && (!text(p.announcing) || p.announcing.length > ANNOUNCING_MOST)) out.push(`${who} has an announcing that fails: it is text that is not blank, at most ${ANNOUNCING_MOST} characters`);
    if (p.habits !== undefined) { const why = habitsProblem(p.habits); if (why) out.push(`${who} has habits that fail: ${why}`); }
    if (p.pace !== undefined) { const why = paceProblem(p.pace); if (why) out.push(`${who} has a pace that fails: ${why}`); }
    if (p.ignores !== undefined && (typeof p.ignores !== 'string' || !p.ignores.trim() || p.ignores.length > 300)) out.push(`${who} has an ignores that is not a line of at most 300 characters`);
    if (p.draws !== undefined && (typeof p.draws !== 'string' || !p.draws.trim() || p.draws.length > DRAWS_MOST)) out.push(`${who} has a draws that is not text of 1 to ${DRAWS_MOST} characters`);
    if (p.pronouns !== undefined) for (const why of pronounProblems(p.pronouns)) out.push(`${who} has pronouns that fail: ${why}`);
    const authoredMost = instance.settings?.bundleAuthoredMostParts;
    const titleMost = instance.settings?.titleMaxLength;
    out.push(...arcProblems(who, p, typeof authoredMost === 'number' && Number.isInteger(authoredMost) ? authoredMost : null, typeof titleMost === 'number' && Number.isInteger(titleMost) ? titleMost : null));
    if (p.strictness === undefined || p.strictness === null) out.push(`${who} has no strictness`);
    if (p.inheritsMemoryOf !== undefined && (p.inheritsMemoryOf === p.key || !rosterKeys.has(p.inheritsMemoryOf))) out.push(`${who} inherits the memory of "${p.inheritsMemoryOf}", who is not another persona in the roster`);
    for (const ph of PHASES) {
      const given = p.phases?.[ph] as Record<string, unknown> | undefined;
      for (const key of Object.keys(given ?? {})) {
        const n = given![key];
        const cap = (PHASE_CAPS[ph] as unknown as Record<string, number>)[key];
        if (cap === undefined) out.push(`${who} overrides ${ph} ${key}, which is not a number that phase holds`);
        else if (!isWhole(n, 1) || n > cap) out.push(`${who} overrides ${ph} ${key} as ${JSON.stringify(n)}; it must be a whole number from 1 to ${cap} (the engine's cap)`);
      }
    }
    const w = p.weakness;
    if (w?.kind === 'quiz') {
      if (w.quizBrief !== undefined && (typeof w.quizBrief !== 'string' || w.quizBrief.length > QUIZ_BRIEF_MOST)) out.push(`${who} has a quizBrief that is not text of at most ${QUIZ_BRIEF_MOST} characters`);
      if (!Array.isArray(w.questions) || !w.questions.length) out.push(`${who} has a quiz with no question; a quiz needs at least one question`);
      else w.questions.forEach((q: QuizQuestion, i: number) => {
        const at = `${who}'s quiz question ${i + 1}`;
        if (typeof q.question !== 'string' || !q.question.trim() || q.question.length > 280) out.push(`${at} has no question to ask; a question is text of at most 280 characters`);
        if (Array.isArray(q.choices) && (q.choices.length > 8 || q.choices.some((c) => typeof c !== 'string' || !c.trim() || c.length > 200))) out.push(`${at} has more than eight choices, or a choice that is blank or over 200 characters`);
        if (typeof q.question === 'string' && q.question !== q.question.trim()) out.push(`${at} has a space at the start or the end of its question`);
        if (Array.isArray(q.choices) && q.choices.some((c) => typeof c === 'string' && c !== c.trim())) out.push(`${at} has a choice with a space at the start or the end`);
        if (!Array.isArray(q.choices) || q.choices.length < 2) out.push(`${at} has fewer than two choices; it needs at least two choices`);
        else if (new Set(q.choices).size !== q.choices.length) out.push(`${at} lists a choice twice`);
        if (!Array.isArray(q.choices) || !q.choices.includes(q.answer)) out.push(`${at} has the answer ${JSON.stringify(q.answer)}, which is not one of its choices`);
      });
    } else if (w?.kind === 'bribe') {
      if (!isWhole(w.price, BRIBE_BOUNDS.least) || w.price > BRIBE_BOUNDS.most) out.push(`${who} has a bribe with a price of ${JSON.stringify(w.price)}; a price is a whole number of hundredths from ${BRIBE_BOUNDS.least} to ${BRIBE_BOUNDS.most}`);
      else if (typeof instance.settings?.walletCap === 'number' && w.price > instance.settings.walletCap) out.push(`${who} has a bribe priced at ${w.price}, more than a wallet holds (walletCap ${instance.settings.walletCap}); no one could pay it`);
    } else if (w?.kind !== 'distraction') out.push(`${who} has no weakness: a quiz, a bribe or a distraction`);
    if (!Array.isArray(p.concessions)) out.push(`${who} has no concessions; every persona carries its own lines for when it is talked down`);
    else {
      if (p.concessions.length < CONCESSIONS_LEAST || p.concessions.length > CONCESSIONS_MOST) out.push(`${who} has ${p.concessions.length} concessions; it needs ${CONCESSIONS_LEAST} to ${CONCESSIONS_MOST}`);
      p.concessions.forEach((c: unknown, i: number) => {
        const at = `${who}'s concession ${i + 1}`;
        if (typeof c !== 'string') return void out.push(`${at} is not text; a concession is text`);
        if (!c.trim()) return void out.push(`${at} is blank; a concession is text`);
        if (c.length > CONCESSION_MOST) out.push(`${at} is ${c.length} characters; at most ${CONCESSION_MOST}`);
        const token = /\{[^{}]*\}/g;
        for (const t of c.match(token) ?? []) if (t !== '{who}') out.push(`${at} uses ${t}; the only token is {who}`);
      });
    }
    if (p.voice === undefined) out.push(`${who} has no voice`);
    else if (p.voice !== 'chat' && p.voice !== 'oldVoice') out.push(`${who} has the voice ${JSON.stringify(p.voice)}; a voice is "chat" or "oldVoice"`);
    const v = p.strictness?.visitHours;
    if (p.strictness !== undefined && p.strictness !== null && (!v || !isWhole(v.least, 1) || !isWhole(v.most, 1) || v.least > v.most)) out.push(`${who} has visit hours that are not a whole least and most, the least at least 1 and no more than the most`);
  }
  if (roster.length && !rosterKeys.has(sys.firstBoss)) out.push(`firstBoss "${sys.firstBoss}" is not in the roster`);
  if (!Array.isArray(sys.firstStaff) || !sys.firstStaff.length) out.push('firstStaff names no one; at least one roster member is on staff from the start');
  else for (const k of sys.firstStaff) {
    if (!rosterKeys.has(k)) out.push(`firstStaff names "${k}", which is not in the roster`);
    else if (k === sys.firstBoss) out.push(`firstStaff names "${k}", who is firstBoss; the first season's Boss is not also on staff from the start`);
  }
  if (sys.firstMembers !== undefined) {
    const seen = new Set<string>();
    for (const k of sys.firstMembers) {
      if (!rosterKeys.has(k)) out.push(`firstMembers names "${k}", which is not in the roster`);
      else if (k === sys.firstBoss) out.push(`firstMembers names "${k}", who is firstBoss; the Boss is not also a member from the start`);
      else if (sys.firstStaff?.includes(k)) out.push(`firstMembers names "${k}", who is also in firstStaff; a persona is seated once`);
      else if (seen.has(k)) out.push(`firstMembers names "${k}" twice`);
      seen.add(k);
    }
  }
  const duties = sys.duties ?? ({} as SystemContent['duties']);
  for (const d of DUTIES) {
    const who = duties[d];
    if (typeof who !== 'string' || who === '') out.push(`duty "${d}" is assigned to no one`);
    else if (d === 'adoption') {
      if (who !== 'boss' && who !== 'agency') out.push(`duty "${d}" is assigned to "${who}"; only "boss" or "agency" does it`);
      else if (who === 'agency' && sys.agency === undefined) out.push(`duty "${d}" is assigned to "agency", and the instance has no agency (system.agency)`);
    } else if (who === 'agency') out.push(`duty "${d}" is assigned to "agency", which does only the ruling on letters`);
    else if (who !== 'boss' && who !== 'beat' && who !== 'filer' && !rosterKeys.has(who)) out.push(`duty "${d}" is assigned to "${who}", who is not "boss", "beat", "filer" or a staff member in the roster`);
  }
  for (const key of Object.keys(duties)) if (!(DUTIES as readonly string[]).includes(key)) out.push(`the duties name "${key}", which is not a duty`);
  out.push(...agencyProblems(sys.agency, rosterKeys), ...adoptionLineProblems(sys.adoptionLines));
  out.push(...checkStockLines(sys.stockLines, null));
  for (const p of roster) {
    // One plain problem for a persona with no set at all, where checkStockLines would list every key as missing (or fail on a non-object).
    if (p.stockLines === undefined || p.stockLines === null || typeof p.stockLines !== 'object') out.push(`${p.key} has no stock lines; every persona speaks its own line at every standing order`);
    else out.push(...checkStockLines(p.stockLines, p.key));
  }
  if (typeof sys.nameStyle !== 'function') out.push('system.nameStyle is not a function');
  if (typeof sys.nameStyleBrief !== 'string' || sys.nameStyleBrief.trim() === '') out.push('system.nameStyleBrief is empty; the meeting\'s prompt needs the name style in words');
  out.push(...threadWordProblems(sys));
  for (const key of ['feeds', 'realWorld', 'scrubWords', 'wheelhouse'] as const) if (!Array.isArray(sys[key])) out.push(`the instance has no system.${key} list`);
  if (Array.isArray(sys.scrubWords)) {
    for (const w of sys.scrubWords) {
      if (typeof w !== 'string' || w.trim() === '') out.push('a scrubWords entry is empty; it would hit every text');
      else if (w !== w.toLowerCase()) out.push(`scrubWords entry "${w}" is not lower case; the scrubber folds the text to lower case, so it could never match`);
    }
  }
  // The pitch's source line is words a player reads, with the headline's link put where `{url}` stands: one line, short, `{url}` once.
  if (sys.pitchSourceLine !== undefined) {
    const t = sys.pitchSourceLine;
    const tokens = typeof t === 'string' ? t.match(/\{[^}]*\}/g) ?? [] : [];
    if (typeof t !== 'string' || /[\r\n]/.test(t) || t.length > 80 || tokens.length !== 1 || tokens[0] !== '{url}') {
      out.push('system.pitchSourceLine is not one line of at most 80 characters that holds {url} once and no other {...} token');
    }
  }
  // A feed is fetched by the meeting: only over https, so nothing in between reads or rewrites what the Boss is told.
  if (Array.isArray(sys.feeds)) {
    for (const f of sys.feeds) {
      let https = false;
      try { https = new URL(String(f?.url)).protocol === 'https:'; } catch { /* not a URL */ }
      if (!https) out.push(`feed "${String(f?.name)}" is not an https address`);
    }
  }
  // The settings that bound a move: a phase's longest move cannot outrun the longest any move may run.
  const set = instance.settings;
  if (set && settingsProblems(set).length === 0) {
    for (const p of PHASES) if (set.phases[p].moveExpiryMostDays > set.moveExpiryMostDays) out.push(`phase "${p}" lets a move run ${set.phases[p].moveExpiryMostDays} days (moveExpiryMostDays), more than the ${set.moveExpiryMostDays} days any move may run`);
    if (set.moveExpiryLeastHours > set.moveExpiryMostDays * 24) out.push(`moveExpiryLeastHours is ${set.moveExpiryLeastHours}, more than the ${set.moveExpiryMostDays * 24} hours of moveExpiryMostDays`);
  }
  return out;
}

/** An object frozen all the way down. */
export function deepFreeze<T>(value: T, seen: WeakSet<object> = new WeakSet()): T {
  if (typeof value === 'object' && value !== null && !seen.has(value)) {
    seen.add(value);
    for (const v of Object.values(value)) deepFreeze(v, seen);
    Object.freeze(value);
  }
  return value;
}

/**
 * The settings with some replaced: a new object, frozen all the way down; the defaults are
 * never edited. An override left undefined keeps the default rather than erasing it.
 */
/**
 * Settings with some replaced; the economy is replaced number by number, so one override keeps
 * the rest. An economy override that is not an object of numbers is kept as given, so the check
 * of the settings (settingsProblems) names it rather than its being dropped in silence.
 */
export function withOverrides(settings: Settings, overrides: Partial<Settings>): Settings {
  const given = Object.fromEntries(Object.entries(overrides).filter(([, v]) => v !== undefined));
  const e = overrides.economy;
  const economy = e === undefined ? settings.economy : typeof e === 'object' && e !== null && !Array.isArray(e) ? { ...settings.economy, ...e } : e;
  return deepFreeze({ ...settings, ...given, economy });
}
