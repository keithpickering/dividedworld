/**
 * Acceptance for Task 7 of docs/plans/2027-01-01-connected-accounts-plan.md: signing in and registering with a provider.
 * `<App api={fake} />` over the demo world, signed out, registration open unless a case says otherwise. "Connected" is
 * `seed.connection` for the demo player with the subject the provider gives (`test-<provider>`).
 */
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFake, TEST_CODE, TEST_LINK, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo, type Demo } from './demo.ts';

const WAIT = { timeout: 4_000 };
/** A submit of the application waits out the door's least time on the page before it goes. */
const SENT = { timeout: 8_000 };
/** A case walks several pages. */
const LIMIT = 60_000;
const DEMO = 'demo-player@example.test';
const UNTIL = Date.parse('2099-01-02T15:04:00Z');
const SUSPENDED = 'This account is suspended until January 2, 2099 at 15:04 UTC. An admin may have emailed you the details. To appeal, reply to that email, or reach a person through Contact.';

const OR = 'Or use an account you have connected.';
const AT_REGISTER = 'You can connect an account to sign in with. Your application still needs an email address.';
const BLUESKY = 'Continue with Bluesky / atproto';
const DISCORD = 'Continue with Discord';
const UNKNOWN = 'No account here uses this Discord account yet';
const UNKNOWN_WORDS = 'Register, or sign in with your email. Discord is connected once you enter the code.';
const CLOSED_WORDS = 'Registration is closed right now. If you have an account, sign in with your email. Discord is connected once you enter the code.';
const HAVE = 'I already have an account';
const WAITING = 'Your Discord account will be connected once you enter the code.';
const DONT = "Don't connect it";
const NOW_CONNECTED = 'Discord is connected.';
const DOWN = 'Discord did not answer. Try again, or use your email.';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { vi.restoreAllMocks(); });

const settle = (ms = 500) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const words = (el: Element) => (el.textContent ?? '').replace(/\s+/gu, ' ').trim();
const page = () => words(document.body);

async function world(mode: 'open' | 'closed' = 'open'): Promise<{ fake: Fake; demo: Demo }> {
  const fake = createFake({ instance, settings: { ...fallbackSettings, registrationMode: mode } });
  const demo = seedDemo(fake);
  await fake.signOut();
  return { fake, demo };
}

function open(fake: Fake, path = '/sign-in'): void {
  window.history.pushState(null, '', path);
  render(<App api={fake} />);
}

/** Closes the page: what a tab holds goes, what the browser keeps stays. */
function leave(): void {
  cleanup();
  sessionStorage.clear();
  window.history.pushState(null, '', '/');
}

/** Closes the page and forgets the browser. */
function forget(): void {
  leave();
  localStorage.clear();
}

const press = async (name: string) => userEvent.click(await screen.findByRole('button', { name }, WAIT));
const providerButtons = () => screen.queryAllByRole('button', { name: /^Continue with /u });
/** A way on that may be drawn as a button or as a link. */
const ways = (name: string) => [...screen.queryAllByRole('button', { name }), ...screen.queryAllByRole('link', { name })];
async function follow(name: string): Promise<void> {
  await waitFor(() => expect(ways(name).length, name).toBeGreaterThan(0), WAIT);
  await userEvent.click(ways(name)[0]!);
}
const next = () => new URLSearchParams(window.location.search).get('next');
const unknownHeading = () => screen.queryByRole('heading', { name: UNKNOWN });

async function shows(part: string): Promise<void> {
  await waitFor(() => expect(page()).toContain(part), WAIT);
}
const formReady = () => screen.findByRole('button', { name: 'Submit application' }, WAIT);

async function alerted(sentence: string): Promise<void> {
  await waitFor(() => {
    const all = screen.queryAllByRole('alert').map(words);
    expect(all.some((w) => w.includes(sentence)), `alerts: ${all.join(' | ')}`).toBe(true);
  }, WAIT);
}

