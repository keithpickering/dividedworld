/** Signing in and registering with a provider past what the plan's acceptance cases hold: the other ways a trip ends, and where the keyboard goes. */
import { StrictMode } from 'react';
import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { LOAD_LIMIT_MS } from '../../engine/ui/ahead.ts';
import { forgetWaiting, waitingKept, writeWaiting } from '../../engine/ui/account/providers/waiting.ts';
import { clearUnchecked, useUnchecked } from '../../engine/ui/account/session.ts';
import { LOST_ANSWER } from '../../engine/ui/data/api.ts';
import { createFake, TEST_CODE, TEST_LINK, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo, type Demo } from './demo.ts';

const WAIT = { timeout: 4_000 };
const LIMIT = 60_000;
const DISCORD = 'Continue with Discord';
const UNKNOWN = 'No account here uses this Discord account yet';
const WAITING = 'Your Discord account will be connected once you enter the code.';
const NOT_FINISHED = 'That did not finish. Start again.';

beforeEach(() => { clearUnchecked(); localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const settle = (ms = 300) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const words = (el: Element) => (el.textContent ?? '').replace(/\s+/gu, ' ').trim();
const shows = (part: string) => waitFor(() => expect(words(document.body)).toContain(part), WAIT);
const alerted = (part: string) => waitFor(() => expect(screen.queryAllByRole('alert').map(words).join('|')).toContain(part), WAIT);
const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }, WAIT));

async function world(mode: 'open' | 'invite' | 'closed' = 'open'): Promise<{ fake: Fake; demo: Demo }> {
  const fake = createFake({ instance, settings: { ...fallbackSettings, registrationMode: mode } });
  const demo = seedDemo(fake);
  await fake.signOut();
  return { fake, demo };
}
function open(fake: Fake, path = '/sign-in', strict = false): void {
  window.history.pushState(null, '', path);
  render(strict ? <StrictMode><App api={fake} /></StrictMode> : <App api={fake} />);
}
const unknown = () => screen.findByRole('heading', { name: UNKNOWN }, WAIT);
const here = () => window.location.pathname + window.location.search;

test('the unknown page takes the keyboard to its heading, once even under StrictMode, and its address holds nothing sent', async () => {
  const { fake } = await world();
  const finished = vi.spyOn(fake, 'finishProvider');
  open(fake, '/sign-in?next=/settings', true);
  await press(DISCORD);
  await waitFor(async () => expect(await unknown()).toHaveFocus(), WAIT);
  expect(finished).toHaveBeenCalledTimes(1);
  expect(here()).toBe('/connect?next=%2Fsettings');
  expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeInTheDocument();
}, LIMIT);

test('/connect reloaded, or come back to, while the claim waits says the same; once dropped, that it did not finish', async () => {
  const { fake } = await world();
  writeWaiting(fake, 'c1', 'discord');
  open(fake, '/connect?next=/settings');
  await unknown();
  expect(screen.getByRole('link', { name: 'Register' })).toHaveAttribute('href', '/register?next=%2Fsettings');
  expect(screen.getByRole('link', { name: 'I already have an account' })).toHaveAttribute('href', '/sign-in?next=%2Fsettings');
  await userEvent.click(screen.getByRole('link', { name: 'I already have an account' }));
  await shows(WAITING);
  act(() => { window.history.back(); });
  await unknown();
  act(() => { forgetWaiting(fake); });
  await shows(NOT_FINISHED);
  expect(screen.queryByRole('heading', { name: UNKNOWN })).toBeNull();
}, LIMIT);

const byCode = async (fake: Fake) => {
  await userEvent.type(await screen.findByLabelText('Email address', {}, WAIT), 'demo-player@example.test');
  await press('Send a code');
  await userEvent.type(await screen.findByLabelText('Code from the email', {}, WAIT), TEST_CODE);
  await press('Sign in');
  await waitFor(async () => expect((await fake.session()).account).not.toBeNull(), WAIT);
};

for (const next of ['/settings', '/']) {
  test(`Back to /connect once its claim is connected goes on to ${next}, and never says it did not finish`, async () => {
    const { fake, demo } = await world();
    open(fake, next === '/' ? '/sign-in' : `/sign-in?next=${next}`);
    await press(DISCORD);
    await unknown();
    await userEvent.click(screen.getByRole('link', { name: 'I already have an account' }));
    await byCode(fake);
    await waitFor(() => expect(fake.connectionsOf(demo.me)).toHaveLength(1), WAIT);
    await waitFor(() => expect(window.location.pathname).toBe(next), WAIT);
    await settle();
    const said: string[] = [];
    const watch = new MutationObserver(() => { said.push(words(document.body)); });
    watch.observe(document.body, { childList: true, subtree: true, characterData: true });
    const popped = new Promise<string>((done) => { window.addEventListener('popstate', () => done(window.location.pathname), { once: true }); });
    act(() => { window.history.back(); });
    expect(await popped).toBe('/connect');
    await waitFor(() => expect(window.location.pathname).toBe(next), WAIT);
    await settle();
    watch.disconnect();
    expect(said.join('|')).not.toContain(NOT_FINISHED);
  }, LIMIT);
}

test('the unknown page moves on when another tab signs in', async () => {
  const { fake, demo } = await world();
  open(fake, '/sign-in?next=/settings');
  await press(DISCORD);
  await unknown();
  const said: string[] = [];
  const watch = new MutationObserver(() => { said.push(words(document.body)); });
  watch.observe(document.body, { childList: true, subtree: true, characterData: true });
  act(() => { fake.signInAs(demo.me); });
  await waitFor(() => expect(window.location.pathname).toBe('/settings'), WAIT);
  watch.disconnect();
  expect(said.join('|')).not.toContain(NOT_FINISHED);
}, LIMIT);

