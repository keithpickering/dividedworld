/**
 * Acceptance tests for Task 1 of The Pound, as Divided World answers it: an agency, the adoption duty assigned to it,
 * and the pound's numbers. Written from the Spec before the code. The new fields are read loosely, so the file
 * type-checks whether or not the types hold them yet.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instance, playtestInstance } from './index.ts';
import { instanceProblems } from '../../engine/rules/instance.ts';

type Loose = Record<string, unknown>;

test('Divided World is whole [holds]', () => {
  assert.deepEqual(instanceProblems(instance), []);
  assert.deepEqual(instanceProblems(playtestInstance), []);
});

test('Divided World has an agency, assigns it adoption, and holds the pound\'s numbers', () => {
  for (const [name, it] of [['defaults', instance], ['playtest', playtestInstance]] as const) {
    const system = it.system as unknown as { agency?: Loose; duties: Loose };
    assert.ok(system.agency, `${name}: an agency`);
    for (const field of ['key', 'name', 'selfPrompt']) assert.ok(typeof system.agency[field] === 'string' && (system.agency[field] as string).trim() !== '', `${name}: the agency has a ${field}`);
    assert.equal(typeof system.agency['tagline'], 'string', `${name}: the agency has a tagline`);
    assert.equal(system.duties['adoption'], 'agency', `${name}: adoption is the agency's`);

    const pound = (it.settings as unknown as { pound?: Loose }).pound;
    assert.ok(pound, `${name}: settings hold pound`);
    assert.deepEqual(Object.keys(pound).sort(), ['fileHours', 'letterPrice', 'lettersMost', 'rulingsPerDay', 'staleHours']);
    for (const [field, least, most] of [['letterPrice', 1, 10000], ['fileHours', 1, 720], ['staleHours', 1, 720], ['lettersMost', 2, 20], ['rulingsPerDay', 0, 1000]] as const) {
      const n = pound[field];
      assert.ok(Number.isInteger(n) && (n as number) >= least && (n as number) <= most, `${name}: pound.${field} is a whole number from ${least} to ${most}`);
    }
  }
});
