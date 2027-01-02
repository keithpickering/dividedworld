/** What the climber's head wears, the builder's tests (docs/plans/2027-01-01-deplatformer-plan.md, Task 7). */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { headOf, loadImage } from './faces.ts';

test('the character\'s square still, and nothing else', () => {
  assert.equal(headOf({ avatarSquare: 'a.webp', avatarPortrait: 'p.webp' }), 'a.webp');
  assert.equal(headOf({ avatarPortrait: 'p.webp' }), null);
  assert.equal(headOf(null), null);
});

test('an avatar is asked for cross-origin, so that WebGL may take it, and one that cannot be read is null', async () => {
  const asked: { crossOrigin?: string; src?: string; onerror?: () => void }[] = [];
  Object.assign(globalThis, { Image: class { constructor() { asked.push(this as never); } } });
  const got = loadImage('a.webp');
  assert.equal(asked[0]!.crossOrigin, 'anonymous');
  asked[0]!.onerror!();
  assert.equal(await got, null);
});

test('an avatar that comes is the image itself', async () => {
  const asked: { onload?: () => void }[] = [];
  Object.assign(globalThis, { Image: class { constructor() { asked.push(this); } } });
  const got = loadImage('a.webp');
  asked[0]!.onload!();
  assert.equal(await Promise.race([got, new Promise((done) => setImmediate(() => done('nothing yet')))]), asked[0]);
});