test('a trip from Register goes back to its own address', async () => {
  const { fake } = await world();
  open(fake, '/register?invite=abc&next=/settings');
  await press(DISCORD);
  await shows(WAITING);
  expect(here()).toBe('/register?invite=abc&next=%2Fsettings');
}, LIMIT);

for (const [how, answer] of [
  ['throws', (f: Fake) => vi.spyOn(f, 'finishProvider').mockRejectedValue(new Error('lost'))],
  ['never answers', (f: Fake) => {
    vi.spyOn(f, 'finishProvider').mockReturnValue(new Promise<never>(() => {}));
    const real = globalThis.setTimeout;
    vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void, ms?: number) => real(fn, ms === LOAD_LIMIT_MS ? 500 : ms)) as typeof setTimeout);
  }],
] as const) {
  test(`a finish that ${how} is said on the page the trip began on`, async () => {
    const { fake } = await world();
    open(fake, '/register?next=/settings');
    const button = await screen.findByRole('button', { name: DISCORD }, WAIT);
    answer(fake);
    await userEvent.click(button);
    await alerted(LOST_ANSWER.slice(1));
    expect(here()).toBe('/register?next=%2Fsettings');
    expect(waitingKept(fake)).toBeNull();
  }, LIMIT);
}

test('a finish answered after the player left moves nobody, and what it brought still waits', async () => {
  const { fake } = await world();
  let answer: () => void = () => {};
  const real = fake.finishProvider.bind(fake);
  const finished = vi.spyOn(fake, 'finishProvider').mockImplementation(async (...a) => { const r = await real(...a); await new Promise<void>((done) => { answer = done; }); return r; });
  open(fake);
  await press(DISCORD);
  await waitFor(() => expect(finished).toHaveBeenCalled(), WAIT);
  await settle();
  act(() => { window.history.pushState(null, '', '/contact'); window.dispatchEvent(new PopStateEvent('popstate')); });
  await settle();
  await act(async () => { answer(); });
  await settle();
  expect(window.location.pathname).toBe('/contact');
  expect(waitingKept(fake)).toMatchObject({ provider: 'discord', marked: false });
}, LIMIT);

test('a session that cannot be read afresh is judged by the one this page heard', async () => {
  const { fake } = await world();
  const real = fake.finishProvider.bind(fake);
  vi.spyOn(fake, 'finishProvider').mockImplementation(async (...a) => { const r = await real(...a); vi.spyOn(fake, 'session').mockRejectedValue(new Error('x')); return r; });
  open(fake);
  await press(DISCORD);
  await unknown();
  expect(waitingKept(fake)).not.toBeNull();
}, LIMIT);

test('what the provider said back reaches no page', async () => {
  const { fake } = await world();
  open(fake);
  const real = fake.beginProvider.bind(fake);
  vi.spyOn(fake, 'beginProvider').mockImplementation(async (...a) => {
    const r = await real(...a);
    return r.ok ? { ok: true, value: { ...r.value, url: r.value.url.replace(/code=[^&]+/u, 'error=access_denied&error_description=SECRET-WORDS') } } : r;
  });
  const logged = [vi.spyOn(console, 'log'), vi.spyOn(console, 'warn'), vi.spyOn(console, 'error')];
  await press(DISCORD);
  await alerted('Signing in with Discord was canceled.');
  expect(document.body.innerHTML + here()).not.toContain('SECRET-WORDS');
  for (const spy of logged) expect(JSON.stringify(spy.mock.calls)).not.toContain('SECRET-WORDS');
}, LIMIT);

test('the address is cleared where URLSearchParams has no size, as before Safari 17', async () => {
  const { fake } = await world();
  const size = Object.getOwnPropertyDescriptor(URLSearchParams.prototype, 'size')!;
  Object.defineProperty(URLSearchParams.prototype, 'size', { configurable: true, get: () => undefined });
  try {
    open(fake);
    await press(DISCORD);
    await unknown();
    await waitFor(() => expect(here()).toBe('/connect'), WAIT);
    expect(window.location.search).toBe('');
  } finally {
    Object.defineProperty(URLSearchParams.prototype, 'size', size);
  }
}, LIMIT);

test('a trip leaves nothing of itself in the browser', async () => {
  const { fake } = await world();
  open(fake);
  await press(DISCORD);
  await unknown();
  expect(localStorage.getItem('kb-connect-trip')).toBeNull();
}, LIMIT);

test("Don't connect it leaves the keyboard on the first provider button, and at the code on the code", async () => {
  const { fake } = await world();
  writeWaiting(fake, 'c1', 'discord');
  open(fake);
  await press("Don't connect it");
  expect(screen.getByRole('button', { name: 'Continue with Bluesky / atproto' })).toHaveFocus();
  expect(waitingKept(fake)).toBeNull();
  cleanup();
  writeWaiting(fake, 'c2', 'discord');
  open(fake);
  await userEvent.type(await screen.findByLabelText('Email address', {}, WAIT), 'demo-player@example.test');
  await press('Send a code');
  await screen.findByLabelText('Code from the email', {}, WAIT);
  await shows(WAITING);
  await press("Don't connect it");
  expect(screen.getByLabelText('Code from the email')).toHaveFocus();
}, LIMIT);

test('Cancel on the handle step brings the buttons back with focus on Bluesky', async () => {
  const { fake } = await world();
  open(fake);
  await press('Continue with Bluesky / atproto');
  await screen.findByRole('textbox', { name: 'Your handle' }, WAIT);
  expect(screen.queryByRole('button', { name: DISCORD })).toBeNull();
  await press('Cancel');
  expect(screen.getByRole('button', { name: 'Continue with Bluesky / atproto' })).toHaveFocus();
}, LIMIT);

test('above a link held in hand the claim says it waits for the sign-in', async () => {
  const { fake } = await world();
  writeWaiting(fake, 'c1', 'discord');
  open(fake, '/sign-in#token_hash=a-link-of-nobodys');
  await shows('Your Discord account will be connected once you sign in.');
}, LIMIT);

