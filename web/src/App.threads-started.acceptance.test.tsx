/**
 * Acceptance for Task 1 of docs/plans/2027-01-01-profiles-and-people-plan.md: cases 5 and 6, the screens. The profile's row "Threads started" and the
 * public record's view "Threads". `<App api={fake} />` over the demo world, signed in as the demo player.
 * Not asserted, because the Spec leaves it undecided: where "Threads" stands among the record's other choices, the row's place on a staff profile
 * beyond "directly after Posts", and how many pages the view says it has.
 */
import { render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createFake, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { App } from './App.tsx';
import { fallbackSettings } from './data/settings.ts';
import { seedDemo, type Demo } from './demo.ts';

const WAIT = { timeout: 4_000 };
const LIMIT = 30_000;

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); window.history.pushState(null, '', '/'); });
afterEach(() => { vi.restoreAllMocks(); });

const words = (el: Element) => (el.textContent ?? '').replace(/\s+/gu, ' ').trim();

interface World { readonly fake: Fake; readonly demo: Demo; readonly gloomba: string; readonly mine: readonly string[] }

/** Gloomba starts two threads, replies twice in another's and spins one: 4 posts, 2 threads started, 1 thread spun. */
async function world(): Promise<World> {
  const fake = createFake({ instance, settings: fallbackSettings });
  const demo = seedDemo(fake);
  fake.signInAs(demo.me);
  const now = fake.clock.now();
  const gloomba = fake.seed.character(demo.me, 'Gloomba', 'face', { at: now - 10 * 86_400_000 });
  const one = fake.seed.thread('general', gloomba, 'Who moved my warp pipe', 'It was right here.', { at: now - 5 * 3_600_000 });
  const two = fake.seed.thread('general', gloomba, 'Sprite sheet swap', 'Bring your own.', { at: now - 4 * 3_600_000 });
  fake.seed.post(demo.thread, gloomba, 'Only a reply here.', { at: now - 3 * 3_600_000 });
  fake.seed.post(demo.thread, gloomba, 'A second reply here.', { at: now - 2 * 3_600_000 });
  const origin = fake.seed.thread('general', demo.characters.spritey, 'Thumbs', 'Who?', { at: now - 6 * 3_600_000 });
  const spun = await fake.spin(origin.act, gloomba, 'Spun off the thumbs', 'Discuss.');
  expect(spun.ok, 'the spin').toBe(true);
  return { fake, demo, gloomba, mine: [one.thread, two.thread] };
}

function at(path: string, fake: Fake): void {
  window.history.pushState(null, '', path);
  render(<App api={fake} />);
}

/** The labels of the profile's rows, in order, once the table of `name` is drawn and has its Posts row. */
async function labels(name: string): Promise<string[]> {
  const table = await screen.findByRole('table', { name: `About ${name}` }, WAIT);
  await waitFor(() => expect(within(table).queryByRole('rowheader', { name: 'Posts' })).not.toBeNull(), WAIT);
  return within(table).getAllByRole('rowheader').map(words);
}

const valueOf = (label: string) => words(within(screen.getByRole('rowheader', { name: label }).closest('tr')!).getByRole('cell'));

/** The record's link of this text, which goes to `thread`. */
function linked(text: string, thread: string): void {
  const link = screen.getByRole('link', { name: text });
  expect(new URL(link.getAttribute('href')!, window.location.origin).pathname).toBe(`/t/${thread}`);
}

const recordRows = () => within(screen.getByRole('table', { name: /public record/iu })).getAllByRole('row').map(words);

test('5. The row "Threads started" stands between Posts and Threads spun, with the number', async () => {
  const { fake, gloomba } = await world();
  at(`/c/${gloomba}`, fake);
  const rows = await labels('Gloomba');
  const posts = rows.indexOf('Posts');
  expect(rows.slice(posts, posts + 3)).toEqual(['Posts', 'Threads started', 'Threads spun']);
  expect(valueOf('Posts')).toBe('4');
  expect(valueOf('Threads started')).toBe('2');
  expect(valueOf('Threads spun')).toBe('1');
}, LIMIT);

test('5. A Mod Bot\'s profile has the row too, directly after Posts', async () => {
  const { fake } = await world();
  const bot = fake.seed.staff('warp-bot', 'Warp Bot', 'mod');
  fake.seed.thread('general', bot, 'House rules', 'Read them.');
  at(`/c/${bot}`, fake);
  const rows = await labels('Warp Bot');
  expect(rows[rows.indexOf('Posts') + 1]).toBe('Threads started');
  expect(valueOf('Threads started')).toBe('1');
}, LIMIT);

test('6. The Threads view lists the opening posts, linked, and no reply', async () => {
  const { fake, gloomba, mine } = await world();
  at(`/c/${gloomba}/record?kind=thread`, fake);
  await screen.findByRole('link', { name: 'Started a thread: Sprite sheet swap' }, WAIT);
  linked('Started a thread: Who moved my warp pipe', mine[0]!);
  linked('Started a thread: Sprite sheet swap', mine[1]!);
  const rows = recordRows().join(' | ');
  expect(rows).not.toContain('Only a reply here.');
  expect(rows).not.toContain('A second reply here.');
  expect(rows).not.toContain('Spun off the thumbs');
  const current = within(screen.getByRole('navigation', { name: 'Kind of row' })).getByText('Threads', { selector: '[aria-current], [aria-current] *' });
  expect(current.closest('[aria-current]')!.getAttribute('aria-current')).not.toBe('false');
}, LIMIT);

for (const [view, path] of [['All', ''], ['Posts', '?kind=post']] as const) {
  test(`6. Under ${view} an opening post reads "Started a thread", and a reply still reads "Posted"`, async () => {
    const { fake, gloomba, mine } = await world();
    at(`/c/${gloomba}/record${path}`, fake);
    await screen.findByRole('link', { name: 'Posted: A second reply here.' }, WAIT);
    screen.getByRole('link', { name: 'Posted: Only a reply here.' });
    linked('Started a thread: Who moved my warp pipe', mine[0]!);
    linked('Started a thread: Sprite sheet swap', mine[1]!);
    expect(recordRows().join(' | ')).not.toContain('Posted: It was right here.');
  }, LIMIT);
}

test('6. Among the profile\'s rows an opening post reads "Started a thread", and a reply still reads "Posted"', async () => {
  const { fake, gloomba, mine } = await world();
  at(`/c/${gloomba}`, fake);
  await screen.findByRole('link', { name: 'Posted: A second reply here.' }, WAIT);
  linked('Started a thread: Who moved my warp pipe', mine[0]!);
  linked('Started a thread: Sprite sheet swap', mine[1]!);
}, LIMIT);
