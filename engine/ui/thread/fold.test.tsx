/**
 * A post wearing a live play of a card that folds the row (`CardUi.foldsRow`) is drawn as one bar (`FoldBar`) with its row behind it.
 * The cards here are the engine's own test cards, never an instance's.
 */
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import type { CardUi, EffectProps } from '../cards/types.ts';
import { ShutCardsCtx, type RowCovering } from './cover.tsx';
import { FoldedRow } from './fold.tsx';
import { LoadedThread } from '../loaded.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';

/* `animate` is Motion's, replaced: it sets the value at once and settles at once unless a test holds it (`motion.hold`), and it records what it was asked to run. */
const motion = vi.hoisted(() => ({ hold: false, calls: [] as Array<{ to: number; transition: Record<string, unknown> }>, stops: 0, pending: [] as Array<() => void> }));
vi.mock('motion/react', async (orig) => ({
  ...(await orig<typeof import('motion/react')>()),
  animate: (value: { set: (v: number) => void }, to: number, transition: Record<string, unknown>) => {
    motion.calls.push({ to, transition });
    let settle = () => {};
    const done = new Promise<void>((res) => { settle = () => { value.set(to); res(); }; });
    if (motion.hold) motion.pending.push(settle); else settle();
    return { then: done.then.bind(done), stop: () => { motion.stops++; } };
  },
}));

const rules = (key: string, extra: Partial<CardRules> = {}): CardRules => ({
  key, name: key, alignment: 'pepperoni', rarity: 'rare', reaches: ['post'], playPrice: () => 0, validateConfig: (c) => ok(c ?? {}),
  canApply: (t, e, _c, now) => landsOn({ key, reaches: ['post'] }, t, e, now),
  ...extra,
});
const instance: Instance = {
  ...testInstance,
  anonymous: { name: 'Nobody', tagline: 'Could be anyone.' },
  cards: [...testInstance.cards, rules('folder', { lasts: { unit: 'day', count: 1 } }), rules('whodunnit', { lasts: { unit: 'minute', count: 10 }, veil: 'author' })],
};

/* The fixture effect keeps a count of its own and a button that folds the row from inside it, as an instance's Lens does. */
const Counter = ({ fold, children }: EffectProps) => {
  const [n, setN] = useState(0);
  return (
    <div data-testid="fx-folder" data-moves={fold ? String(fold.moves) : 'none'}>
      <button type="button" onClick={() => setN(n + 1)}>count {n}</button>
      <button type="button" onClick={fold?.toggle}>fold from inside</button>
      {children}
    </div>
  );
};
const cards: CardUi[] = [{ key: 'folder', art: { color: '#000000', ink: '#ffffff', canvas: '', mark: '', credit: 'Test' }, summary: 'x', lasts: () => 'Until it ends', effect: () => 'folder', Effect: Counter, foldsRow: true }];

function world() {
  const fake = buildWorld(undefined, instance);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  const { thread, act: first } = fake.seed.thread('general', spritey, 'A thread', 'post 1');
  const ids = [first, fake.seed.post(thread, pipe, 'post 2'), fake.seed.post(thread, spritey, 'post 3')];
  fake.signInAs(me);
  return { fake, me, other, pipe, spritey, thread, ids };
}
const open = (w: { fake: ReturnType<typeof buildWorld>; thread: string }) =>
  renderIn(w.fake, <LoadedThread thread={w.thread} />, { path: `/t/${w.thread}`, cards, instance });
const post = (seq: number) => document.getElementById(`post-${seq}`)!;
const toggleOf = (article: HTMLElement) => within(article).getByRole('button', { name: /^(Show|Hide) post #/u });
const grid = (article: HTMLElement) => article.querySelector<HTMLElement>('.kb-act-grid')!;
const area = (article: HTMLElement) => article.querySelector<HTMLElement>('[data-kb-content-area]')!;

/* Where the feel is on and the browser can animate, a press runs the motion; jsdom has neither, so the tests give it both. */
const canAnimate = () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  Element.prototype.animate = vi.fn() as never;
};
const rest = (article: HTMLElement) => {
  const g = grid(article);
  expect(g.style.transform).toBe('');
  expect(g.style.height).toBe('');
  expect(g.style.getPropertyValue('--kb-fold-shade')).toBe('');
  expect(g.style.perspective).toBe('');
  expect(article.style.transform).toBe('');
  expect(article.style.perspective).toBe('');
  expect(article).not.toHaveAttribute('data-kb-fold-perspective');
  expect(area(article)).not.toHaveAttribute('data-kb-settling');
};

beforeEach(() => {
  motion.hold = false; motion.calls.length = 0; motion.stops = 0; motion.pending.length = 0;
  localStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); delete (Element.prototype as { animate?: unknown }).animate; document.documentElement.removeAttribute('data-kb-motion'); });

