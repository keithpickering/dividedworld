/**
 * The staff tip (docs/plans/2026-11-29-staff-tip-design.md, sections 2 and 3): the first staff post's group bar fully in view in a
 * thread, while the staff are switched on, shows a spotlight tip on that bar. The in-view watch is driven as shine.test.tsx drives
 * its loop: an IntersectionObserver stub the test calls by hand.
 */
import { memo, type ReactElement } from 'react';
import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Fake } from '../data/fake.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { LoadedThread } from '../loaded.tsx';
import { TipsProvider } from './Tips.tsx';
import { TOUR_KEYS } from './keys.ts';

/* The postbits drawn, counted where the memo would let one go: a wrapper that is itself memoized counts only the renders a changed prop causes. */
const drawn = vi.hoisted(() => ({ postbits: 0 }));
vi.mock('../postbit/Postbit.tsx', async (original) => {
  const m = await original<typeof import('../postbit/Postbit.tsx')>();
  return { ...m, Postbit: memo(function CountedPostbit(props: Parameters<typeof m.Postbit>[0]) { drawn.postbits += 1; return <m.Postbit {...props} />; }) };
});

/* A fake IntersectionObserver the test drives by hand: nothing is in view until it says so. */
let observers: FakeObserver[] = [];
let watched: Element[] = [];
class FakeObserver {
  readonly seen = new Set<Element>();
  constructor(readonly cb: IntersectionObserverCallback, readonly options?: IntersectionObserverInit) { observers.push(this); }
  observe(el: Element) { this.seen.add(el); watched.push(el); }
  unobserve(el: Element) { this.seen.delete(el); }
  disconnect() { this.seen.clear(); }
  takeRecords() { return []; }
}
const see = (el: Element, isIntersecting: boolean) => act(() => {
  for (const o of observers) if (o.seen.has(el)) o.cb([{ target: el, isIntersecting, intersectionRatio: isIntersecting ? 1 : 0 } as unknown as IntersectionObserverEntry], o as unknown as IntersectionObserver);
});
/** The office bars (the Administrator or Moderator bar under a Core's group bar): the tip's anchor, where the Core holds an office. */
const bars = () => [...document.querySelectorAll<HTMLElement>('[data-kb-office]')];
/** The office bar of the post whose words are `words`. */
const barOf = (words: string) => screen.getByText(words).closest('article')!.querySelector<HTMLElement>('[data-kb-office]')!;
const watchedBars = () => watched.filter((el) => el.classList.contains('kb-group-bar') || el.classList.contains('kb-postbit-group'));
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 25)); });
const staffDialog = () => screen.queryByRole('dialog', { name: 'Title of staff' });

