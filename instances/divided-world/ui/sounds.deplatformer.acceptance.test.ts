/** Deplatformer's nineteen sounds (docs/plans/2027-01-01-deplatformer-plan.md, Task 6). */
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { describe, test } from 'node:test';

/*
 * `sounds.ts` imports files Vite resolves and node does not (`?url` assets, `.json` art). A loader hook answers each of those with a
 * stand-in; the module under test loads as it is.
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

const nineteen = [
  ['deplatformer.jump', 'Jump', 'incidental'],
  ['deplatformer.land', 'Landing', 'incidental'],
  ['deplatformer.step', 'Footstep', 'incidental'],
  ['deplatformer.fall', 'Falling whistle', 'incidental'],
  ['deplatformer.flop', 'Splat on the ground', 'incidental'],
  ['deplatformer.slip', 'Shoes slip', 'incidental'],
  ['deplatformer.hose', 'Water sprays', 'incidental'],
  ['deplatformer.get', 'Reaction picked up', 'incidental'],
  ['deplatformer.send', 'Reaction sent', 'incidental'],
  ['deplatformer.away', 'Reaction gets away', 'incidental'],
  ['deplatformer.bell', 'Ring bell: a chair is coming', 'important'],
  ['deplatformer.chair', 'Chair whooshes', 'incidental'],
  ['deplatformer.squash', 'Ad pops shut', 'incidental'],
  ['deplatformer.shove', 'Ad scrapes', 'incidental'],
  ['deplatformer.star', 'Star chimes', 'incidental'],
  ['deplatformer.rise', 'Whoosh into the sky', 'incidental'],
  ['deplatformer.gears', 'Clockwork ticks', 'incidental'],
  ['deplatformer.tune', 'Bouncy platformer music', 'incidental'],
  ['deplatformer.fanfare', 'Star fanfare', 'incidental'],
] as const;
const loops: readonly string[] = ['deplatformer.hose', 'deplatformer.gears', 'deplatformer.tune'];

describe('Deplatformer\'s sounds', () => {
  for (const [key, caption, captionKind] of nineteen) {
    test(`${key} is one game sound, ${loops.includes(key) ? 'a loop' : 'played once'}, captioned "${caption}" as ${captionKind}, in Pepperoni's ink`, () => {
      const found = sounds.slots.filter((s) => s.key === key);
      assert.equal(found.length, 1, `${found.length} slots called ${key}`);
      const slot = found[0]!;
      assert.equal(slot.caption, caption);
      assert.equal(slot.captionKind, captionKind);
      assert.equal(slot.bus, 'game');
      assert.equal(slot.ink, 'var(--kb-pepperoni)');
      if (loops.includes(key)) assert.equal(slot.loop, true);
      else assert.ok(!slot.loop, 'it loops');
      assert.ok(typeof slot.src === 'string' && slot.src.length > 0, 'it has no src');
      assert.ok(typeof slot.gain === 'number' && slot.gain > 0 && slot.gain <= 1, `its gain is ${String(slot.gain)}`);
    });
  }

  test('the tune loops from a point past its start', () => {
    const slot = sounds.slots.find((s) => s.key === 'deplatformer.tune');
    assert.ok(slot, 'there is no deplatformer.tune');
    assert.ok(typeof slot.loopFrom === 'number' && slot.loopFrom > 0, `its loopFrom is ${String(slot.loopFrom)}`);
  });
});
