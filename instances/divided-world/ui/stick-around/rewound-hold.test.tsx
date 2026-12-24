/**
 * The builder's own tests of Stick Around under a real Time Machine with a picture (docs/plans/2026-12-23-rewind-tape-plan.md, Task 3, and its Review focus), beside the laid ones (rewound-hold.acceptance.test.tsx). jsdom has no layout,
 * so the held post is given a box, and the card's settle timer is stepped on a fake clock.
 */
import { act, cleanup, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createFake } from '../../../../engine/ui/data/fake.ts';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import { renderIn } from '../../../../engine/ui/test-world.tsx';
import { TUNING } from '../../cards/stick-around/hold.ts';
import { timeMachine } from '../../cards/time-machine.ts';
import { instance } from '../../index.ts';
import { instanceUi } from '../index.ts';

/* Whether every layer is told it is leaving, as AnimatePresence tells one that is closed and still drawn: jsdom ends an exit at once, so the one test that needs a view on its way out sets it. */
const leaving = { all: false };
vi.mock('motion/react', async (original) => {
  const motion = await original<typeof import('motion/react')>();
  return { ...motion, useIsPresent: () => { const present = motion.useIsPresent(); return present && !leaving.all; } };
});

const HOUR = 3_600_000;

beforeEach(() => {
  leaving.all = false;
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
  window.scrollBy = vi.fn() as unknown as typeof window.scrollBy;
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const on = this.matches('.kb-hold, .kb-hold-off') || (this.matches('article') && this.querySelector('.kb-hold, .kb-hold-off') !== null);
    const top = on ? 200 : 0, bottom = on ? 520 : 0;
    return { top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
  });
});
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); document.documentElement.removeAttribute('data-kb-motion'); });

/** A post with Stick Around on it `before` times, edited twice since, rewound to the version between, and Stick Around played on it again `since` times. */
async function world({ before = 1, since = 0, message = 'required reading' } = {}) {
  const fake = createFake({ instance });
  const role = instance.classes[0]!.key;
  const account = { reader: '', author: '', holder: '', timer: '' };
  const face = { reader: '', author: '', holder: '', timer: '' };
  for (const who of ['reader', 'author', 'holder', 'timer'] as const) {
    account[who] = fake.seed.account(who, { seasoned: true });
    face[who] = fake.seed.character(account[who], `Face of ${who}`, role);
  }
  const now = fake.clock.now();
  const { thread, act: post } = fake.seed.thread(instance.boards.find((b) => !b.system)!.slug, face.author, 'Season Two', 'The first words.', { at: now - 48 * HOUR });
  const stick = (at: number) => fake.seed.card(face.holder, post, 'stick-around', { message, at });
  const old = Array.from({ length: before }, (_, i) => stick(now - 47 * HOUR + i));
  fake.seed.edit(post, face.author, 'The second words.', { at: now - 46 * HOUR });
  fake.seed.edit(post, face.author, 'The third words.', { at: now - 24 * HOUR });
  const point = (await fake.history(post))[1]!;
  fake.seed.cards(account.timer, { [timeMachine.key]: 1 });
  fake.signInAs(account.timer);
  const played = await fake.playCard(timeMachine.key, face.timer, post, { to: point.id }, '', 'post');
  if (!played.ok) throw new Error(`the rewind was refused: ${played.error}`);
  const later = Array.from({ length: since }, (_, i) => stick(fake.clock.now() + i));
  return { fake, thread, account, old, later, clock: played.value.id };
}
type World = Awaited<ReturnType<typeof world>>;

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const settle = async () => { await act(async () => { window.dispatchEvent(new Event('scroll')); }); await wait(TUNING.settleMs + 200); };
async function open(w: World) {
  vi.useRealTimers();
  w.fake.signInAs(w.account.reader);
  renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance, cards: instanceUi.cards });
  await screen.findByText('The second words.');
  await act(async () => { await new Promise((r) => setTimeout(r, TUNING.settleMs + 60)); });
  vi.useFakeTimers();
  await settle();
}
const view = () => screen.queryByRole('dialog', { name: 'Stick Around' });
const lensDialog = () => screen.queryByRole('dialog', { name: 'Cards on this post' });
const bodyTape = () => document.querySelector('.dw-tm-layer:not([data-tm-piece])');
const check = async () => { fireEvent.click(within(view()!).getByRole('checkbox')); await wait(100); };