async function inviteOf(fake: Fake, account: string): Promise<string> {
  fake.signInAs(account);
  const made = await fake.createInvite();
  await fake.signOut();
  if (!made.ok) throw new Error(made.error);
  return made.value.code;
}
test('an account opened with an invite, by a login that had none, is connected', async () => {
  const { fake, demo } = await world('invite');
  fake.seed.login('new@example.test');
  const invite = await inviteOf(fake, demo.me);
  writeWaiting(fake, 'unused', 'discord');
  const claimed = vi.spyOn(fake, 'claimProvider').mockResolvedValue({ ok: true, value: { connected: 'discord' } });
  open(fake);
  await userEvent.type(await screen.findByLabelText('Email address', {}, WAIT), 'new@example.test');
  await press('Send a code');
  await userEvent.type(await screen.findByLabelText('Code from the email', {}, WAIT), TEST_CODE);
  await userEvent.click(screen.getByRole('button', { name: /^Sign in$/u }));
  await userEvent.type(await screen.findByLabelText('Invite', {}, WAIT), invite);
  await press('Open the account');
  await waitFor(() => expect(claimed).toHaveBeenCalledWith('unused', expect.any(String)), WAIT);
}, LIMIT);

test('with nothing waiting an account is opened with no read of its address', async () => {
  const { fake, demo } = await world('invite');
  fake.seed.login('new@example.test');
  const invite = await inviteOf(fake, demo.me);
  await fake.requestCode('new@example.test', null, null);
  await fake.verifyCode('new@example.test', TEST_CODE);
  open(fake);
  await userEvent.type(await screen.findByLabelText('Invite', {}, WAIT), invite);
  const read = vi.spyOn(fake, 'signInAddress');
  const opened = vi.spyOn(fake, 'openAccount');
  await press('Open the account');
  await waitFor(() => expect(opened).toHaveBeenCalled(), WAIT);
  await settle();
  expect(read).not.toHaveBeenCalled();
}, LIMIT);

test('a claim sent from Settings shows the connection there', async () => {
  const { fake, demo } = await world();
  open(fake);
  await press(DISCORD);
  await unknown();
  await userEvent.click(screen.getByRole('link', { name: 'I already have an account' }));
  cleanup();
  open(fake, '/sign-in?next=%2Fsettings%3Fsection%3Daccount');
  await userEvent.type(await screen.findByLabelText('Email address', {}, WAIT), 'demo-player@example.test');
  await press('Send a code');
  await userEvent.type(await screen.findByLabelText('Code from the email', {}, WAIT), TEST_CODE);
  await userEvent.click(screen.getByRole('button', { name: /^Sign in$/u }));
  await waitFor(() => expect(fake.connectionsOf(demo.me)).toHaveLength(1), WAIT);
  await screen.findByRole('button', { name: 'Disconnect Discord' }, WAIT);
}, LIMIT);

test('what a trip came to is said at the code too, where Sign in opens there', async () => {
  const { fake } = await world();
  fake.seed.provider('discord', 'canceled');
  open(fake);
  await userEvent.type(await screen.findByLabelText('Email address', {}, WAIT), 'demo-player@example.test');
  const button = screen.getByRole('button', { name: DISCORD });
  await press('Send a code');
  await screen.findByLabelText('Code from the email', {}, WAIT);
  void button;
  cleanup();
  localStorage.setItem('kb-connect-trip', JSON.stringify({ hold: 'h', provider: 'discord', purpose: 'sign-in', page: '/sign-in', next: null, at: fake.now() }));
  open(fake, '/connect?state=x&error=access_denied');
  await alerted(NOT_FINISHED);
  expect(screen.getByLabelText('Code from the email')).toBeInTheDocument();
}, LIMIT);

/** A claim waits here, and the emailed link of an address this browser did not ask for is opened in it. */
async function strangersLink({ fake, demo }: { fake: Fake; demo: Demo }, accepted = true): Promise<void> {
  open(fake);
  await press(DISCORD);
  await unknown();
  await fake.requestCode('demo-player@example.test', null, null);
  localStorage.setItem('kb-asked', JSON.stringify({ address: 'someone-else@example.test', at: fake.now(), on: 'sign-in' }));
  cleanup();
  if (!accepted) fake.seed.unaccepted(demo.me);
  open(fake, `/sign-in#token_hash=${TEST_LINK}`);
  await shows('You are signed in as demo-player@example.test.');
}

for (const accepted of [true, false]) {
  const where = accepted ? "the link's own notice" : "the gate's notice";
  test(`a page loaded again at ${where} that says whose sign-in it is connects nothing`, async () => {
    const { fake, demo } = await world();
    await strangersLink({ fake, demo }, accepted);
    const sent = vi.spyOn(fake, 'claimProvider');
    cleanup();
    /* What a page keeps in memory goes with it. */
    clearUnchecked();
    open(fake, '/');
    await settle(1_000);
    expect((await fake.session()).account).toBe(demo.me);
    expect(sent).not.toHaveBeenCalled();
    expect(fake.connectionsOf(demo.me)).toEqual([]);
  }, LIMIT);

  test(`Continue on ${where} connects what waited`, async () => {
    const { fake, demo } = await world();
    await strangersLink({ fake, demo }, accepted);
    await settle();
    expect(fake.connectionsOf(demo.me)).toEqual([]);
    await press('Continue');
    await waitFor(() => expect(fake.connectionsOf(demo.me)).toHaveLength(1), WAIT);
  }, LIMIT);
}

