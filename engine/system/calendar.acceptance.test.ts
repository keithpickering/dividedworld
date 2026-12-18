import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CALENDAR_DAY_MOST, CALENDAR_KINDS, CALENDAR_LINE_MOST, calendarDay, calendarProblems } from './calendar.ts';
import type { Calendar, CalendarEntry, CalendarKind } from './calendar.ts';

const entry = (day: string, year: number, kind: CalendarKind, line = `${kind} ${year}`): CalendarEntry => ({ day, year, kind, names: ['Something'], line, source: 'Wikipedia: 2001 in video games' });
const cal = (entries: CalendarEntry[], memorialYears = 10): Calendar => ({ entries, memorialYears });
const at = (iso: string): number => Date.parse(iso);
const summary = (list: readonly CalendarEntry[]) => list.map((e) => `${e.kind} ${e.year}`);

test('[holds] the calendar\'s constants are the spec\'s', () => {
  assert.deepEqual([...CALENDAR_KINDS], ['release', 'hardware', 'event', 'business', 'legal', 'memorial', 'birthday']);
  assert.equal(CALENDAR_LINE_MOST, 200);
  assert.equal(CALENDAR_DAY_MOST, 12);
});

test('calendarDay takes the oldest of each kind first, in kind order, then the second of each', () => {
  const c = cal([entry('12-18', 1990, 'release'), entry('12-18', 1985, 'release'), entry('12-18', 2001, 'event')]);
  assert.deepEqual(summary(calendarDay(c, at('2026-12-18T12:00:00Z'))), ['release 1985', 'event 2001', 'release 1990']);
});

test('calendarDay goes through CALENDAR_KINDS in order, whatever order the entries are stored in', () => {
  const c = cal([entry('12-18', 2000, 'birthday'), entry('12-18', 2000, 'legal'), entry('12-18', 2000, 'hardware'), entry('12-18', 2000, 'release')], 0);
  assert.deepEqual(summary(calendarDay(c, at('2026-12-18T00:00:00Z'))), ['release 2000', 'hardware 2000', 'legal 2000', 'birthday 2000']);
});

test('calendarDay breaks a tie of year by the line in code-point order', () => {
  const c = cal([entry('12-18', 1990, 'release', 'b'), entry('12-18', 1990, 'release', 'B'), entry('12-18', 1990, 'release', 'a')]);
  assert.deepEqual(calendarDay(c, at('2026-12-18T00:00:00Z')).map((e) => e.line), ['B', 'a', 'b']);
});

test('an entry of another day is not the day\'s, and the UTC date decides', () => {
  const c = cal([entry('12-18', 2001, 'hardware')]);
  assert.deepEqual(calendarDay(c, at('2026-12-17T23:59:59Z')), []);
  assert.deepEqual(calendarDay(c, at('2026-12-19T00:00:00Z')), []);
  assert.equal(calendarDay(c, at('2026-12-18T00:00:00Z')).length, 1);
  assert.equal(calendarDay(c, at('2026-12-18T23:59:59Z')).length, 1);
});

test('a memorial is the day\'s only when it is memorialYears old', () => {
  assert.deepEqual(calendarDay(cal([entry('12-18', 2017, 'memorial')], 10), at('2026-12-18T00:00:00Z')), []);
  assert.deepEqual(summary(calendarDay(cal([entry('12-18', 2016, 'memorial')], 10), at('2026-12-18T00:00:00Z'))), ['memorial 2016']);
  assert.deepEqual(summary(calendarDay(cal([entry('12-18', 2016, 'memorial')], 0), at('2026-12-18T00:00:00Z'))), ['memorial 2016']);
});

test('memorialYears holds a memorial back and no other kind', () => {
  const c = cal([entry('12-18', 2020, 'event'), entry('12-18', 2020, 'memorial')], 10);
  assert.deepEqual(summary(calendarDay(c, at('2026-12-18T00:00:00Z'))), ['event 2020']);
});

test('an entry from a year above the date\'s is never the day\'s', () => {
  assert.deepEqual(calendarDay(cal([entry('12-18', 2027, 'release')]), at('2026-12-18T00:00:00Z')), []);
  assert.deepEqual(summary(calendarDay(cal([entry('12-18', 2026, 'release')]), at('2026-12-18T00:00:00Z'))), ['release 2026']);
});

