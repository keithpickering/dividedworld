import test from 'node:test';
import assert from 'node:assert/strict';
import { CALENDAR_DAY_MOST, CALENDAR_LINE_MOST, calendarDay, calendarProblems } from './calendar.ts';
import type { Calendar, CalendarEntry, CalendarKind } from './calendar.ts';

const e = (kind: CalendarKind, year: number, line = `${kind} ${year}`, day = '12-18'): CalendarEntry => ({ day, year, kind, names: ['X'], line, source: 'Wikipedia' });
const cal = (entries: CalendarEntry[], memorialYears = 10): Calendar => ({ entries, memorialYears });
const at = (s: string) => Date.parse(s);
const lines = (r: CalendarEntry[]) => r.map((x) => x.line);

test('the day takes the oldest of each kind first, in kind order', () => {
  const c = cal([e('release', 1990), e('release', 1985), e('event', 2001)]);
  assert.deepEqual(lines(calendarDay(c, at('2026-12-18'))), ['release 1985', 'event 2001', 'release 1990']);
});
test('another day has nothing', () => {
  assert.deepEqual(calendarDay(cal([e('hardware', 2001)]), at('2026-12-17T23:59:59Z')), []);
});
test('a memorial waits memorialYears', () => {
  assert.deepEqual(calendarDay(cal([e('memorial', 2020)]), at('2026-12-18')), []);
  assert.equal(calendarDay(cal([e('memorial', 2016)]), at('2026-12-18')).length, 1);
  assert.equal(calendarDay(cal([e('memorial', 2016)], 0), at('2026-12-18')).length, 1);
});
test('a future entry is never the day', () => {
  assert.deepEqual(calendarDay(cal([e('release', 2027)]), at('2026-12-18')), []);
});
test('02-29 entries fall on 02-28 in a common year only', () => {
  const c = cal([e('event', 2000, 'leap', '02-29')]);
  assert.equal(calendarDay(c, at('2027-02-28')).length, 1);
  assert.deepEqual(calendarDay(c, at('2028-02-28')), []);
  assert.equal(calendarDay(c, at('2028-02-29')).length, 1);
});
test('most caps, oldest first; zero or less is empty; calendar is untouched', () => {
  const entries = Array.from({ length: 20 }, (_, i) => e('release', 1980 + i));
  const c = cal(entries);
  const r = calendarDay(c, at('2026-12-18'), 12);
  assert.equal(CALENDAR_DAY_MOST, 12);
  assert.deepEqual(r.map((x) => x.year), Array.from({ length: 12 }, (_, i) => 1980 + i));
  assert.equal(calendarDay(c, at('2026-12-18')).length, 12);
  assert.deepEqual(calendarDay(cal([e('event', 2000), e('event', 2001), e('event', 2002)]), at('2026-12-18'), 0), []);
  assert.deepEqual(calendarDay(c, at('2026-12-18'), -3), []);
  assert.equal(c.entries.length, 20);
  calendarDay(c, at('2026-12-18')).length = 0;
  calendarDay(c, at('2026-12-18')).reverse();
  assert.equal(c.entries.length, 20);
  assert.deepEqual(c.entries.map((x) => x.year), entries.map((x) => x.year));
});
test('ties on year order by line in code-point order', () => {
  const c = cal([e('event', 2000, 'b'), e('event', 2000, 'B'), e('event', 2000, 'a')]);
  assert.deepEqual(lines(calendarDay(c, at('2026-12-18'))), ['B', 'a', 'b']);
});

test('a good calendar has no problem', () => {
  assert.deepEqual(calendarProblems(cal([e('release', 1990), e('event', 2000, 'x', '02-29')])), []);
});
test('not an object or entries not an array is one problem', () => {
  for (const bad of [null, 3, 'x', undefined, [], { memorialYears: 3 }, { entries: 'x', memorialYears: 'x' }]) assert.equal(calendarProblems(bad).length, 1, JSON.stringify(bad));
});
test('memorialYears bounds', () => {
  for (const m of [-1, 101, 1.5, '3', NaN]) assert.equal(calendarProblems({ entries: [], memorialYears: m }).length, 1, String(m));
  for (const m of [0, 100]) assert.deepEqual(calendarProblems({ entries: [], memorialYears: m }), []);
});
const one = (patch: Record<string, unknown>) => calendarProblems({ entries: [{ ...e('release', 1990), ...patch }], memorialYears: 10 });
test('entry problems name the entry index', () => {
  for (const patch of [{ day: '02-30' }, { day: '13-01' }, { day: '1-01' }, { day: '00-10' }, { day: '04-31' }, { year: 1899 }, { year: 2101 }, { year: 1990.5 }, { kind: 'nope' }, { names: [] }, { names: [' '] }, { names: 'x' }, { names: [3] }, { line: '  ' }, { line: 'a'.repeat(CALENDAR_LINE_MOST + 1) }, { line: 'a\nb' }, { source: ' ' }]) {
    const p = one(patch);
    assert.equal(p.length, 1, JSON.stringify(patch) + p.join('|'));
    assert.match(p[0]!, /calendar entry 0/);
  }
  assert.deepEqual(one({ day: '02-29' }), []);
  assert.deepEqual(one({ line: 'a'.repeat(CALENDAR_LINE_MOST) }), []);
  assert.deepEqual(one({ year: 1900 }), []);
  assert.deepEqual(one({ year: 2100 }), []);
});
test('an entry that is not an object, and a repeat, are named', () => {
  const p = calendarProblems({ entries: [e('release', 1990), 5, e('event', 1991)], memorialYears: 1 });
  assert.equal(p.length, 1);
  assert.match(p[0]!, /calendar entry 1/);
  const d = calendarProblems({ entries: [e('release', 1990), e('event', 1990, 'release 1990')], memorialYears: 1 });
  assert.equal(d.length, 1);
  assert.match(d[0]!, /calendar entry 1/);
});

test('most can cut a round partway through the kinds', () => {
  const c = cal([e('release', 1980), e('release', 1981), e('event', 2000), e('event', 2001)]);
  assert.deepEqual(lines(calendarDay(c, at('2026-12-18'), 3)), ['release 1980', 'event 2000', 'release 1981']);
});
test('a 02-29 entry follows the century rule on 02-28', () => {
  const c = cal([e('event', 1990, 'leap', '02-29')]);
  assert.equal(calendarDay(c, at('2100-02-28')).length, 1);
  assert.deepEqual(calendarDay(c, at('2000-02-28')), []);
});
test('an invalid entry that repeats a valid one is one problem', () => {
  const p = calendarProblems({ entries: [e('release', 1990), { ...e('release', 1990), source: ' ' }], memorialYears: 1 });
  assert.equal(p.length, 1);
});
test('a line over the most and with a line break is two problems; length counts code points', () => {
  assert.equal(one({ line: 'a'.repeat(CALENDAR_LINE_MOST + 1) + '\n' }).length, 2);
  assert.deepEqual(one({ line: '\u{1F600}'.repeat(CALENDAR_LINE_MOST) }), []);
  assert.equal(one({ line: '\u{1F600}'.repeat(CALENDAR_LINE_MOST + 1) }).length, 1);
});

test('calendarDay leaves the calendar as it was: its entries keep their stored order', () => {
  const stored = [e('release', 1999), e('release', 1985), e('event', 2003), e('release', 1990)];
  const c = cal(stored);
  calendarDay(c, at('2026-12-18'));
  assert.deepEqual(c.entries.map((x) => `${x.kind} ${x.year}`), ['release 1999', 'release 1985', 'event 2003', 'release 1990']);
  assert.equal(c.entries, stored);
});
