/** Builder tests for seededScript beyond the acceptance spec: the stream's known values, typed-array fills, and a hostile seed. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { fnv1a32, seededScript } from './seeded.mjs';

const scope = (seed) => {
  const ctx = vm.createContext({ crypto: { getRandomValues: (a) => a, randomUUID: () => '' } });
  vm.runInContext(seededScript(seed), ctx);
  return ctx;
};
const run = (ctx, code) => vm.runInContext(code, ctx);

/** The reference mulberry32, written out here on its own. */
function mulberry32(a) {
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0);
  };
}

test('fnv1a32 gives the published 32-bit FNV-1a values, over UTF-8', () => {
  assert.equal(fnv1a32(''), 0x811c9dc5);
  assert.equal(fnv1a32('a'), 0xe40c292c);
  assert.equal(fnv1a32('foobar'), 0xbf9cf968);
  let h = 0x811c9dc5;
  for (const b of [0xc3, 0xa9]) h = Math.imul(h ^ b, 0x01000193) >>> 0;
  assert.equal(fnv1a32('é'), h, 'é is its two UTF-8 bytes C3 A9');
});

test('Math.random is mulberry32 / 2^32, seeded by the FNV-1a hash of the seed', () => {
  const ref = mulberry32(fnv1a32('known'));
  const ctx = scope('known');
  for (let i = 0; i < 20; i++) assert.equal(run(ctx, 'Math.random()'), ref() / 4294967296);
});

test('the three functions share ONE stream: a getRandomValues word is the next word after a Math.random', () => {
  const ref = mulberry32(fnv1a32('shared'));
  const ctx = scope('shared');
  run(ctx, 'Math.random()'); ref();
  assert.equal(run(ctx, '(() => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0]; })()'), ref());
});

test('Int32Array is filled across its whole range, negatives included', () => {
  const ctx = scope('neg');
  const a = run(ctx, '(() => { const a = new Int32Array(200); crypto.getRandomValues(a); return Array.from(a); })()');
  assert.ok(a.some((x) => x < 0) && a.some((x) => x > 0));
});

test('a view into a larger buffer is filled only in its own bytes', () => {
  const ctx = scope('view');
  const r = run(ctx, '(() => { const b = new Uint8Array(16); const v = new Uint8Array(b.buffer, 4, 5); crypto.getRandomValues(v); return Array.from(b).join(); })()').split(',').map(Number);
  assert.deepEqual(r.slice(0, 4), [0, 0, 0, 0]);
  assert.deepEqual(r.slice(9), [0, 0, 0, 0, 0, 0, 0]);
  assert.ok(r.slice(4, 9).some((x) => x !== 0));
});

test('a seed with quotes, newlines and a script close is data, never code', () => {
  const seed = `"; globalThis.pwned = 1; //\n</script>`;
  const ctx = scope(seed);
  assert.equal(run(ctx, 'typeof pwned'), 'undefined');
  assert.equal(run(ctx, 'Math.random()'), mulberry32(fnv1a32(seed))() / 4294967296);
});
