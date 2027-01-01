/**
 * Acceptance for Task 2 of docs/plans/2027-01-01-profiles-and-people-plan.md: cases 9 to 12, the screens. The Members link, the page /members and the
 * profile's "Last active" row. `<App api={fake} />` over the demo world, signed in as the demo player.
 * Not asserted, because the Spec leaves it undecided: a row's group, the pager's words, the direction `aria-sort` names, whether the Character head's
 * address says sort=name, and how "Never" is given to a screen reader (words in the row, or a label or title on the dash).
 */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFake, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo, type Demo } from './demo.ts';

const WAIT = { timeout: 4_000 };
const LIMIT = 30_000;
const HOUR = 3_600_000;
const SEPTEMBER = Date.parse('2026-09-15T12:00:00Z');
/** "3 hours ago" in the words the board writes it with (`Ago` writes "3 hr ago"). */
const AGO = /\b3 (?:hr|hours) ago\b/u;

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { vi.restoreAllMocks(); });

const words = (el: Element) => (el.textContent ?? '').replace(/\s+/gu, ' ').trim();

function world(): { fake: Fake; demo: Demo } {
  const fake = createFake({ instance, settings: fallbackSettings });
  const demo = seedDemo(fake);
  fake.signInAs(demo.me);
  return { fake, demo };
}

/**
 * The demo's four members (Mrs. Hooligan, Pipewrench, Spritey, The Director) and two more: Gloomba, who has done nothing, and aardvark, who
 * waits in the Pound. Beside them a character waiting to debut and the developer persona, who are not members.
 */
async function six(): Promise<{ fake: Fake; demo: Demo; gloomba: string; aardvark: string }> {
  const { fake, demo } = world();
  const gloomba = fake.seed.character(demo.me, 'Gloomba', 'face', { at: SEPTEMBER });
  const aardvark = fake.seed.character(demo.other, 'aardvark', 'heel', { at: SEPTEMBER });
  fake.seed.character(demo.other, 'Not Yet', 'heel', { debuted: false });
  fake.seed.update({ title: 'Hello', body: 'A word from the developer.' });
  fake.signInAs(demo.other);
  const gone = await fake.giveUp(aardvark);
  expect(gone.ok, 'giving up').toBe(true);
  fake.signInAs(demo.me);
  return { fake, demo, gloomba, aardvark };
}

function at(path: string, fake: Fake): void {
  window.history.pushState(null, '', path);
  render(<App api={fake} />);
}

const nav = () => screen.getByRole('navigation', { name: 'Main' });

async function membersPage(fake: Fake, path = '/members'): Promise<void> {
  at(path, fake);
  await screen.findByRole('heading', { level: 1, name: 'Members' }, WAIT);
  await screen.findByRole('columnheader', { name: 'Character' }, WAIT);
}

const head = (name: string) => screen.getByRole('columnheader', { name });
/** The head whose order is in force has aria-sort; the other two have none. */
function inForce(name: string): void {
  for (const other of ['Character', 'Joined', 'Posts']) {
    const said = head(other).getAttribute('aria-sort') ?? 'none';
    if (other === name) expect(said, `${other} says it is in force`).not.toBe('none');
    else expect(said, `${other} is not in force`).toBe('none');
  }
}

/** The names linked to profiles in the member table's rows, in order. */
const names = () => within(head('Character').closest('table')!).getAllByRole('link')
  .filter((a) => a.getAttribute('href')?.startsWith('/c/')).map(words);

const rowOf = (name: string) => screen.getByRole('link', { name }).closest('tr')!;

/** Whether the row gives "Never" to a reader: as words, or as the label or title of what it shows. */
const never = (row: Element) => words(row).includes('Never') || row.querySelector('[aria-label="Never"], [title="Never"]') !== null;

test('9. Signed in, the boards bar has Members directly before Search', async () => {
  const { fake } = world();
  at('/', fake);
  await waitFor(() => expect(within(nav()).queryByRole('link', { name: 'Members' })).not.toBeNull(), WAIT);
  const links = within(nav()).getAllByRole('link');
  const where = links.findIndex((a) => words(a) === 'Members');
  expect(links[where]!.getAttribute('href')).toBe('/members');
  expect(words(links[where + 1]!)).toBe('Search');
}, LIMIT);

