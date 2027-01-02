/**
 * Acceptance for Task 7 of docs/plans/2027-01-01-profiles-and-people-plan.md, cases 7 to 9: the buddy button, the Buddies row, the Alert
 * and its switch. `<App api={fake} />` over a small world of this file's own: the demo player plays Pipewrench and Mrs. Hooligan, another
 * player plays Spritey. Every buddy is added by pressing the profile's button.
 * Not asserted, as the Spec leaves it: where the button stands on the page, the Buddies row's place among the rows, the Alert link's words,
 * and the fake's answers to addBuddy and removeBuddy.
 */
import { cleanup, render, screen, waitFor, within, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFake, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';

const WAIT = { timeout: 5_000 };
const LIMIT = 60_000;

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

/** A fresh load of a page; what the browser keeps (the HUD's character among it) stays. */
function draw(fake: Fake, path: string): void {
  cleanup();
  window.history.pushState(null, '', path);
  render(<App api={fake} />);
}

const heading = (name: string) => screen.findByRole('heading', { level: 1, name }, WAIT);
const swap = () => screen.findByRole('combobox', { name: /^(Swap mask|Posting as)$/u }, WAIT) as Promise<HTMLSelectElement>;
const addTo = (name: string) => new RegExp(`^Add to ${name.replace('.', '\\.')}['’]s buddies$`, 'u');
const removeFrom = (name: string) => new RegExp(`^Remove from ${name.replace('.', '\\.')}['’]s buddies$`, 'u');
const anyBuddyButton = /^(Add to|Remove from) .+ buddies$/u;

/** Puts a character in the HUD, as its player does; the browser keeps the choice. */
async function wear(id: string): Promise<void> {
  await userEvent.selectOptions(await swap(), id);
  await waitFor(async () => expect((await swap()).value).toBe(id), WAIT);
}

/** On `id`'s profile, presses the button that adds it to Pipewrench's buddies, and waits for it to turn. */
async function add(fake: Fake, through: string, id: string): Promise<void> {
  draw(fake, `/c/${id}`);
  await wear(through);
  await userEvent.click(await screen.findByRole('button', { name: addTo('Pipewrench') }, WAIT));
  await screen.findByRole('button', { name: removeFrom('Pipewrench') }, WAIT);
}

const buddiesRow = () => screen.queryByRole('rowheader', { name: 'Buddies' })?.closest('tr') ?? null;
async function findBuddiesRow(): Promise<HTMLElement> {
  const head = await screen.findByRole('rowheader', { name: 'Buddies' }, WAIT);
  return head.closest('tr')!;
}

test('7. the button adds and removes, names the HUD\'s character, and is not on that character\'s own profile', async () => {
  const { fake, pipewrench, hooligan, spritey } = world();
  draw(fake, `/c/${spritey}`);
  await heading('Spritey');
  await wear(pipewrench);
  await userEvent.click(await screen.findByRole('button', { name: addTo('Pipewrench') }, WAIT));
  await screen.findByRole('button', { name: removeFrom('Pipewrench') }, WAIT);
  expect(screen.queryByRole('button', { name: addTo('Pipewrench') })).toBeNull();

  await userEvent.selectOptions(await swap(), hooligan);
  await screen.findByRole('button', { name: addTo('Mrs. Hooligan') }, WAIT);
  expect(screen.queryByRole('button', { name: removeFrom('Pipewrench') })).toBeNull();
  await userEvent.selectOptions(await swap(), pipewrench);
  await screen.findByRole('button', { name: removeFrom('Pipewrench') }, WAIT);

  draw(fake, `/c/${pipewrench}`);
  await heading('Pipewrench');
  const row = await findBuddiesRow();
  expect(within(row).getByRole('link', { name: 'Spritey' })).toHaveAttribute('href', `/c/${spritey}`);
  await wear(pipewrench);
  await settle();
  expect(screen.queryByRole('button', { name: anyBuddyButton })).toBeNull();

  draw(fake, `/c/${spritey}`);
  await userEvent.click(await screen.findByRole('button', { name: removeFrom('Pipewrench') }, WAIT));
  await screen.findByRole('button', { name: addTo('Pipewrench') }, WAIT);
  draw(fake, `/c/${pipewrench}`);
  await heading('Pipewrench');
  await settle();
  expect(buddiesRow()).toBeNull();
}, LIMIT);

test('8. with 14 buddies the row has 12 and "and 2 more", which shows the rest and takes focus there', async () => {
  const { fake, other, pipewrench } = world();
  const names = Array.from({ length: 14 }, (_, i) => `Buddy ${String(i + 1).padStart(2, '0')}`);
  const ids = names.map((name, i) => fake.seed.character(other, name, 'jabroni', { at: Date.parse('2026-10-02T12:00:00Z') + i * 1000 }));
  for (const id of ids) await add(fake, pipewrench, id);

  draw(fake, `/c/${pipewrench}`);
  await heading('Pipewrench');
  const row = await findBuddiesRow();
  const shown = () => within(row).queryAllByRole('link').map(words);
  expect(shown()).toEqual(names.slice(0, 12));
  await userEvent.click(within(row).getByRole('button', { name: 'and 2 more' }));
  await waitFor(() => expect(shown()).toEqual(names), WAIT);
  expect(screen.queryByRole('button', { name: 'and 2 more' })).toBeNull();
  await waitFor(() => expect(document.activeElement).toBe(within(row).getByRole('link', { name: 'Buddy 13' })), WAIT);
}, LIMIT);

test('9. the other player\'s Alerts says who added them, and the switch for it is off', async () => {
  const { fake, other, pipewrench, spritey } = world();
  await add(fake, pipewrench, spritey);
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  fake.signInAs(other);

  draw(fake, '/alerts');
  await heading('Alerts');
  const said = 'Pipewrench added Spritey as a buddy';
  await waitFor(() => expect(screen.queryAllByRole('listitem').map(words).join(' | ')).toContain(said), WAIT);
  const row = screen.getAllByRole('listitem').find((li) => words(li).includes(said))!;
  expect(within(row).getAllByRole('link').map((l) => l.getAttribute('href'))).toContain(`/c/${pipewrench}`);

  draw(fake, '/settings?section=notifications');
  const toggle = await screen.findByRole('switch', { name: 'A character adds yours as a buddy' }, WAIT);
  expect(toggle).not.toBeChecked();
}, LIMIT);
