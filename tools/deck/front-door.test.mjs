/** The Front Door's thread, as a take reads it (front-door.mjs): its title, its cast's names and its posts, from front-door.ts itself. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { frontDoorThread } from './front-door.mjs';

test('frontDoorThread reads the title, the cast and the posts from front-door.ts, from any working directory', () => {
  const was = process.cwd();
  process.chdir('/');
  let read;
  try { read = frontDoorThread(); } finally { process.chdir(was); }
  assert.equal(read.title, 'Look At My Wiggler Sprites');
  assert.equal(read.cast.snuckles, 'Snuckles');
  assert.equal(read.cast.hotelmario, 'Hotel Mario');
  assert.equal(read.cast.replyguy, 'Reply Guy');
  const fifth = read.posts[4];
  assert.equal(fifth.by, 'hotelmario');
  assert.equal(fifth.body, "Who was that react from?! Come fight me like a man and I'll show ya where to put that thumbs up.");
  assert.deepEqual(fifth.plays.map((p) => [p.card, p.by, p.config.phrase, p.config.replacement]), [
    ['autocorrect', 'replyguy', 'a man', 'a Goomba'],
    ['autocorrect', 'chadluminum', 'where', 'how'],
    ['autocorrect', 'chadluminum', 'put that thumbs up', 'do the Mario'],
  ]);
  /* A picture's `?url` address is read as empty: the take names the address the camera answers. */
  assert.match(read.posts[0].body, /\[img\]\[\/img\]/);
});
