// The two settings (docs/plans/2026-12-18-one-account-plan.md, Task 3; boundary engine/rules/instance.ts): the defaults, the two readers, and what
// settingsProblems says of `door` and `linkSignals`.
//
// How the file stands things up. settingsProblems reads every setting, and a settings object with only the key under test is "missing" the rest, which is
// a problem about the rest: each case reads the problems that name the key under test (its own word, whole) and no others, so no instance's whole settings
// are needed. A case that asserts a good value is also asserting, in the same test, that a bad value beside it is refused, so a build that checks nothing
// does not pass on the good one.
//
// Not decided by the Spec, so not asserted: the exact words of a problem, and the settings of a given instance (Divided World's are Task 7's).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_DOOR, DEFAULT_LINK_SIGNALS, doorOf, linkSignalsOf, settingsProblems } from './instance.ts';

type Settings = Parameters<typeof settingsProblems>[0];

const GOOD_DOOR = { ipHeader: 'cf-connecting-ip', perIp: 10, perAddress: 3, minSeconds: 2, throwaway: true };
const GOOD_SIGNALS = { votes: 10, days: 14, share: 0.5, networkDays: 30 };

/** The problems that name `key` as a word, for settings holding only `given` of the two. */
function about(key: 'door' | 'linkSignals', given: unknown, absent = false): string[] {
  const settings = (absent ? {} : { [key]: given }) as unknown as Settings;
  const word = new RegExp(`\\b${key}\\b`, 'u');
  return settingsProblems(settings).filter((p) => word.test(p));
}
const door = (over: Record<string, unknown>) => ({ ...GOOD_DOOR, ...over });
const signals = (over: Record<string, unknown>) => ({ ...GOOD_SIGNALS, ...over });
const without = (o: Record<string, unknown>, key: string) => Object.fromEntries(Object.entries(o).filter(([k]) => k !== key));

test('the defaults are the design\'s numbers', () => {
  assert.deepEqual(DEFAULT_DOOR, { ipHeader: null, perIp: 10, perAddress: 3, minSeconds: 2, throwaway: true });
  assert.deepEqual(DEFAULT_LINK_SIGNALS, { votes: 10, days: 14, share: 0.5, networkDays: 30 });
});

test('doorOf and linkSignalsOf give the default where the setting is absent, and the setting where it is given', () => {
  const bare = {} as unknown as Settings;
  assert.deepEqual(doorOf(bare), DEFAULT_DOOR);
  assert.deepEqual(linkSignalsOf(bare), DEFAULT_LINK_SIGNALS);
  const tuned = door({ perIp: 4, ipHeader: null });
  assert.deepEqual(doorOf({ door: tuned } as unknown as Settings), tuned);
  const tunedSignals = signals({ votes: 3, share: 0.9 });
  assert.deepEqual(linkSignalsOf({ linkSignals: tunedSignals } as unknown as Settings), tunedSignals);
  assert.deepEqual(doorOf({ ...bare } as Settings), DEFAULT_DOOR, 'a copy of the bare settings');
});

test('absent, neither key is a problem; given whole and good, neither is', () => {
  assert.deepEqual(about('door', undefined, true), []);
  assert.deepEqual(about('linkSignals', undefined, true), []);
  assert.deepEqual(about('door', GOOD_DOOR), []);
  assert.deepEqual(about('linkSignals', GOOD_SIGNALS), []);
  assert.deepEqual(about('door', DEFAULT_DOOR), [], 'the default is itself a good value');
  assert.deepEqual(about('linkSignals', DEFAULT_LINK_SIGNALS), [], 'the default is itself a good value');
  // And a bad one beside them is named, so the good ones above were judged.
  assert.ok(about('door', door({ perIp: 0 })).length > 0);
  assert.ok(about('linkSignals', signals({ votes: 0 })).length > 0);
});

test('door.ipHeader is null, or a header name of lowercase letters, digits and hyphens, 1 to 64', () => {
  assert.deepEqual(about('door', door({ ipHeader: 'cf-connecting-ip' })), []);
  assert.deepEqual(about('door', door({ ipHeader: null })), []);
  assert.deepEqual(about('door', door({ ipHeader: 'x' })), []);
  assert.deepEqual(about('door', door({ ipHeader: 'a'.repeat(64) })), []);
  for (const bad of ['CF-Connecting-IP', '', 'x forwarded', 'a'.repeat(65), 'x_forwarded', 'ip:1', 7, undefined]) {
    assert.ok(about('door', door({ ipHeader: bad })).length > 0, `ipHeader ${JSON.stringify(bad)} passed`);
  }
});

