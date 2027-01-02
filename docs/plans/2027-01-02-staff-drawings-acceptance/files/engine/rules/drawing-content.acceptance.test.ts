/** Acceptance for Task 3 of docs/plans/2027-01-02-staff-drawings-plan.md: what an instance draws with. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instanceProblems } from './instance.ts';
import { testInstance } from './test-instance.ts';
import type { Instance } from './types.ts';

const sprite = { name: 'cup', colors: { a: '#000000' }, rows: ['a'], about: 'a cup' };
const withSprites = (sprites: unknown): Instance => ({ ...testInstance, system: { ...testInstance.system, drawing: { sprites } } as Instance['system'] });
const withDraws = (draws: unknown): Instance => ({ ...testInstance, system: { ...testInstance.system, roster: testInstance.system.roster.map((p, i) => (i === 0 ? { ...p, draws } as typeof p : p)) } });
const none = (i: Instance, what: string) => assert.deepEqual(instanceProblems(i), [], what);
const some = (i: Instance, what: string) => assert.notDeepEqual(instanceProblems(i), [], what);

test('1. [holds] an instance with no drawing has no problem for it', () => none(testInstance, 'none'));

test('1. sprite problems are named, at a largest size of 64', () => {
  none(withSprites([sprite, { ...sprite, name: 'big', rows: Array<string>(64).fill('a'.repeat(64)) }]), 'good ones');
  some(withSprites([{ ...sprite, rows: ['a'.repeat(65)] }]), '65 wide');
  some(withSprites([{ ...sprite, rows: Array<string>(65).fill('a') }]), '65 tall');
  some(withSprites([{ ...sprite, rows: ['z'] }]), 'a letter with no color');
  some(withSprites([{ ...sprite, name: 'no good' }]), 'a bad name');
});

test('1. two sprites of one name are named', () => {
  some(withSprites([sprite, { ...sprite, about: 'another cup' }]), 'twice');
});

test('1. an about that is blank or over 120 characters is named', () => {
  none(withSprites([{ ...sprite, about: 'x'.repeat(120) }]), '120');
  for (const about of ['', '   ', 'x'.repeat(121)]) some(withSprites([{ ...sprite, about }]), JSON.stringify(about));
});

test('1. a credit that is blank, long, two lines or bracketed is named', () => {
  none(withSprites([{ ...sprite, credit: 'x'.repeat(80) }]), '80');
  for (const credit of ['', '  ', 'x'.repeat(81), 'one\ntwo', 'a [b', 'a] b']) some(withSprites([{ ...sprite, credit }]), JSON.stringify(credit));
});

test('2. a persona whose draws is blank, not text or over 400 characters is named', () => {
  none(withDraws('x'.repeat(400)), '400');
  for (const draws of ['', '  ', 5, true, ['crayons'], 'x'.repeat(401)]) some(withDraws(draws), JSON.stringify(draws));
});