describe('a post that wears a card that folds the row', () => {
  test('is drawn as a bar with the avatar, the name, its number and Show post, and its row hidden', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'folder');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    const bar = second.querySelector<HTMLElement>('.kb-fold-bar')!;
    expect(bar).not.toBeNull();
    expect(bar.querySelector('.kb-fold-name')).toHaveTextContent('Pipewrench');
    expect(bar.querySelector('.kb-fold-seq')).toHaveTextContent('#2');
    expect(bar.querySelector('.kb-fold-avatar')).not.toBeNull();
    const toggle = toggleOf(second);
    expect(toggle).toHaveTextContent('Show post');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAttribute('aria-controls', grid(second).id);
    expect(second).toHaveAttribute('data-kb-fold', 'folded');
    expect(grid(second)).toHaveAttribute('hidden');
    /* A post with no such play draws no bar and an open grid. */
    expect(post(3).querySelector('.kb-fold-bar')).toBeNull();
    expect(grid(post(3))).not.toHaveAttribute('hidden');
    expect(post(3)).not.toHaveAttribute('data-kb-fold');
  });

  test('opens on a press and folds on a second, by click, Enter and Space', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'folder');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    const toggle = toggleOf(second);
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveTextContent('Hide post');
    expect(grid(second)).not.toHaveAttribute('hidden');
    expect(second).toHaveAttribute('data-kb-fold', 'open');
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(grid(second)).toHaveAttribute('hidden');
    toggle.focus();
    await userEvent.keyboard('{Enter}');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await userEvent.keyboard(' ');
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  test('keeps its marks on the bar, folded and open, and the same node through a press', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'folder');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    const mark = await within(second).findByRole('button', { name: /^folder, 1 play/u });
    expect(mark.closest('.kb-fold-bar')).not.toBeNull();
    expect(mark.closest('.kb-act-meta')).toBeNull();
    await userEvent.click(toggleOf(second));
    expect(mark.isConnected).toBe(true);
    expect(mark.closest('.kb-fold-bar')).not.toBeNull();
    expect(second.querySelector('.kb-act-meta .kb-mark')).toBeNull();
    await userEvent.click(toggleOf(second));
    expect(mark.isConnected).toBe(true);
  });

  test('keeps a cell\'s state across a fold and an open', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'folder');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    await userEvent.click(toggleOf(second));
    await userEvent.click(within(second).getByRole('button', { name: 'count 0' }));
    expect(within(second).getByRole('button', { name: 'count 1' })).toBeInTheDocument();
    await userEvent.click(toggleOf(second));
    await userEvent.click(toggleOf(second));
    expect(within(second).getByRole('button', { name: 'count 1' })).toBeInTheDocument();
  });

  test('under a veil shows the stand-in\'s name and avatar on the bar, never the author\'s', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'folder');
    w.fake.seed.cards(w.other, { whodunnit: 1 });
    w.fake.signInAs(w.other);
    expect((await w.fake.playCard('whodunnit', w.spritey, w.ids[1]!, {}, '')).ok).toBe(true);
    w.fake.signInAs(w.other);
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Nobody$/u });
    const bar = second.querySelector<HTMLElement>('.kb-fold-bar')!;
    expect(bar.querySelector('.kb-fold-name')).toHaveTextContent('Nobody');
    expect(bar.querySelector('.kb-fold-avatar')).toHaveTextContent('N');
    expect(bar.innerHTML).not.toContain('Pipewrench');
    expect(toggleOf(second)).toHaveAccessibleName('Show post #2 by Nobody');
  });

  test('stops folding when an admin ends the play, and the grid is the same element', async () => {
    const w = world();
    w.fake.seed.admin(w.me);
    const played = w.fake.seed.card(w.spritey, w.ids[1]!, 'folder');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    const before = grid(second);
    expect(before).toHaveAttribute('hidden');
    await act(async () => { expect((await w.fake.reverseCard(played)).ok).toBe(true); });
    await waitFor(() => expect(second.querySelector('.kb-fold-bar')).toBeNull());
    expect(grid(second)).toBe(before);
    expect(before).not.toHaveAttribute('hidden');
    expect(second).not.toHaveAttribute('data-kb-fold');
  });

  test('moves focus to the toggle when the row folds from inside it', async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'folder');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    await userEvent.click(toggleOf(second));
    const inside = within(second).getByRole('button', { name: 'fold from inside' });
    inside.focus();
    expect(document.activeElement).toBe(inside);
    await userEvent.click(inside);
    expect(grid(second)).toHaveAttribute('hidden');
    expect(document.activeElement).toBe(toggleOf(second));
  });

  test('names its toggle for the post and its author, folded and open', async () => {
    const w = world();
    w.fake.seed.card(w.pipe, w.ids[2]!, 'folder');
    open(w);
    const third = await screen.findByRole('article', { name: /^Post 3 by Spritey$/u });
    expect(toggleOf(third)).toHaveAccessibleName('Show post #3 by Spritey');
    await userEvent.click(toggleOf(third));
    expect(toggleOf(third)).toHaveAccessibleName('Hide post #3 by Spritey');
  });
});

