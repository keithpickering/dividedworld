import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as rules from '../../engine/rules/instance.ts';

/** The engine's check of an instance's server-only content, read through the namespace so this file type-checks against an
 * engine that has none yet: every case then fails on its assertion that the check exists, not on the file. */
type ServerContentProblems = (server: { readonly calendar?: unknown }) => string[];
const serverContentProblems: ServerContentProblems = (server) => {
  const check = (rules as unknown as { serverContentProblems?: ServerContentProblems }).serverContentProblems;
  assert.equal(typeof check, 'function', 'the engine checks an instance\'s server content (serverContentProblems)');
  return check!(server);
};

const entry = (over: Record<string, unknown> = {}) => ({ day: '12-18', year: 2001, kind: 'event', names: ['Sega'], line: 'Something happened.', source: 'Wikipedia: 2001 in video games', ...over });
const withCalendar = (calendar: unknown): { readonly calendar?: unknown } => ({ calendar });
const aboutCalendar = (problems: string[]) => problems.filter((p) => /calendar/i.test(p));

test('server content with no calendar has no problem about one', () => {
  assert.deepEqual(aboutCalendar(serverContentProblems(withCalendar(undefined))), []);
});

test('server content with a well-formed calendar has no problem about it', () => {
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
