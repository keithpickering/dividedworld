/** The claim sent under a session (Claim.tsx): once, by the sign-in that marked it, to one account. */
import { StrictMode } from 'react';
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import type { Fake } from '../../data/fake.ts';
import { LOST_ANSWER } from '../../data/api.ts';
import { useKayfa } from '../../context.tsx';
import { buildWorld, renderIn, testInstance } from '../../test-world.tsx';
import { clearUnchecked, setUnchecked, useSession } from '../session.ts';
import { Claim, useClaimNotices } from './Claim.tsx';
import { markClaim, unmarkClaim, waitingKept, writeWaiting } from './waiting.ts';

const instance = { ...testInstance, providers: ['discord' as const] };
const LOST = { ok: false as const, error: LOST_ANSWER, uncertain: true as const };
const CONNECTED = 'Discord is connected.';

beforeEach(() => { localStorage.clear(); clearUnchecked(); vi.restoreAllMocks(); });

function Said() {
  const { api } = useKayfa();
  const { notices } = useClaimNotices(api, useSession()?.account ?? null);
  return <ul>{notices.map((n) => <li key={n.id} data-outcome={n.outcome}>{n.line}</li>)}</ul>;
}
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 100)); });
const draw = (fake: Fake) => renderIn(fake, <StrictMode><Claim /><Said /></StrictMode>, { instance });

function world() {
  const fake = buildWorld(undefined, instance);
  const me = fake.seed.account('me', { email: 'me@example.test' });
  const other = fake.seed.account('other', { email: 'other@example.test' });
  return { fake, me, other, sent: vi.spyOn(fake, 'claimProvider') };
}
/** A claim as `/connect` writes it: a trip from Sign in by a Discord account nobody holds. */
async function waits(fake: Fake): Promise<void> {
  const begun = await fake.beginProvider('discord', { purpose: 'sign-in' });
  if (!begun.ok) throw new Error(begun.error);
  const done = await fake.finishProvider(begun.value.hold, Object.fromEntries(new URL(begun.value.url, 'http://x').searchParams));
  if (!done.ok || !('unknown' in done.value)) throw new Error('no claim');
  writeWaiting(fake, done.value.unknown.claim, 'discord');
}
/** Waits, signs in and marks, as a code does. */
async function signedIn(fake: Fake, account: string): Promise<void> {
  await waits(fake);
  fake.signInAs(account);
  markClaim(fake, account);
}

test('a claim written under a session that was there before is not sent, nor after a reload', async () => {
  const { fake, me, sent } = world();
  await waits(fake);
  fake.signInAs(me);
  draw(fake);
  await settle();
  cleanup();
  draw(fake);
  await settle();
  expect(sent).not.toHaveBeenCalled();
  expect(fake.connectionsOf(me)).toEqual([]);
});

test('a marked one is sent once, said and forgotten', async () => {
  const { fake, me, sent } = world();
  await waits(fake);
  draw(fake);
  await settle();
  act(() => { fake.signInAs(me); markClaim(fake, me); });
  await screen.findByText(CONNECTED);
  await settle();
  expect(sent).toHaveBeenCalledTimes(1);
  expect(waitingKept(fake)).toBeNull();
  expect(fake.connectionsOf(me)).toHaveLength(1);
});

for (const [how, lose] of [
  ['an uncertain answer', (s: ReturnType<typeof world>['sent']) => s.mockResolvedValueOnce(LOST)],
  ['a throw', (s: ReturnType<typeof world>['sent']) => s.mockRejectedValueOnce(new Error('x'))],
] as const) {
  test(`a marked one with ${how} is sent again on the next load, and once only`, async () => {
    const { fake, me, sent } = world();
    await signedIn(fake, me);
    lose(sent);
    draw(fake);
    await settle();
    expect(sent).toHaveBeenCalledTimes(1);
    expect(waitingKept(fake)).toMatchObject({ marked: true, for: me });
    expect(screen.queryByRole('listitem')).toBeNull();
    cleanup();
    draw(fake);
    await screen.findByText(CONNECTED);
    await settle();
    cleanup();
    draw(fake);
    await settle();
    expect(sent).toHaveBeenCalledTimes(2);
  });
}

