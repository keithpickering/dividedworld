/** The one rule of Continue under a name (said.ts): which claim it lets go, and what it asks where it lets none go. */
import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Fake } from '../data/fake.ts';
import { buildWorld } from '../test-world.tsx';
import { useClaimNotices } from './providers/Claim.tsx';
import { tellClaim } from './providers/notices.ts';
import { waitingKept, writeWaiting } from './providers/waiting.ts';
import { goOnNamed } from './said.ts';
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
  expect(waitingKept(fake)).toMatchObject({ marked: true, for: (await fake.session()).account });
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

test('nobody is signed in: nothing is marked and nothing asked', async () => {
  const out = world(false);
  await goOnNamed(out, undefined);
  expect(marked(out)).toBe(false);
  expect(asks()).toBeNull();
});

const UNDONE = 'That did not finish. Connect it from Settings.';
const notices = (fake: Fake, account: string | null = null) => renderHook((a: string | null) => useClaimNotices(fake, a), { initialProps: account });
const lose = (fake: Fake) => vi.spyOn(fake, 'session').mockRejectedValue(new Error('lost'));

test('a session read that fails is tried again, and the claim is marked', async () => {
  const fake = world();
  const answer = fake.session.bind(fake);
  vi.spyOn(fake, 'session').mockRejectedValueOnce(new Error('lost')).mockImplementation(answer);
  await goOnNamed(fake, ME);
  expect(marked(fake)).toBe(true);
});

test('one that cannot be read at all drops the claim and says so once, to the account first shown and no other', async () => {
  const fake = world();
  const session = lose(fake);
  await Promise.all([goOnNamed(fake, ME), goOnNamed(fake, ME)]);
  expect(session.mock.calls.length).toBeGreaterThanOrEqual(3);
  expect(waitingKept(fake)).toBeNull();
  expect(asks()).toBeNull();
  const shown = notices(fake, 'a');
  expect(shown.result.current.notices).toMatchObject([{ line: UNDONE, outcome: 'didNot' }]);
  shown.rerender('b');
  expect(shown.result.current.notices).toEqual([]);
  shown.rerender('a');
  expect(shown.result.current.notices).toHaveLength(1);
});

test('a sign-out heard during the tries: nothing is told, and the claim waits', async () => {
  const fake = world();
  lose(fake);
  const done = goOnNamed(fake, ME);
  await fake.signOut();
  await done;
  expect(marked(fake)).toBe(false);
  expect(notices(fake).result.current.notices).toEqual([]);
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

test('one notice dismissed leaves the others', () => {
  const fake = world();
  tellClaim(fake, 'a', 'c1', 'The first.', 'worked');
  tellClaim(fake, 'a', 'c2', 'The second.', 'didNot');
  const shown = notices(fake, 'a');
  act(() => { shown.result.current.dismiss(shown.result.current.notices[0]!.id); });
  expect(shown.result.current.notices.map((n) => n.line)).toEqual(['The second.']);
});

test('the session is listened to for no longer than it is being read', async () => {
  const fake = world();
  const real = fake.onSession.bind(fake);
  let open = 0;
  vi.spyOn(fake, 'onSession').mockImplementation((listener) => { const stop = real(listener); open += 1; return () => { open -= 1; stop(); }; });
  await goOnNamed(fake, ME);
  expect(fake.onSession).toHaveBeenCalled();
  expect(open).toBe(0);
});
