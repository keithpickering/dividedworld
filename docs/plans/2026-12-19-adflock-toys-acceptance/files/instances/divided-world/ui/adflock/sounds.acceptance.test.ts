/**
 * Acceptance tests for the sounds and the bench they are tuned on (Task 4): the slots Divided World's `sounds` gains for AdFlock's
 * toys, and the constants and functions of `adflock/sounds.ts`.
 * Boundary: instances/divided-world/ui/sounds.ts, instances/divided-world/ui/adflock/sounds.ts.
 */
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';

/* `sounds.ts` imports files Vite resolves and node does not (`?url` assets, `.tsx` effects, `.json` art): a loader hook answers each with a stand-in, as the repository's other sounds tests do. */
register(
  'data:text/javascript,' +
    encodeURIComponent(`
export async function resolve(specifier, context, next) {
  if (/\\?url$/.test(specifier)) return { url: 'data:text/javascript,' + encodeURIComponent('export default ' + JSON.stringify(specifier.slice(0, -4))), shortCircuit: true };
  if (/\\.json$/.test(specifier) && !specifier.includes('sounds.json')) return { url: 'data:application/json,%7B%7D', format: 'json', importAttributes: { type: 'json' }, shortCircuit: true };
  if (/\\.tsx$/.test(specifier)) return { url: 'data:text/javascript,' + encodeURIComponent('export const ConfigForm = null;'), shortCircuit: true };
  return next(specifier, context);
}`),
  import.meta.url,
);
const { sounds } = await import('../sounds.ts');
const { ALERT_GROUP, ALERT_VOICES, DODGE_RATE, LANDING_CAPTION, LANDING_MS, alertKey, squeakRate } = await import('./sounds.ts');

const TABLE: ReadonlyArray<readonly [string, string]> = [
  ['adflock.chord', 'Pop-up chord'],
  ['adflock.ding', 'Pop-up ding'],
  ['adflock.chimes', 'Pop-up chimes'],
  ['adflock.error', 'Error thunk'],
  ['adflock.click', 'Click'],
  ['adflock.squeak', 'Wiggler squeaks'],
  ['adflock.growl', 'Wiggler growls'],
  ['adflock.stomp', 'Wiggler stomps'],
  ['adflock.whoosh', 'Wiggler launches'],
  ['adflock.blip', 'Keygen blips'],
  ['adflock.bonk', 'Bonk'],
  ['adflock.whiff', 'Whiff'],
  ['adflock.fanfare', 'Winner fanfare'],
  ['adflock.wahwah', 'Wah-wah'],
];

for (const [key, caption] of TABLE) {
  test(`sounds has exactly one slot ${key}, captioned "${caption}", on the game bus, incidental, salty, with a gain and a source`, () => {
    const mine = sounds.slots.filter((s) => s.key === key);
    assert.equal(mine.length, 1);
    const s = mine[0]!;
    assert.equal(s.caption, caption);
    assert.equal(s.bus, 'game');
    assert.equal(s.captionKind, 'incidental');
    assert.equal(s.ink, 'var(--kb-salty)');
    assert.ok(typeof s.gain === 'number' && Number.isFinite(s.gain) && s.gain > 0, `gain ${s.gain}`);
    assert.ok(typeof s.src === 'string' && s.src.length > 0);
    assert.equal(s.loop, key === 'adflock.stomp' ? true : undefined);
  });
}

test('alertKey is adflock. before the alert: the look\'s, or the ad\'s own', () => {
  const byLook: Record<string, string> = { classic: 'chord', loud: 'error', chat: 'ding', slick: 'chimes', keygen: 'error' };
  for (const [look, alert] of Object.entries(byLook)) assert.equal(alertKey({ look } as never), `adflock.${alert}`, look);
  for (const alert of ['chord', 'ding', 'chimes', 'error']) assert.equal(alertKey({ look: 'slick', alert } as never), `adflock.${alert}`);
});

test('the bench\'s numbers: the alert group, its voices, the dodge rate, the landing', () => {
  assert.equal(ALERT_GROUP, 'adflock.alerts');
  assert.equal(ALERT_VOICES, 3);
  assert.equal(DODGE_RATE, 1.5);
  assert.equal(LANDING_MS, 900);
  assert.equal(LANDING_CAPTION, 'Wiggler lands somewhere');
});

test('squeakRate rises with each pink segment and stops at 1.4', () => {
  assert.deepEqual([0, 1, 2, 3, 4].map(squeakRate), [1, 1.12, 1.25, 1.4, 1.4]);
});
