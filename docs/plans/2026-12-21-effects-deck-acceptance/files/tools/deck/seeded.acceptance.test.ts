/**
 * Acceptance, Task 1: seeded takes (docs/plans/2026-12-21-effects-deck-plan.md).
 * seededScript(seed) is a script's source; it is run here in a fresh global scope that has Math and a crypto object,
 * and the draws come from that scope's own objects.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import vm from 'node:vm';
import { seededScript } from './seeded.mjs';

/** A scope with its own Math and a crypto the script is to replace the three functions of. */
function scope(script: string): vm.Context {
  const ctx = vm.createContext({
    crypto: {
      getRandomValues: (a: unknown) => a,
      randomUUID: () => '00000000-0000-4000-8000-000000000000',
    },
  });
  vm.runInContext(script, ctx);
  return ctx;
}
const inScope = <T>(ctx: vm.Context, code: string): T => vm.runInContext(code, ctx) as T;

const DRAWS = `(() => {
  const out = [];
  for (let i = 0; i < 1000; i++) {
    out.push(Math.random());
    const a = new Uint32Array(2); crypto.getRandomValues(a); out.push(a[0], a[1]);
    out.push(crypto.randomUUID());
  }
  return JSON.stringify(out);
})()`;
const firstDraw = (seed: string): number => inScope<number>(scope(seededScript(seed)), 'Math.random()');

test('one seed gives one stream: two scopes with the same seed give the same 1,000 draws from each of the three', () => {
  const a = inScope<string>(scope(seededScript('take-7')), DRAWS);
  const b = inScope<string>(scope(seededScript('take-7')), DRAWS);
  assert.equal(a, b);
  assert.equal(JSON.parse(a).length, 4000);
});

test('two different seeds give different first draws of Math.random (and one seed gives its own again)', () => {
  assert.equal(firstDraw('alpha'), firstDraw('alpha'), 'the same seed repeats its first draw');
  assert.notEqual(firstDraw('alpha'), firstDraw('beta'));
});

test('Math.random() is in [0, 1)', () => {
  const ctx = scope(seededScript('range'));
  const all = inScope<number[]>(ctx, 'Array.from({ length: 1000 }, () => Math.random())');
  for (const x of all) assert.ok(x >= 0 && x < 1, `a draw of ${x} is outside [0, 1)`);
});

test('getRandomValues fills every element of any integer typed array and returns that same array', () => {
  const ctx = scope(seededScript('fill'));
  for (const kind of ['Uint8Array', 'Uint16Array', 'Uint32Array', 'Int32Array']) {
    const ok = inScope<boolean>(ctx, `(() => {
      const a = new ${kind}(64); const r = crypto.getRandomValues(a);
      return r === a && a.every((x) => x !== 0);
    })()`);
    // 64 elements, each zero with chance 2^-8 at the narrowest: a wholly-zero element is allowed to be rare, an unfilled array is not.
    if (!ok) {
      const nonzero = inScope<number>(ctx, `(() => { const a = new ${kind}(64); crypto.getRandomValues(a); return a.filter((x) => x !== 0).length; })()`);
      assert.ok(nonzero >= 60, `${kind}: only ${nonzero} of 64 elements were filled`);
    }
    assert.equal(inScope<boolean>(ctx, `(() => { const a = new ${kind}(8); return crypto.getRandomValues(a) === a; })()`), true, `${kind}: the same array comes back`);
  }
  const bytes = inScope<number[]>(ctx, '(() => { const a = new Uint8Array(37); crypto.getRandomValues(a); return Array.from(a); })()');
  assert.equal(bytes.length, 37);
  assert.ok(bytes.some((b) => b !== 0), 'a 37-byte array comes back not all zero');
});

test('randomUUID() matches the version-4 shape', () => {
  const ctx = scope(seededScript('uuid'));
  for (let i = 0; i < 50; i++) {
    const id = inScope<string>(ctx, 'crypto.randomUUID()');
    assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  }
});