test('a link that answers after its panel is set aside connects what waited where its address is the one asked for', async () => {
  for (const [address, held] of [['demo-player@example.test', 1], ['someone-else@example.test', 0]] as const) {
    const { fake, demo } = await world();
    open(fake);
    await press(DISCORD);
    await unknown();
    await fake.requestCode('demo-player@example.test', null, null);
    localStorage.setItem('kb-asked', JSON.stringify({ address, at: fake.now(), on: 'sign-in' }));
    cleanup();
    let answer: () => void = () => {};
    const real = fake.verifyLink.bind(fake);
    const used = vi.spyOn(fake, 'verifyLink').mockImplementation(async (h) => { await new Promise<void>((done) => { answer = done; }); return real(h); });
    open(fake, `/sign-in#token_hash=${TEST_LINK}`);
    await waitFor(() => expect(used).toHaveBeenCalled(), WAIT);
    act(() => { window.history.pushState(null, '', '/contact'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await settle();
    await act(async () => { answer(); });
    /* One that connects is waited for; one that does not is given the time it would have taken. */
    if (held === 0) await settle(1_000);
    await waitFor(() => expect(fake.connectionsOf(demo.me), address).toHaveLength(held), WAIT);
    cleanup();
    clearUnchecked();
    localStorage.clear();
  }
}, LIMIT);

test('the line stands over a link on a closed Register too, since the link still signs in', async () => {
  const { fake } = await world('closed');
  writeWaiting(fake, 'c1', 'discord');
  open(fake, `/register#token_hash=${TEST_LINK}`);
  await shows('Your Discord account will be connected once you sign in.');
}, LIMIT);

test('a hand-pressed link whose session another tab signed out leaves the claim unmarked', async () => {
  const { fake } = await world();
  open(fake);
  await press(DISCORD);
  await unknown();
  await fake.requestCode('demo-player@example.test', null, null);
  cleanup();
  open(fake, `/sign-in#token_hash=${TEST_LINK}`);
  await press('Sign in');
  await shows('You are signed in as demo-player@example.test.');
  await act(async () => { await fake.signOut(); });
  await settle();
  act(() => { window.history.pushState(null, '', '/contact'); window.dispatchEvent(new PopStateEvent('popstate')); });
  await settle(1_000);
  expect(waitingKept(fake)).toMatchObject({ marked: false });
}, LIMIT);

test('Send a code takes away what a trip came to, and gives up a trip still being begun', async () => {
  const { fake } = await world();
  const finished = vi.spyOn(fake, 'finishProvider').mockResolvedValue({ ok: false, error: 'Signing in with Discord was canceled.' });
  open(fake);
  await press(DISCORD);
  await alerted('was canceled.');
  let answer: () => void = () => {};
  const real = fake.beginProvider.bind(fake);
  await userEvent.type(screen.getByLabelText('Email address'), 'demo-player@example.test');
  await press('Send a code');
  await screen.findByLabelText('Code from the email', {}, WAIT);
  expect(words(document.body)).not.toContain('was canceled.');
  cleanup();
  localStorage.clear();

  const begun = vi.spyOn(fake, 'beginProvider').mockImplementation(async (...a) => { await new Promise<void>((done) => { answer = done; }); return real(...a); });
  open(fake);
  await press(DISCORD);
  await waitFor(() => expect(begun).toHaveBeenCalled(), WAIT);
  await userEvent.type(screen.getByLabelText('Email address'), 'demo-player@example.test');
  await press('Send a code');
  await screen.findByLabelText('Code from the email', {}, WAIT);
  finished.mockClear();
  await act(async () => { answer(); });
  await settle(1_000);
  expect(finished).not.toHaveBeenCalled();
  expect(window.location.pathname).toBe('/sign-in');
  expect(screen.getByLabelText('Code from the email')).toBeInTheDocument();
}, LIMIT);

/** A claim waits here, and a link for the demo player, asked for in another browser, is opened in this one. */
async function linkByHand(fake: Fake): Promise<void> {
  writeWaiting(fake, 'c1', 'discord');
  await fake.requestCode('demo-player@example.test', null, null);
  open(fake, `/sign-in#token_hash=${TEST_LINK}`);
}
const leaveTo = (path: string) => act(() => { window.history.pushState(null, '', path); window.dispatchEvent(new PopStateEvent('popstate')); });

/*
 * Every way out of a link pressed by hand, which anybody may have sent: what waited is connected only once the address it signed in has been
 * shown and Continue pressed, on the panel or at the gate.
 */
const WAYS_OUT: readonly { readonly way: string; readonly accepted?: false; readonly go: (answer: () => Promise<void>) => Promise<void> }[] = [
  { way: 'the code of conduct takes the panel away', accepted: false, go: async (answer) => { await answer(); } },
  { way: 'Use a code instead, before the answer', go: async (answer) => { await press('Use a code instead'); await answer(); } },
  { way: 'another page, before the answer', go: async (answer) => { leaveTo('/guide'); await settle(); await answer(); } },
  { way: 'the Register link, from the notice', go: async (answer) => { await answer(); await shows('You are signed in as'); await userEvent.click(screen.getAllByRole('link', { name: 'Register' })[0]!); } },
  { way: 'another page, from the notice', go: async (answer) => { await answer(); await shows('You are signed in as'); leaveTo('/guide'); } },
];
for (const { way, accepted, go } of WAYS_OUT) {
  test(`a link pressed by hand connects what waited only after Continue: ${way}`, async () => {
    const { fake, demo } = await world();
    open(fake);
    await press(DISCORD);
    await unknown();
    await fake.requestCode('demo-player@example.test', null, null);
    cleanup();
    if (accepted === false) fake.seed.unaccepted(demo.me);
    let late: () => void = () => {};
    const real = fake.verifyLink.bind(fake);
    const used = vi.spyOn(fake, 'verifyLink').mockImplementation(async (h) => { await new Promise<void>((done) => { late = done; }); return real(h); });
    const sent = vi.spyOn(fake, 'claimProvider');
    open(fake, `/sign-in#token_hash=${TEST_LINK}`);
    await shows('Your Discord account will be connected once you sign in.');
    await press('Sign in');
    await waitFor(() => expect(used).toHaveBeenCalled(), WAIT);
    await go(() => act(async () => { late(); }));
    await settle(1_000);
    expect(sent).not.toHaveBeenCalled();
    expect(waitingKept(fake)).toMatchObject({ marked: false });
    await shows('You are signed in as demo-player@example.test.');
    await press('Continue');
    await waitFor(() => expect(fake.connectionsOf(demo.me)).toHaveLength(1), WAIT);
  }, LIMIT);
}

test('a link pressed by hand for a login with no account says whose it is before an account is opened with it', async () => {
  const { fake } = await world('invite');
  fake.seed.login('stranger@example.test');
  writeWaiting(fake, 'c1', 'discord');
  await fake.requestCode('stranger@example.test', null, null);
  open(fake, `/sign-in#token_hash=${TEST_LINK}`);
  await press('Sign in');
  await shows('You are signed in as stranger@example.test.');
  expect(screen.queryByRole('button', { name: 'Open the account' })).toBeNull();
  await press('Continue');
  await screen.findByRole('button', { name: 'Open the account' }, WAIT);
  expect(waitingKept(fake)).toMatchObject({ marked: false });
}, LIMIT);

test('a link pressed by hand that answers after a code signed in, and signs in another account over it, says whose it is', async () => {
  const { fake, demo } = await world();
  let late: () => void = () => {};
  const used = vi.spyOn(fake, 'verifyLink').mockImplementation(async () => { await new Promise<void>((done) => { late = done; }); fake.signInAs(demo.other); return { ok: true, value: { account: true } } as Awaited<ReturnType<Fake['verifyLink']>>; });
  await linkByHand(fake);
  await press('Sign in');
  await waitFor(() => expect(used).toHaveBeenCalled(), WAIT);
  await press('Use a code instead');
  await userEvent.type(await screen.findByLabelText('Email address', {}, WAIT), 'demo-player@example.test');
  await press('Send a code');
  await userEvent.type(await screen.findByLabelText('Code from the email', {}, WAIT), TEST_CODE);
  await userEvent.click(screen.getByRole('button', { name: /^Sign in$/u }));
  await waitFor(() => expect(window.location.pathname).toBe('/'), WAIT);
  await settle();
  expect(words(document.body)).not.toContain('You are signed in as');
  await act(async () => { late(); });
  await shows('You are signed in as');
  expect(fake.connectionsOf(demo.other)).toEqual([]);
}, LIMIT);

/*
 * The same link in a browser that is signed in already: the page names nobody as signed in by it, and offers no Continue, until it has
 * answered, since the one signed in till then is not whose link it is.
 */
type Answer = Awaited<ReturnType<Fake['verifyLink']>>;
async function overMine(): Promise<{ fake: Fake; demo: Demo; stranger: string; sent: ReturnType<typeof vi.spyOn>; answer: (what: () => Answer | Promise<Answer>) => Promise<void> }> {
  const { fake, demo } = await world('invite');
  const stranger = fake.seed.account('stranger', { email: 'stranger@example.test', seasoned: true });
  fake.signInAs(demo.me);
  writeWaiting(fake, 'c1', 'discord');
  let late: (what: Answer | Promise<Answer>) => void = () => {};
  const used = vi.spyOn(fake, 'verifyLink').mockImplementation(async () => new Promise<Answer>((done) => { late = done; }));
  const sent = vi.spyOn(fake, 'claimProvider');
  open(fake, `/sign-in#token_hash=${TEST_LINK}`);
  await shows('This browser is signed in as demo-player@example.test.');
  await press('Sign in with the link');
  await waitFor(() => expect(used).toHaveBeenCalled(), WAIT);
  await settle();
  expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  expect(words(document.body)).not.toContain('You are signed in as');
  return { fake, demo, stranger, sent, answer: (what) => act(async () => { late(what()); }) };
}

test('over a session, a link that signs in another account names that one, and connects nothing without Continue', async () => {
  const { fake, demo, stranger, sent, answer } = await overMine();
  await answer(() => { fake.signInAs(stranger); return { ok: true, value: { account: true } } as Answer; });
  await shows('You are signed in as stranger@example.test.');
  await settle();
  /* The panel itself asks: the gate is left alone for an account that has agreed to the code. */
  expect(renderHook(() => useUnchecked()).result.current).toBeNull();
  leaveTo('/guide');
  await settle(1_000);
  expect(sent).not.toHaveBeenCalled();
  expect(waitingKept(fake)).toMatchObject({ marked: false });
  expect([...fake.connectionsOf(demo.me), ...fake.connectionsOf(stranger)]).toEqual([]);
}, LIMIT);

test('over a session, one Continue under the name of the account the link signed in connects it, and is asked once', async () => {
  const { fake, stranger, answer } = await overMine();
  await answer(() => { fake.signInAs(stranger); return { ok: true, value: { account: true } } as Answer; });
  await shows('You are signed in as stranger@example.test.');
  await settle();
  await press('Continue');
  await settle(1_000);
  expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  expect(words(document.body)).not.toContain('You are signed in as');
  expect(fake.claimProvider).toHaveBeenCalledTimes(1);
}, LIMIT);

test('over a session, a link set aside before it signs in another account says whose it is, and connects nothing without Continue', async () => {
  const { fake, stranger, sent, answer } = await overMine();
  await press('Stay signed in');
  await settle();
  await answer(() => { fake.signInAs(stranger); return { ok: true, value: { account: true } } as Answer; });
  await shows('You are signed in as stranger@example.test.');
  await settle(1_000);
  expect(sent).not.toHaveBeenCalled();
  expect(waitingKept(fake)).toMatchObject({ marked: false });
}, LIMIT);

test('over a session that ends before the link answers, Continue under no name connects nothing, and the name is said after', async () => {
  const { fake, stranger, sent, answer } = await overMine();
  await act(async () => { await fake.signOut(); });
  await settle();
  const nameless = screen.queryByRole('button', { name: 'Continue' });
  if (nameless) await userEvent.click(nameless);
  await settle();
  expect(waitingKept(fake)).toMatchObject({ marked: false });
  await answer(() => { fake.signInAs(stranger); return { ok: true, value: { account: true } } as Answer; });
  await shows('You are signed in as stranger@example.test.');
  await settle();
  expect(waitingKept(fake)).toMatchObject({ marked: false });
  expect(sent).not.toHaveBeenCalled();
  await press('Continue');
  await waitFor(() => expect(sent).toHaveBeenCalledTimes(1), WAIT);
}, LIMIT);

test('Continue under one name connects to that one alone, where the link then signs in another, and the other is said', async () => {
  const { fake, demo } = await world();
  fake.seed.unaccepted(demo.me);
  const stranger = fake.seed.account('stranger', { email: 'stranger@example.test', seasoned: true });
  let late: () => void = () => {};
  const used = vi.spyOn(fake, 'verifyLink').mockImplementation(async () => { await new Promise<void>((done) => { late = done; }); fake.signInAs(stranger); return { ok: true, value: { account: true } } as Answer; });
  const as: (string | null)[] = [];
  vi.spyOn(fake, 'claimProvider').mockImplementation(async () => { as.push((await fake.session()).account); return { ok: true, value: { connected: 'discord' } }; });
  await linkByHand(fake);
  await press('Sign in');
  await waitFor(() => expect(used).toHaveBeenCalled(), WAIT);
  /* Another tab signs in while the link is out. */
  await act(async () => { fake.signInAs(demo.me); });
  await shows('You are signed in as demo-player@example.test.');
  await press('Continue');
  await settle();
  await act(async () => { late(); });
  await shows('You are signed in as stranger@example.test.');
  await settle();
  expect(as).toEqual([demo.me]);
}, LIMIT);

/* A claim is the account's that marked it, from that moment: another tab's sign-in, before the board is ready, never gets it. */
for (const how of ['Continue', 'a code', 'an account opened'] as const) {
  for (const reloads of [false, true]) {
    test(`a claim marked by ${how} is never sent as another account signed in before the board is ready${reloads ? ', nor after a reload' : ''}`, async () => {
      const { fake, demo } = await world('invite');
      const invite = await inviteOf(fake, demo.me);
      const stranger = fake.seed.account('stranger', { email: 'stranger@example.test', seasoned: true });
      const as: (string | null)[] = [];
      const real = fake.claimProvider.bind(fake);
      vi.spyOn(fake, 'claimProvider').mockImplementation(async (claim, account) => { as.push((await fake.session()).account); return real(claim, account); });
      const boot = fake.boot.bind(fake);
      let ready: () => void = () => {};
      const held = new Promise<void>((done) => { ready = done; });
      let slow = false;
      vi.spyOn(fake, 'boot').mockImplementation((async () => { if (slow) await held; return boot(); }) as unknown as typeof fake.boot);
      if (how === 'Continue') {
        await linkByHand(fake);
        await screen.findByRole('button', { name: 'Sign in' }, WAIT);
        slow = true;
        await press('Sign in');
        await shows('You are signed in as demo-player@example.test.');
        await press('Continue');
      } else {
        const email = how === 'a code' ? 'demo-player@example.test' : 'newcomer@example.test';
        if (how === 'an account opened') fake.seed.login(email);
        writeWaiting(fake, 'c1', 'discord');
        open(fake);
        await userEvent.type(await screen.findByLabelText('Email address', {}, WAIT), email);
        await press('Send a code');
        await userEvent.type(await screen.findByLabelText('Code from the email', {}, WAIT), TEST_CODE);
        slow = how === 'a code';
        await userEvent.click(screen.getByRole('button', { name: /^Sign in$/u }));
        if (how === 'an account opened') {
          await userEvent.type(await screen.findByLabelText('Invite', {}, WAIT), invite);
          slow = true;
          await press('Open the account');
        }
      }
      await waitFor(() => expect(waitingKept(fake)).toMatchObject({ marked: true }), WAIT);
      await act(async () => { fake.signInAs(stranger); });
      ready();
      if (reloads) { cleanup(); clearUnchecked(); open(fake, '/'); }
      await settle(1_500);
      expect(as).not.toContain(stranger);
      expect(fake.connectionsOf(stranger)).toEqual([]);
    }, LIMIT);
  }
}

test('over a session, a link that signs in a login with no account says whose it is before an account is opened', async () => {
  const { fake, answer } = await overMine();
  fake.seed.login('newcomer@example.test');
  const code = fake.verifyCode.bind(fake);
  await fake.requestCode('newcomer@example.test', null, null);
  await code('newcomer@example.test', TEST_CODE);
  await answer(() => ({ ok: true, value: { account: false, why: null } } as unknown as Answer));
  await shows('You are signed in as newcomer@example.test.');
  expect(screen.queryByRole('button', { name: 'Open the account' })).toBeNull();
  await press('Continue');
  await screen.findByRole('button', { name: 'Open the account' }, WAIT);
}, LIMIT);

test('over a session, a link that is refused, or whose answer is lost, says so', async () => {
  const first = await overMine();
  await first.answer(() => ({ ok: false, error: 'That link is used up.' } as Answer));
  await shows('That link is used up.');
  expect(screen.queryByRole('button', { name: 'Continue' })).toBeNull();
  cleanup();
  localStorage.clear();
  const { answer, sent } = await overMine();
  await answer(() => Promise.reject(new Error('lost')));
  await screen.findByRole('button', { name: 'Try again' }, WAIT);
  await alerted(LOST_ANSWER.slice(1));
  expect(sent).not.toHaveBeenCalled();
}, LIMIT);

test('with nothing waiting, a link pressed by hand goes to the code of conduct as it always did', async () => {
  const { fake, demo } = await world();
  fake.seed.unaccepted(demo.me);
  await fake.requestCode('demo-player@example.test', null, null);
  open(fake, `/sign-in#token_hash=${TEST_LINK}`);
  await press('Sign in');
  await settle(1_000);
  expect(words(document.body)).not.toContain('You are signed in as');
}, LIMIT);

test('a hand-pressed link refused, or for a login with no account, after the player left leaves the claim unmarked', async () => {
  for (const answer of [{ ok: false, error: 'That link is used up.' }, { ok: true, value: { account: null, why: null } }] as const) {
    const { fake } = await world();
    let late: () => void = () => {};
    const used = vi.spyOn(fake, 'verifyLink').mockImplementation(async () => { await new Promise<void>((done) => { late = done; }); return answer as Awaited<ReturnType<Fake['verifyLink']>>; });
    await linkByHand(fake);
    await press('Sign in');
    await waitFor(() => expect(used).toHaveBeenCalled(), WAIT);
    leaveTo('/contact');
    await waitFor(() => expect(words(document.body)).not.toContain('This link signs you in'), WAIT);
    await act(async () => { late(); });
    await settle();
    expect(waitingKept(fake)).toMatchObject({ marked: false });
    cleanup();
    localStorage.clear();
  }
}, LIMIT);

test('"Not you? Sign out" after a hand-pressed link leaves the claim unmarked', async () => {
  const { fake, demo } = await world();
  await linkByHand(fake);
  await press('Sign in');
  await shows('You are signed in as demo-player@example.test.');
  await press('Not you? Sign out');
  await screen.findByLabelText('Email address', {}, WAIT);
  await settle();
  expect(waitingKept(fake)).toMatchObject({ marked: false });
  expect(fake.connectionsOf(demo.me)).toEqual([]);
}, LIMIT);

test('"Not you? Sign out" that fails leaves the claim unmarked, though the player then leaves', async () => {
  const { fake, demo } = await world();
  await linkByHand(fake);
  await press('Sign in');
  await shows('You are signed in as demo-player@example.test.');
  vi.spyOn(fake, 'signOut').mockRejectedValue(new Error('lost'));
  const sent = vi.spyOn(fake, 'claimProvider');
  await press('Not you? Sign out');
  await alerted('ign');
  leaveTo('/contact');
  await waitFor(() => expect(words(document.body)).not.toContain('You are signed in as'), WAIT);
  await settle();
  expect(sent).not.toHaveBeenCalled();
  expect(waitingKept(fake)).toMatchObject({ marked: false });
  expect(fake.connectionsOf(demo.me)).toEqual([]);
}, LIMIT);

test("at the gate, a link's address that cannot be read is said so, and nothing is connected without Continue", async () => {
  const { fake, demo } = await world();
  fake.seed.unaccepted(demo.me);
  writeWaiting(fake, 'c1', 'discord');
  await fake.requestCode('demo-player@example.test', null, null);
  localStorage.setItem('kb-asked', JSON.stringify({ address: 'demo-player@example.test', at: fake.now(), on: 'sign-in' }));
  vi.spyOn(fake, 'signInAddress').mockRejectedValue(new Error('lost'));
  open(fake, `/sign-in#token_hash=${TEST_LINK}`);
  await shows('You are signed in.');
  await screen.findByRole('button', { name: 'Not you? Sign out' }, WAIT);
  expect(waitingKept(fake)).toMatchObject({ marked: false });
}, LIMIT);

test('a handle that is refused is said once, by the handle step', async () => {
  const { fake } = await world();
  open(fake);
  await press('Continue with Bluesky / atproto');
  await userEvent.type(await screen.findByRole('textbox', { name: 'Your handle' }, WAIT), 'name{Enter}');
  await alerted('Type your whole handle');
  expect(screen.getAllByRole('alert').filter((a) => words(a).includes('Type your whole handle'))).toHaveLength(1);
}, LIMIT);

test("Register's code step has no provider buttons", async () => {
  const { fake } = await world();
  localStorage.setItem('kb-asked', JSON.stringify({ address: 'fighter@example.test', at: fake.now(), on: 'register' }));
  open(fake, '/register');
  await screen.findByLabelText('Code from the email', {}, WAIT);
  expect(screen.queryByRole('button', { name: DISCORD })).toBeNull();
}, LIMIT);

test('a trip being finished says so, and never that it did not finish; its page says so once its claim is dropped', async () => {
  const { fake } = await world();
  const real = fake.finishProvider.bind(fake);
  let answer: () => void = () => {};
  vi.spyOn(fake, 'finishProvider').mockImplementation(async (...a) => { const r = await real(...a); await new Promise<void>((done) => { answer = done; }); return r; });
  open(fake);
  await press(DISCORD);
  await shows('Finishing with Discord…');
  await settle();
  expect(words(document.body)).not.toContain(NOT_FINISHED);
  await act(async () => { answer(); });
  await unknown();
  act(() => { forgetWaiting(fake); });
  await shows(NOT_FINISHED);
}, LIMIT);

test('the handle step waits once Continue is pressed', async () => {
  const { fake } = await world();
  vi.spyOn(fake, 'beginProvider').mockReturnValue(new Promise<never>(() => {}));
  open(fake);
  await press('Continue with Bluesky / atproto');
  await userEvent.type(await screen.findByRole('textbox', { name: 'Your handle' }, WAIT), 'name.bsky.social{Enter}');
  await waitFor(() => expect(screen.getByRole('button', { name: 'Continue' })).toHaveAttribute('aria-busy', 'true'), WAIT);
}, LIMIT);

test('at the gate, a link for the address asked for goes on by itself, and connects what waited', async () => {
  const { fake, demo } = await world();
  fake.seed.unaccepted(demo.me);
  open(fake);
  await press(DISCORD);
  await unknown();
  await fake.requestCode('demo-player@example.test', null, null);
  cleanup();
  localStorage.setItem('kb-asked', JSON.stringify({ address: 'demo-player@example.test', at: fake.now(), on: 'sign-in' }));
  /* Read slowly, so the gate has taken the panel's place by then. */
  const real = fake.signInAddress.bind(fake);
  vi.spyOn(fake, 'signInAddress').mockImplementation(async () => { await new Promise((r) => setTimeout(r, 500)); return real(); });
  open(fake, `/sign-in#token_hash=${TEST_LINK}`);
  await waitFor(() => expect(fake.connectionsOf(demo.me)).toHaveLength(1), WAIT);
  expect(screen.queryByRole('button', { name: 'Not you? Sign out' })).toBeNull();
}, LIMIT);

test('while one provider is asked, the other button is held', async () => {
  const { fake } = await world();
  vi.spyOn(fake, 'beginProvider').mockReturnValue(new Promise<never>(() => {}));
  open(fake);
  await press(DISCORD);
  await waitFor(() => expect(screen.getByRole('button', { name: DISCORD })).toHaveAttribute('aria-busy', 'true'), WAIT);
  const other = screen.getByRole('button', { name: 'Continue with Bluesky / atproto' });
  await userEvent.click(other);
  expect(other).toBeInTheDocument();
  expect(screen.queryByRole('textbox', { name: 'Your handle' })).toBeNull();
}, LIMIT);

test('over a session, a pressed link for an account yet to agree to the code says whose it is, and connects after Continue and agreeing', async () => {
  const { fake, stranger, sent, answer } = await overMine();
  fake.seed.unaccepted(stranger);
  await answer(() => { fake.signInAs(stranger); return { ok: true, value: { account: true } } as Answer; });
  await shows('You are signed in as stranger@example.test.');
  expect(words(document.body)).not.toContain('You are signed in as demo-player@example.test.');
  expect(sent).not.toHaveBeenCalled();
  await press('Continue');
  await userEvent.click(await screen.findByRole('checkbox', { name: 'I am 18 or older.' }, WAIT));
  await press('I agree');
  await waitFor(() => expect(sent).toHaveBeenCalledWith('c1', stranger), WAIT);
  expect(sent).toHaveBeenCalledTimes(1);
}, LIMIT);

/** A login with no account, signed in, with a claim waiting, at a page loaded since. */
async function noAccountYet(): Promise<{ fake: Fake }> {
  const { fake, demo } = await world('invite');
  fake.seed.login('new@example.test');
  const invite = await inviteOf(fake, demo.me);
  await fake.requestCode('new@example.test', null, null);
  await fake.verifyCode('new@example.test', TEST_CODE);
  writeWaiting(fake, 'c1', 'discord');
  open(fake);
  await userEvent.type(await screen.findByLabelText('Invite', {}, WAIT), invite);
  return { fake };
}

test('the open-account form says the address, and opening the account connects what waited', async () => {
  const claimed = vi.fn(async () => ({ ok: true as const, value: { connected: 'discord' as const } }));
  const { fake } = await noAccountYet();
  vi.spyOn(fake, 'claimProvider').mockImplementation(claimed);
  await shows('You are signed in as new@example.test.');
  await press('Open the account');
  await waitFor(() => expect(claimed).toHaveBeenCalled(), WAIT);
}, LIMIT);

test('opened before the address could be read, the gate says whose it is first', async () => {
  const { fake, demo } = await world('invite');
  fake.seed.login('new@example.test');
  const invite = await inviteOf(fake, demo.me);
  await fake.requestCode('new@example.test', null, null);
  await fake.verifyCode('new@example.test', TEST_CODE);
  writeWaiting(fake, 'c1', 'discord');
  const claimed = vi.spyOn(fake, 'claimProvider');
  vi.spyOn(fake, 'signInAddress').mockReturnValueOnce(new Promise<never>(() => {}));
  open(fake);
  await userEvent.type(await screen.findByLabelText('Invite', {}, WAIT), invite);
  expect(words(document.body)).not.toContain('You are signed in as');
  await press('Open the account');
  await shows('You are signed in as new@example.test.');
  await settle();
  expect(claimed).not.toHaveBeenCalled();
  expect(waitingKept(fake)).toMatchObject({ marked: false });
}, LIMIT);

test('the form a used-up link leaves over a session offers no provider', async () => {
  const { fake, demo } = await world();
  fake.signInAs(demo.me);
  open(fake, '/sign-in#token_hash=a-link-of-nobodys');
  await press('Sign in with the link');
  await screen.findByRole('button', { name: 'Stay signed in' }, WAIT);
  await screen.findByRole('button', { name: 'Send a code' }, WAIT);
  expect(screen.queryByRole('button', { name: DISCORD })).toBeNull();
}, LIMIT);

/* A session from another tab before the provider's answer comes back as nobody's (acceptance case 14), and one this page has not heard of. */
for (const [how, comes] of [
  ['heard', (f: Fake, me: string) => { f.signInAs(me); }],
  ['not heard of by this page', (f: Fake, me: string) => { const real = f.session.bind(f); vi.spyOn(f, 'session').mockImplementation(async () => ({ ...(await real()), signedIn: true, account: me })); }],
] as const) {
  test(`a session there before the answer, ${how}, writes no claim`, async () => {
    const { fake, demo } = await world();
    const finish = fake.finishProvider.bind(fake);
    let release: () => void = () => {};
    const gate = new Promise<void>((done) => { release = done; });
    const answers: ReturnType<Fake['finishProvider']>[] = [];
    vi.spyOn(fake, 'finishProvider').mockImplementation(async (...a) => { const r = finish(...a); answers.push(r); await gate; return r; });
    open(fake);
    await press(DISCORD);
    await waitFor(() => expect(answers).toHaveLength(1), WAIT);
    expect(await answers[0]!).toMatchObject({ ok: true, value: { unknown: {} } });
    await act(async () => { comes(fake, demo.me); });
    await settle();
    await act(async () => { release(); });
    await settle(1_000);
    expect(localStorage.getItem('kb-connect-waiting')).toBeNull();
  }, LIMIT);
}