/** Every status and alert said from now, though it has gone again since. */
function listen() {
  const heard = { status: new Set<string>(), alert: new Set<string>() };
  const read = () => {
    for (const el of Array.from(document.querySelectorAll('[role="status"], output'))) heard.status.add(words(el));
    for (const el of Array.from(document.querySelectorAll('[role="alert"]'))) heard.alert.add(words(el));
  };
  const observer = new MutationObserver(read);
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true });
  const has = (set: Set<string>, sentence: string) => [...set].some((w) => w.includes(sentence));
  return {
    status: (sentence: string) => { read(); return has(heard.status, sentence); },
    either: (sentence: string) => { read(); return has(heard.status, sentence) || has(heard.alert, sentence); },
    stop: () => observer.disconnect(),
  };
}

/** From Sign in, the trip with a Discord account nobody holds, up to the page that says so. */
async function nobodys(fake: Fake, path = '/sign-in'): Promise<void> {
  open(fake, path);
  await press(DISCORD);
  await screen.findByRole('heading', { name: UNKNOWN }, WAIT);
}

/** On a page that has the email form: the address, the code, and in. */
async function signInByCode(fake: Fake, account: string): Promise<void> {
  await userEvent.type(await screen.findByLabelText('Email address', {}, WAIT), DEMO);
  await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
  await userEvent.type(await screen.findByLabelText('Code from the email', {}, WAIT), TEST_CODE);
  await userEvent.click(screen.getByRole('button', { name: /^Sign in$/u }));
  await waitFor(async () => expect((await fake.session()).account).toBe(account), SENT);
}

const QUESTIONS = [/opinion you disagree with/iu, /big debate going on/iu, /shares a sprite sheet/iu, /grave error in judgment/iu] as const;
const group = (question: RegExp) => screen.queryByRole('radiogroup', { name: question }) ?? screen.getByRole('group', { name: question });

