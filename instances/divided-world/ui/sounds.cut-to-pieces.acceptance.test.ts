/** Cut to Pieces' five sounds (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 3). */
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

const five = [
  ['cutToPieces.blade', 'A blade slices'],
  ['cutToPieces.burst', 'Pieces scatter'],
  ['cutToPieces.click', 'A piece clicks in'],
  ['cutToPieces.drop', 'A piece drops'],
  ['cutToPieces.finish', 'The last piece clicks home'],
] as const;

describe('Cut to Pieces\' sounds', () => {
  for (const [key, caption] of five) {
    test(`${key} is one game sound, played once, captioned "${caption}" in Salty's ink`, () => {
      const found = sounds.slots.filter((s) => s.key === key);
      assert.equal(found.length, 1, `${found.length} slots called ${key}`);
      const slot = found[0]!;
      assert.equal(slot.caption, caption);
      assert.equal(slot.captionKind, 'incidental');
      assert.equal(slot.bus, 'game');
      assert.equal(slot.ink, 'var(--kb-salty)');
      assert.ok(!slot.loop, 'it loops');
      assert.ok(typeof slot.src === 'string' && slot.src.length > 0, 'it has no src');
      assert.ok(typeof slot.gain === 'number' && slot.gain > 0 && slot.gain <= 1, `its gain is ${String(slot.gain)}`);
    });
  }
});
