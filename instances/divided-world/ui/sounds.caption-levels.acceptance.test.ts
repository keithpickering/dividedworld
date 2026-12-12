import assert from 'node:assert/strict';
import { register } from 'node:module';
import { describe, test } from 'node:test';

/*
 * `sounds.ts` and the card's `ui.ts` import files Vite resolves and node does not (`?url` assets, `.tsx` effects, `.json` art). A loader hook
 * answers each of those with an empty module, as instances/divided-world/ui/sounds.test.ts does for `?url`; the two modules under test load as they are.
 */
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
const { sounds } = await import('./sounds.ts');
const { ui } = await import('./cards/laugh-track/ui.ts');

const IMPORTANT = new Set([
  'laugh-track.laugh-1', 'laugh-track.laugh-2', 'laugh-track.laugh-3',
  'laugh-track.cheer-1', 'laugh-track.cheer-2', 'laugh-track.cheer-3',
  'laugh-track.boo-1', 'laugh-track.boo-2', 'laugh-track.boo-3',
  'laugh-track.chip-laugh', 'laugh-track.chip-cheer', 'laugh-track.chip-boo',
  'steel-chair.can-settle-1', 'steel-chair.can-settle-2',
  'its-curtains.drumroll', 'its-curtains.crash', 'its-curtains.tada',
  'present-for-you.rattle',
  'tuneItOut.hiss', 'tuneItOut.bars', 'tuneItOut.card', 'tuneItOut.weather',
]);
const kindOf = (s: (typeof sounds.slots)[number]) => (s as { captionKind?: string }).captionKind;

describe("Divided World's sounds say their kind", () => {
  test('every slot is important or incidental', () => {
    const bad = sounds.slots.filter((s) => kindOf(s) !== 'important' && kindOf(s) !== 'incidental').map((s) => s.key);
    assert.deepEqual(bad, []);
  });

  test('the important slots are exactly the listed ones', () => {
    const got = new Set(sounds.slots.filter((s) => kindOf(s) === 'important').map((s) => s.key));
    assert.deepEqual([...got].sort(), [...IMPORTANT].sort());
  });

  test('every slot of the banner toy, Autocorrect, the sponge and Whoops! is incidental', () => {
    const mine = sounds.slots.filter((s) => /^(?:banner-toy|autocorrect|sponge|whoops)\./.test(s.key));
    assert.ok(mine.length > 0);
    assert.deepEqual(mine.filter((s) => kindOf(s) !== 'incidental').map((s) => s.key), []);
  });

  test("Laugh Track's description says its reactions are shown as captions unless a reader has turned captions off", () => {
    assert.ok(ui.describe({} as never).includes('Every reaction is also shown as a caption unless a reader has turned captions off, so it works with sound off.'));
  });
});