/** Fills the application in and enters the code. */
async function register(): Promise<void> {
  await formReady();
  await userEvent.type(screen.getByRole('textbox', { name: /Desired Login Email/u }), 'fighter@example.test');
  await userEvent.type(screen.getByRole('textbox', { name: /Main Character Name/u }), 'Gloomba');
  await userEvent.click(screen.getByRole('checkbox', { name: 'he/him' }));
  for (const question of QUESTIONS) await userEvent.click(within(group(question)).getAllByRole('radio')[1]!);
  const box = await screen.findByRole('dialog', { name: 'Your placement' }, WAIT);
  await userEvent.click(within(box).getByRole('button', { name: 'Keep Heel' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Your placement' })).toBeNull(), WAIT);
  await userEvent.click(screen.getByRole('checkbox', { name: /I hereby certify/u }));
  await userEvent.click(screen.getByRole('checkbox', { name: /I am 18 or older/u }));
  await userEvent.click(screen.getByRole('checkbox', { name: /code of conduct/iu }));
  await userEvent.click(screen.getByRole('button', { name: 'Submit application' }));
  await userEvent.type(await screen.findByRole('textbox', { name: 'Code from the email' }, SENT), `${TEST_CODE}{Enter}`);
}

const follows = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

test('1. both pages offer the two buttons, and a closed Register neither', async () => {
  const { fake } = await world();
  open(fake);
  const send = await screen.findByRole('button', { name: 'Send a code' }, WAIT);
  const bluesky = await screen.findByRole('button', { name: BLUESKY }, WAIT);
  const discord = screen.getByRole('button', { name: DISCORD });
  const or = screen.getByText(OR);
  expect(follows(send, or), 'the words come after Send a code').toBe(true);
  expect(follows(or, bluesky), 'Bluesky comes after the words').toBe(true);
  expect(follows(bluesky, discord), 'Discord comes after Bluesky').toBe(true);

  forget();
  open(fake, '/register');
  await formReady();
  const under = await screen.findByText(AT_REGISTER, {}, WAIT);
  const first = screen.getByRole('heading', { name: /GENERAL INFORMATION/iu });
  for (const name of [BLUESKY, DISCORD]) {
    const b = screen.getByRole('button', { name });
    expect(follows(under, b), `${name} is under the words`).toBe(true);
    expect(follows(b, first), `${name} is before the first heading`).toBe(true);
  }

  forget();
  const closed = await world('closed');
  open(closed.fake, '/register');
  await shows('Registration is closed right now.');
  await settle();
  expect(providerButtons()).toEqual([]);
}, LIMIT);

test('2. a connected account signs in and lands where it was going', async () => {
  const { fake, demo } = await world();
  fake.seed.connection(demo.me, 'discord', 'test-discord');
  open(fake, '/sign-in?next=/settings');
  await press(DISCORD);
  await waitFor(async () => expect((await fake.session()).account).toBe(demo.me), WAIT);
  await waitFor(() => expect(window.location.pathname).toBe('/settings'), WAIT);
  expect(await screen.findByRole('heading', { level: 1, name: 'Settings' }, WAIT)).toBeInTheDocument();

  forget();
  await fake.signOut();
  open(fake);
  await press(DISCORD);
  await waitFor(async () => expect((await fake.session()).account).toBe(demo.me), WAIT);
  expect(await screen.findByRole('heading', { level: 1, name: 'Index' }, WAIT)).toBeInTheDocument();
  expect(window.location.pathname).toBe('/');
}, LIMIT);

test('3. an account nobody holds is offered Register or signing in', async () => {
  const first = await world();
  await nobodys(first.fake, '/sign-in?next=/settings');
  expect(page()).toContain(UNKNOWN_WORDS);
  expect(ways(HAVE).length).toBeGreaterThan(0);
  expect((await first.fake.session()).signedIn).toBe(false);
  await follow('Register');
  await waitFor(() => expect(window.location.pathname).toBe('/register'), WAIT);
  expect(next()).toBe('/settings');

  forget();
  const second = await world();
  await nobodys(second.fake, '/sign-in?next=/settings');
  await follow(HAVE);
  await waitFor(() => expect(window.location.pathname).toBe('/sign-in'), WAIT);
  expect(await screen.findByLabelText('Email address', {}, WAIT)).toBeInTheDocument();
  expect(next()).toBe('/settings');

  forget();
  const closed = await world('closed');
  await nobodys(closed.fake);
  expect(ways(HAVE).length).toBeGreaterThan(0);
  expect(ways('Register')).toEqual([]);
  expect(page()).toContain(CLOSED_WORDS);

  forget();
  const third = await world();
  open(third.fake, '/register');
  await formReady();
  await press(DISCORD);
  await shows(WAITING);
  await formReady();
  expect(window.location.pathname).toBe('/register');
  expect(unknownHeading()).toBeNull();
}, LIMIT);

test("4. what waits is said on both pages, and Don't connect it ends it", async () => {
  const { fake, demo } = await world();
  await nobodys(fake);
  await follow(HAVE);
  await shows(WAITING);
  await screen.findByRole('button', { name: DONT }, WAIT);
  expect(providerButtons()).toEqual([]);

  leave();
  open(fake, '/register');
  await formReady();
  await shows(WAITING);
  expect(providerButtons()).toEqual([]);
  await press(DONT);
  await waitFor(() => expect(page()).not.toContain(WAITING), WAIT);
  expect(await screen.findByRole('button', { name: DISCORD }, WAIT)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: BLUESKY })).toBeInTheDocument();

  leave();
  open(fake);
  await screen.findByRole('button', { name: DISCORD }, WAIT);
  expect(page()).not.toContain(WAITING);
  await signInByCode(fake, demo.me);
  await settle(1_000);
  expect(fake.connectionsOf(demo.me)).toEqual([]);
}, LIMIT);

test('5. signing in by code connects what waited, and it signs in from then on', async () => {
  const { fake, demo } = await world();
  await nobodys(fake);
  await follow(HAVE);
  const heard = listen();
  await signInByCode(fake, demo.me);
  await waitFor(() => expect(fake.connectionsOf(demo.me)).toEqual([{ provider: 'discord', subject: 'test-discord' }]), WAIT);
  await waitFor(() => expect(heard.status(NOW_CONNECTED), 'said in a status').toBe(true), WAIT);
  heard.stop();

  leave();
  await fake.signOut();
  open(fake);
  await press(DISCORD);
  await waitFor(async () => expect((await fake.session()).account).toBe(demo.me), WAIT);
}, LIMIT);

test('6. registering connects what waited to the new account', async () => {
  const { fake, demo } = await world();
  await nobodys(fake);
  await follow('Register');
  await register();
  await waitFor(async () => expect((await fake.session()).account).not.toBeNull(), SENT);
  const made = (await fake.session()).account!;
  expect(made).not.toBe(demo.me);
  await waitFor(() => expect(fake.connectionsOf(made)).toEqual([{ provider: 'discord', subject: 'test-discord' }]), WAIT);
}, LIMIT);

test('7. signing in from another browser connects nothing', async () => {
  const { fake, demo } = await world();
  await nobodys(fake);
  await follow(HAVE);
  await shows(WAITING);
  forget();
  open(fake);
  await signInByCode(fake, demo.me);
  await settle(1_000);
  expect(fake.connectionsOf(demo.me)).toEqual([]);
}, LIMIT);

test('8. an hour on, nothing waits and nothing is connected', async () => {
  const { fake, demo } = await world();
  await nobodys(fake);
  await follow(HAVE);
  await shows(WAITING);
  leave();
  fake.clock.advance(61 * 60_000);

  open(fake, '/register');
  await formReady();
  await screen.findByRole('button', { name: DISCORD }, WAIT);
  expect(page()).not.toContain(WAITING);

  leave();
  open(fake);
  await screen.findByRole('button', { name: DISCORD }, WAIT);
  expect(page()).not.toContain(WAITING);
  await signInByCode(fake, demo.me);
  await settle(1_000);
  expect(fake.connectionsOf(demo.me)).toEqual([]);
}, LIMIT);

test('9. a player who has another is signed in and told, and the first stands', async () => {
  const { fake, demo } = await world();
  fake.seed.connection(demo.me, 'discord', 'first-discord');
  await nobodys(fake);
  await follow(HAVE);
  const heard = listen();
  await signInByCode(fake, demo.me);
  await waitFor(() => expect(heard.either('Your account already has a Discord account connected. Disconnect it first.')).toBe(true), WAIT);
  heard.stop();
  expect((await fake.session()).account).toBe(demo.me);
  expect(fake.connectionsOf(demo.me)).toEqual([{ provider: 'discord', subject: 'first-discord' }]);
}, LIMIT);

test('10. canceled there, or no answer, is said with the email form at hand', async () => {
  const canceled = await world();
  canceled.fake.seed.provider('discord', 'canceled');
  open(canceled.fake);
  await press(DISCORD);
  await alerted('Signing in with Discord was canceled.');
  expect(window.location.pathname).toBe('/sign-in');
  expect(screen.getByLabelText('Email address')).toBeInTheDocument();
  expect((await canceled.fake.session()).signedIn).toBe(false);

  for (const path of ['/sign-in', '/register']) {
    forget();
    const down = await world();
    down.fake.seed.provider('discord', 'down');
    open(down.fake, path);
    await press(DISCORD);
    await alerted(DOWN);
    await settle();
    expect(window.location.pathname).toBe(path);
  }
}, LIMIT);

test('11. a suspended player meets the locked screen, as with a code', async () => {
  const { fake, demo } = await world();
  fake.seed.connection(demo.me, 'discord', 'test-discord');
  fake.seed.bar(demo.me, UNTIL);
  open(fake);
  await press(DISCORD);
  expect(await screen.findByRole('heading', { level: 1, name: 'This account is suspended' }, WAIT)).toBeInTheDocument();
  expect(screen.getByText(SUSPENDED)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Reach a person' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Use another address' })).toBeInTheDocument();
  expect((await fake.session()).signedIn).toBe(false);
}, LIMIT);