test('02-29 is also the day\'s on February 28 of a year that is not a leap year', () => {
  const c = cal([entry('02-29', 2000, 'event')]);
  assert.deepEqual(summary(calendarDay(c, at('2027-02-28T10:00:00Z'))), ['event 2000']);
  assert.deepEqual(calendarDay(c, at('2028-02-28T10:00:00Z')), []);
  assert.deepEqual(summary(calendarDay(c, at('2028-02-29T10:00:00Z'))), ['event 2000']);
});

test('on February 28 of a year that is not a leap year, 02-28 entries are the day\'s with the 02-29 ones', () => {
  const c = cal([entry('02-28', 2001, 'release'), entry('02-29', 2000, 'release')]);
  assert.deepEqual(summary(calendarDay(c, at('2027-02-28T00:00:00Z'))), ['release 2000', 'release 2001']);
});

test('calendarDay takes at most CALENDAR_DAY_MOST, the oldest, by default', () => {
  const c = cal(Array.from({ length: 20 }, (_, i) => entry('12-18', 1980 + (19 - i), 'release', `line ${i}`)));
  const got = calendarDay(c, at('2026-12-18T00:00:00Z'));
  assert.equal(got.length, 12);
  assert.deepEqual(got.map((e) => e.year), Array.from({ length: 12 }, (_, i) => 1980 + i));
});

test('calendarDay takes at most `most`, and most of 0 or less is nothing', () => {
  const c = cal([entry('12-18', 1990, 'release'), entry('12-18', 1985, 'release'), entry('12-18', 2001, 'event')]);
  assert.deepEqual(calendarDay(c, at('2026-12-18T00:00:00Z'), 0), []);
  assert.deepEqual(calendarDay(c, at('2026-12-18T00:00:00Z'), -3), []);
  assert.deepEqual(summary(calendarDay(c, at('2026-12-18T00:00:00Z'), 2)), ['release 1985', 'event 2001']);
  assert.equal(calendarDay(c, at('2026-12-18T00:00:00Z'), 50).length, 3);
});

test('calendarDay returns a new array and leaves the calendar as it was', () => {
  const entries = [entry('12-18', 1990, 'release'), entry('12-18', 1985, 'release')];
  const c = cal(entries);
  const before = JSON.stringify(c);
  const got = calendarDay(c, at('2026-12-18T00:00:00Z'));
  assert.notEqual(got, entries as unknown);
  assert.equal(got.length, 2);
  assert.equal(JSON.stringify(c), before);
  assert.deepEqual(entries.map((e) => e.year), [1990, 1985]);
});

// ---- calendarProblems

const good = (): Record<string, unknown> => ({ day: '12-18', year: 2001, kind: 'event', names: ['Sega'], line: 'Something happened.', source: 'Wikipedia: 2001 in video games' });
const calOf = (...entries: unknown[]) => ({ memorialYears: 10, entries });

test('[holds] a well-formed calendar has no problem', () => {
  assert.deepEqual(calendarProblems(calOf(good(), { ...good(), day: '02-29', line: 'Leap.' })), []);
  assert.deepEqual(calendarProblems(calOf()), []);
});

test('a calendar that is not an object, or whose entries are not an array, is one problem and nothing else', () => {
  for (const bad of [null, undefined, 5, 'x', [], { memorialYears: 10 }, { memorialYears: 10, entries: 'no' }, { memorialYears: 10, entries: {} }]) {
    assert.equal(calendarProblems(bad).length, 1, JSON.stringify(bad));
  }
  // nothing else is checked: a bad memorialYears beside a bad entries list is still one problem
  assert.equal(calendarProblems({ memorialYears: -4, entries: 'no' }).length, 1);
});

test('memorialYears is a whole number from 0 to 100', () => {
  for (const ok of [0, 1, 10, 100]) assert.deepEqual(calendarProblems({ memorialYears: ok, entries: [] }), [], String(ok));
  for (const bad of [-1, 101, 1.5, '10', null, undefined, NaN]) assert.equal(calendarProblems({ memorialYears: bad, entries: [] }).length, 1, String(bad));
});

test('a problem about an entry names it as `calendar entry <i>`, counting from 0', () => {
  const problems = calendarProblems(calOf(good(), { ...good(), line: 'Second.' }, { ...good(), kind: 'nonsense' }));
  assert.equal(problems.length, 1);
  assert.match(problems[0]!, /calendar entry 2/);
  assert.doesNotMatch(problems[0]!, /calendar entry [01]\b/);
});

