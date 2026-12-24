/**
 * Acceptance, Task 3: Stick Around under a real Time Machine with a picture (docs/plans/2026-12-23-rewind-tape-plan.md). jsdom has no layout, so the held
 * post is given a box, and the card's settle timer is stepped on a fake clock.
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

const HOUR = 3_600_000;
const SENTENCE = 'I have read every word of this changelog and I feel changed.';
const HIDDEN = /Showing this post as it was on /u;

beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });
  window.scrollBy = vi.fn() as unknown as typeof window.scrollBy;
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    /* The held post's words and the article around them are on screen; nothing else has a size. */
    const held = this.classList.contains('kb-hold') || (this.matches('article') && this.querySelector('.kb-hold') !== null);
    const top = held ? 200 : 0;
    const bottom = held ? 520 : 0;
    return { top, bottom, left: 0, right: 100, width: 100, height: bottom - top, x: 0, y: top, toJSON: () => ({}) } as DOMRect;
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.documentElement.removeAttribute('data-kb-motion');
});

type Who = 'reader' | 'author' | 'holder' | 'timer';

/**
 * A post with Stick Around on it, edited twice since, and a Time Machine played to the version between, when the card was up. The accounts in `checked`
 * had checked its box before the Time Machine.
 */
async function world(checked: readonly Who[]) {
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
  const play = fake.seed.card(face.holder, post, 'stick-around', { message: 'required reading', config: { sentence: SENTENCE }, at: now - 47 * HOUR });
  fake.seed.edit(post, face.author, 'The second words.', { at: now - 46 * HOUR });
  fake.seed.edit(post, face.author, 'The third words.', { at: now - 24 * HOUR });
  for (const who of checked) {
    fake.signInAs(account[who]);
    expect((await fake.releaseEffect(play)).ok).toBe(true);
  }
  const point = (await fake.history(post))[1]!;
  fake.seed.cards(account.timer, { [timeMachine.key]: 1 });
  fake.signInAs(account.timer);
  const played = await fake.playCard(timeMachine.key, face.timer, post, { to: point.id }, '', 'post');
  expect(played.ok).toBe(true);
  return { fake, thread, account };
}
type World = Awaited<ReturnType<typeof world>>;

const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
/** The thread opened by `who`, the reader's scroll settled on the post. */
async function open(w: World, who: Who) {
  vi.useRealTimers();
  w.fake.signInAs(w.account[who]);
  const rendered = renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, instance, cards: instanceUi.cards });
  await screen.findByText('The second words.');
  await act(async () => { await new Promise((r) => setTimeout(r, TUNING.settleMs + 60)); });
  vi.useFakeTimers();
  await act(async () => { window.dispatchEvent(new Event('scroll')); });
  await wait(TUNING.settleMs + 200);
  return rendered;
}
const view = () => screen.queryByRole('dialog', { name: 'Stick Around' });
const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)];

describe('Stick Around under a Time Machine with a picture', () => {
  test('holds a reader who had checked its box, and the panel wears the one tape, read-out and hidden line', async () => {
    const w = await world(['reader']);
    await open(w, 'reader');
    expect(view(), 'the reader is held again').not.toBeNull();
    await wait(1_000);
    const panel = view()!;
    for (const [what, selector] of [['tape', '.dw-tm-layer'], ['read-out', '.dw-tm-readout']] as const) {
      expect(all(selector), `one ${what} on the page`).toHaveLength(1);
      expect(panel.contains(all(selector)[0]!), `the ${what} is in the panel`).toBe(true);
    }
    /* The one tape is the panel's own, not the body's moved in with the words. */
    expect(all('.dw-tm-layer')[0]).toHaveAttribute('data-tm-piece', 'view');
    expect(screen.getAllByText(HIDDEN)).toHaveLength(1);
    expect(within(panel).getByText(HIDDEN)).toBeInTheDocument();
  });

  test('checking the box closes the panel, which comes back neither on this page nor on one opened anew', async () => {
    const w = await world(['reader']);
    const first = await open(w, 'reader');
    expect(view(), 'the reader is held again').not.toBeNull();
    fireEvent.click(within(view()!).getByRole('checkbox'));
    await wait(100);
    expect(view()).toBeNull();
    await act(async () => { window.dispatchEvent(new Event('scroll')); });
    await wait(TUNING.settleMs + 200);
    expect(view()).toBeNull();
    first.unmount();
    await open(w, 'reader');
    expect(view()).toBeNull();
  });

  test('holds neither the post’s author nor its own caster, and holds the Time Machine’s caster', async () => {
    for (const who of ['author', 'holder'] as const) {
      const w = await world([]);
      await open(w, who);
      expect(view(), who).toBeNull();
      cleanup();
    }
    const w = await world(['timer']);
    await open(w, 'timer');
    expect(view(), 'the Time Machine’s caster').not.toBeNull();
  });
});