describe('the pictures in a row that folds (issue #1880)', () => {
  /* Post 4 is folded, post 5 is not; both have an avatar, a portrait and an `[img]`, and post 4 a `[video]`'s thumbnail. */
  const pictured = () => {
    const w = world();
    const pic = (name: string) => `https://pictures.example/${name}.png`;
    w.fake.seed.avatar(w.pipe, { square: pic('pipe-square'), portrait: pic('pipe-portrait') });
    w.fake.seed.avatar(w.spritey, { square: pic('spritey-square'), portrait: pic('spritey-portrait') });
    const second = w.fake.seed.post(w.thread, w.pipe, `look [img]${pic('desk')}[/img] [video]https://www.youtube.com/watch?v=dQw4w9WgXcQ[/video]`);
    const third = w.fake.seed.post(w.thread, w.spritey, `mine [img]${pic('shelf')}[/img] @Pipewrench`);
    return { ...w, second, third };
  };
  const loadings = (article: HTMLElement) => [...grid(article).querySelectorAll('img')].map((i) => i.getAttribute('loading'));

  test('load eagerly while the row folds, shut or open, and every other picture on the board stays lazy', async () => {
    const w = pictured();
    w.fake.seed.card(w.pipe, w.second, 'folder');
    open(w);
    const folded = await screen.findByRole('article', { name: /^Post 4 by Pipewrench$/u });
    const plain = await screen.findByRole('article', { name: /^Post 5 by Spritey$/u });
    expect(grid(folded)).toHaveAttribute('hidden');
    expect(grid(folded).querySelector(`img[src="https://pictures.example/desk.png"]`)).not.toBeNull();
    expect(grid(folded).querySelector('img.kb-bb-video-thumb')).not.toBeNull();
    expect(loadings(folded).length).toBeGreaterThanOrEqual(2);
    expect(new Set(loadings(folded))).toEqual(new Set(['eager']));
    expect(loadings(plain).length).toBeGreaterThanOrEqual(2);
    expect(new Set(loadings(plain))).toEqual(new Set(['lazy']));
    /* The bar's own avatar is on the screen, outside the row: it is no picture under the fold. */
    expect(folded.querySelector('.kb-fold-bar img')).toHaveAttribute('loading', 'lazy');
    await userEvent.click(toggleOf(folded));
    expect(new Set(loadings(folded))).toEqual(new Set(['eager']));
  });

  test('go back to lazy when an admin ends the play and the row no longer folds', async () => {
    const w = pictured();
    w.fake.seed.admin(w.me);
    const played = w.fake.seed.card(w.pipe, w.second, 'folder');
    open(w);
    const folded = await screen.findByRole('article', { name: /^Post 4 by Pipewrench$/u });
    expect(new Set(loadings(folded))).toEqual(new Set(['eager']));
    await act(async () => { expect((await w.fake.reverseCard(played)).ok).toBe(true); });
    await waitFor(() => expect(folded.querySelector('.kb-fold-bar')).toBeNull());
    expect(new Set(loadings(folded))).toEqual(new Set(['lazy']));
  });
});

