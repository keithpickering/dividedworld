/**
 * The emailed link used with nothing pressed (docs/plans/2026-12-29-one-move-in-design.md, section 4), through the whole app: whichever
 * session it brings, another address than the one asked for is named before any page past the sign-in, and the player's own goes on.
 */
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { noteAsked } from '../../engine/ui/account/asked.ts';
import { clearUnchecked } from '../../engine/ui/account/session.ts';
import { LOAD_LIMIT_MS } from '../../engine/ui/router.tsx';
import { createFake, TEST_CODE, TEST_LINK, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo } from './demo.ts';

const LINKED = 'linked@example.test';
const WAIT = { timeout: 3_000 };
const NOTICE = `You are signed in as ${LINKED}.`;
const settle = (ms = 300) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
type Kind = 'plays' | 'not agreed' | 'no account';
/* What stands past the notice for each kind of session. */
const PAST: Readonly<Record<Kind, string>> = { plays: 'Index', 'not agreed': 'Code of conduct', 'no account': 'You are signed in, with no account yet' };
const past = (kind: Kind) => screen.queryByRole('heading', { name: PAST[kind] });

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); clearUnchecked(); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); });

/** A link for LINKED, whose session is of `kind`, in the browser that asked for `asked`. */
async function world(kind: Kind, asked: string): Promise<Fake> {
  const fake = createFake({ instance, settings: { ...fallbackSettings, registrationMode: 'closed' } });
  seedDemo(fake);
  await fake.signOut();
  if (kind !== 'no account') {
    const id = fake.seed.account('linked', { email: LINKED, seasoned: true });
    if (kind === 'not agreed') fake.seed.unaccepted(id);
  }
  await fake.requestCode(LINKED, null, null);
  noteAsked(localStorage, asked, fake.now());
  window.history.pushState(null, '', `/sign-in#token_hash=${TEST_LINK}`);
  return fake;
}
/** Whether any of `words` was ever on the page from now. */
function watch(...words: string[]) {
  const seen = new Set<string>();
  const read = () => { for (const w of words) if (document.body.textContent?.includes(w)) seen.add(w); };
  const o = new MutationObserver(read);
  o.observe(document.body, { subtree: true, childList: true, characterData: true });
  return () => { read(); o.disconnect(); return [...seen]; };
}

describe.each<Kind>(['plays', 'not agreed', 'no account'])('a link whose session is one that is: %s', (kind) => {
  test('for another address: named before anything past the sign-in, and Continue goes on', async () => {
    const fake = await world(kind, 'asked@example.test');
    const before = watch(PAST[kind]);
    render(<App api={fake} />);
    await screen.findByText(NOTICE, {}, WAIT);
    await settle();
    expect(before()).toEqual([]);
    expect(screen.getAllByText(NOTICE)).toHaveLength(1);
    expect(screen.getByText(NOTICE)).toHaveFocus();
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(past(kind)).not.toBeNull(), WAIT);
    /* The page that leaves is held for its exit. */
    await waitFor(() => expect(screen.queryByText(NOTICE)).toBeNull(), { timeout: 5_000 });
  });

  test('for another address: "Not you? Sign out" is the form, signed out', async () => {
    const fake = await world(kind, 'asked@example.test');
    render(<App api={fake} />);
    await screen.findByText(NOTICE, {}, WAIT);
    await userEvent.click(screen.getByRole('button', { name: 'Not you? Sign out' }));
    expect(await screen.findByLabelText('Email address', {}, WAIT)).toBeInTheDocument();
    expect((await fake.session()).signedIn).toBe(false);
  });

  test('for the address asked for: straight on, with no notice', async () => {
    const fake = await world(kind, LINKED);
    const notice = watch('You are signed in as', 'Not you?');
    render(<App api={fake} />);
    await waitFor(() => expect(past(kind)).not.toBeNull(), WAIT);
    await settle();
    expect(notice()).toEqual([]);
    expect(past(kind)).not.toBeNull();
  });
});