test('a resend refused, where the first send connected it, says connected', async () => {
  const { fake, me, sent } = world();
  await signedIn(fake, me);
  const real = fake.claimProvider.bind(fake);
  sent.mockImplementationOnce(async (...a) => { await real(...a); return LOST; });
  draw(fake);
  await settle();
  cleanup();
  draw(fake);
  expect(await screen.findByText(CONNECTED)).toHaveAttribute('data-outcome', 'worked');
  expect(waitingKept(fake)).toBeNull();
});

test('a resend refused with nothing connected says the refusal', async () => {
  const { fake, me, sent } = world();
  await signedIn(fake, me);
  sent.mockResolvedValueOnce(LOST);
  sent.mockResolvedValueOnce({ ok: false, error: 'That did not finish. Connect it from Settings.' });
  draw(fake);
  await settle();
  cleanup();
  draw(fake);
  expect(await screen.findByText('That did not finish. Connect it from Settings.')).toHaveAttribute('data-outcome', 'didNot');
  expect(waitingKept(fake)).toBeNull();
});

test('one bound to an account is never sent for another, and that one is told nothing', async () => {
  const { fake, me, other, sent } = world();
  await signedIn(fake, me);
  sent.mockResolvedValueOnce(LOST);
  draw(fake);
  await settle();
  cleanup();
  fake.signInAs(other);
  markClaim(fake, other);
  draw(fake);
  await settle();
  expect(sent).toHaveBeenCalledTimes(1);
  expect(waitingKept(fake)).toMatchObject({ for: me });
  expect(screen.queryByRole('listitem')).toBeNull();
});

test('a session another tab changed, which this page has not heard of, is not sent the claim; its own account back, it goes', async () => {
  const { fake, me, other, sent } = world();
  await waits(fake);
  fake.signInAs(me);
  draw(fake);
  await settle();
  const real = fake.session.bind(fake);
  const session = vi.spyOn(fake, 'session').mockResolvedValue({ ...(await real()), account: other });
  act(() => { markClaim(fake, me); });
  await settle();
  expect(session).toHaveBeenCalled();
  expect(sent).not.toHaveBeenCalled();
  expect(waitingKept(fake)).toMatchObject({ marked: true, for: me, sent: false });
  session.mockImplementation(real);
  act(() => { fake.signInAs(other); });
  await settle();
  expect(sent).not.toHaveBeenCalled();
  act(() => { fake.signInAs(me); });
  await screen.findByText(CONNECTED);
});

test('one unmarked while the session is asked is not sent', async () => {
  const { fake, me, sent } = world();
  await signedIn(fake, me);
  const real = fake.session.bind(fake);
  let answer: () => void = () => {};
  const held = new Promise<void>((done) => { answer = done; });
  const session = vi.spyOn(fake, 'session').mockImplementation(async () => { await held; return real(); });
  draw(fake);
  await waitFor(() => expect(session).toHaveBeenCalled());
  act(() => { unmarkClaim(fake); });
  answer();
  await settle();
  expect(sent).not.toHaveBeenCalled();
  expect(waitingKept(fake)).toMatchObject({ marked: false });
});

test('an unchecked link holds it back, and Not you? Sign out un-marks it', async () => {
  const { fake, me, sent } = world();
  await waits(fake);
  draw(fake);
  await settle();
  act(() => { setUnchecked('asked@example.test'); fake.signInAs(me); markClaim(fake, me); });
  await settle();
  expect(sent).not.toHaveBeenCalled();
  await act(async () => { await fake.signOut(); });
  await settle();
  expect(waitingKept(fake)).toMatchObject({ marked: false, for: null });
  act(() => { clearUnchecked(); fake.signInAs(me); });
  await settle();
  expect(sent).not.toHaveBeenCalled();
});