describe('whether the row moves', () => {
  const moves = async () => {
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'folder');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    return within(second).getByTestId('fx-folder').getAttribute('data-moves');
  };
  test('tells the effect false in jsdom, which has no Web Animations', async () => {
    expect(await moves()).toBe('false');
  });
  test('tells the effect false where the feel is Off, though the browser can animate', async () => {
    canAnimate();
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    expect(await moves()).toBe('false');
  });
  test('tells the effect true where the feel is on and the browser can animate', async () => {
    canAnimate();
    expect(await moves()).toBe('true');
  });
});

describe('the newspaper unfold', () => {
  test('shows and hides the row at the press under reduced motion, and runs no animation', async () => {
    canAnimate();
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'folder');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    await userEvent.click(toggleOf(second));
    expect(grid(second)).not.toHaveAttribute('hidden');
    expect(grid(second).style.transform).toBe('');
    expect(second).not.toHaveAttribute('data-kb-fold-perspective');
    expect(area(second)).not.toHaveAttribute('data-kb-settling');
    await userEvent.click(toggleOf(second));
    expect(grid(second)).toHaveAttribute('hidden');
    expect(motion.calls).toHaveLength(0);
    rest(second);
  });

  test('runs a motion when the feel is on: height, rotateX on a spring and the shade, then leaves nothing on at rest', async () => {
    canAnimate();
    motion.hold = true;
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'folder');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    await userEvent.click(toggleOf(second));
    /* The state is the press's at once; the motion is still running. */
    expect(toggleOf(second)).toHaveAttribute('aria-expanded', 'true');
    expect(grid(second)).not.toHaveAttribute('hidden');
    expect(second).toHaveAttribute('data-kb-fold-perspective');
    expect(area(second)).toHaveAttribute('data-kb-settling');
    expect(grid(second).style.transform).toBe('rotateX(-88deg)');
    expect(motion.calls.map((c) => c.to)).toEqual(expect.arrayContaining([0]));
    expect(motion.calls.some((c) => c.transition.type === 'spring' && c.transition.stiffness === 170 && c.transition.damping === 18)).toBe(true);
    await act(async () => { motion.pending.splice(0).forEach((f) => f()); });
    await waitFor(() => rest(second));
    expect(grid(second)).not.toHaveAttribute('hidden');
  });

  test('leaves no inline transform, height or shade once an open completes, and hides the grid when a fold completes', async () => {
    canAnimate();
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'folder');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    await userEvent.click(toggleOf(second));
    await waitFor(() => rest(second));
    expect(grid(second)).not.toHaveAttribute('hidden');
    await userEvent.click(toggleOf(second));
    await waitFor(() => rest(second));
    expect(grid(second)).toHaveAttribute('hidden');
    expect(toggleOf(second)).toHaveAttribute('aria-expanded', 'false');
  });

  test('reverses a motion from where it is: the running animations stop and the row ends as the last press left it', async () => {
    canAnimate();
    motion.hold = true;
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'folder');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    await userEvent.click(toggleOf(second));
    const first = motion.pending.splice(0);
    await userEvent.click(toggleOf(second));
    expect(motion.stops).toBeGreaterThanOrEqual(3);
    expect(toggleOf(second)).toHaveAttribute('aria-expanded', 'false');
    expect(grid(second)).not.toHaveAttribute('hidden');
    /* The first press's animations settling late change nothing. */
    await act(async () => { first.forEach((f) => f()); });
    expect(second).toHaveAttribute('data-kb-fold-perspective');
    expect(area(second)).toHaveAttribute('data-kb-settling');
    await act(async () => { motion.pending.splice(0).forEach((f) => f()); });
    await waitFor(() => rest(second));
    expect(grid(second)).toHaveAttribute('hidden');
  });

  test('says it is settling on the content area while the motion runs, not at rest, and clears it when the post goes mid-motion', async () => {
    canAnimate();
    motion.hold = true;
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'folder');
    const view = open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    const content = area(second);
    expect(content).not.toHaveAttribute('data-kb-settling');
    await userEvent.click(toggleOf(second));
    expect(content).toHaveAttribute('data-kb-settling');
    await act(async () => { motion.pending.splice(0).forEach((f) => f()); });
    await waitFor(() => expect(content).not.toHaveAttribute('data-kb-settling'));
    await userEvent.click(toggleOf(second));
    expect(content).toHaveAttribute('data-kb-settling');
    view.unmount();
    expect(content).not.toHaveAttribute('data-kb-settling');
  });

  test('keeps the grid the same node before a fold lands, while folded, through a motion and after the play is reversed', async () => {
    canAnimate();
    const w = world();
    w.fake.seed.admin(w.me);
    const played = w.fake.seed.card(w.spritey, w.ids[1]!, 'folder');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    const node = grid(second);
    await userEvent.click(toggleOf(second));
    await waitFor(() => rest(second));
    expect(grid(second)).toBe(node);
    await userEvent.click(toggleOf(second));
    await waitFor(() => rest(second));
    expect(grid(second)).toBe(node);
    await act(async () => { expect((await w.fake.reverseCard(played)).ok).toBe(true); });
    await waitFor(() => expect(second.querySelector('.kb-fold-bar')).toBeNull());
    expect(grid(second)).toBe(node);
    expect(node).not.toHaveAttribute('hidden');
    rest(second);
  });
});

