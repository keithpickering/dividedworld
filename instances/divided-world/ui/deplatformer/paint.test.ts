/** What Deplatformer paints, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7). */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { columnCanvas, faceCanvas } from './paint.ts';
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

test('a head with no avatar has two eyes and a mouth that show against it, and one with an avatar has the avatar alone', () => {
  const faceOf = (avatar: CanvasImageSource | null) => {
    const marks: string[] = [];
    const pen = {
      fillStyle: '', strokeStyle: '',
      clearRect() {}, beginPath() {}, ellipse() {}, arc() {},
      fillRect() { marks.push(`skin ${this.fillStyle}`); },
      fill() { marks.push(`eye ${this.fillStyle}`); },
      stroke() { marks.push(`mouth ${this.strokeStyle}`); },
      drawImage() { marks.push('avatar'); },
    };
    faceCanvas(avatar, { getContext: () => pen } as unknown as HTMLCanvasElement);
    return marks;
  };
  assert.deepEqual(faceOf(null), ['skin #c9a26b', 'eye #3a2a16', 'eye #3a2a16', 'mouth #3a2a16']);
  assert.deepEqual(faceOf({} as CanvasImageSource), ['avatar']);
});