test('once the address is checked it is sent', async () => {
  const { fake, me, sent } = world();
  await waits(fake);
  draw(fake);
  await settle();
  act(() => { setUnchecked('asked@example.test'); fake.signInAs(me); markClaim(fake, me); });
  await settle();
  expect(sent).not.toHaveBeenCalled();
  act(() => { clearUnchecked(); });
  await screen.findByText(CONNECTED);
});

test('a barred account sends nothing', async () => {
  const { fake, me, sent } = world();
  fake.seed.bar(me, null);
  await signedIn(fake, me);
  draw(fake);
  await settle();
  expect(sent).not.toHaveBeenCalled();
});

test('a tab that was already open does not send what another marked', async () => {
  const { fake, me, sent } = world();
  fake.signInAs(me);
  draw(fake);
  await settle();
  /* The other tab's write, as this one hears of it. */
  act(() => {
    localStorage.setItem('kb-connect-waiting', JSON.stringify({ claim: 'theirs', provider: 'discord', at: fake.now(), marked: true, for: me, sent: false }));
    window.dispatchEvent(new StorageEvent('storage', { key: 'kb-connect-waiting' }));
  });
  await settle();
  expect(sent).not.toHaveBeenCalled();
});

test('a notice goes when dismissed, and with its account', async () => {
  const { fake, me } = world();
  await signedIn(fake, me);
  draw(fake);
  await screen.findByText(CONNECTED);
  await act(async () => { await fake.signOut(); });
  await settle();
  act(() => { fake.signInAs(me); });
  await waitFor(() => expect(screen.queryByRole('listitem')).toBeNull());
});

const ELSEWHERE = { ok: false as const, field: 'account', error: 'Another account is signed in here now.' };
/** Holds the next session read until released, and answers it as told. */
function holdSession(fake: Fake) {
  const real = fake.session.bind(fake);
  let release: (answer?: Awaited<ReturnType<Fake['session']>>) => void = () => {};
  const held = new Promise<Awaited<ReturnType<Fake['session']>> | undefined>((done) => { release = done; });
  const session = vi.spyOn(fake, 'session').mockImplementationOnce(async () => (await held) ?? real());
  return { real, session, release: (answer?: Awaited<ReturnType<Fake['session']>>) => release(answer) };
}

test('the send carries the account it is for', async () => {
  const { fake, me, sent } = world();
  await signedIn(fake, me);
  draw(fake);
  await screen.findByText(CONNECTED);
  expect(sent).toHaveBeenCalledWith(expect.any(String), me);
});

test('refused as another account\'s, it is told nothing and kept, and goes when its account is back', async () => {
  const { fake, me, other, sent } = world();
  await signedIn(fake, me);
  sent.mockResolvedValueOnce(ELSEWHERE);
  draw(fake);
  await settle();
  expect(sent).toHaveBeenCalledTimes(1);
  expect(screen.queryByRole('listitem')).toBeNull();
  expect(waitingKept(fake)).toMatchObject({ marked: true, for: me, sent: false });
  act(() => { fake.signInAs(other); });
  await settle();
  expect(sent).toHaveBeenCalledTimes(1);
  act(() => { fake.signInAs(me); });
  await screen.findByText(CONNECTED);
});

test('a resend refused as another account\'s stays a resend', async () => {
  const { fake, me, sent } = world();
  await signedIn(fake, me);
  sent.mockResolvedValueOnce(LOST);
  sent.mockResolvedValueOnce(ELSEWHERE);
  draw(fake);
  await settle();
  cleanup();
  draw(fake);
  await settle();
  expect(waitingKept(fake)).toMatchObject({ for: me, sent: true });
  expect(screen.queryByRole('listitem')).toBeNull();
});

