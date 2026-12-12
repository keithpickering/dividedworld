/**
 * Acceptance, Task 4 as amended 2026-12-12 (#1591, design section 1): who opens while a play is live (docs/plans/2026-12-11-lens-fit-and-about-plan.md).
 * A card tab's Who opens by itself when any play of the kind is up now (what Who draws under "Up now") and is folded when all have ended; the body's
 * heights play no part, and the default is set once per tab per Lens.
 *
 * jsdom lays nothing out, so a test that wants the body's heights to differ sets them: `heights` is what every `role="tabpanel"` element measures at the
 * time it is asked (the getters on `HTMLElement.prototype`, restored after each test). They must change nothing.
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

/**
 * Post 2 carries two plays of Card 1 and two of Card 2. `ended` names the kinds whose plays have all ended (a timed end in the past against the fake's clock);
 * every other kind's plays are up now. A kind with `mixed` has one of each.
 */
function world(o: { ended?: readonly string[]; mixed?: readonly string[] } = {}) {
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
  for (const kind of KEYS) {
    if (o.ended?.includes(kind)) { play(kind, { ends: past() }); play(kind, { ends: past() }); }
    else if (o.mixed?.includes(kind)) { play(kind); play(kind, { ends: past() }); }
    else { play(kind); play(kind); }
  }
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
const open = async (o: Parameters<typeof world>[0] = {}) => { const w = world(o); await show(w); await userEvent.click(await mark()); return w; };
const go = (name: string) => userEvent.click(tab(name));

describe('who opens while a play is live', () => {
  test('[holds] a card tab first shown with a play of its kind up now has Who unfolded with no press, rows and all', async () => {
    heights = FITS;
    await open({ mixed: ['k1'] });
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    expect(playRows().length).toBe(2);
  });

  test('a card tab first shown whose plays have all ended has Who folded, with no play row drawn', async () => {
    heights = FITS;
    await open({ ended: ['k1'] });
    expect(who()).toHaveAttribute('aria-expanded', 'false');
    expect(playRows()).toHaveLength(0);
  });

  test('the body\'s heights play no part: a live tab is unfolded where the body scrolls, and an ended tab is folded where it fits', async () => {
    heights = SCROLLS;
    await open({ ended: ['k2'] });
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    expect(playRows().length).toBe(2);
    heights = FITS;
    await go('Card 2');
    expect(who()).toHaveAttribute('aria-expanded', 'false');
    expect(playRows()).toHaveLength(0);
  });

  test('[holds] the default is set once: a live play arriving does not unfold a folded tab, and a redraw does not fold an unfolded one', async () => {
    const w = await open({ ended: ['k2'] });
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    heights = SCROLLS;
    w.play('k1', { live: true });
    await within(panel()).findByRole('button', { name: /^3 plays · / });
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    expect(playRows()).toHaveLength(3);
    await go('Card 2');
    expect(who()).toHaveAttribute('aria-expanded', 'false');
    w.play('k2', { live: true });
    await within(panel()).findByRole('button', { name: /^3 plays · / });
    expect(who()).toHaveAttribute('aria-expanded', 'false');
    expect(playRows()).toHaveLength(0);
  });

  test('each tab is decided on its own: A, B, A shows A unfolded, B folded, A unfolded; B pressed open stays open; pressing A folds A only', async () => {
    await open({ ended: ['k2'] });
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    await go('Card 2');
    expect(who()).toHaveAttribute('aria-expanded', 'false');
    await go('Card 1');
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    await go('Card 2');
    await userEvent.click(who());
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    await go('Card 1');
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    await go('Card 2');
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    await go('Card 1');
    await userEvent.click(who());
    expect(who()).toHaveAttribute('aria-expanded', 'false');
    await go('Card 2');
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    await go('Card 1');
    expect(who()).toHaveAttribute('aria-expanded', 'false');
  });

  test('[holds] a new Lens sets the defaults again: closed with Esc on a tab the reader folded, the same mark opens Who unfolded while its play is up now', async () => {
    await open();
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(who());
    expect(who()).toHaveAttribute('aria-expanded', 'false');
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Cards on this post' })).toBeNull();
    await userEvent.click(await mark());
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    expect(playRows().length).toBe(2);
  });

  test('ended rows start folded whenever Who is unfolded, whether it opened by itself or the reader opened it', async () => {
    await open({ mixed: ['k1'] });
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    const byItself = panel().querySelectorAll<HTMLElement>('button.kb-lens-compact');
    expect(byItself.length).toBeGreaterThan(0);
    for (const row of byItself) expect(row).toHaveAttribute('aria-expanded', 'false');
    cleanup();

    await open({ ended: ['k1'] });
    expect(who()).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(who());
    expect(who()).toHaveAttribute('aria-expanded', 'true');
    const pressed = panel().querySelectorAll<HTMLElement>('button.kb-lens-compact');
    expect(pressed.length).toBeGreaterThan(0);
    for (const row of pressed) expect(row).toHaveAttribute('aria-expanded', 'false');
  });

  test('[holds] pressing Who\'s button flips its aria-expanded', async () => {
    await open();
    const was = who().getAttribute('aria-expanded');
    await userEvent.click(who());
    expect(who().getAttribute('aria-expanded')).toBe(was === 'true' ? 'false' : 'true');
    await userEvent.click(who());
    expect(who().getAttribute('aria-expanded')).toBe(was);
  });
});
