/**
 * Acceptance for Task 4 of docs/plans/2027-01-01-profiles-and-people-plan.md, cases 2 to 7: reporting a profile, on the screens.
 * `<App api={fake} />` over the demo world: Spritey is `demo.other`'s, the reporter is `demo.me`, and an admin is a third account. Every step
 * is a player's or an admin's own; the fake is signed in as each in turn and the page drawn anew.
 *
 * Two API methods of the plan's, `reportProfile` and `decideProfileReport`, are watched to see that nothing is sent. Main has neither, so each
 * is reached by a narrow cast that first fails by assertion while it is absent.
 *
 * Not decided by the Spec, so not asserted: where on the profile the button stands; the words that ask for a section or a part; what the page
 * says after a decision beyond that it was decided; whether "Take down" is a checkbox or a radio; how "Changed since" is placed, beyond that
 * it is not the title's; the words of the Alert under its line and of My log's other lines; and the Alert for a put-back.
 */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFake, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo, type Demo } from './demo.ts';

const WAIT = { timeout: 5_000 };
const LIMIT = 60_000;
const TITLE = 'Duke of Spoons';
const SIGNATURE = 'I collect teaspoons.';
const NEXT = 'Only forks from now on.';
const SENT = "Sent. An admin will read it, and we'll email you when they have. Nothing changes on the board.";

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

interface World { readonly fake: Fake; readonly demo: Demo; readonly admin: string }

/** Whitespace collapsed and straight apostrophes. */
const plain = (s: string | null | undefined) => (s ?? '').replace(/\s+/gu, ' ').replace(/’/gu, "'").trim();
const page = () => plain(document.body.textContent);

async function world(): Promise<World> {
  const fake = createFake({ instance, settings: { ...fallbackSettings, registrationMode: 'open' } });
  const demo = seedDemo(fake);
  const admin = fake.seed.account('an-admin', { admin: true, seasoned: true });
  fake.signInAs(demo.other);
  await write(fake, demo, TITLE, SIGNATURE);
  return { fake, demo, admin };
}

/** The signed-in player saves Spritey's title and signature. */
async function write(fake: Fake, demo: Demo, title: string, signature: string): Promise<void> {
  const answer = await fake.setProfile(demo.characters.spritey, title, signature, 'default');
  expect(answer.ok).toBe(true);
}

/** Signs in as an account and draws a page anew. */
function visit(w: World, account: string, path: string): void {
  cleanup();
  w.fake.signInAs(account);
  window.history.pushState(null, '', path);
  render(<App api={w.fake} />);
}

const profile = async (w: World, account: string, id: string, name: string) => {
  visit(w, account, `/c/${id}`);
  await screen.findByRole('heading', { level: 1, name }, WAIT);
};
const spriteyProfile = (w: World, account: string) => profile(w, account, w.demo.characters.spritey, 'Spritey');

/** A method of the plan's on the fake, watched; it fails by assertion while the fake has none. */
function watch(fake: Fake, method: 'reportProfile' | 'decideProfileReport') {
  const api = fake as unknown as Record<string, (...args: unknown[]) => unknown>;
  expect(typeof api[method], `the fake has no ${method}`).toBe('function');
  return vi.spyOn(api, method);
}

const reportButton = () => screen.queryByRole('button', { name: 'Report to admins' });

async function openDialog(w: World): Promise<HTMLElement> {
  await spriteyProfile(w, w.demo.me);
  await userEvent.click(await screen.findByRole('button', { name: 'Report to admins' }, WAIT));
  return screen.findByRole('dialog', { name: /Report to admins/u }, WAIT);
}

/** The reporter reports Spritey's profile. */
async function report(w: World): Promise<void> {
  const dialog = await openDialog(w);
  await userEvent.click(within(dialog).getAllByRole('radio')[0]!);
  await userEvent.click(within(dialog).getByRole('button', { name: /Send/u }));
  await waitFor(() => expect(plain(dialog.textContent)).toContain(SENT), WAIT);
}

/** A group of the reports screen: everything under its heading, and no other group's. */
async function group(name: RegExp): Promise<HTMLElement> {
  const head = await screen.findByRole('heading', { name }, WAIT);
  let el: HTMLElement = head;
  while (el.parentElement && el.parentElement.getElementsByTagName(head.tagName).length === 1) el = el.parentElement;
  return el;
}
const reported = () => group(/^Reported profiles/u);
const takenDown = () => group(/^Taken off profiles/u);