describe('a picture that lands while the row opens (issue #1893)', () => {
  const EASE = [0.2, 0.8, 0.2, 1];
  const box = { h: 0 };
  let clock = 1000;
  let saved: PropertyDescriptor | undefined;
  beforeEach(() => {
    saved = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight');
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', { configurable: true, get: () => box.h });
    clock = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => clock);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    if (saved) Object.defineProperty(HTMLElement.prototype, 'offsetHeight', saved); else delete (HTMLElement.prototype as { offsetHeight?: unknown }).offsetHeight;
  });

  /* Opens post 2 held, with the row 100px tall at the press. Calls run in order: height, turn, shade. */
  async function pressOpen() {
    canAnimate();
    motion.hold = true;
    box.h = 100;
    const w = world();
    w.fake.seed.card(w.spritey, w.ids[1]!, 'folder');
    open(w);
    const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
    await userEvent.click(toggleOf(second));
    expect(motion.calls).toHaveLength(3);
    return second;
  }
  const land = (second: HTMLElement, type: 'load' | 'error', height: number, at = 0) => {
    box.h = height;
    clock = 1000 + at * 1000;
    const img = document.createElement('img');
    grid(second).appendChild(img);
    img.dispatchEvent(new Event(type));
  };
  const release = async (...which: number[]) => { await act(async () => { which.forEach((i) => pending[i]!()); }); };
  let pending: Array<() => void> = [];
  const take = () => { pending = motion.pending.splice(0); };

  test('eases the open height and its retarget on the same curve', async () => {
    const second = await pressOpen();
    expect(motion.calls[0]!.to).toBe(100);
    expect(motion.calls[0]!.transition.ease).toEqual(EASE);
    land(second, 'load', 160);
    expect(motion.calls[3]!.transition.ease).toEqual(EASE);
  });

  test('a load mid-open aims the height at the new natural height for what is left of the swing', async () => {
    const second = await pressOpen();
    land(second, 'load', 160, 0.1);
    expect(motion.calls).toHaveLength(4);
    expect(motion.calls[3]!.to).toBe(160);
    expect(motion.calls[3]!.transition.duration).toBeCloseTo(0.46, 5);
  });

  test('a load late in the swing aims for at least 0.2s', async () => {
    const second = await pressOpen();
    land(second, 'load', 160, 0.4);
    expect(motion.calls[3]!.transition.duration).toBe(0.2);
  });

  test('an error lands the same as a load, and the height run it replaces is stopped', async () => {
    const second = await pressOpen();
    const stops = motion.stops;
    land(second, 'error', 140, 0.1);
    expect(motion.calls).toHaveLength(4);
    expect(motion.calls[3]!.to).toBe(140);
    expect(motion.calls[3]!.transition.duration).toBeCloseTo(0.46, 5);
    expect(motion.stops).toBe(stops + 1);
  });

  test('a load that leaves the height as it was starts nothing', async () => {
    const second = await pressOpen();
    land(second, 'load', 100, 0.1);
    land(second, 'load', 100.4, 0.1);
    expect(motion.calls).toHaveLength(3);
  });

  test('settles the replaced height run, so the motion still ends when the old run never reports', async () => {
    const second = await pressOpen();
    take();
    land(second, 'load', 160, 0.1);
    const later = motion.pending.splice(0);
    /* A real stop never settles its promise: the first height run (pending[0]) is never released. */
    await act(async () => { [...pending.slice(1), ...later].forEach((f) => f()); });
    await waitFor(() => rest(second));
  });

  test('ends only once the spring has, even when the height and the shade are done', async () => {
    const second = await pressOpen();
    take();
    await release(0, 2);
    expect(area(second)).toHaveAttribute('data-kb-settling');
    expect(grid(second).style.height).not.toBe('');
    await release(1);
    await waitFor(() => rest(second));
  });

  test('ends only once the height last aimed at has, when a picture lands after the first height run finished', async () => {
    const second = await pressOpen();
    take();
    await release(0, 2);
    land(second, 'load', 160, 0.3);
    const next = motion.pending.splice(0);
    expect(next).toHaveLength(1);
    await release(1);
    expect(area(second)).toHaveAttribute('data-kb-settling');
    expect(grid(second).style.height).not.toBe('');
    await act(async () => { next[0]!(); });
    await waitFor(() => rest(second));
  });

  test.each(['load', 'error'] as const)('the %s event after the open has ended starts nothing', async (type) => {
    const second = await pressOpen();
    take();
    await release(0, 1, 2);
    await waitFor(() => rest(second));
    land(second, type, 200, 0.5);
    expect(motion.calls).toHaveLength(3);
  });

  test.each(['load', 'error'] as const)('the %s event during a close starts nothing', async (type) => {
    const second = await pressOpen();
    take();
    await release(0, 1, 2);
    await waitFor(() => rest(second));
    await userEvent.click(toggleOf(second));
    const calls = motion.calls.length;
    land(second, type, 200, 0.1);
    expect(motion.calls).toHaveLength(calls);
  });

  test('a reversed run that settles late writes nothing to the row', async () => {
    const second = await pressOpen();
    take();
    await userEvent.click(toggleOf(second));
    const reversed = grid(second).style.height;
    await release(0, 1, 2);
    expect(grid(second).style.height).toBe(reversed);
    expect(reversed).not.toBe('100px');
  });
});