describe('Stick Around’s panel under a Time Machine', () => {
  test('gives the tape an element over the box, and one in its title bar between the title and the caster’s tag', async () => {
    await open(await world());
    const panel = view()!;
    const bar = panel.querySelector('.kb-glass-dialog-bar')!;
    const line = bar.querySelector('.kb-brought-line')!;
    expect([...bar.children].map((c) => c.className.split(' ')[0])).toEqual(['kb-glass-dialog-head', 'kb-brought-line', 'kb-hold-tag']);
    expect(line.querySelector('.dw-tm-readout')).not.toBeNull();
    expect(panel.querySelector(':scope > .kb-glass-overlay-over > .dw-tm-layer[data-tm-piece="view"]')).not.toBeNull();
  });

  test('a view that is leaving says no panel, so it cannot take away the one that stays', async () => {
    leaving.all = true;
    await open(await world());
    expect(document.querySelector('.kb-hold-view')).not.toBeNull();
    expect(document.querySelector('.kb-hold-view .dw-tm-layer[data-tm-piece="view"]')).toBeNull();
  });

  test('the tag of a hold with no words says the caster alone', async () => {
    await open(await world({ message: '' }));
    expect(view()!.querySelector('.kb-hold-tag')).toHaveTextContent(/^Face of holder$/u);
  });

  test('once the box is checked the post in the thread has its tape again, and a settle there leaves a Lens open', async () => {
    await open(await world());
    await check();
    expect(view()).toBeNull();
    await wait(1000);
    expect(bodyTape()).not.toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Stick Around, /u }));
    await wait(100);
    expect(lensDialog()).not.toBeNull();
    await settle();
    expect(lensDialog()).not.toBeNull();
  });

  test('a settle leaves a Lens open on a post whose box was checked before', async () => {
    const w = await world();
    w.fake.signInAs(w.account.reader);
    expect((await w.fake.releaseEffect(w.clock)).ok).toBe(true);
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance, cards: instanceUi.cards });
    await screen.findByText('The second words.');
    fireEvent.click(screen.getByRole('button', { name: /^Stick Around, /u }));
    await act(async () => { await new Promise((r) => setTimeout(r, TUNING.settleMs + 60)); });
    vi.useFakeTimers();
    await settle();
    expect(view()).toBeNull();
    expect(lensDialog()).not.toBeNull();
  });

  test('a Lens open over the thread’s marks is closed as the reader is pulled in', async () => {
    const w = await world();
    w.fake.signInAs(w.account.reader);
    renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance, cards: instanceUi.cards });
    await screen.findByText('The second words.');
    fireEvent.click(screen.getByRole('button', { name: /^Stick Around, /u }));
    expect(lensDialog()).not.toBeNull();
    await act(async () => { await new Promise((r) => setTimeout(r, TUNING.settleMs + 60)); });
    vi.useFakeTimers();
    await settle();
    expect(view()).not.toBeNull();
    expect(lensDialog()).toBeNull();
  });

  test('with the rewind over two of the card, the second asks its box in the same panel, and only then is the rewind let go', async () => {
    const w = await world({ before: 2 });
    const asked = vi.spyOn(w.fake, 'releaseEffect');
    /* With motion, so the view that goes is still leaving while the new one says where its panel is. */
    document.documentElement.removeAttribute('data-kb-motion');
    await open(w);
    await check();
    expect(view()).not.toBeNull();
    expect(asked).not.toHaveBeenCalled();
    /* The new panel has the tape as the old one did, once the old one has gone. */
    await wait(1000);
    expect(view()!.querySelectorAll('.dw-tm-layer[data-tm-piece="view"]')).toHaveLength(1);
    expect(view()!.querySelectorAll('.dw-tm-readout')).toHaveLength(1);
    await check();
    expect(view()).toBeNull();
    expect(asked.mock.calls).toEqual([[w.clock]]);
  });

  test('two holds on one post, one from the picture and one played since: letting one go leaves the other to hold', async () => {
    const w = await world({ since: 1 });
    const asked = vi.spyOn(w.fake, 'releaseEffect');
    await open(w);
    const first = view();
    await check();
    await settle();
    expect(view(), 'the other hold still holds').not.toBeNull();
    await check();
    await settle();
    expect(view()).toBeNull();
    expect(asked.mock.calls.map(([play]) => play).sort()).toEqual([w.clock, w.later[0]!].sort());
  });

  test('Return to present from the panel’s own marks closes the panel and leaves nothing inert, the page scrolling again', async () => {
    const w = await world();
    /* The reader has checked the live post's box, so the present holds nobody and no panel comes back. */
    w.fake.signInAs(w.account.reader);
    expect((await w.fake.releaseEffect(w.old[0]!)).ok).toBe(true);
    await open(w);
    expect(view()).not.toBeNull();
    vi.useRealTimers();
    fireEvent.click(within(view()!).getByRole('button', { name: /^Time Machine, /u }));
    fireEvent.click(await screen.findByRole('button', { name: 'Return to present' }));
    await screen.findByText('The third words.');
    expect(view()).toBeNull();
    expect(document.querySelector('[inert]')).toBeNull();
    expect(document.documentElement.style.overflow).toBe('');
    expect(document.body.style.overflow).toBe('');
    expect(document.querySelector('.kb-brought-line, .kb-glass-overlay-over')).toBeNull();
    expect(document.activeElement?.closest('[inert]')).toBeNull();
  });

  test('where the card still holds the reader on the present, the present stays as they are pulled in, with its way back to the rewind', async () => {
    const w = await world();
    await open(w);
    vi.useRealTimers();
    fireEvent.click(within(view()!).getByRole('button', { name: /^Time Machine, /u }));
    fireEvent.click(await screen.findByRole('button', { name: 'Return to present' }));
    await screen.findByText('The third words.');
    vi.useFakeTimers();
    await settle();
    expect(view(), 'the live post’s own hold').not.toBeNull();
    expect(within(view()!).getByText('The third words.')).toBeInTheDocument();
    expect(view()!.querySelector('.kb-brought-line, .dw-tm-layer')).toBeNull();
    expect(within(view()!).getByRole('button', { name: 'Back to the rewind' })).toBeInTheDocument();
    /* A mark pressed in this view opens its own Lens and leaves the present shown. */
    vi.useRealTimers();
    fireEvent.click(within(view()!).getByRole('button', { name: /^Time Machine, /u }));
    await screen.findByRole('button', { name: 'Return to present' });
    expect(within(view()!).getByRole('button', { name: 'Back to the rewind' })).toBeInTheDocument();
  });
});
