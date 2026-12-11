/**
 * Acceptance, Task 4: who opens when it fits (docs/plans/2026-12-11-lens-fit-and-about-plan.md). A card's tab opens Who by itself when the
 * body does not scroll with it open, and leaves it folded when the body does; the decision is made once per tab per Lens.
 *
 * jsdom lays nothing out, so the body's heights are the test's: `heights` is what every `role="tabpanel"` element measures at the time it is
 * asked (the getters on `HTMLElement.prototype`, restored after each test).
 */
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CardUi } from './types.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { ThreadScreen } from '../thread/Thread.tsx';

const FITS = { scroll: 200, client: 300 } as const;
const SCROLLS = { scroll: 900, client: 300 } as const;
let heights: { scroll: number; client: number } = FITS;
const measure = (name: 'scrollHeight' | 'clientHeight', of: () => number) => Object.defineProperty(HTMLElement.prototype, name, {
  configurable: true,
  get(this: HTMLElement) { return this.getAttribute('role') === 'tabpanel' ? of() : 0; },
});

beforeEach(() => {
  heights = FITS;
  measure('scrollHeight', () => heights.scroll);
  measure('clientHeight', () => heights.client);
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} }) as unknown as MediaQueryList);
});
afterEach(() => {
  cleanup();
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).scrollHeight;
  delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientHeight;
  document.documentElement.removeAttribute('data-kb-motion');
  vi.unstubAllGlobals(); vi.restoreAllMocks();
});

const KEYS = ['k1', 'k2'] as const;
const instance = { ...testInstance, cards: KEYS.map((key, i) => ({ ...testInstance.cards[0]!, key, name: `Card ${i + 1}` })) };
const art = { color: 'red', ink: 'white', canvas: '', mark: '/mark.svg', credit: 'Test' };
const cards: CardUi[] = KEYS.map((key) => ({ key, describe: () => 'Does a thing. And more.', summary: 'Does a thing.', status: `Status of ${key}`, art }));

/** Post 2 carries two plays of Card 1 and two of Card 2, so each tab has a Who with rows, and the two tabs can be told apart. */
function world(o: { ended?: boolean } = {}) {
  const fake = buildWorld(undefined, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  fake.seed.character(me, 'Pipewrench', 'heel');
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const second = fake.seed.post(thread, spritey, 'post 2');
  fake.signInAs(me);
  const play = (kind: string, extra: { ends?: string; live?: true } = {}) => { fake.clock.advance(60_000); return fake.seed.card(spritey, second, kind, { message: `${kind} at ${fake.clock.now()}`, ...extra }); };
  const past = () => new Date(fake.clock.now() - 3_600_000).toISOString();
  /* The page holds a kind's plays in force and its newest, so an ended play is the newest to be drawn without paging. */
  play('k1');
  if (o.ended) play('k1', { ends: past() }); else play('k1');
  play('k2'); play('k2');
  return { fake, thread, second, spritey, play };
}
type World = ReturnType<typeof world>;

async function show(w: World) {
  const doc = (await w.fake.threadPage(w.thread, { page: null, seq: null }, null, []))!;
  renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}`, instance, cards, boot: await w.fake.boot() });
}
const article = (seq: number) => screen.findByRole('article', { name: new RegExp(`^Post ${seq} `, 'u') });
const mark = async () => within(await article(2)).findByRole('button', { name: /^Card 1, \d plays?/u });
const lens = () => screen.getByRole('dialog', { name: 'Cards on this post' });
const panel = () => within(lens()).getByRole('tabpanel');
const tab = (name: string) => within(lens()).getByRole('tab', { name });
const who = () => within(panel()).getByRole('button', { name: /^\d+ plays? · / });
const playRows = () => panel().querySelectorAll('[data-kb-play]');
const open = async (o: { ended?: boolean } = {}) => { const w = world(o); await show(w); await userEvent.click(await mark()); return w; };
const go = (name: string) => userEvent.click(tab(name));

describe('who opens when it fits', () => {
  test('a card tab whose body does not scroll with Who unfolded opens Who by itself, rows and all', async () => {
    heights = FITS;
    await open();
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    expect(playRows().length).toBe(2);
  });

  test('[holds] a card tab whose body scrolls with Who unfolded leaves Who folded, with no play row drawn', async () => {
    heights = SCROLLS;
    await open();
    expect(who()).toHaveAttribute('aria-expanded', 'false');
    expect(playRows()).toHaveLength(0);
  });

  test('the decision is made once per tab: a change of the body\'s heights and a redraw neither folds an unfolded tab nor unfolds a folded one', async () => {
    heights = FITS;
    const w = await open();
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    heights = SCROLLS;
    w.play('k1', { live: true });
    await within(panel()).findByRole('button', { name: /^3 plays · / });
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    expect(playRows()).toHaveLength(3);
    /* The same the other way, on the other tab, first shown while the body scrolls. */
    await go('Card 2');
    expect(who()).toHaveAttribute('aria-expanded', 'false');
    heights = FITS;
    w.play('k2', { live: true });
    await within(panel()).findByRole('button', { name: /^3 plays · / });
    expect(who()).toHaveAttribute('aria-expanded', 'false');
    expect(playRows()).toHaveLength(0);
  });

  test('each tab is decided on its own, and moving between them keeps each as it was decided', async () => {
    heights = FITS;
    await open();
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    heights = SCROLLS;
    await go('Card 2');
    expect(who()).toHaveAttribute('aria-expanded', 'false');
    await go('Card 1');
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    await go('Card 2');
    expect(who()).toHaveAttribute('aria-expanded', 'false');
    await go('Card 1');
    expect(who()).toHaveAttribute('aria-expanded', 'true');
  });

  test('a reader\'s press on a tab\'s Who is kept for that tab alone', async () => {
    heights = FITS;
    await open();
    heights = SCROLLS;
    await go('Card 2');
    expect(who()).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(who());
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    await go('Card 1');
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    await go('Card 2');
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    /* Pressing A's Who folds A only. */
    await go('Card 1');
    await userEvent.click(who());
    expect(who()).toHaveAttribute('aria-expanded', 'false');
    await go('Card 2');
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    await go('Card 1');
    expect(who()).toHaveAttribute('aria-expanded', 'false');
  });

  test('a new Lens decides again: closed with Esc, with the body now scrolling, the same mark opens Who folded', async () => {
    heights = FITS;
    await open();
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Cards on this post' })).toBeNull();
    heights = SCROLLS;
    await userEvent.click(await mark());
    expect(who()).toHaveAttribute('aria-expanded', 'false');
    expect(playRows()).toHaveLength(0);
  });

  test('ended rows start folded, whether Who opened by itself or the reader opened it', async () => {
    heights = FITS;
    await open({ ended: true });
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    const byItself = panel().querySelectorAll<HTMLElement>('button.kb-lens-compact');
    expect(byItself.length).toBeGreaterThan(0);
    for (const row of byItself) expect(row).toHaveAttribute('aria-expanded', 'false');
    cleanup();

    heights = SCROLLS;
    await open({ ended: true });
    expect(who()).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(who());
    const pressed = panel().querySelectorAll<HTMLElement>('button.kb-lens-compact');
    expect(pressed.length).toBeGreaterThan(0);
    for (const row of pressed) expect(row).toHaveAttribute('aria-expanded', 'false');
  });

  test('[holds] pressing Who\'s button flips its aria-expanded', async () => {
    heights = SCROLLS;
    await open();
    expect(who()).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(who());
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(who());
    expect(who()).toHaveAttribute('aria-expanded', 'false');
  });
});
