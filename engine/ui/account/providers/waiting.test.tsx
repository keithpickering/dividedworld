/** The waiting claim as the browser keeps it (waiting.ts): an hour, by the backend's clock; marked only by a sign-in; bound to one account. */
import { beforeEach, expect, test, vi } from 'vitest';
import { buildWorld } from '../../test-world.tsx';
import { forgetWaiting, markClaim, sendingClaim, unmarkClaim, waitingKept, WAITING_MS, writeWaiting } from './waiting.ts';

const KEY = 'kb-connect-waiting';
beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); });

test('it is written unmarked and for nobody, and lapses after an hour', () => {
  const fake = buildWorld();
  writeWaiting(fake, 'c1', 'discord');
  expect(waitingKept(fake)).toEqual({ claim: 'c1', provider: 'discord', at: fake.now(), marked: false, for: null, sent: false });
  fake.clock.advance(WAITING_MS);
  expect(waitingKept(fake)).not.toBeNull();
  fake.clock.advance(1);
  expect(waitingKept(fake)).toBeNull();
  expect(localStorage.getItem(KEY)).toBeNull();
});

test('one dated ahead, or not of the shape, is removed', () => {
  const fake = buildWorld();
  const good = { claim: 'c1', provider: 'discord', at: fake.now(), marked: false, for: null, sent: false };
  for (const bad of ['{', 'null', JSON.stringify({ ...good, at: fake.now() + 1 }), JSON.stringify({ ...good, claim: '' }), JSON.stringify({ ...good, sent: undefined }), JSON.stringify({ ...good, provider: 'github' }), JSON.stringify({ ...good, marked: 'yes' }), JSON.stringify({ ...good, for: 7 })]) {
    localStorage.setItem(KEY, bad);
    expect(waitingKept(fake), bad).toBeNull();
    expect(localStorage.getItem(KEY), bad).toBeNull();
  }
});

test('a sign-in marks it, a sign-out unmarks it until it is sent', () => {
  const fake = buildWorld();
  writeWaiting(fake, 'c1', 'discord');
  markClaim(fake, 'a');
  expect(waitingKept(fake)?.marked).toBe(true);
  unmarkClaim(fake);
  expect(waitingKept(fake)).toMatchObject({ marked: false, for: null });
  markClaim(fake, 'a');
  markClaim(fake, 'b');
  expect(sendingClaim(fake, 'c1', 'a', false)).toBe(false);
  expect(sendingClaim(fake, 'c2', 'b', false)).toBe(false);
  expect(waitingKept(fake)).toMatchObject({ marked: true, for: 'b', sent: false });
  expect(sendingClaim(fake, 'c1', 'b', false)).toBe(true);
  expect(sendingClaim(fake, 'c1', 'b', false)).toBe(false);
  expect(sendingClaim(fake, 'c1', 'b', true)).toBe(true);
  markClaim(fake, 'a');
  unmarkClaim(fake);
  expect(waitingKept(fake)).toMatchObject({ marked: true, for: 'b', sent: true });
});

test('only the claim named is forgotten', () => {
  const fake = buildWorld();
  writeWaiting(fake, 'c2', 'discord');
  forgetWaiting(fake, 'c1');
  expect(waitingKept(fake)?.claim).toBe('c2');
  forgetWaiting(fake, 'c2');
  expect(waitingKept(fake)).toBeNull();
});

test('a lapsed one is not marked back to life', () => {
  const fake = buildWorld();
  writeWaiting(fake, 'c1', 'discord');
  fake.clock.advance(WAITING_MS + 1);
  markClaim(fake, 'a');
  expect(localStorage.getItem(KEY)).toBeNull();
});

test('storage that throws is no note', () => {
  const fake = buildWorld();
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('no'); });
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('no'); });
  expect(() => { writeWaiting(fake, 'c1', 'discord'); markClaim(fake, 'a'); forgetWaiting(fake); }).not.toThrow();
  expect(waitingKept(fake)).toBeNull();
});

test('what the provider\'s connection was before the send is kept, and a note without it still parses', () => {
  const fake = buildWorld();
  const old = { claim: 'c1', provider: 'discord', at: fake.now(), marked: true, for: 'a', sent: false };
  localStorage.setItem(KEY, JSON.stringify(old));
  expect(waitingKept(fake)).toEqual(old);
  expect(sendingClaim(fake, 'c1', 'a', false, null)).toBe(true);
  expect(waitingKept(fake)).toEqual({ ...old, sent: true, before: null });
  localStorage.setItem(KEY, JSON.stringify({ ...old, before: 7 }));
  expect(waitingKept(fake)).toBeNull();
});
