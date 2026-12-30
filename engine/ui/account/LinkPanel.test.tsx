/**
 * The emailed link's panel where this browser asked for the code (docs/plans/2026-12-29-one-move-in-design.md, section 4): it uses the
 * link by itself, once, on a page on show. Against a player that only counts the arrival's holds.
 */
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LOAD_LIMIT_MS } from '../ahead.ts';
import { TEST_CODE, TEST_LINK, type Fake } from '../data/fake.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { askedFor, noteAsked } from './asked.ts';
import { SignInScreen } from './SignIn.tsx';

const player = vi.hoisted(() => ({ value: null as null | Record<string, unknown> }));
vi.mock('../player.tsx', async (original) => ({ ...(await original<object>()), usePlayerIfAny: () => player.value }));

const ME = 'me@example.test';
const OTHER = 'other@example.test';
let holds = 0;
const settle = (ms = 10) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const button = (name: string | RegExp) => screen.queryByRole('button', { name });
const press = async (name: string | RegExp) => { fireEvent.click(screen.getByRole('button', { name })); await settle(); };
const says = (words: string) => screen.queryByText(words) !== null;
const PANEL = 'This link signs you in. It works once.';
let state: DocumentVisibilityState = 'visible';
const show = async (next: DocumentVisibilityState) => { state = next; act(() => { document.dispatchEvent(new Event('visibilitychange')); }); await settle(); };

beforeEach(() => {
  holds = 0;
  state = 'visible';
  localStorage.clear();
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  player.value = {
    arriving: false, heard: null, dropArrival: vi.fn(),
    holdArrival: () => { holds += 1; let done = false; return () => { if (!done) { done = true; holds -= 1; } }; },
  };
  vi.useFakeTimers();
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); Reflect.deleteProperty(document, 'visibilityState'); });

/* Signed out, a link for `linked` in hand and, unless null, a note that this browser asked for `noted`. */
async function world(noted: string | null = ME, linked = ME) {
  const fake = buildWorld();
  fake.seed.account('me', { email: ME });
  fake.seed.account('other', { email: OTHER });
  await fake.signOut();
  await fake.requestCode(linked, null, null);
  if (noted !== null) noteAsked(localStorage, noted, fake.now());
  return fake;
}
async function open(fake: Fake, { strict = false, hash = TEST_LINK } = {}) {
  const screenEl = <SignInScreen mode="sign-in" />;
  const r = renderIn(fake, strict ? <StrictMode>{screenEl}</StrictMode> : screenEl, { path: `/sign-in#token_hash=${hash}` });
  await settle();
  await settle();
  return r;
}
const hanging = (fake: Fake, method: 'verifyLink' | 'signInAddress') => vi.spyOn(fake, method).mockImplementation(() => new Promise<never>(() => {}));
interface Settle { readonly resolve: (answer: unknown) => void; readonly reject: (error: Error) => void }