beforeEach(() => {
  observers = []; watched = []; drawn.postbits = 0;
  vi.stubGlobal('IntersectionObserver', FakeObserver);
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
});
afterEach(() => { document.documentElement.style.removeProperty('--kb-hud-measured'); cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/** A thread with a player's post, then `staffPosts` Cores' posts (a Boss, then a Mod Bot), for an account that saw the welcome and the tour. */
async function world(options: { staffPosts?: number; office?: 'boss' | 'mod' | 'member' | 'anonymous'; seen?: boolean; off?: boolean } = {}) {
  const { staffPosts = 1, office = 'boss' } = options;
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'their post');
  if (staffPosts > 0) {
    const boss = fake.seed.staff('the-boss', 'The Boss', 'boss');
    const mod = fake.seed.staff('a-mod', 'A Mod', 'mod');
    if (office === 'anonymous' || office === 'member') fake.seed.setOffice('the-boss', office as never);
    fake.seed.staffPost(boss, thread, 'Boss words.');
    if (staffPosts > 1) fake.seed.staffPost(mod, thread, 'Mod words.');
  }
  fake.signInAs(me);
  await fake.seeWelcome();
  for (const key of TOUR_KEYS) await fake.seeTip(key);
  if (options.seen) await fake.seeTip('staff');
  if (options.off) await fake.skipTips();
  return { fake, thread };
}
const open = (w: { fake: Fake; thread: string }, settings: { systemEnabled: boolean } = { systemEnabled: true }, extra?: ReactElement) =>
  renderIn(w.fake, <TipsProvider>{extra}<LoadedThread thread={w.thread} /></TipsProvider>, { path: `/t/${w.thread}`, settings });
const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

describe('the staff tip', () => {
  test('shows on the office bar: a dialog, with the spotlight on the staff post\'s Administrator bar', async () => {
    const real = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      /* The staff post's office bar alone stands at this rect; every other bar (the player's post's group bar, the staff post's own group bar and its span) stands elsewhere, so the ring proves which element is the target. */
      if (!this.classList.contains('kb-group-bar') && !this.classList.contains('kb-postbit-group')) return real.call(this);
      return this.hasAttribute('data-kb-office') ? rect(100, 200, 300, 40) : rect(500, 600, 20, 10);
    });
    open(await world());
    await screen.findByText('Boss words.');
    const bar = barOf('Boss words.');
    expect(bar).not.toBeNull();
    await see(bar, true);
    const tip = await screen.findByRole('dialog', { name: 'Title of staff' });
    expect(tip).toHaveTextContent('The line of staff.');
    expect(document.querySelector<HTMLElement>('.kb-tips-ring')).toHaveStyle({ left: '94px', top: '194px', width: '312px', height: '52px' });
  });

  test('a Core who holds no office has no office bar, so its group span is the anchor', async () => {
    open(await world({ office: 'member' }));
    await screen.findByText('Boss words.');
    const span = screen.getByText('Boss words.').closest('article')!.querySelector<HTMLElement>('.kb-postbit-group')!;
    expect(span.querySelector('[data-kb-office]')).toBeNull();
    await see(span, true);
    expect(await screen.findByRole('dialog', { name: 'Title of staff' })).toBeInTheDocument();
  });

  test('waits for view: none out of view, the dialog once it is reported in view', async () => {
    open(await world());
    await screen.findByText('Boss words.');
    const bar = barOf('Boss words.');
    await see(bar, false);
    await settle();
    expect(staffDialog()).toBeNull();
    await see(bar, true);
    expect(await screen.findByRole('dialog', { name: 'Title of staff' })).toBeInTheDocument();
  });

  test('not with the staff off: no dialog, and no group span watched', async () => {
    open(await world(), { systemEnabled: false });
    await screen.findByText('Boss words.');
    for (const bar of bars()) await see(bar, true);
    await settle();
    expect(staffDialog()).toBeNull();
    expect(watchedBars()).toEqual([]);
  });

  test('not for a player\'s post: no dialog, and no span watched', async () => {
    open(await world({ staffPosts: 0 }));
    await screen.findByText('their post');
    for (const bar of bars()) await see(bar, true);
    await settle();
    expect(staffDialog()).toBeNull();
    expect(watchedBars()).toEqual([]);
  });

  test('not for the stand-in: a staff post under a veil\'s stand-in draws no span, and no dialog shows', async () => {
    open(await world({ office: 'anonymous' }));
    await screen.findByText('Boss words.');
    expect(screen.getByText('Boss words.').closest('article')!.querySelector('.kb-postbit-group')).toBeNull();
    for (const bar of bars()) await see(bar, true);
    await settle();
    expect(staffDialog()).toBeNull();
    expect(watchedBars()).toEqual([]);
  });

  test('not once seen, and not with the tips off: no dialog, and no span watched', async () => {
    for (const w of [await world({ seen: true }), await world({ off: true })]) {
      watched = []; observers = [];
      const { unmount } = open(w);
      await screen.findByText('Boss words.');
      for (const bar of bars()) await see(bar, true);
      await settle();
      expect(staffDialog()).toBeNull();
      expect(watchedBars()).toEqual([]);
      unmount();
    }
  });

  test('Got it sees the tip on the account, and a second staff post coming into view asks nothing more', async () => {
    const w = await world({ staffPosts: 2 });
    open(w);
    await screen.findByText('Mod words.');
    const first = barOf('Boss words.');
    const second = barOf('Mod words.');
    await see(first, true);
    const tip = await screen.findByRole('dialog', { name: 'Title of staff' });
    await userEvent.click(within(tip).getByRole('button', { name: 'Got it' }));
    await settle();
    expect((await w.fake.preferences()).tipsSeen).toContain('staff');
    expect(staffDialog()).toBeNull();
    await see(second, true);
    await settle();
    expect(staffDialog()).toBeNull();
  });

  test('one a load: two staff posts both in view show one dialog, on the first reported', async () => {
    open(await world({ staffPosts: 2 }));
    await screen.findByText('Mod words.');
    const first = barOf('Boss words.');
    const second = barOf('Mod words.');
    await see(second, true);
    await see(first, true);
    await screen.findByRole('dialog', { name: 'Title of staff' });
    await settle();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
  });

  test('not over typing: focus in a field when the span comes into view shows nothing this load', async () => {
    open(await world(), { systemEnabled: true }, <textarea aria-label="Compose" />);
    await screen.findByText('Boss words.');
    screen.getByRole('textbox', { name: 'Compose' }).focus();
    for (const bar of bars()) await see(bar, true);
    await settle();
    expect(staffDialog()).toBeNull();
  });

  const observing = (el: Element) => observers.some((o) => o.seen.has(el));

  test('preferences that arrive after the thread is drawn still ask: a span in view then shows the dialog', async () => {
    const w = await world();
    const real = w.fake.preferences.bind(w.fake);
    vi.spyOn(w.fake, 'preferences').mockImplementation(async () => { await new Promise((r) => setTimeout(r, 300)); return real(); });
    open(w);
    await screen.findByText('Boss words.');
    const bar = barOf('Boss words.');
    expect(observing(bar), 'nothing is watched before the account is read').toBe(false);
    await act(async () => { await new Promise((r) => setTimeout(r, 450)); });
    expect(observing(bar)).toBe(true);
    await see(bar, true);
    expect(await screen.findByRole('dialog', { name: 'Title of staff' })).toBeInTheDocument();
  });

  test('Got it lets go of every staff post\'s watch in the same load', async () => {
    open(await world({ staffPosts: 2 }));
    await screen.findByText('Mod words.');
    const first = barOf('Boss words.');
    const second = barOf('Mod words.');
    expect(observing(first) && observing(second)).toBe(true);
    await see(first, true);
    const tip = await screen.findByRole('dialog', { name: 'Title of staff' });
    await userEvent.click(within(tip).getByRole('button', { name: 'Got it' }));
    await settle();
    expect(observing(first)).toBe(false);
    expect(observing(second)).toBe(false);
  });

  test('Skip all tips lets go of every staff post\'s watch likewise', async () => {
    open(await world({ staffPosts: 2 }));
    await screen.findByText('Mod words.');
    const first = barOf('Boss words.');
    const second = barOf('Mod words.');
    await see(first, true);
    const tip = await screen.findByRole('dialog', { name: 'Title of staff' });
    await userEvent.click(within(tip).getByRole('button', { name: 'Skip all tips' }));
    await settle();
    expect(observing(first)).toBe(false);
    expect(observing(second)).toBe(false);
  });

  /* The HUD is fixed over the bottom of the viewport (Hud.tsx publishes its height), so a bar behind it is not in view: the watch's viewport stops above it. */
  const marginOf = (el: Element) => observers.find((o) => o.seen.has(el))?.options?.rootMargin;

  test('the watch leaves out the HUD\'s strip: the span is watched with the measured height cut off the viewport\'s bottom', async () => {
    document.documentElement.style.setProperty('--kb-hud-measured', '120px');
    open(await world());
    await screen.findByText('Boss words.');
    expect(marginOf(barOf('Boss words.'))).toBe('0px 0px -120px 0px');
  });

  test('the HUD measuring after the watch registered, or again: the span is watched with the new margin, and the old watch lets go', async () => {
    open(await world());
    await screen.findByText('Boss words.');
    const bar = barOf('Boss words.');
    expect(marginOf(bar)).toBeUndefined();
    act(() => { document.documentElement.style.setProperty('--kb-hud-measured', '120px'); });
    await settle();
    act(() => { document.documentElement.style.setProperty('--kb-hud-measured', '90px'); });
    await settle();
    const holding = observers.filter((o) => o.seen.has(bar));
    expect(holding).toHaveLength(1);
    expect(holding[0]!.options?.rootMargin).toBe('0px 0px -90px 0px');
  });

  test('a remeasure that leaves the badge in view keeps the tip showing', async () => {
    open(await world());
    await screen.findByText('Boss words.');
    const bar = barOf('Boss words.');
    await see(bar, true);
    await screen.findByRole('dialog', { name: 'Title of staff' });
    act(() => { document.documentElement.style.setProperty('--kb-hud-measured', '60px'); });
    await settle();
    await see(bar, true);
    await settle();
    expect(staffDialog()).toBeInTheDocument();
  });

  test('the memo holds: a staff post\'s in-view change redraws no postbit', async () => {
    open(await world({ staffPosts: 2 }));
    await screen.findByText('Mod words.');
    await settle();
    const before = drawn.postbits;
    expect(before).toBeGreaterThan(0);
    const first = barOf('Boss words.');
    const second = barOf('Mod words.');
    await see(first, true);
    await screen.findByRole('dialog', { name: 'Title of staff' });
    await see(first, false);
    await see(second, true);
    await settle();
    expect(drawn.postbits).toBe(before);
  });
});
