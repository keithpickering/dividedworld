/**
 * Acceptance, Task 3: the tabs are the marks, and the card's name is a heading (docs/plans/2026-12-19-lens-marks-plan.md). A Lens's tab is a
 * larger twin of its card's mark: the same icon, count and spent look, with the name said to a screen reader and drawn as a heading at the head
 * of the tab's panel. The Lens is opened from a post's mark in a thread drawn with the thread screen.
 */
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CardUi } from './types.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { ThreadScreen } from '../thread/Thread.tsx';

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
});
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const art = { color: 'red', ink: 'white', canvas: '', mark: '/mark.svg', credit: 'Test' };
const KEYS = ['k1', 'k2', 'k3', 'k4', 'k5', 'k6'] as const;
const instance = { ...testInstance, cards: KEYS.map((key, i) => ({ ...testInstance.cards[0]!, key, name: `Card ${i + 1}` })) };
const cards: CardUi[] = KEYS.map((key) => ({ key, effect: () => 'Does a thing. And more.', summary: `Summary of ${key}.`, status: `Status of ${key}`, art }));

function world() {
  const fake = buildWorld(undefined, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const third = fake.seed.account('third');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const gloomba = fake.seed.character(third, 'Gloomba', 'heel');
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const second = fake.seed.post(thread, spritey, 'post 2');
  fake.seed.admin(me);
  fake.signInAs(me);
  const casters = [spritey, gloomba, pipe];
  const play = (kind: string, n = 0) => { fake.clock.advance(60_000); return fake.seed.card(casters[n % casters.length]!, second, kind, { message: `${kind} by ${n}` }); };
  return { fake, me, spritey, gloomba, pipe, thread, second, play };
}
type World = ReturnType<typeof world>;

async function show(w: World) {
  const doc = (await w.fake.threadPage(w.thread, { page: null, seq: null }, null, []))!;
  renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}`, instance, cards, boot: await w.fake.boot() });
}
const article = (seq: number) => screen.findByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') });
const markOf = async (card: string) => within(await article(2)).findByRole('button', { name: new RegExp(`^${card}, \\d plays?`, 'u') });
const lens = () => screen.getByRole('dialog', { name: 'Cards on this post' });
const panel = () => within(lens()).getByRole('tabpanel');
const tab = (name: string) => within(lens()).getByRole('tab', { name });
const headings = (root: HTMLElement) => within(root).queryAllByRole('heading', { level: 2 }).map((h) => h.textContent);
/** A world with k1 and k2 played on post 2, shown, with the Lens open on Card 1. */
async function opened() {
  const w = world();
  w.play('k1'); w.play('k2');
  await show(w);
  await userEvent.click(await markOf('Card 1'));
  return w;
}
const setOverflow = (clientWidth: number, scrollWidth: number) => {
  const row = within(lens()).getByRole('tablist');
  Object.defineProperty(row, 'clientWidth', { configurable: true, value: clientWidth });
  Object.defineProperty(row, 'scrollWidth', { configurable: true, value: scrollWidth });
  fireEvent.scroll(row);
};

describe('the heading', () => {
  test('on a card\'s tab the tabpanel holds one level 2 heading, the card\'s name, before the card\'s line', async () => {
    await opened();
    expect(headings(panel())).toEqual(['Card 1']);
    const heading = within(panel()).getByRole('heading', { level: 2 });
    const about = panel().querySelector('.kb-lens-about')!;
    expect(about).not.toBeNull();
    expect(heading.compareDocumentPosition(about) & Node.DOCUMENT_POSITION_FOLLOWING).not.toBe(0);
  });

  test('moving to another tab by the arrow keys changes it to that card\'s', async () => {
    await opened();
    tab('Card 1').focus();
    await userEvent.keyboard('{ArrowRight}');
    expect(tab('Card 2')).toHaveAttribute('aria-selected', 'true');
    expect(headings(panel())).toEqual(['Card 2']);
  });

  test('moving to another tab by a press changes it to that card\'s', async () => {
    await opened();
    await userEvent.click(tab('Card 2'));
    expect(headings(panel())).toEqual(['Card 2']);
    await userEvent.click(tab('Card 1'));
    expect(headings(panel())).toEqual(['Card 1']);
  });

  test('on a live back\'s tab it is "Card back", and the hidden card\'s name is nowhere in the Lens', async () => {
    const w = world();
    w.play('k1');
    w.fake.clock.advance(60_000);
    w.fake.seed.set(w.spritey, w.second, 'k3', { at: w.fake.clock.now() });
    await show(w);
    await userEvent.click(await within(await article(2)).findByRole('button', { name: /set face down/u }));
    await userEvent.click(tab('Card back'));
    expect(headings(panel())).toEqual(['Card back']);
    expect(lens()).not.toHaveTextContent('Card 3');
  });

  test('on the visit\'s tab it is "On a visit" while the visit is open', async () => {
    const w = world();
    w.play('k1');
    const clerk = w.fake.seed.staff('clerk', 'The Clerk', 'mod');
    w.fake.seed.visit(clerk, w.second, { at: w.fake.clock.now(), endsInMs: 161 * 60_000, line: 'Routine inspection.' });
    await show(w);
    await userEvent.click(await within(await article(2)).findByRole('button', { name: /to this post.*Opens the visit\.$/u }));
    const visit = screen.getByRole('dialog', { name: /^Visit/u });
    expect(headings(within(visit).getByRole('tabpanel'))).toEqual(['On a visit']);
  });

  test('while the All grid shows there is no level 2 heading in the Lens, and the card\'s tab has its heading again after', async () => {
    await opened();
    setOverflow(330, 700);
    await userEvent.click(await within(lens()).findByRole('button', { name: 'All 2' }));
    expect(lens().querySelector('.kb-lens-kinds')).not.toBeNull();
    expect(headings(lens())).toEqual([]);
    await userEvent.click(within(lens()).getByRole('button', { name: 'All 2' }));
    expect(lens().querySelector('.kb-lens-kinds')).toBeNull();
    expect(headings(lens())).toEqual(['Card 1']);
  });
});

describe('the tab\'s name', () => {
  test('[holds] getByRole(\'tab\', { name: \'Card 1\' }), an exact name, finds Card 1\'s tab', async () => {
    await opened();
    expect(within(lens()).getByRole('tab', { name: 'Card 1' })).toHaveAttribute('data-kb-card', 'k1');
    expect(within(lens()).getByRole('tab', { name: 'Card 2' })).toHaveAttribute('data-kb-card', 'k2');
  });

  test('a card\'s tab shows no name: the element whose text is the name has the class kb-visually-hidden', async () => {
    await opened();
    expect(within(tab('Card 1')).getByText('Card 1')).toHaveClass('kb-visually-hidden');
  });
});

describe('the count, the spent look and the description', () => {
  /** What a kind's plays on the post are: how many, and how many of them an admin has ended. */
  const rows: ReadonlyArray<{ name: string; plays: number; ended: number; count: string | null; spent: boolean; description: string }> = [
    { name: 'one, live', plays: 1, ended: 0, count: null, spent: false, description: '1 play' },
    { name: 'three, live', plays: 3, ended: 0, count: '×3', spent: false, description: '3 plays' },
    { name: 'one, ended', plays: 1, ended: 1, count: null, spent: true, description: '1 play, ended' },
    { name: 'three, all ended', plays: 3, ended: 3, count: '×3', spent: true, description: '3 plays, all ended' },
    { name: 'three, one still live', plays: 3, ended: 2, count: '×3', spent: false, description: '3 plays' },
  ];

  test.each(rows)('$name: count $count, spent $spent, described "$description", the same as its mark', async ({ plays, ended, count, spent, description }) => {
    const w = world();
    const ids = Array.from({ length: plays }, (_, n) => w.play('k2', n));
    for (const id of ids.slice(0, ended)) expect((await w.fake.reverseCard(id)).ok).toBe(true);
    await show(w);
    const mark = await markOf('Card 2');
    await userEvent.click(mark);
    const t = tab('Card 2');
    expect(t.querySelector('.kb-lens-tab-count')?.textContent ?? null).toBe(count);
    expect(t.getAttribute('data-kb-spent')).toBe(spent ? 'true' : null);
    expect(t).toHaveAccessibleDescription(description);
    /* The tab and its mark say the same of the kind. */
    expect(t.querySelector('.kb-lens-tab-count')?.textContent ?? null).toBe(mark.querySelector('.kb-mark-count')?.textContent ?? null);
    expect(t.getAttribute('data-kb-spent')).toBe(mark.getAttribute('data-kb-spent'));
  });

  test('when the last live play of a kind ends while the Lens is open, its tab becomes spent and its description gains the ending', async () => {
    const w = world();
    const only = w.play('k2');
    await show(w);
    await userEvent.click(await markOf('Card 2'));
    expect(tab('Card 2').getAttribute('data-kb-spent')).toBeNull();
    expect(tab('Card 2')).toHaveAccessibleDescription('1 play');
    await act(async () => { expect((await w.fake.reverseCard(only)).ok).toBe(true); });
    await waitFor(() => expect(tab('Card 2')).toHaveAttribute('data-kb-spent', 'true'));
    expect(tab('Card 2')).toHaveAccessibleDescription('1 play, ended');
  });
});

describe('the icons', () => {
  test('[holds] a card with art.mark draws an img with that src in its tab', async () => {
    await opened();
    expect(tab('Card 1').querySelector('img')).toHaveAttribute('src', '/mark.svg');
  });

  test('a live back\'s tab draws .kb-card-back', async () => {
    const w = world();
    w.play('k1');
    w.fake.clock.advance(60_000);
    w.fake.seed.set(w.spritey, w.second, 'k3', { at: w.fake.clock.now() });
    await show(w);
    await userEvent.click(await within(await article(2)).findByRole('button', { name: /set face down/u }));
    expect(tab('Card back').querySelector('.kb-card-back')).not.toBeNull();
  });

  test('the visit\'s tab draws svg.kb-visit-watch', async () => {
    const w = world();
    w.play('k1');
    const clerk = w.fake.seed.staff('clerk', 'The Clerk', 'mod');
    w.fake.seed.visit(clerk, w.second, { at: w.fake.clock.now(), endsInMs: 161 * 60_000, line: 'Routine inspection.' });
    await show(w);
    await userEvent.click(await within(await article(2)).findByRole('button', { name: /to this post.*Opens the visit\.$/u }));
    const visit = screen.getByRole('dialog', { name: /^Visit/u });
    expect(within(visit).getAllByRole('tab')[0]!.querySelector('svg.kb-visit-watch')).not.toBeNull();
  });
});

describe('the strip and the tabs', () => {
  test('[holds] a tab never has the class kb-mark', async () => {
    const w = world();
    w.play('k1'); w.play('k2');
    const clerk = w.fake.seed.staff('clerk', 'The Clerk', 'mod');
    w.fake.seed.visit(clerk, w.second, { at: w.fake.clock.now(), endsInMs: 161 * 60_000, line: 'Routine inspection.' });
    await show(w);
    await userEvent.click(await within(await article(2)).findByRole('button', { name: /to this post.*Opens the visit\.$/u }));
    const visit = screen.getByRole('dialog', { name: /^Visit/u });
    const tabs = within(visit).getAllByRole('tab');
    expect(tabs.length).toBe(3);
    for (const t of tabs) expect(t).not.toHaveClass('kb-mark');
  });

  test('[holds] All shows when the row overflows and not when it fits, and opens the grid, whose entries show the cards\' names', async () => {
    await opened();
    setOverflow(700, 700);
    expect(within(lens()).queryByRole('button', { name: /^All/u })).toBeNull();
    setOverflow(330, 700);
    const all = await within(lens()).findByRole('button', { name: 'All 2' });
    await userEvent.click(all);
    const grid = lens().querySelector('.kb-lens-kinds')!;
    expect(grid).not.toBeNull();
    expect(grid).toHaveTextContent('Card 1');
    expect(grid).toHaveTextContent('Card 2');
  });
});