test('door.perIp and door.perAddress are whole, 1 to 1000', () => {
  for (const key of ['perIp', 'perAddress']) {
    for (const good of [1, 3, 10, 1000]) assert.deepEqual(about('door', door({ [key]: good })), [], `${key} ${good}`);
    for (const bad of [0, -1, 1001, 2.5, '3', null, Number.NaN]) assert.ok(about('door', door({ [key]: bad })).length > 0, `${key} ${JSON.stringify(bad)} passed`);
  }
});

test('door.minSeconds is whole, 0 to 60; door.throwaway is a boolean', () => {
  for (const good of [0, 2, 60]) assert.deepEqual(about('door', door({ minSeconds: good })), [], `minSeconds ${good}`);
  for (const bad of [-1, 61, 1.5, '2', null]) assert.ok(about('door', door({ minSeconds: bad })).length > 0, `minSeconds ${JSON.stringify(bad)} passed`);
  for (const good of [true, false]) assert.deepEqual(about('door', door({ throwaway: good })), [], `throwaway ${good}`);
  for (const bad of ['true', 0, 1, null]) assert.ok(about('door', door({ throwaway: bad })).length > 0, `throwaway ${JSON.stringify(bad)} passed`);
});

test('every door field is required, and a key the shape does not list is a problem', () => {
  for (const key of Object.keys(GOOD_DOOR)) assert.ok(about('door', without(GOOD_DOOR, key)).length > 0, `door without ${key} passed`);
  assert.ok(about('door', door({ extra: 1 })).length > 0, 'door.extra passed');
  assert.ok(about('door', null).length > 0, 'a null door passed');
  assert.ok(about('door', 'open').length > 0, 'a string door passed');
});

test('linkSignals.votes is whole, 1 to 10000; days and networkDays are whole, 1 to 365', () => {
  for (const good of [1, 10, 10000]) assert.deepEqual(about('linkSignals', signals({ votes: good })), [], `votes ${good}`);
  for (const bad of [0, -3, 10001, 2.5, '10', null]) assert.ok(about('linkSignals', signals({ votes: bad })).length > 0, `votes ${JSON.stringify(bad)} passed`);
  for (const key of ['days', 'networkDays']) {
    for (const good of [1, 14, 365]) assert.deepEqual(about('linkSignals', signals({ [key]: good })), [], `${key} ${good}`);
    for (const bad of [0, -1, 366, 1.5, '14', null]) assert.ok(about('linkSignals', signals({ [key]: bad })).length > 0, `${key} ${JSON.stringify(bad)} passed`);
  }
});

test('linkSignals.share is a number above 0 and at most 1', () => {
  for (const good of [0.01, 0.5, 0.9, 1]) assert.deepEqual(about('linkSignals', signals({ share: good })), [], `share ${good}`);
  for (const bad of [0, -0.5, 1.01, 2, '0.5', null, Number.NaN]) assert.ok(about('linkSignals', signals({ share: bad })).length > 0, `share ${JSON.stringify(bad)} passed`);
});

test('every linkSignals field is required, and a key the shape does not list is a problem', () => {
  for (const key of Object.keys(GOOD_SIGNALS)) assert.ok(about('linkSignals', without(GOOD_SIGNALS, key)).length > 0, `linkSignals without ${key} passed`);
  assert.ok(about('linkSignals', signals({ extra: 1 })).length > 0, 'linkSignals.extra passed');
  assert.ok(about('linkSignals', null).length > 0, 'a null linkSignals passed');
});

test('each problem names its key', () => {
  const door1 = settingsProblems({ door: door({ perIp: 0 }) } as unknown as Settings).filter((p) => /\bdoor\b/u.test(p));
  assert.ok(door1.length >= 1);
  const sig1 = settingsProblems({ linkSignals: signals({ share: 2 }) } as unknown as Settings).filter((p) => /\blinkSignals\b/u.test(p));
  assert.ok(sig1.length >= 1);
  // A bad door does not make a problem about the other key.
  assert.deepEqual(settingsProblems({ door: door({ perIp: 0 }) } as unknown as Settings).filter((p) => /\blinkSignals\b/u.test(p)), []);
});