test('9. Signed out there is no such link, and /members is the front door', async () => {
  const { fake } = world();
  /* Signed in first, so that the page is known to exist: signed out it must not be it. */
  await membersPage(fake);
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  await fake.signOut();

  /* The front door, as the Index draws it for a visitor. */
  at('/', fake);
  await screen.findAllByRole('link', { name: 'Sign in' }, WAIT);
  await waitFor(() => expect(screen.queryAllByRole('heading').length).toBeGreaterThan(1), WAIT);
  expect(screen.queryByRole('link', { name: 'Members' })).toBeNull();
  const door = screen.getAllByRole('heading').map(words);
  cleanup();

  at('/members', fake);
  await waitFor(() => expect(screen.getAllByRole('heading').map(words)).toEqual(door), WAIT);
  expect(screen.queryByRole('heading', { name: 'Members' })).toBeNull();
  expect(screen.queryByRole('columnheader', { name: 'Character' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Members' })).toBeNull();
}, LIMIT);

test('10. The page says how many, and each row has the name, month, posts and last active', async () => {
  const { fake, demo, gloomba, aardvark } = await six();
  fake.seed.post(demo.thread, demo.characters.spritey, 'Still here.', { at: fake.clock.now() - 3 * HOUR });
  await membersPage(fake);
  await waitFor(() => expect(words(document.body)).toContain('6 members'), WAIT);
  expect(screen.getByRole('link', { name: 'Spritey' }).getAttribute('href')).toBe(`/c/${demo.characters.spritey}`);
  expect(screen.getByRole('link', { name: 'Gloomba' }).getAttribute('href')).toBe(`/c/${gloomba}`);
  expect(screen.getByRole('link', { name: 'aardvark' }).getAttribute('href')).toBe(`/c/${aardvark}`);

  const posts = (await fake.characterCounts(demo.characters.spritey)).posts;
  const spritey = rowOf('Spritey');
  expect(words(spritey)).toContain('Oct 2026');
  expect(within(spritey).getAllByRole('cell').map(words)).toContain(String(posts));
  expect(within(spritey).getAllByRole('cell').map(words).join(' | ')).toMatch(AGO);

  const idle = rowOf('Gloomba');
  expect(words(idle)).toContain('Sep 2026');
  expect(within(idle).getAllByRole('cell').map(words)).toContain('0');
  expect(words(idle)).toContain('—');
  expect(never(idle), '"—" is read as "Never"').toBe(true);

  expect(words(rowOf('aardvark'))).toContain('In the Pound');
  expect(words(idle)).not.toContain('In the Pound');
  expect(screen.queryByRole('link', { name: 'Not Yet' })).toBeNull();
  expect(names()).toEqual(['aardvark', 'Gloomba', 'Mrs. Hooligan', 'Pipewrench', 'Spritey', 'The Director']);
}, LIMIT);

test('11. Character, Joined and Posts are links that order the rows, and the one in force says so', async () => {
  const { fake } = await six();
  await membersPage(fake);
  await waitFor(() => inForce('Character'), WAIT);
  const address = (name: string) => new URL(within(head(name)).getByRole('link').getAttribute('href')!, window.location.origin);
  for (const name of ['Character', 'Joined', 'Posts']) expect(address(name).pathname).toBe('/members');
  expect(address('Joined').searchParams.get('sort')).toBe('joined');
  expect(address('Posts').searchParams.get('sort')).toBe('posts');

  await userEvent.click(within(head('Posts')).getByRole('link'));
  await waitFor(() => inForce('Posts'), WAIT);
  expect(new URLSearchParams(window.location.search).get('sort')).toBe('posts');
  /* The demo's long thread leaves Spritey, Mrs. Hooligan and Pipewrench far ahead of those with none. */
  await waitFor(() => expect(names().slice(3)).toEqual(['aardvark', 'Gloomba', 'The Director']), WAIT);

  await userEvent.click(within(head('Joined')).getByRole('link'));
  await waitFor(() => inForce('Joined'), WAIT);
  /* The demo's four joined in October 2026, the two more in September. */
  await waitFor(() => expect(names()).toEqual(['Mrs. Hooligan', 'Pipewrench', 'Spritey', 'The Director', 'aardvark', 'Gloomba']), WAIT);
}, LIMIT);

test('11. The order is not lost by going to page 2', async () => {
  const { fake } = world();
  for (let n = 0; n < 60; n++) fake.seed.character(fake.seed.account(`many-${n}`), `Filler ${String(n).padStart(2, '0')}`, 'face');
  await membersPage(fake, '/members?sort=posts');
  await waitFor(() => inForce('Posts'), WAIT);
  await waitFor(() => expect(names()).toHaveLength(50), WAIT);
  const first = names();
  const next = screen.getAllByRole('link', { name: /^(Page 2|Next page)$/u })[0]!;
  await userEvent.click(next);
  await waitFor(() => expect(names()).toHaveLength(14), WAIT);
  expect(new URLSearchParams(window.location.search).get('sort')).toBe('posts');
  expect(new URLSearchParams(window.location.search).get('page')).toBe('2');
  inForce('Posts');
  expect(new Set([...first, ...names()]).size).toBe(64);
}, LIMIT);

/** The labels of the profile's rows, in order, once the table of `name` has its Joined row. */
async function labels(name: string): Promise<string[]> {
  const table = await screen.findByRole('table', { name: `About ${name}` }, WAIT);
  await waitFor(() => expect(within(table).queryByRole('rowheader', { name: 'Joined' })).not.toBeNull(), WAIT);
  return within(table).getAllByRole('rowheader').map(words);
}

const lastActive = () => words(within(screen.getByRole('rowheader', { name: 'Last active' }).closest('tr')!).getByRole('cell'));

test('12. The profile has "Last active" directly after Joined, and no such row where there was nothing', async () => {
  const { fake, demo } = world();
  const busy = fake.seed.character(demo.me, 'Koopa', 'face', { at: SEPTEMBER });
  const idle = fake.seed.character(demo.me, 'Gloomba', 'face', { at: SEPTEMBER });
  fake.seed.post(demo.thread, busy, 'Three hours old.', { at: fake.clock.now() - 3 * HOUR });
  at(`/c/${busy}`, fake);
  const rows = await labels('Koopa');
  expect(rows[rows.indexOf('Joined') + 1]).toBe('Last active');
  expect(lastActive()).toMatch(AGO);

  cleanup();
  at(`/c/${idle}`, fake);
  expect(await labels('Gloomba')).not.toContain('Last active');
}, LIMIT);

test('12. A Mod Bot\'s profile has it too', async () => {
  const { fake, demo } = world();
  const bot = fake.seed.staff('warp-bot', 'Warp Bot', 'mod', { at: SEPTEMBER });
  fake.seed.staffPost(bot, demo.thread, 'Order in the pipe.', { at: fake.clock.now() - 3 * HOUR });
  at(`/c/${bot}`, fake);
  const rows = await labels('Warp Bot');
  expect(rows[rows.indexOf('Joined') + 1]).toBe('Last active');
  expect(lastActive()).toMatch(AGO);
}, LIMIT);
