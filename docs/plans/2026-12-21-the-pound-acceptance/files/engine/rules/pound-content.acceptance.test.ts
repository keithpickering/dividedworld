/**
 * Acceptance tests for Task 1 of The Pound: the `pound` settings group, the `adoption` duty, the agency and its lines,
 * as `instanceProblems` judges them. Written from the Spec before the code.
 *
 * The new fields are built through casts, so the file type-checks whether or not the types hold them yet.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instanceProblems } from './instance.ts';
import { testInstance } from './test-instance.ts';
import { DUTIES, DUTY_SPECS } from '../system/duties.ts';

type Inst = typeof testInstance;
type Loose = Record<string, unknown>;

const POUND = { letterPrice: 50, fileHours: 24, staleHours: 48, lettersMost: 8, rulingsPerDay: 20 };
const BOUNDS: Record<keyof typeof POUND, readonly [number, number]> = {
  letterPrice: [1, 10000],
  fileHours: [1, 720],
  staleHours: [1, 720],
  lettersMost: [2, 20],
  rulingsPerDay: [0, 1000],
};
const AGENCY = { key: 'the-desk', name: 'The Desk', tagline: 'We place them.', selfPrompt: 'You run an adoption desk.' };
const LINES = { placed: 'Signed and sealed.', nobody: 'Nobody will do.' };

const withPound = (pound: unknown): Inst => ({ ...testInstance, settings: { ...testInstance.settings, pound } as Inst['settings'] });

/** The test world with an agency (or none), its lines (or none), and some duties replaced. */
function world({ agency = AGENCY, lines, duties = {} }: { agency?: unknown; lines?: unknown; duties?: Loose } = {}): Inst {
  const system = { ...testInstance.system, duties: { ...testInstance.system.duties, adoption: 'agency', ...duties } } as unknown as Loose;
  delete system['agency'];
  delete system['adoptionLines'];
  if (agency !== null) system['agency'] = agency;
  if (lines !== undefined) system['adoptionLines'] = lines;
  return { ...withPound(POUND), system: system as unknown as Inst['system'] };
}

const naming = (instance: Inst, word: string): string[] => instanceProblems(instance).filter((p) => new RegExp(`\\b${word}\\b`).test(p));
const refused = (instance: Inst, word: string, what: string): void => assert.notDeepEqual(naming(instance, word), [], `${what}: a problem names ${word}`);
const accepted = (instance: Inst, word: string, what: string): void => assert.deepEqual(naming(instance, word), [], `${what}: no problem names ${word}`);

test('the test instance is whole [holds]', () => {
  assert.deepEqual(instanceProblems(testInstance), []);
});

test('the pound group is held: five whole numbers, each inside its bounds', () => {
  accepted(withPound(POUND), 'pound', 'the usual numbers');
  for (const [field, [least, most]] of Object.entries(BOUNDS)) {
    accepted(withPound({ ...POUND, [field]: least }), 'pound', `${field} at its least`);
    accepted(withPound({ ...POUND, [field]: most }), 'pound', `${field} at its most`);
    refused(withPound({ ...POUND, [field]: least - 1 }), 'pound', `${field} under its least`);
    refused(withPound({ ...POUND, [field]: most + 1 }), 'pound', `${field} over its most`);
    refused(withPound({ ...POUND, [field]: least + 0.5 }), 'pound', `${field} not whole`);
    refused(withPound({ ...POUND, [field]: String(least) }), 'pound', `${field} a string`);
    const { [field as keyof typeof POUND]: _gone, ...rest } = POUND;
    refused(withPound(rest), 'pound', `${field} left out`);
  }
});

test('a pound group that is missing, is no object or holds a sixth field is refused', () => {
  const { pound: _pound, ...without } = withPound(POUND).settings as unknown as Loose;
  refused({ ...testInstance, settings: without as unknown as Inst['settings'] }, 'pound', 'no group');
  for (const value of [null, 5, 'pound', [1, 2, 3, 4, 5]]) refused(withPound(value), 'pound', `the group as ${JSON.stringify(value)}`);
  refused(withPound({ ...POUND, extra: 1 }), 'pound', 'a sixth field');
});

test('adoption is a chat duty on the light tier', () => {
  assert.ok((DUTIES as readonly string[]).includes('adoption'), 'DUTIES holds adoption');
  assert.deepEqual((DUTY_SPECS as unknown as Loose)['adoption'], { mode: 'chat', tier: 'light' });
});

test('the adoption duty goes to the Boss or the agency and to no one else', () => {
  accepted(world(), 'adoption', 'the agency');
  accepted(world({ duties: { adoption: 'boss' } }), 'adoption', 'the Boss');
  accepted(world({ agency: null, duties: { adoption: 'boss' } }), 'adoption', 'the Boss with no agency');
  for (const who of ['beat', 'filer', 'bot-a', 'boss-a', 'nobody']) refused(world({ duties: { adoption: who } }), 'adoption', `adoption assigned to ${who}`);
});

test('the agency must exist to be assigned, and does no other duty', () => {
  accepted(world(), 'agency', 'the agency assigned adoption');
  refused(world({ agency: null }), 'agency', 'the agency assigned and none given');
  for (const duty of ['appeal', 'recap']) refused(world({ duties: { [duty]: 'agency' } }), duty, `${duty} assigned to the agency`);
});

test('an agency has a free key, a short name and tagline, and a prompt', () => {
  accepted(world({ agency: { ...AGENCY, name: 'n'.repeat(40), tagline: 't'.repeat(40) } }), 'agency', 'name and tagline at 40');
  const roster = testInstance.system.roster.map((p) => p.key);
  for (const key of [...roster, 'developer', 'anonymous', 'The-Desk', 'the desk', 'the_desk', '-desk', 'desk-', 'the--desk', '']) {
    refused(world({ agency: { ...AGENCY, key } }), 'agency', `the key ${JSON.stringify(key)}`);
  }
  refused(world({ agency: { ...AGENCY, name: '' } }), 'agency', 'an empty name');
  refused(world({ agency: { ...AGENCY, name: 'n'.repeat(41) } }), 'agency', 'a name of 41');
  refused(world({ agency: { ...AGENCY, tagline: 't'.repeat(41) } }), 'agency', 'a tagline of 41');
  for (const selfPrompt of ['', '  \n ']) refused(world({ agency: { ...AGENCY, selfPrompt } }), 'agency', 'a blank selfPrompt');
});

test('adoption lines, where given, are two lines of 1 to 280 characters', () => {
  accepted(world(), 'adoptionLines', 'no lines at all');
  accepted(world({ lines: LINES }), 'adoptionLines', 'two lines');
  accepted(world({ lines: { placed: 'x', nobody: 'y'.repeat(280) } }), 'adoptionLines', '1 and 280 characters');
  for (const which of ['placed', 'nobody'] as const) {
    const { [which]: _gone, ...one } = LINES;
    refused(world({ lines: one }), 'adoptionLines', `no ${which} line`);
    refused(world({ lines: { ...LINES, [which]: '' } }), 'adoptionLines', `an empty ${which} line`);
    refused(world({ lines: { ...LINES, [which]: 'z'.repeat(281) } }), 'adoptionLines', `a ${which} line of 281`);
    refused(world({ lines: { ...LINES, [which]: 'one\ntwo' } }), 'adoptionLines', `a ${which} line on two lines`);
  }
});
