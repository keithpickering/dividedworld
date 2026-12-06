import { afterEach, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { cryptoChance, fromAddress, seededChance, seededRng, zeroChance } from './chance.ts';

const take = (c: { random(): number }, n = 8): number[] => Array.from({ length: n }, () => c.random());

describe('cryptoChance', () => {
  const real = globalThis.crypto.getRandomValues.bind(globalThis.crypto);
  afterEach(() => { Object.defineProperty(globalThis.crypto, 'getRandomValues', { value: real, configurable: true, writable: true }); });

  test('seed() returns the value crypto.getRandomValues wrote', () => {
    Object.defineProperty(globalThis.crypto, 'getRandomValues', { value: (a: Uint32Array) => { a[0] = 123456789; return a; }, configurable: true, writable: true });
    assert.equal(cryptoChance().seed(), 123456789);
  });
  test('random() is in [0, 1)', () => {
    const c = cryptoChance();
    for (let i = 0; i < 200; i++) { const n = c.random(); assert.ok(n >= 0 && n < 1); }
  });
  test('random() maps the largest word below 1 and the smallest to 0', () => {
    let word = 0xffffffff;
    Object.defineProperty(globalThis.crypto, 'getRandomValues', { value: (a: Uint32Array) => { a[0] = word; return a; }, configurable: true, writable: true });
    const top = cryptoChance().random();
    assert.ok(top < 1 && top > 0.9999999, `the largest word gives ${top}`);
    word = 0;
    assert.equal(cryptoChance().random(), 0);
  });
  test('where crypto is absent, Math.random stands in, still in [0, 1)', () => {
    Object.defineProperty(globalThis.crypto, 'getRandomValues', { value: undefined, configurable: true, writable: true });
    const c = cryptoChance();
    for (let i = 0; i < 50; i++) { const n = c.random(); assert.ok(n >= 0 && n < 1); }
    assert.ok(Number.isInteger(c.seed()));
  });
});

describe('seededChance', () => {
  test('the same seed gives the same sequence, another seed a different one', () => {
    assert.deepEqual(take(seededChance('x')), take(seededChance('x')));
    assert.notDeepEqual(take(seededChance('x')), take(seededChance('y')));
  });
  test('matches seededRng', () => {
    const r = seededRng('x');
    assert.deepEqual(take(seededChance('x')), Array.from({ length: 8 }, () => r()));
  });
  test('listed seeds come first, then the generator', () => {
    const c = seededChance('x', [7, 9]);
    assert.equal(c.seed(), 7);
    assert.equal(c.seed(), 9);
    const after = c.seed();
    assert.ok(Number.isInteger(after) && after >= 0 && after < 2 ** 32);
    assert.equal(after, Math.floor(seededRng('x')() * 4294967296));
  });
});

describe('fromAddress', () => {
  test('no parameter: the fixed default seed kb-e2e', () => {
    assert.deepEqual(take(fromAddress('')), take(seededChance('kb-e2e')));
    assert.deepEqual(take(fromAddress('?other=1')), take(seededChance('kb-e2e')));
  });
  test('?seed= names another seed', () => {
    assert.deepEqual(take(fromAddress('?seed=abc')), take(seededChance('abc')));
  });
  test('?seeds= lists the seed() values', () => {
    const c = fromAddress('?seeds=1,2');
    assert.equal(c.seed(), 1);
    assert.equal(c.seed(), 2);
  });
  test('a malformed ?seeds= throws, naming the parameter', () => {
    assert.throws(() => fromAddress('?seeds=1,x'), /seeds/);
    assert.throws(() => fromAddress('?seeds=-1'), /seeds/);
    assert.throws(() => fromAddress('?seeds=4294967296'), /seeds/);
    assert.throws(() => fromAddress('?seeds='), /seeds/);
    assert.throws(() => fromAddress('?seeds=1,%202'), /seeds/);
  });
  test('the board fixture gives random() 0', () => {
    const c = fromAddress('?fixture=boards');
    assert.equal(c.random(), 0);
    assert.equal(c.random(), 0);
    assert.equal(zeroChance.random(), 0);
    assert.equal(fromAddress('?fixture=boards&seed=abc&seeds=1').random(), 0);
  });
});