describe('the press the panel makes itself', () => {
  test('is made once under StrictMode, and its hold stands while the answer is out', async () => {
    const fake = await world();
    const verify = hanging(fake, 'verifyLink');
    await open(fake, { strict: true });
    expect(verify).toHaveBeenCalledTimes(1);
    expect(holds).toBe(1);
    expect(screen.getByRole('status')).toHaveTextContent('Signing you in…');
    expect(screen.getByRole('status')).toHaveFocus();
    expect(screen.getByRole('status').closest('[aria-busy="true"]'), 'a busy region is not read out').toBeNull();
    expect(button(/Sign in|Use a code instead/u)).toBeNull();
  });

  test('offers a code instead once no answer has come for LOAD_LIMIT_MS, and lets the hold go when it is taken', async () => {
    const fake = await world();
    hanging(fake, 'verifyLink');
    await open(fake);
    await settle(LOAD_LIMIT_MS - 100);
    expect(button('Use a code instead')).toBeNull();
    await settle(200);
    expect(says('Signing you in…')).toBe(true);
    await press('Use a code instead');
    expect(screen.getByLabelText('Email address')).toBeInTheDocument();
    expect(holds).toBe(0);
  });

  test.each([
    ['refused', (settleIt: Settle) => settleIt.resolve({ ok: false, error: 'late words' })],
    ['barred', (settleIt: Settle) => settleIt.resolve({ ok: true, value: { account: false, barred: { until: null } } })],
    ['lost', (settleIt: Settle) => settleIt.reject(new Error('lost'))],
  ])('an answer that is %s after a code was taken instead changes nothing on the form', async (_, answer) => {
    const fake = await world();
    let held!: Settle;
    vi.spyOn(fake, 'verifyLink').mockImplementation(() => new Promise<never>((resolve, reject) => { held = { resolve: resolve as Settle['resolve'], reject }; }));
    await open(fake);
    await settle(LOAD_LIMIT_MS + 100);
    await press('Use a code instead');
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: OTHER } });
    answer(held);
    await settle();
    expect(screen.getByLabelText('Email address')).toHaveValue(OTHER);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(askedFor(localStorage, fake.now())).toBe(ME);
  });

  test('waits for a page on show, then is made once', async () => {
    const fake = await world();
    const verify = hanging(fake, 'verifyLink');
    state = 'hidden';
    await open(fake);
    expect(verify).not.toHaveBeenCalled();
    await show('visible');
    await show('hidden');
    await show('visible');
    expect(verify).toHaveBeenCalledTimes(1);
    /* Looked at again with the note gone, the press that is out still stands. */
    localStorage.clear();
    await show('visible');
    expect(says('Signing you in…')).toBe(true);
  });

  test('is not made, and listens no more, once the panel has gone', async () => {
    const fake = await world();
    const verify = hanging(fake, 'verifyLink');
    state = 'hidden';
    const removed = vi.spyOn(document, 'removeEventListener');
    (await open(fake)).unmount();
    expect(removed.mock.calls.map((c) => c[0])).toContain('visibilitychange');
    await show('visible');
    expect(verify).not.toHaveBeenCalled();
  });

  test('asks for a press where the note went while the page was hidden', async () => {
    const fake = await world();
    const verify = vi.spyOn(fake, 'verifyLink');
    state = 'hidden';
    await open(fake);
    localStorage.clear();
    await show('visible');
    expect(says(PANEL)).toBe(true);
    expect(button('Sign in')).not.toBeNull();
    expect(verify).not.toHaveBeenCalled();
  });

  /* The other tab's sign-in, with its note gone and with its note still there; told to this one, and still on its way as an arrival. */
  test.each([[true, false], [false, false], [false, true]])('spends nothing, and says who is signed in, where another tab signed in meanwhile (note gone: %s, still arriving: %s)', async (gone, arriving) => {
    const fake = await world();
    const verify = vi.spyOn(fake, 'verifyLink');
    state = 'hidden';
    await open(fake);
    if (gone) localStorage.clear();
    if (arriving) {
      vi.spyOn(fake, 'signInAddress').mockResolvedValue(OTHER);
      Object.assign(player.value!, { arriving: true, heard: { signedIn: true, account: 'other', bar: null, conductAccepted: true } });
    } else await act(async () => { fake.signInAs(fake.seed.account('third', { email: 'third@example.test' })); });
    await show('visible');
    expect(verify).not.toHaveBeenCalled();
    expect(says(`This browser is signed in as ${arriving ? OTHER : 'third@example.test'}. Using the link signs that account out.`)).toBe(true);
    expect(button('Stay signed in')).not.toBeNull();
  });

  test('compares with the note as it reads at the press', async () => {
    const fake = await world();
    state = 'hidden';
    await open(fake);
    noteAsked(localStorage, OTHER, fake.now());
    await show('visible');
    expect(says(`You are signed in as ${ME}.`)).toBe(true);
    expect(holds, 'the notice holds the arrival').toBe(1);
  });

  test('the same address goes on with no notice', async () => {
    const fake = await world(' ME@example.test ');
    let noticed = false;
    const watch = new MutationObserver(() => { if (document.body.textContent?.includes('You are signed in')) noticed = true; });
    watch.observe(document.body, { subtree: true, childList: true, characterData: true });
    await open(fake);
    await settle(100);
    watch.disconnect();
    expect(noticed).toBe(false);
    expect((await fake.session()).signedIn).toBe(true);
    expect(holds).toBe(0);
    expect(askedFor(localStorage, fake.now()), 'the note goes with the sign-in').toBeNull();
  });

  test.each([
    ['null', (fake: Fake) => { vi.spyOn(fake, 'signInAddress').mockResolvedValue(null); }, 'You are signed in.'],
    ['refused', (fake: Fake) => { vi.spyOn(fake, 'signInAddress').mockRejectedValue(new Error('no')); }, 'You are signed in.'],
    ['another', (fake: Fake) => { vi.spyOn(fake, 'signInAddress').mockResolvedValue(OTHER); }, `You are signed in as ${OTHER}.`],
  ])('an address that is %s is the notice, its words at once', async (_, make, words) => {
    const fake = await world();
    make(fake);
    await open(fake);
    expect(says(words)).toBe(true);
    expect(button('Continue')).not.toBeNull();
    expect(holds).toBe(1);
  });

  test('the address read for the comparison is the notice\'s, with no second read waited for', async () => {
    const fake = await world();
    vi.spyOn(fake, 'signInAddress').mockResolvedValueOnce(OTHER).mockImplementation(() => new Promise<never>(() => {}));
    await open(fake);
    expect(says(`You are signed in as ${OTHER}.`)).toBe(true);
  });

  test('a press made by the player never says it is signed in without the address while that is read', async () => {
    const fake = await world(null);
    hanging(fake, 'signInAddress');
    await open(fake);
    await press('Sign in');
    expect(button('Continue')).not.toBeNull();
    expect(says('You are signed in.')).toBe(false);
  });

  test('an address that does not come in 3 seconds is the notice without it', async () => {
    const fake = await world();
    hanging(fake, 'signInAddress');
    await open(fake);
    await settle(2_900);
    expect(button('Continue')).toBeNull();
    await settle(200);
    expect(says('You are signed in.')).toBe(true);
    expect(button('Continue')).not.toBeNull();
  });

  test('a lost answer is not tried again by itself; Try again for the same address goes straight on', async () => {
    const fake = await world();
    const verify = vi.spyOn(fake, 'verifyLink').mockRejectedValueOnce(new Error('lost'));
    await open(fake);
    await settle(LOAD_LIMIT_MS);
    expect(verify).toHaveBeenCalledTimes(1);
    expect(holds).toBe(0);
    expect(screen.getByRole('alert')).not.toBeEmptyDOMElement();
    expect(button('Use a code instead')).not.toBeNull();
    await press('Try again');
    expect(verify).toHaveBeenCalledTimes(2);
    expect(says(`You are signed in as ${ME}.`)).toBe(false);
    expect((await fake.session()).signedIn).toBe(true);
  });

  test.each([
    ['refused', { ok: false as const, error: 'that link does not work, or it has expired: ask for a new code' }],
    ['barred', { ok: true as const, value: { account: false, barred: { until: null } } }],
    ['no account', { ok: true as const, value: { account: false } }],
  ])('%s lets the hold go, and only a sign-in forgets the note', async (name, answer) => {
    const fake = await world();
    vi.spyOn(fake, 'verifyLink').mockResolvedValue(answer as never);
    await open(fake);
    expect(holds).toBe(0);
    expect(says('Signing you in…')).toBe(false);
    expect(askedFor(localStorage, fake.now())).toBe(name === 'no account' ? null : ME);
  });
});

