/** What Deplatformer paints, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7). */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { columnCanvas } from './paint.ts';
import { skinOf } from './skin.ts';

test('the author is on each of the column\'s four panels, the frame round the picture', () => {
  const drawn: number[][] = [], framed: number[][] = [];
  const pen = {
    fillRect() {},
    drawImage: (_: unknown, ...at: number[]) => { drawn.push(at); },
    strokeRect: (...at: number[]) => { framed.push(at); },
  };
  columnCanvas(skinOf(() => ''), {} as CanvasImageSource, { getContext: () => pen } as unknown as HTMLCanvasElement);
  assert.deepEqual(drawn.map(([x]) => Math.floor(x! / 256)), [0, 1, 2, 3]);
  assert.deepEqual(framed, drawn);
});
