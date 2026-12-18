import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instanceProblems } from '../../engine/rules/instance.ts';
import { instance } from './index.ts';

type Instance = typeof instance;

const entry = (over: Record<string, unknown> = {}) => ({ day: '12-18', year: 2001, kind: 'event', names: ['Sega'], line: 'Something happened.', source: 'Wikipedia: 2001 in video games', ...over });
const withCalendar = (calendar: unknown): Instance => ({ ...instance, system: { ...instance.system, calendar } as Instance['system'] });
const aboutCalendar = (problems: string[]) => problems.filter((p) => /calendar/i.test(p));

test('[holds] an instance with no calendar has no problem about one', () => {
  assert.deepEqual(aboutCalendar(instanceProblems(withCalendar(undefined))), []);
});

test('[holds] an instance with a well-formed calendar has no problem about it', () => {
  assert.deepEqual(aboutCalendar(instanceProblems(withCalendar({ memorialYears: 10, entries: [entry()] }))), []);
});

test('an instance whose calendar has a bad entry holds the calendar\'s problem among its own', () => {
  const problems = instanceProblems(withCalendar({ memorialYears: 10, entries: [entry(), entry({ day: '02-30', line: 'Other.' })] }));
  assert.ok(problems.some((p) => /calendar entry 1/.test(p)), problems.join('\n'));
});

test('an instance whose calendar is not an object has a problem', () => {
  assert.ok(aboutCalendar(instanceProblems(withCalendar(5))).length >= 1);
  assert.ok(aboutCalendar(instanceProblems(withCalendar({ memorialYears: 10, entries: 'no' }))).length >= 1);
});

test('an instance whose calendar has a bad memorialYears has a problem', () => {
  assert.ok(instanceProblems(withCalendar({ memorialYears: 101, entries: [entry()] })).length > instanceProblems(withCalendar(undefined)).length);
});
