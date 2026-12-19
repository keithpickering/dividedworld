/**
 * Acceptance, Task 2: a form names its own panel (docs/plans/2026-12-19-lens-marks-plan.md). The report and the appeal are the Lens's panel
 * open on a form, not on a card: the bar holds the form's name as a heading, with no tab strip and no All button, and the body is a region
 * named by that heading, busy while the form's read is out, and focused as the form opens.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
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
const KEYS = ['k1', 'k2'] as const;
const instance = { ...testInstance, cards: KEYS.map((key, i) => ({ ...testInstance.cards[0]!, key, name: `Card ${i + 1}` })) };
const cards: CardUi[] = KEYS.map((key) => ({ key, effect: () => 'Does a thing. And more.', summary: `Summary of ${key}.`, art }));

function world() {
  const fake = buildWorld({}, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const clerk = fake.seed.staff('clerk', 'The Clerk', 'mod');
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const second = fake.seed.post(thread, spritey, 'post 2');
  const mine = fake.seed.post(thread, pipe, 'post 3 is mine');
  fake.seed.wallet(me, 500);
  fake.signInAs(me);
  return { fake, me, pipe, spritey, clerk, thread, second, mine };
}
type World = ReturnType<typeof world>;

async function show(w: World) {
  const doc = (await w.fake.threadPage(w.thread, { page: null, seq: null }, null, []))!;
  renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}`, instance, cards, boot: await w.fake.boot(), copy: { modRole: 'A Moderator' } });
}
const article = (seq: number) => screen.findByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') });
const dialog = (name: string | RegExp) => screen.findByRole('dialog', { name });
const reportButton = async () => within(await article(2)).findByRole('button', { name: 'Report' });

/** The report on post 2, opened. */
async function reportOpened(w: World = world()) {
  await show(w);
  await userEvent.click(await reportButton());
  return { w, panel: await dialog('Report this post') };
}

/** The Clerk's visit to Pipewrench's post 3, filed with its infraction, its tab open, then Appeal pressed. */
async function appealOpened(w: World = world()) {
  const visit = w.fake.seed.visit(w.clerk, w.mine, { at: Date.now() - 4 * 3_600_000, endsInMs: 3_600_000 });
  w.fake.seed.visitEnd(visit, { outcome: 'filed', line: 'Filed.' });
  w.fake.seed.infraction(visit, { points: 2 });
  await show(w);
  await userEvent.click(await within(await article(3)).findByRole('button', { name: /to this post.*Opens the visit\.$/u }));
  const visitPanel = await dialog(/^Visit/u);
  await waitFor(() => expect(visitPanel.querySelector('.kb-visit')).not.toHaveAttribute('aria-busy'));
  await userEvent.click(await within(visitPanel).findByRole('button', { name: 'Appeal · 0.50 Aura' }));
  return { w, panel: await dialog('Appeal on this post') };
}

const noTabs = (panel: HTMLElement) => {
  expect(within(panel).queryAllByRole('tab')).toHaveLength(0);
  expect(within(panel).queryAllByRole('tablist')).toHaveLength(0);
  expect(within(panel).queryAllByRole('tabpanel')).toHaveLength(0);
};

describe('the report', () => {
  test('has one level 2 heading, "Report post #2", and no tab, tablist or tabpanel', async () => {
    const { panel } = await reportOpened();
    const heads = within(panel).getAllByRole('heading', { level: 2 });
    expect(heads.map((h) => h.textContent)).toEqual(['Report post #2']);
    noTabs(panel);
  });

  test('holds its reason field in a region named "Report post #2" once the read has landed', async () => {
    const { panel } = await reportOpened();
    const reason = await within(panel).findByRole('textbox');
    const region = within(panel).getByRole('region', { name: 'Report post #2' });
    expect(region).toContainElement(reason);
  });

  test('gives the region focus as it opens', async () => {
    const { panel } = await reportOpened();
    expect(within(panel).getByRole('region', { name: 'Report post #2' })).toHaveFocus();
  });

  test('is a busy region with no textbox while its read is out, and a textbox and no aria-busy once it lands', async () => {
    const w = world();
    await show(w);
    let release!: () => void;
    const real = w.fake.reportsLeft.bind(w.fake);
    vi.spyOn(w.fake, 'reportsLeft').mockImplementation((...args) => new Promise((resolve) => { release = () => resolve(real(...args)); }));
    await userEvent.click(await reportButton());
    const panel = await dialog('Report this post');
    const region = within(panel).getByRole('region', { name: 'Report post #2' });
    expect(region).toHaveAttribute('aria-busy', 'true');
    expect(within(panel).queryByRole('textbox')).toBeNull();
    await act(async () => { release(); });
    await within(panel).findByRole('textbox');
    expect(within(panel).getByRole('region', { name: 'Report post #2' })).not.toHaveAttribute('aria-busy');
  });

  test('[holds] Esc closes it, and focus is back on the Report button', async () => {
    const { panel } = await reportOpened();
    await within(panel).findByRole('textbox');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Report this post' })).toBeNull());
    expect(await reportButton()).toHaveFocus();
  });
});

describe('the appeal', () => {
  test('has the level 2 heading "Appeal", and no tab, tablist or tabpanel', async () => {
    const { panel } = await appealOpened();
    expect(within(panel).getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Appeal']);
    noTabs(panel);
  });

  test('holds its textbox in a region named "Appeal"', async () => {
    const { panel } = await appealOpened();
    const plea = await within(panel).findByRole('textbox');
    expect(within(panel).getByRole('region', { name: 'Appeal' })).toContainElement(plea);
  });

  test('gives the region focus as it opens over the visit\'s tab', async () => {
    const { panel } = await appealOpened();
    expect(within(panel).getByRole('region', { name: 'Appeal' })).toHaveFocus();
  });
});

describe('a Lens opened from a card\'s mark', () => {
  test('[holds] has a tablist, a tab and a tabpanel', async () => {
    const w = world();
    w.fake.clock.advance(60_000);
    w.fake.seed.card(w.spritey, w.second, 'k1', { message: 'k1' });
    await show(w);
    await userEvent.click(await within(await article(2)).findByRole('button', { name: /^Card 1, \d plays?/u }));
    const lens = screen.getByRole('dialog', { name: 'Cards on this post' });
    expect(within(lens).getByRole('tablist')).toBeInTheDocument();
    expect(within(lens).getAllByRole('tab').length).toBeGreaterThan(0);
    expect(within(lens).getByRole('tabpanel')).toBeInTheDocument();
  });
});
