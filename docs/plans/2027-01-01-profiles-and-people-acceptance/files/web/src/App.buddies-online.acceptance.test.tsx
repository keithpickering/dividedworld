/**
 * Acceptance for Task 8 of docs/plans/2027-01-01-profiles-and-people-plan.md, cases 6 and 7: the buddies online box on the index.
 * `<App api={fake} />` over a small world of this file's own: the demo player plays Pipewrench and Mrs. Hooligan, another player plays
 * Spritey. The buddy is added by pressing the profile's button (Task 7); Spritey is online once its player's own heartbeat has been sent.
 * "Its box" is the smallest element around the heading that holds a link or the line saying none are online.
 * Not asserted, as the Spec leaves it: the box's look, and what it shows before its first answer or once its polls stop answering.
 */
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFake, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';

const WAIT = { timeout: 5_000 };
const LIMIT = 60_000;
const NONE = 'No buddies online right now.';
const BOX = /^Pipewrench['’]s buddies online$/u;
const ANY = /buddies online$/u;

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { vi.restoreAllMocks(); });

const settle = (ms = 300) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const words = (el: Element) => (el.textContent ?? '').replace(/\s+/gu, ' ').trim();

function world() {
  const fake = createFake({ instance, settings: fallbackSettings });
  const t0 = Date.parse('2026-10-01T12:00:00Z');
  fake.seed.season({ number: 1, startsAt: '2026-10-01T00:00:00Z' });
  const me = fake.seed.account('buddy-player', { seasoned: true });
  const other = fake.seed.account('buddy-other', { seasoned: true });
  const pipewrench = fake.seed.character(me, 'Pipewrench', 'heel', { at: t0 });
  const hooligan = fake.seed.character(me, 'Mrs. Hooligan', 'face', { at: t0 + 1000 });
  const spritey = fake.seed.character(other, 'Spritey', 'jabroni', { at: t0 + 2000 });
  fake.signInAs(me);
  return { fake, me, other, pipewrench, hooligan, spritey };
}

function draw(fake: Fake, path: string): void {
  cleanup();
  window.history.pushState(null, '', path);
  render(<App api={fake} />);
}

const swap = () => screen.findByRole('combobox', { name: /^(Swap mask|Posting as)$/u }, WAIT) as Promise<HTMLSelectElement>;

/** Puts a character in the HUD, as its player does; the browser keeps the choice. */
async function wear(id: string): Promise<void> {
  await userEvent.selectOptions(await swap(), id);
  await waitFor(async () => expect((await swap()).value).toBe(id), WAIT);
}

async function addSpritey(fake: Fake, pipewrench: string, spritey: string): Promise<void> {
  draw(fake, `/c/${spritey}`);
  await wear(pipewrench);
  await userEvent.click(await screen.findByRole('button', { name: /^Add to Pipewrench['’]s buddies$/u }, WAIT));
  await screen.findByRole('button', { name: /^Remove from Pipewrench['’]s buddies$/u }, WAIT);
}

/** Spritey's player polls the index as Spritey, as their open tab would. */
async function online(fake: Fake, me: string, other: string, spritey: string): Promise<void> {
  fake.signInAs(other);
  await fake.here({ kind: 'index' }, spritey);
  fake.signInAs(me);
}

const onlineHeading = () => screen.findByRole('heading', { name: 'Who is online' }, WAIT);

function boxOf(heading: HTMLElement): HTMLElement {
  let el: HTMLElement = heading;
  while (within(el).queryAllByRole('link').length === 0 && !words(el).includes(NONE)) el = el.parentElement!;
  expect(within(el).queryByRole('heading', { name: 'Who is online' }), 'the box is not one of its own').toBeNull();
  return el;
}

test('6. the box follows Who is online and names the buddy; says when none is online; and is not there with no buddies', async () => {
  const { fake, me, other, pipewrench, spritey } = world();
  draw(fake, '/');
  await onlineHeading();
  await wear(pipewrench);
  await settle();
  expect(screen.queryByRole('heading', { name: ANY })).toBeNull();

  await addSpritey(fake, pipewrench, spritey);
  draw(fake, '/');
  const none = await screen.findByRole('heading', { name: BOX }, WAIT);
  await waitFor(() => expect(words(boxOf(none))).toContain(NONE), WAIT);
  expect(within(boxOf(none)).queryByRole('link', { name: 'Spritey' })).toBeNull();

  cleanup();
  await online(fake, me, other, spritey);
  draw(fake, '/');
  const who = await onlineHeading();
  const box = await screen.findByRole('heading', { name: BOX }, WAIT);
  expect(who.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  await waitFor(() => expect(within(boxOf(box)).getByRole('link', { name: 'Spritey' })).toHaveAttribute('href', `/c/${spritey}`), WAIT);
  expect(words(boxOf(box))).not.toContain(NONE);
}, LIMIT);

test('7. changing the HUD\'s character to one with no buddies takes the box away', async () => {
  const { fake, me, other, pipewrench, hooligan, spritey } = world();
  await addSpritey(fake, pipewrench, spritey);
  cleanup();
  await online(fake, me, other, spritey);
  draw(fake, '/');
  await screen.findByRole('heading', { name: BOX }, WAIT);
  await wear(hooligan);
  await waitFor(() => expect(screen.queryByRole('heading', { name: ANY })).toBeNull(), WAIT);
  await settle();
  expect(screen.queryByRole('heading', { name: ANY })).toBeNull();
  expect(screen.getByRole('heading', { name: 'Who is online' })).toBeInTheDocument();
}, LIMIT);