test('a claim for another account than the page\'s is not asked about', async () => {
  const { fake, me, other } = world();
  await signedIn(fake, other);
  fake.signInAs(me);
  const session = vi.spyOn(fake, 'session');
  /* The claim alone: no provider reads the session here. */
  draw(fake);
  await settle();
  const reads = session.mock.calls.length;
  act(() => { unmarkClaim(fake); markClaim(fake, other); });
  await settle();
  expect(session.mock.calls.length).toBe(reads);
});

test('marked for another account and heard while the first is still asking, it goes for the second', async () => {
  const { fake, me, other, sent } = world();
  await waits(fake);
  fake.signInAs(me);
  draw(fake);
  await settle();
  /* Held once the page is loaded, so the ask held is the claim's own. */
  const hold = holdSession(fake);
  act(() => { markClaim(fake, me); });
  await waitFor(() => expect(hold.session).toHaveBeenCalled());
  act(() => { fake.signInAs(other); markClaim(fake, other); });
  await settle();
  await act(async () => { hold.release(); });
  await screen.findByText(CONNECTED);
  expect(sent).toHaveBeenCalledTimes(1);
  expect(fake.connectionsOf(other)).toHaveLength(1);
});

test('the page away and back during the ask, which answers for the other: asked again, and sent once', async () => {
  const { fake, me, other, sent } = world();
  await waits(fake);
  fake.signInAs(other);
  draw(fake);
  await settle();
  const hold = holdSession(fake);
  act(() => { markClaim(fake, other); });
  await waitFor(() => expect(hold.session).toHaveBeenCalled());
  const stale = { ...(await hold.real()), account: me };
  act(() => { fake.signInAs(me); });
  await settle();
  act(() => { fake.signInAs(other); });
  await settle();
  await act(async () => { hold.release(stale); });
  await screen.findByText(CONNECTED);
  await settle();
  expect(sent).toHaveBeenCalledTimes(1);
});

for (const [who, disagree] of [
  ['the session read', (f: Fake, account: string) => { const real = f.session.bind(f); return vi.spyOn(f, 'session').mockImplementation(async () => ({ ...(await real()), account })); }],
  ['the server', (f: Fake) => vi.spyOn(f, 'claimProvider').mockResolvedValue(ELSEWHERE)],
] as const) {
  test(`${who} disagreeing with the page for good is asked once for each change the page hears`, async () => {
    const { fake, me, other } = world();
    await signedIn(fake, me);
    const before = fake.connectionsOf(me).length;
    const asked = disagree(fake, other);
    draw(fake);
    await settle();
    const first = asked.mock.calls.length;
    await settle();
    expect(asked.mock.calls.length).toBe(first);
    expect(first).toBeGreaterThanOrEqual(1);
    expect(first).toBeLessThanOrEqual(2);
    expect(fake.connectionsOf(me)).toHaveLength(before);
  });
}

const fast = (fake: Fake) => { const real = fake.now.bind(fake); vi.spyOn(fake, 'now').mockImplementation(() => real() + 10 * 60_000); };
/** Sends once, loses the answer, and loads again. */
async function resent(fake: Fake): Promise<void> {
  draw(fake);
  await settle();
  cleanup();
  draw(fake);
  await settle();
}

test('on a device ten minutes fast, a resend refused where it connected says connected', async () => {
  const { fake, me, sent } = world();
  fast(fake);
  await signedIn(fake, me);
  const real = fake.claimProvider.bind(fake);
  sent.mockImplementationOnce(async (...a) => { await real(...a); return LOST; });
  await resent(fake);
  expect(screen.getByRole('listitem')).toHaveTextContent(CONNECTED);
});

test('a connection that stood before the first send is not taken for its own', async () => {
  const { fake, me, sent } = world();
  await signedIn(fake, me);
  fake.seed.connection(me, 'discord', 'an-older-one');
  sent.mockResolvedValueOnce(LOST);
  await resent(fake);
  expect(screen.getByRole('listitem')).toHaveTextContent('Your account already has a Discord account connected. Disconnect it first.');
});

