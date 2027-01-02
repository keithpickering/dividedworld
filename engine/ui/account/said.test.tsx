/** The one rule of Continue under a name (said.ts): which claim it lets go, and what it asks where it lets none go. */
import { renderHook } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Fake } from '../data/fake.ts';
import { buildWorld } from '../test-world.tsx';
import { waitingKept, writeWaiting } from './providers/waiting.ts';
import { goOnNamed, linkOut } from './said.ts';
import { clearUnchecked, NOT_ASKED, useUnchecked } from './session.ts';

const ME = 'me@example.test';
function world(signedIn = true): Fake {
  const fake = buildWorld();
  const me = fake.seed.account('me', { email: ME });
  if (signedIn) fake.signInAs(me); else fake.signOut();
  writeWaiting(fake, 'c1', 'discord');
  return fake;
}
const marked = (fake: Fake) => waitingKept(fake)?.marked;
const asks = () => renderHook(() => useUnchecked()).result.current;

beforeEach(() => { localStorage.clear(); clearUnchecked(); vi.restoreAllMocks(); });

test('the one named is the one signed in, however the address is written: the claim is marked', async () => {
  const fake = world();
  await goOnNamed(fake, ' ME@example.test');
  expect(marked(fake)).toBe(true);
  expect(asks()).toBeNull();
});

test('another was named, or nobody yet: nothing is marked, and the gate is asked to say who it is', async () => {
  for (const named of ['other@example.test', undefined, null]) {
    clearUnchecked();
    const fake = world();
    await goOnNamed(fake, named);
    expect(marked(fake), String(named)).toBe(false);
    expect(asks(), String(named)).toBe(NOT_ASKED);
  }
});

test('an address that could not be read, said so, and still cannot be: the claim is marked', async () => {
  const fake = world();
  vi.spyOn(fake, 'signInAddress').mockRejectedValue(new Error('lost'));
  await goOnNamed(fake, null);
  expect(marked(fake)).toBe(true);
});

test('nobody is signed in, or it cannot be told: nothing is marked and nothing asked', async () => {
  const out = world(false);
  await goOnNamed(out, undefined);
  expect(marked(out)).toBe(false);
  expect(asks()).toBeNull();
  const lost = world();
  vi.spyOn(lost, 'session').mockRejectedValue(new Error('lost'));
  await goOnNamed(lost, ME);
  expect(marked(lost)).toBe(false);
  expect(asks()).toBeNull();
});

test('a link still out is waited for, answered or lost', async () => {
  for (const end of ['answered', 'lost'] as const) {
    const fake = world();
    let done: () => void = () => {};
    const answer = linkOut(new Promise<void>((yes, no) => { done = end === 'lost' ? () => no(new Error('lost')) : yes; }));
    answer.catch(() => undefined);
    const going = goOnNamed(fake, ME);
    await new Promise((r) => setTimeout(r, 30));
    expect(marked(fake), end).toBe(false);
    done();
    await going;
    expect(marked(fake), end).toBe(true);
  }
});

test('with nothing waiting nothing is read', async () => {
  const fake = world();
  localStorage.clear();
  const session = vi.spyOn(fake, 'session');
  const address = vi.spyOn(fake, 'signInAddress');
  await goOnNamed(fake, ME);
  expect(session).not.toHaveBeenCalled();
  expect(address).not.toHaveBeenCalled();
});