async function adminPage(w: World): Promise<void> {
  visit(w, w.admin, '/admin/reports');
  await screen.findByRole('heading', { level: 1, name: 'Reports to admins' }, WAIT);
}

async function outcome(within_: HTMLElement, name: RegExp): Promise<void> {
  const control = within(within_).queryByRole('checkbox', { name }) ?? within(within_).getByRole('radio', { name });
  await userEvent.click(control);
}

const decideButton = (el: HTMLElement) => within(el).getByRole('button', { name: /^Decide/u });

/** Reported, then the signature taken off by the admin. */
async function takeSignature(w: World): Promise<void> {
  await report(w);
  await adminPage(w);
  const el = await reported();
  await userEvent.click(await within(el).findByRole('checkbox', { name: /Signature/u }, WAIT));
  await outcome(el, /^Take down/u);
  await userEvent.click(decideButton(el));
  await waitFor(() => expect(screen.getAllByRole('status').map((s) => plain(s.textContent)).join(' ')).toMatch(/decided/iu), WAIT);
}

test('2. another player\'s character has Report to admins; one\'s own, a Mod Bot and the stand-in have none', async () => {
  const w = await world();
  await spriteyProfile(w, w.demo.me);
  expect(await screen.findByRole('button', { name: 'Report to admins' }, WAIT)).toBeInTheDocument();

  await profile(w, w.demo.me, w.demo.characters.pipewrench, 'Pipewrench');
  expect(reportButton()).toBeNull();

  const bot = w.fake.seed.staff('acc-bot', 'Testbot', 'mod');
  await profile(w, w.demo.me, bot, 'Testbot');
  expect(reportButton()).toBeNull();

  w.fake.signInAs(w.demo.me);
  w.fake.seed.cards(w.demo.me, { whodunnit: 1 });
  const post = w.fake.seed.post(w.demo.thread, w.demo.characters.spritey, 'Guess who.');
  expect((await w.fake.playCard('whodunnit', w.demo.characters.pipewrench, post, {}, '')).ok).toBe(true);
  const standIn = (await w.fake.act(post))!.character!;
  expect(standIn).not.toBe(w.demo.characters.spritey);
  visit(w, w.demo.me, `/c/${standIn}`);
  await screen.findByText(/This is a stand-in/u, undefined, WAIT);
  expect(reportButton()).toBeNull();
}, LIMIT);

test('3. the dialog lists the code\'s sections and, sent, says what a post\'s report says', async () => {
  const w = await world();
  const dialog = await openDialog(w);
  expect(within(dialog).getAllByRole('radio').length).toBeGreaterThan(1);
  const sent = watch(w.fake, 'reportProfile');
  await userEvent.click(within(dialog).getByRole('button', { name: /Send/u }));
  await waitFor(() => expect(plain(dialog.textContent)).toMatch(/choose/iu), WAIT);
  expect(sent).not.toHaveBeenCalled();
  await userEvent.click(within(dialog).getAllByRole('radio')[0]!);
  await userEvent.click(within(dialog).getByRole('button', { name: /Send/u }));
  await waitFor(() => expect(plain(dialog.textContent)).toContain(SENT), WAIT);
  expect(sent).toHaveBeenCalledTimes(1);
}, LIMIT);

test('4. the admin\'s page shows the reported parts, and "Changed since" once one has changed', async () => {
  const w = await world();
  await report(w);
  await adminPage(w);
  let el = await reported();
  const name = await within(el).findByRole('link', { name: 'Spritey' }, WAIT);
  expect(name).toHaveAttribute('href', `/c/${w.demo.characters.spritey}`);
  expect(within(el).getByRole('checkbox', { name: /Title/u })).toBeInTheDocument();
  expect(within(el).getByRole('checkbox', { name: /Signature/u })).toBeInTheDocument();
  expect(plain(el.textContent)).toContain(TITLE);
  expect(plain(el.textContent)).toContain(SIGNATURE);
  expect(plain(el.textContent)).not.toMatch(/changed since/iu);

  w.fake.signInAs(w.demo.other);
  await write(w.fake, w.demo, TITLE, NEXT);
  await adminPage(w);
  el = await reported();
  await within(el).findByRole('checkbox', { name: /Signature/u }, WAIT);
  expect(plain(el.textContent).match(/changed since/giu)).toHaveLength(1);
  expect(plain(el.textContent)).toContain(SIGNATURE);
  /* The mark is not the title's: the largest block that holds the title's box and not the signature's does not say it. */
  const other = within(el).getByRole('checkbox', { name: /Signature/u });
  let block: HTMLElement = within(el).getByRole('checkbox', { name: /Title/u });
  while (block.parentElement && !block.parentElement.contains(other)) block = block.parentElement;
  expect(plain(block.textContent)).not.toMatch(/changed since/iu);
}, LIMIT);