test('the connections are read before the last session check, and a failed read does not stop the send', async () => {
  const { fake, me, sent } = world();
  await signedIn(fake, me);
  const order: string[] = [];
  const read = vi.spyOn(fake, 'myConnections').mockImplementation(async () => { order.push('connections'); throw new Error('lost'); });
  const real = fake.session.bind(fake);
  vi.spyOn(fake, 'session').mockImplementation(async () => { order.push('session'); return real(); });
  draw(fake);
  await screen.findByText(CONNECTED);
  expect(read).toHaveBeenCalled();
  expect(order.slice(-2)).toEqual(['connections', 'session']);
  expect(sent).toHaveBeenCalledTimes(1);
});

test('two pages loaded with the same unsent claim send it once, and neither says it failed', async () => {
  const { fake, me, sent } = world();
  await signedIn(fake, me);
  let release: () => void = () => {};
  const held = new Promise<void>((done) => { release = done; });
  /* Both have read the claim as unsent before either sends. */
  const read = vi.spyOn(fake, 'myConnections').mockImplementation(async () => { await held; return []; });
  renderIn(fake, <><Claim /><Claim /><Said /></>, { instance });
  await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  await act(async () => { release(); });
  await screen.findByText(CONNECTED);
  await settle();
  expect(sent).toHaveBeenCalledTimes(1);
  expect(screen.getAllByRole('listitem')).toHaveLength(1);
});

test('one failed read of the session as it goes is read again, and it is sent', async () => {
  const { fake, me, sent } = world();
  await waits(fake);
  fake.signInAs(me);
  draw(fake);
  await settle();
  vi.spyOn(fake, 'session').mockRejectedValueOnce(new Error('x'));
  act(() => { markClaim(fake, me); });
  await screen.findByText(CONNECTED, {}, { timeout: 3_000 });
  expect(sent).toHaveBeenCalledTimes(1);
});

test('the session unreadable three times as it goes: nothing is sent, and it says so', async () => {
  const { fake, me, sent } = world();
  await signedIn(fake, me);
  const real = fake.session.bind(fake);
  draw(fake);
  const reads = vi.spyOn(fake, 'session').mockRejectedValue(new Error('x'));
  expect(await screen.findByRole('listitem', {}, { timeout: 4_000 })).toHaveTextContent('That did not finish. Connect it from Settings.');
  expect(reads).toHaveBeenCalledTimes(3);
  expect(waitingKept(fake)).toBeNull();
  expect(sent).not.toHaveBeenCalled();
  reads.mockImplementation(real);
});

test('one sent before, with the session unreadable: nothing is said, since it may have connected, and it goes again after a change', async () => {
  const { fake, me, other, sent } = world();
  await signedIn(fake, me);
  const real = fake.session.bind(fake);
  sent.mockResolvedValueOnce(LOST);
  const first = draw(fake);
  await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
  await settle();
  first.unmount();
  draw(fake);
  const reads = vi.spyOn(fake, 'session').mockRejectedValue(new Error('x'));
  await waitFor(() => expect(reads).toHaveBeenCalledTimes(3), { timeout: 4_000 });
  await settle();
  expect(screen.queryByRole('listitem')).toBeNull();
  expect(waitingKept(fake)).not.toBeNull();
  reads.mockImplementation(real);
  act(() => { fake.signInAs(other); });
  await settle();
  act(() => { fake.signInAs(me); });
  await screen.findByText(CONNECTED);
  expect(sent).toHaveBeenCalledTimes(2);
});

test('a notice does not come back with its account', async () => {
  const { fake, me, other } = world();
  await signedIn(fake, me);
  draw(fake);
  await screen.findByText(CONNECTED);
  act(() => { fake.signInAs(other); });
  await settle();
  expect(screen.queryByRole('listitem')).toBeNull();
  act(() => { fake.signInAs(me); });
  await settle();
  expect(screen.queryByRole('listitem')).toBeNull();
});
