import { test } from 'node:test';
import assert from 'node:assert/strict';
import { serverContentProblems } from '../../engine/rules/instance.ts';

const entry = (over: Record<string, unknown> = {}) => ({ day: '12-18', year: 2001, kind: 'event', names: ['Sega'], line: 'Something happened.', source: 'Wikipedia: 2001 in video games', ...over });
const withCalendar = (calendar: unknown): Parameters<typeof serverContentProblems>[0] => ({ calendar } as never);
const aboutCalendar = (problems: string[]) => problems.filter((p) => /calendar/i.test(p));

test('[holds] server content with no calendar has no problem about one', () => {
  assert.deepEqual(aboutCalendar(serverContentProblems(withCalendar(undefined))), []);
});

test('[holds] server content with a well-formed calendar has no problem about it', () => {
  assert.deepEqual(aboutCalendar(serverContentProblems(withCalendar({ memorialYears: 10, entries: [entry()] }))), []);
});

test('server content whose calendar has a bad entry holds the calendar\'s problem', () => {
  const problems = serverContentProblems(withCalendar({ memorialYears: 10, entries: [entry(), entry({ day: '02-30', line: 'Other.' })] }));
  assert.ok(problems.some((p) => /calendar entry 1/.test(p)), problems.join('\n'));
});

test('server content whose calendar is not an object has a problem', () => {
  assert.ok(aboutCalendar(serverContentProblems(withCalendar(5))).length >= 1);
  assert.ok(aboutCalendar(serverContentProblems(withCalendar({ memorialYears: 10, entries: 'no' }))).length >= 1);
});

test('server content whose calendar has a bad memorialYears has a problem', () => {
  assert.ok(serverContentProblems(withCalendar({ memorialYears: 101, entries: [entry()] })).length > serverContentProblems(withCalendar(undefined)).length);
});