test('13. the link in the email connects what waited, as the code does', async () => {
  const { fake, demo } = await world();
  await nobodys(fake);
  await follow(HAVE);
  await userEvent.type(await screen.findByLabelText('Email address', {}, WAIT), DEMO);
  await userEvent.click(screen.getByRole('button', { name: 'Send a code' }));
  await screen.findByLabelText('Code from the email', {}, WAIT);

  /* The link opens in a new tab of the same browser, where it signs in by itself. */
  leave();
  open(fake, `/sign-in#token_hash=${TEST_LINK}`);
  const heard = listen();
  await waitFor(async () => expect((await fake.session()).account).toBe(demo.me), SENT);
  await waitFor(() => expect(fake.connectionsOf(demo.me)).toEqual([{ provider: 'discord', subject: 'test-discord' }]), WAIT);
  await waitFor(() => expect(heard.status(NOW_CONNECTED), 'said in a status').toBe(true), WAIT);
  heard.stop();

  leave();
  await fake.signOut();
  open(fake);
  await press(DISCORD);
  await waitFor(async () => expect((await fake.session()).account).toBe(demo.me), WAIT);
}, LIMIT);

test('14. a session that was there before the answer came never claims', async () => {
  const { fake, demo } = await world();
  /* The provider's answer is made for the signed-out page, and held back until the session is there. */
  const finish = fake.finishProvider.bind(fake);
  let release = (): void => undefined;
  const gate = new Promise<void>((r) => { release = r; });
  const answers: ReturnType<Fake['finishProvider']>[] = [];
  vi.spyOn(fake, 'finishProvider').mockImplementation(async (...args) => {
    const answer = finish(...args);
    answers.push(answer);
    await gate;
    return answer;
  });
  open(fake);
  await press(DISCORD);
  await waitFor(() => expect(answers).toHaveLength(1), WAIT);
  expect(await answers[0]!).toMatchObject({ ok: true, value: { unknown: { provider: 'discord' } } });

  await act(async () => { fake.signInAs(demo.me); });
  await settle();
  await act(async () => { release(); });
  await settle(1_000);
  expect((await fake.session()).account).toBe(demo.me);
  expect(fake.connectionsOf(demo.me)).toEqual([]);

  leave();
  open(fake, '/');
  expect(await screen.findByRole('heading', { level: 1, name: 'Index' }, WAIT)).toBeInTheDocument();
  await settle(1_000);
  expect(fake.connectionsOf(demo.me)).toEqual([]);
}, LIMIT);