describe('the note', () => {
  async function ask(fake: Fake) {
    renderIn(fake, <SignInScreen mode="sign-in" />, { path: '/sign-in' });
    await settle();
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: ME } });
    await press('Send a code');
  }
  test('is written by a code asked for, and forgotten by the code that signs in', async () => {
    const fake = await world(null);
    await ask(fake);
    expect(askedFor(localStorage, fake.now())).toBe(ME);
    fireEvent.change(screen.getByLabelText('Code from the email'), { target: { value: TEST_CODE } });
    await press('Sign in');
    expect(askedFor(localStorage, fake.now())).toBeNull();
  });
  test('is not written where the ask is refused', async () => {
    const fake = await world(null);
    vi.spyOn(fake, 'requestCode').mockResolvedValue({ ok: false, error: 'no' });
    await ask(fake);
    expect(askedFor(localStorage, fake.now())).toBeNull();
  });
  test.each([
    ['refused', { ok: false as const, error: 'no' }],
    ['barred', { ok: true as const, value: { account: false, barred: { until: null } } }],
  ])('is kept where the code is %s', async (_, answer) => {
    const fake = await world(null);
    vi.spyOn(fake, 'verifyCode').mockResolvedValue(answer as never);
    await ask(fake);
    fireEvent.change(screen.getByLabelText('Code from the email'), { target: { value: TEST_CODE } });
    await press('Sign in');
    expect(askedFor(localStorage, fake.now())).toBe(ME);
  });
});
