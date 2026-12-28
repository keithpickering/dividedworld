/** The spray can's sound, and the card that plays it (docs/plans/2026-12-23-graffiti-spray-on-plan.md, Task 1). */
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { describe, test } from 'node:test';

/*
 * `sounds.ts` and the card's `ui.ts` import files Vite resolves and node does not (`?url` assets, `.json` art). A loader hook answers each of
 * those with a stand-in; the two modules under test load as they are.
 */
register(
  'data:text/javascript,' +
    encodeURIComponent(`
export async function resolve(specifier, context, next) {
  if (/\\?url$/.test(specifier)) return { url: 'data:text/javascript,' + encodeURIComponent('export default ' + JSON.stringify(specifier.slice(0, -4))), shortCircuit: true };
  if (/\\.json$/.test(specifier) && !specifier.includes('sounds.json')) return { url: 'data:application/json,%7B%7D', format: 'json', importAttributes: { type: 'json' }, shortCircuit: true };
  return next(specifier, context);
}`),
  import.meta.url,
);
const { sounds } = await import('./sounds.ts');
const { ui } = await import('./cards/graffiti/ui.ts');

describe('the spray can', () => {
  test('graffiti.spray is a game sound, played once, captioned "A can sprays"', () => {
    const slot = sounds.slots.find((s) => s.key === 'graffiti.spray');
    assert.ok(slot, 'no graffiti.spray slot');
    assert.equal(slot.bus, 'game');
    assert.ok(!slot.loop, 'it loops');
    assert.equal(slot.caption, 'A can sprays');
  });
  test('Graffiti has an entrance', () => {
    assert.equal(ui.entrance, true);
  });
  test('Graffiti lists the spray beside the sponge\'s three sounds', () => {
    for (const key of ['graffiti.spray', 'sponge.drag', 'sponge.pops', 'sponge.drips']) assert.ok(ui.sounds?.includes(key), `no ${key} in ${JSON.stringify(ui.sounds)}`);
  });
});