describe('the row gives its children the shut cards', () => {
  const Reads = () => <ShutCardsCtx.Consumer>{(v) => <p data-testid="shut">{v.join(',')}</p>}</ShutCardsCtx.Consumer>;
  const fold = { folding: false, folded: true, toggle: () => {}, rowFold: null, past: false, grid: { current: null } };
  const bar = { person: undefined, name: 'Someone', spoken: 'someone', seq: 1, marks: null };
  const covering = (shutCards: string[]): RowCovering => ({ covering: true, shut: shutCards.length, rowCover: null, shutCards, overZ: 0, host: null });

  test('its covers\' shut cards, outermost first, and an empty list where it has none', () => {
    const { rerender } = render(<FoldedRow fold={fold} id="r" bar={bar} cover={covering(['a', 'b'])}><Reads /></FoldedRow>);
    expect(screen.getByTestId('shut').textContent).toBe('a,b');
    rerender(<FoldedRow fold={fold} id="r" bar={bar}><Reads /></FoldedRow>);
    expect(screen.getByTestId('shut').textContent).toBe('');
  });

  test('a reader outside any row reads an empty list', () => {
    render(<ShutCardsCtx.Consumer>{(v) => <p data-testid="shut">{v.length}</p>}</ShutCardsCtx.Consumer>);
    expect(screen.getByTestId('shut').textContent).toBe('0');
  });
});
