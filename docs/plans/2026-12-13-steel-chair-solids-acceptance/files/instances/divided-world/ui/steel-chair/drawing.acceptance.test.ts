/**
 * Acceptance (the Steel Chair solids plan, Task 3): which drawing a post has, from what the device and the art say.
 *
 *   node --experimental-strip-types --no-warnings=ExperimentalWarning --test instances/divided-world/ui/steel-chair/drawing.acceptance.test.ts
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drawingOf, type Art, type Drawing, type Gpu } from './drawing.ts';

const gpus: readonly Gpu[] = ['none', 'software', 'lost', 'ready'];
const arts: readonly Art[] = ['loading', 'failed', 'ready'];
const bools = [false, true] as const;

/** The spec's table, row by row, written out as it reads. */
function wanted(forced: boolean, art: Art, gpu: Gpu, software: boolean): Drawing {
  if (forced) return 'none';
  if (art === 'loading' || art === 'failed') return 'pieces';
  if (gpu === 'ready') return 'solid';
  if (gpu === 'software') return software ? 'solid' : 'pieces';
  return 'pieces';
}

for (const forced of bools) {
  for (const art of arts) {
    for (const gpu of gpus) {
      for (const software of bools) {
        test(`drawingOf(forced ${forced}, art ${art}, gpu ${gpu}, software ${software}) is ${wanted(forced, art, gpu, software)}`, () => {
          assert.equal(drawingOf({ gpu, art, forced, software }), wanted(forced, art, gpu, software));
        });
      }
    }
  }
}

test('the table has the rows the spec gives: forced is none, ready art on a ready GPU is solid, the rest is pieces except software when allowed', () => {
  const seen = new Map<Drawing, number>();
  for (const forced of bools) for (const art of arts) for (const gpu of gpus) for (const software of bools) {
    const got = drawingOf({ gpu, art, forced, software });
    seen.set(got, (seen.get(got) ?? 0) + 1);
  }
  /* 24 forced rows are none; of the 24 others, art ready is 8: ready gpu 2 solid, software gpu 1 solid and 1 pieces, none and lost 4 pieces; art not ready is 16 pieces. */
  assert.equal(seen.get('none'), 24);
  assert.equal(seen.get('solid'), 3);
  assert.equal(seen.get('pieces'), 21);
});