test('5. Take down with Signature checked empties it alone and lists it; with nothing checked it asks for a part', async () => {
  const w = await world();
  await report(w);
  await adminPage(w);
  const el = await reported();
  await within(el).findByRole('checkbox', { name: /Signature/u }, WAIT);
  const sent = watch(w.fake, 'decideProfileReport');
  const asks = () => (page().match(/\bparts?\b/giu) ?? []).length;
  await outcome(el, /^Take down/u);
  const before = asks();
  await userEvent.click(decideButton(el));
  await waitFor(() => expect(asks()).toBeGreaterThan(before), WAIT);
  expect(sent).not.toHaveBeenCalled();

  await userEvent.click(within(el).getByRole('checkbox', { name: /Signature/u }));
  await userEvent.click(decideButton(el));
  await waitFor(() => expect(screen.getAllByRole('status').map((s) => plain(s.textContent)).join(' ')).toMatch(/decided/iu), WAIT);
  const down = await takenDown();
  await within(down).findByRole('button', { name: /Put back/u }, WAIT);
  expect(plain(down.textContent)).toContain('Spritey');

  await spriteyProfile(w, w.demo.me);
  await waitFor(() => expect(page()).toContain(TITLE), WAIT);
  expect(page()).not.toContain(SIGNATURE);
}, LIMIT);

test('6. the player has the Alert and the log line, and writes a new signature that shows at once', async () => {
  const w = await world();
  await takeSignature(w);

  visit(w, w.demo.other, '/alerts');
  const line = "An admin took something off Spritey's profile";
  const row = await waitFor(() => {
    const found = screen.getAllByRole('listitem').find((li) => plain(li.textContent).includes(line));
    expect(found, 'no Alert for the take-down').toBeDefined();
    return found!;
  }, WAIT);
  expect(within(row).getAllByRole('link').map((a) => a.getAttribute('href'))).toContain('/characters/edit');

  visit(w, w.demo.other, '/log');
  await waitFor(() => expect(page()).toContain("An admin took Signature off Spritey's profile (code of conduct)."), WAIT);

  visit(w, w.demo.other, '/characters/edit');
  const box = await screen.findByRole('textbox', { name: 'Signature' }, WAIT);
  expect(box).toHaveValue('');
  await userEvent.type(box, NEXT);
  await userEvent.click(screen.getByRole('button', { name: 'Save the profile' }));
  await waitFor(() => expect(page()).toContain('Profile saved.'), WAIT);

  await spriteyProfile(w, w.demo.me);
  await waitFor(() => expect(page()).toContain(NEXT), WAIT);
}, LIMIT);

test('7. Put back returns the signature and the row goes', async () => {
  const w = await world();
  await takeSignature(w);
  const down = await takenDown();
  await userEvent.click(await within(down).findByRole('button', { name: /Put back/u }, WAIT));
  await waitFor(async () => expect(within(await takenDown()).queryByRole('button', { name: /Put back/u })).toBeNull(), WAIT);
  expect(plain((await takenDown()).textContent)).not.toContain('Spritey');

  await spriteyProfile(w, w.demo.me);
  await waitFor(() => expect(page()).toContain(SIGNATURE), WAIT);
}, LIMIT);

test('7. where the player has written a new one first, the row is gone already', async () => {
  const w = await world();
  await takeSignature(w);
  const down = await takenDown();
  await within(down).findByRole('button', { name: /Put back/u }, WAIT);

  w.fake.signInAs(w.demo.other);
  await write(w.fake, w.demo, TITLE, NEXT);
  await adminPage(w);
  const after = await takenDown();
  expect(within(after).queryByRole('button', { name: /Put back/u })).toBeNull();
  expect(plain(after.textContent)).not.toContain('Spritey');
}, LIMIT);