test('with no account of its own yet, the address asked for still hears why', async () => {
  const fake = await world('no account', LINKED);
  /* The session is told before the call that brought it answers, and takes the panel away. */
  const real = fake.verifyLink.bind(fake);
  vi.spyOn(fake, 'verifyLink').mockImplementation(async (hash) => { const r = await real(hash); await new Promise((go) => setTimeout(go, 200)); return r.ok ? { ok: true, value: { ...r.value, why: 'the reason given' } } : r; });
  render(<App api={fake} />);
  expect(await screen.findByText('the reason given', {}, WAIT)).toBeInTheDocument();
});

test('an address that cannot be read is said without it, before the code of conduct', async () => {
  const fake = await world('not agreed', LINKED);
  vi.spyOn(fake, 'signInAddress').mockRejectedValue(new Error('no'));
  render(<App api={fake} />);
  expect(await screen.findByText('You are signed in.', {}, WAIT)).toBeInTheDocument();
  expect(past('not agreed')).toBeNull();
});

test('a sign-out that fails says so, keeps the notice, and can be pressed again', async () => {
  const fake = await world('not agreed', 'asked@example.test');
  const real = fake.signOut.bind(fake);
  let go = () => {};
  vi.spyOn(fake, 'signOut').mockRejectedValueOnce(new Error('no')).mockImplementation(async () => { await new Promise<void>((r) => { go = r; }); await real(); });
  render(<App api={fake} />);
  await screen.findByText(NOTICE, {}, WAIT);
  await userEvent.click(screen.getByRole('button', { name: 'Not you? Sign out' }));
  expect(await screen.findByRole('alert', {}, WAIT)).toHaveTextContent('Signing out could not be done right now; try again.');
  expect(screen.getByText(NOTICE)).toBeInTheDocument();
  const out = screen.getByRole('button', { name: 'Not you? Sign out' });
  expect(out).not.toHaveAttribute('aria-busy');
  await userEvent.click(out);
  /* While the second is out: busy, and the first one's words gone. */
  expect(out).toHaveAttribute('aria-busy', 'true');
  expect(screen.queryByRole('alert')).toBeNull();
  await act(async () => { go(); });
  expect(await screen.findByLabelText('Email address', {}, WAIT)).toBeInTheDocument();
});

test('a code typed after the link had no answer is the player\'s own sign-in, whatever the address: no notice', async () => {
  const fake = await world('plays', 'asked@example.test');
  vi.spyOn(fake, 'verifyLink').mockRejectedValue(new Error('lost'));
  const notice = watch('You are signed in as', 'Not you?');
  render(<App api={fake} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Use a code instead' }, WAIT));
  await userEvent.type(await screen.findByLabelText('Email address', {}, WAIT), LINKED);
  await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
  await userEvent.type(await screen.findByLabelText('Code from the email', {}, WAIT), TEST_CODE);
  await userEvent.click(screen.getByRole('button', { name: /^Sign in$/u }));
  await waitFor(() => expect(past('plays')).not.toBeNull(), WAIT);
  expect(notice()).toEqual([]);
});

test('an answer that comes after the player took a code instead still names another address', async () => {
  const fake = await world('plays', 'asked@example.test');
  const real = fake.verifyLink.bind(fake);
  let answer = () => {};
  vi.spyOn(fake, 'verifyLink').mockImplementation(async (hash) => { await new Promise<void>((r) => { answer = r; }); return real(hash); });
  vi.useFakeTimers({ shouldAdvanceTime: true });
  render(<App api={fake} />);
  await waitFor(() => expect(fake.verifyLink).toHaveBeenCalled(), WAIT);
  await act(async () => { await vi.advanceTimersByTimeAsync(LOAD_LIMIT_MS + 100); });
  act(() => { screen.getByRole('button', { name: 'Use a code instead' }).click(); });
  expect(await screen.findByLabelText('Email address', {}, WAIT)).toBeInTheDocument();
  await act(async () => { answer(); await vi.advanceTimersByTimeAsync(2_000); });
  expect(await screen.findByText(NOTICE, {}, WAIT)).toBeInTheDocument();
  expect(past('plays')).toBeNull();
});
