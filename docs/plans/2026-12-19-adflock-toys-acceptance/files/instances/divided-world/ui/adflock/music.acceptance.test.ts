/**
 * Acceptance tests for the music (Task 6): `MUSIC_FADE_MS`, the board that says which open, on-screen ad's music plays, and the
 * two music slots of Divided World's `sounds`.
 * Boundary: instances/divided-world/ui/adflock/music.ts, instances/divided-world/ui/sounds.ts.
 */
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';

/* `sounds.ts` imports files Vite resolves and node does not: a loader hook answers each with a stand-in, as the repository's other sounds tests do. */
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
const { MUSIC_FADE_MS, createMusicBoard } = await import('./music.ts');

const on = { open: true, inView: true };

test('MUSIC_FADE_MS is 500', () => {
  assert.equal(MUSIC_FADE_MS, 500);
});

test('a new board is empty: playing() is null', () => {
  assert.equal(createMusicBoard().playing(), null);
});

test('the newest arrival that is open and on screen plays, as ads come, leave the screen, return, go and close', () => {
  const b = createMusicBoard();
  const at = (): number | null => b.playing();
  assert.equal(b.set(1, { arrived: 10, ...on }), undefined);
  assert.equal(at(), 1);
  b.set(2, { arrived: 20, ...on });
  assert.equal(at(), 2);
  b.set(2, { arrived: 20, open: true, inView: false });
  assert.equal(at(), 1);
  b.set(2, { arrived: 20, ...on });
  assert.equal(at(), 2);
  assert.equal(b.remove(2), undefined);
  assert.equal(at(), 1);
  b.set(1, { arrived: 10, open: false, inView: true });
  assert.equal(at(), null);
});

test('two entries that arrived together: the greater id plays, whichever was set first', () => {
  const a = createMusicBoard();
  a.set(3, { arrived: 10, ...on });
  a.set(5, { arrived: 10, ...on });
  assert.equal(a.playing(), 5);
  const b = createMusicBoard();
  b.set(5, { arrived: 10, ...on });
  b.set(3, { arrived: 10, ...on });
  assert.equal(b.playing(), 5);
});

test('a subscriber is called once for each change of playing(), with no arguments, not for a set that leaves it the same, and stops when unsubscribed', () => {
  const b = createMusicBoard();
  const calls: unknown[][] = [];
  const stop = b.subscribe((...args: unknown[]) => { calls.push(args); });
  b.set(1, { arrived: 10, ...on });
  assert.equal(calls.length, 1);
  b.set(1, { arrived: 10, ...on });
  assert.equal(calls.length, 1);
  b.set(2, { arrived: 20, ...on });
  assert.equal(calls.length, 2);
  b.set(2, { arrived: 20, open: true, inView: false });
  assert.equal(calls.length, 3);
  b.set(2, { arrived: 20, open: false, inView: false });
  assert.equal(calls.length, 3);
  assert.deepEqual(calls, [[], [], []]);
  stop();
  b.set(2, { arrived: 20, ...on });
  b.remove(2);
  assert.equal(calls.length, 3);
});

test('two boards are independent', () => {
  const a = createMusicBoard();
  const b = createMusicBoard();
  a.set(1, { arrived: 10, ...on });
  assert.equal(a.playing(), 1);
  assert.equal(b.playing(), null);
});

for (const [key, from] of [['adflock.mayhem', 13.715692], ['adflock.overdrive', 13.717891]] as const) {
  test(`sounds has the slot ${key}: a loop from ${from}, on the game bus, captioned Cracktro music`, () => {
    const mine = sounds.slots.filter((s) => s.key === key);
    assert.equal(mine.length, 1);
    const s = mine[0]! as typeof mine[0] & { loopFrom?: number };
    assert.equal(s.loopFrom, from);
    assert.equal(s.loop, true);
    assert.equal(s.bus, 'game');
    assert.equal(s.caption, 'Cracktro music');
    assert.equal(s.captionKind, 'incidental');
  });
}
