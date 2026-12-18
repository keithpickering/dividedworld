/**
 * The day-in-gaming-history calendar (staff pitches design, sections 4, 5 and 7): an instance's dated facts, the day's
 * entries chosen round-robin by kind so one kind cannot crowd the rest out, and the checks an instance's calendar must
 * pass. Pure; the engine never knows which instance's facts these are.
 */
export const CALENDAR_KINDS = ['release', 'hardware', 'event', 'business', 'legal', 'memorial', 'birthday'] as const;
export type CalendarKind = (typeof CALENDAR_KINDS)[number];
export interface CalendarEntry {
  readonly day: string;
  readonly year: number;
  readonly kind: CalendarKind;
  readonly names: readonly string[];
  readonly line: string;
  readonly source: string;
}
export interface Calendar { readonly entries: readonly CalendarEntry[]; readonly memorialYears: number }
export const CALENDAR_LINE_MOST = 200;
export const CALENDAR_DAY_MOST = 12;
/** Days in each month, February at its longest, so 02-29 is a real day. */
const DAYS_IN = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
/** Code-point order, not locale order. */
function codePointCompare(a: CalendarEntry, b: CalendarEntry): number {
  if (a.year !== b.year) return a.year - b.year;
  const x = Array.from(a.line, (c) => c.codePointAt(0)!);
  const y = Array.from(b.line, (c) => c.codePointAt(0)!);
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i]! - y[i]!;
  return x.length - y.length;
}

/** The entries that belong to the UTC date of `at`, at most `most`, taken round-robin by kind (oldest of each first). */
export function calendarDay(calendar: Calendar, at: number, most: number = CALENDAR_DAY_MOST): CalendarEntry[] {
  if (!(most > 0)) return [];
  const d = new Date(at);
  const year = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const today = `${mm}-${dd}`;
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const lands = (day: string): boolean => day === today || (day === '02-29' && !leap && today === '02-28');
  const lanes = CALENDAR_KINDS.map((kind) =>
    calendar.entries
      .filter((x) => x.kind === kind && lands(x.day) && x.year <= year && (kind !== 'memorial' || year - x.year >= calendar.memorialYears))
      .sort(codePointCompare),
  );
  const out: CalendarEntry[] = [];
  for (let round = 0; out.length < most; round++) {
    let any = false;
    for (const lane of lanes) {
      const x = lane[round];
      if (x === undefined) continue;
      any = true;
      if (out.length < most) out.push(x);
    }
    if (!any) break;
  }
  return out;
}

/** A plain object: not null, not an array. */
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** A whole number from `lo` to `hi`. */
const wholeIn = (v: unknown, lo: number, hi: number): boolean => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi;
/** Not a string, or nothing but whitespace. */
const blank = (v: unknown): boolean => typeof v !== 'string' || v.trim() === '';

/** One string for each problem with a calendar; empty when it is well formed. */
export function calendarProblems(calendar: unknown): string[] {
  if (!isObject(calendar) || !Array.isArray(calendar.entries)) return ['the calendar is not an object holding an entries list'];
  const out: string[] = [];
  if (!wholeIn(calendar.memorialYears, 0, 100)) out.push(`the calendar's memorialYears is ${JSON.stringify(calendar.memorialYears)}; it is a whole number from 0 to 100`);
  const seen = new Set<string>();
  calendar.entries.forEach((x: unknown, i: number) => {
    const who = `calendar entry ${i}`;
    const before = out.length;
    if (!isObject(x)) {
      out.push(`${who} is not an object`);
      return;
    }
    const m = typeof x.day === 'string' ? /^(\d\d)-(\d\d)$/.exec(x.day) : null;
    const month = m ? Number(m[1]) : 0;
    const dom = m ? Number(m[2]) : 0;
    if (!m || month < 1 || month > 12 || dom < 1 || dom > DAYS_IN[month - 1]!) out.push(`${who} has day ${JSON.stringify(x.day)}; a day is MM-DD naming a real month and day`);
    if (!wholeIn(x.year, 1900, 2100)) out.push(`${who} has year ${JSON.stringify(x.year)}; a year is a whole number from 1900 to 2100`);
    if (!(CALENDAR_KINDS as readonly unknown[]).includes(x.kind)) out.push(`${who} has kind ${JSON.stringify(x.kind)}; a kind is one of ${CALENDAR_KINDS.join(', ')}`);
    if (!Array.isArray(x.names) || x.names.length === 0 || x.names.some((n: unknown) => blank(n))) out.push(`${who} has names ${JSON.stringify(x.names)}; names is a list of at least one non-blank string`);
    if (blank(x.line)) out.push(`${who} has a blank line`);
    else {
      const chars = [...(x.line as string)].length;
      if (chars > CALENDAR_LINE_MOST) out.push(`${who} has a line of ${chars} characters; at most ${CALENDAR_LINE_MOST}`);
      if (/[\r\n]/.test(x.line as string)) out.push(`${who} has a line break in its line`);
    }
    if (blank(x.source)) out.push(`${who} has a blank source`);
    if (out.length > before) return; // an entry with a problem of its own is neither a repeat nor repeated
    const key = JSON.stringify([x.day, x.year, x.line]);
    if (seen.has(key)) out.push(`${who} repeats an earlier entry's day, year and line`);
    seen.add(key);
  });
  return out;
}