/**
 * The app over the same instance listing no provider. The app takes the instance from its module, frozen there, so the module is
 * read afresh with that one object left open, and the app and the fake are read after it.
 */
async function withNoProviders() {
  vi.resetModules();
  const freeze = Object.freeze.bind(Object);
  const spy = vi.spyOn(Object, 'freeze').mockImplementation(<T,>(o: T): Readonly<T> =>
    (o !== null && typeof o === 'object' && (o as { key?: unknown }).key === 'divided-world' ? o : freeze(o)));
  const { instance: fresh } = await import('../../instances/divided-world/index.ts');
  spy.mockRestore();
  (fresh as unknown as { providers: readonly string[] }).providers = [];
  const lib = await import('@testing-library/react');
  const { App: FreshApp } = await import('./App.tsx');
  const fakes = await import('../../engine/ui/data/fake.ts');
  const demos = await import('./demo.ts');
  const { fallbackSettings: base } = await import('./data/settings.ts');
  const fake = fakes.createFake({ instance: fresh, settings: base });
  const demo = demos.seedDemo(fake);
  return { lib, App: FreshApp, fake, demo };
}

test('12. an instance with no providers has neither button nor the words [holds]', async () => {
  const { lib, App: Bare, fake } = await withNoProviders();
  await fake.signOut();
  const buttons = () => lib.screen.queryAllByRole('button', { name: /^Continue with /u });

  window.history.pushState(null, '', '/sign-in');
  lib.render(<Bare api={fake} />);
  await lib.screen.findByRole('button', { name: 'Send a code' }, WAIT);
  await settle();
  expect(buttons()).toEqual([]);
  expect(page()).not.toContain(OR);

  lib.cleanup();
  sessionStorage.clear();
  window.history.pushState(null, '', '/register');
  lib.render(<Bare api={fake} />);
  await lib.screen.findByRole('button', { name: 'Submit application' }, WAIT);
  await settle();
  expect(buttons()).toEqual([]);
  expect(page()).not.toContain(AT_REGISTER);
  expect(page()).not.toContain(OR);
  lib.cleanup();
}, LIMIT);