test('an entry that is not an object is a problem naming it', () => {
  for (const bad of [null, 'x', 5, [], undefined]) {
    const problems = calendarProblems(calOf(bad));
    assert.equal(problems.length, 1, JSON.stringify(bad));
    assert.match(problems[0]!, /calendar entry 0/);
  }
});

test('day is MM-DD naming a real month-day', () => {
  for (const ok of ['01-01', '02-29', '12-31', '04-30']) assert.deepEqual(calendarProblems(calOf({ ...good(), day: ok })), [], ok);
  for (const bad of ['02-30', '13-01', '1-01', '00-10', '04-31', '12-32', '2026-12-18', '12/18', '', 1218, null]) {
    const problems = calendarProblems(calOf({ ...good(), day: bad }));
    assert.equal(problems.length, 1, String(bad));
    assert.match(problems[0]!, /calendar entry 0/);
  }
});

test('year is a whole number from 1900 to 2100', () => {
  for (const ok of [1900, 2001, 2100]) assert.deepEqual(calendarProblems(calOf({ ...good(), year: ok })), [], String(ok));
  for (const bad of [1899, 2101, 1999.5, '2001', null, NaN]) {
    const problems = calendarProblems(calOf({ ...good(), year: bad }));
    assert.equal(problems.length, 1, String(bad));
    assert.match(problems[0]!, /calendar entry 0/);
  }
});

test('kind is one of CALENDAR_KINDS', () => {
  for (const ok of CALENDAR_KINDS) assert.deepEqual(calendarProblems(calOf({ ...good(), kind: ok })), [], ok);
  for (const bad of ['Release', 'game', '', null, 3]) {
    const problems = calendarProblems(calOf({ ...good(), kind: bad }));
    assert.equal(problems.length, 1, String(bad));
    assert.match(problems[0]!, /calendar entry 0/);
  }
});

test('names is a non-empty array of strings each non-blank after trimming', () => {
  assert.deepEqual(calendarProblems(calOf({ ...good(), names: ['A', 'B'] })), []);
  for (const bad of [[], ['A', '  '], [''], 'A', null, [1], ['A', null]]) {
    const problems = calendarProblems(calOf({ ...good(), names: bad }));
    assert.equal(problems.length, 1, JSON.stringify(bad));
    assert.match(problems[0]!, /calendar entry 0/);
  }
});

test('line is not blank, not longer than CALENDAR_LINE_MOST and holds no line break', () => {
  assert.deepEqual(calendarProblems(calOf({ ...good(), line: 'x'.repeat(CALENDAR_LINE_MOST) })), []);
  for (const bad of ['', '   ', 'x'.repeat(CALENDAR_LINE_MOST + 1), 'two\nlines', 'two\r\nlines', 'cr\rhere', null, 4]) {
    const problems = calendarProblems(calOf({ ...good(), line: bad }));
    assert.equal(problems.length, 1, JSON.stringify(bad));
    assert.match(problems[0]!, /calendar entry 0/);
  }
});

test('source is not blank', () => {
  for (const bad of ['', '  ', null, undefined]) {
    const problems = calendarProblems(calOf({ ...good(), source: bad }));
    assert.equal(problems.length, 1, String(bad));
    assert.match(problems[0]!, /calendar entry 0/);
  }
});

test('a second entry with the same day, year and line is a problem, and the later one is named', () => {
  const problems = calendarProblems(calOf(good(), { ...good(), names: ['Other'], kind: 'business' }));
  assert.equal(problems.length, 1);
  assert.match(problems[0]!, /calendar entry 1/);
  assert.doesNotMatch(problems[0]!, /calendar entry 0/);
  // a different line, year or day is not a duplicate
  assert.deepEqual(calendarProblems(calOf(good(), { ...good(), line: 'Another.' }, { ...good(), year: 2002 }, { ...good(), day: '12-19' })), []);
});

test('each problem is its own string: two bad entries are two problems, one naming each', () => {
  const problems = calendarProblems(calOf({ ...good(), kind: 'x' }, good(), { ...good(), source: ' ' }));
  assert.equal(problems.length, 2);
  assert.ok(problems.some((p) => /calendar entry 0/.test(p)));
  assert.ok(problems.some((p) => /calendar entry 2/.test(p)));
});
