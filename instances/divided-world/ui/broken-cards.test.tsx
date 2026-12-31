/**
 * This instance's own covering cards, drawn and then broken (issue #3002): a throw is planted around each card's real `Effect` or `Cover`, so what React takes away is the card's real drawing, with all it does as
 * it goes. The post or its row stays covered, and says a card stopped working; and the engine's part leaves a cover that ends as it should alone. The engine's side of it, with its own test cards, is
 * engine/ui/cards/unloaded.test.tsx.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import { useSyncExternalStore, type ComponentType } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { CardUi } from '../../../engine/ui/cards/types.ts';
import { coveredAt, coversOfBody } from '../../../engine/ui/cards/obscure.ts';
import { hidesWords } from '../../../engine/ui/cards/unloaded.tsx';
import { LoadedThread } from '../../../engine/ui/loaded.tsx';
import { buildWorld, renderIn } from '../../../engine/ui/test-world.tsx';
import { instance } from '../index.ts';
import { instanceUi } from './index.ts';

vi.mock('../../../engine/ui/cards/Landing.tsx', () => ({ Landing: () => null }));

const BROKE = 'A card on this post stopped working. Reloading the page may fix it.';

let broken = false;
let drawn = 0;
const heard = new Set<() => void>();
const subscribe = (f: () => void) => { heard.add(f); return () => { heard.delete(f); }; };
const breakIt = () => act(async () => { broken = true; for (const f of [...heard]) f(); });

/** The card's own component, until the bug shows. */
function planted<P extends object>(Real: ComponentType<P>): ComponentType<P> {
  return function Planted(props: P) {
    if (useSyncExternalStore(subscribe, () => broken)) throw new Error('a bug');
    drawn += 1;
    return <Real {...props} />;
  };
}
const cards: readonly CardUi[] = instanceUi.cards.map((c) => ({
  ...c,
  ...(c.Effect && hidesWords(c) ? { Effect: planted(c.Effect) } : {}),
  ...(c.Cover ? { Cover: planted(c.Cover) } : {}),
}));
const CONFIGS: Readonly<Record<string, Readonly<Record<string, unknown>>>> = {
  whoops: { color: '#ff3d7f', seed: 7 }, 'hot-box': { color: 'teal' }, 'its-curtains': { fabric: 'red' }, 'cut-to-pieces': { pieces: 12 }, 'stick-around': { sentence: 'I read it.' },
  autocorrect: { phrase: 'the words', replacement: 'the tape' },
};

/** A thread whose second post wears `card`, once the card's code is in. */
async function wearing(card: string) {
  const fake = buildWorld(undefined, instance);
  const me = fake.seed.account('me', { admin: true });
  const other = fake.seed.account('other');
  const third = fake.seed.account('third');
  const pipe = fake.seed.character(third, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(other, 'Spritey', 'face');
  fake.seed.character(me, 'Gloomba', 'face');
  const { thread } = fake.seed.thread('general', spritey, 'A thread', 'post one');
  const post = fake.seed.post(thread, pipe, 'These are the words of post two.');
  fake.signInAs(me);
  const play = fake.seed.card(spritey, post, card, { layer: 1, live: true, message: '', config: CONFIGS[card] ?? {} });
  renderIn(fake, <LoadedThread thread={thread} />, { path: `/t/${thread}`, cards, instance, ...(instanceUi.rowOrder ? { rowOrder: instanceUi.rowOrder } : {}) });
  const second = await screen.findByRole('article', { name: /^Post 2 by Pipewrench$/u });
  await waitFor(() => expect(second.querySelector('[data-kb-loading]')).toBeNull(), { timeout: 20_000 });
  await waitFor(() => expect(drawn).toBeGreaterThan(0), { timeout: 20_000 });
  await act(async () => { await new Promise((r) => { setTimeout(r, 50); }); });
  const area = second.querySelector<HTMLElement>('[data-kb-content-area]')!;
  const store = () => coversOfBody(area.querySelector('[data-kb-words-box]')!)!;
  return { fake, play, second, store };
}

beforeEach(() => {
  localStorage.clear();
  broken = false;
  drawn = 0;
  Element.prototype.scrollIntoView = vi.fn();
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext'];
  vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.stubGlobal('IntersectionObserver', class { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const overWords = cards.filter((c) => hidesWords(c)).map((c) => c.key);
const overRow = cards.filter((c) => c.coversRow === true).map((c) => c.key);
/* Those that say a cover of their own from the first draw, with no layout to measure. */
const SAYS = ['whoops', 'hot-box'];

test('the cards held to this are these', () => {
  expect([...overWords].sort()).toEqual(['adflock', 'autocorrect', 'console-slog', 'graffiti', 'hot-box', 'stick-around', 'whoops']);
  expect([...overRow].sort()).toEqual(['cut-to-pieces', 'its-curtains', 'tune-it-out']);
});

test.each(overWords)('%s breaks after it was drawn: its post stays covered and says so, until its play ends', async (card) => {
  const { fake, play, second, store } = await wearing(card);
  const whole = () => coveredAt(store())(5, 5) && coveredAt(store())(900, 900);
  if (SAYS.includes(card)) expect(whole()).toBe(true);
  expect(within(second).queryByText(BROKE)).toBeNull();
  await breakIt();
  expect(whole()).toBe(true);
  expect(within(second).getAllByText(BROKE)).toHaveLength(1);
  expect(within(second).getByRole('button', { name: 'Reload' })).toBeInTheDocument();
  await act(async () => { expect((await fake.reverseCard(play)).ok).toBe(true); });
  await waitFor(() => expect(within(second).queryByText(BROKE)).toBeNull());
  expect(store().all()).toEqual([]);
});

test.each(overRow)('%s breaks after it was drawn: the row stays under the engine\'s plain cover, inert, and says so', async (card) => {
  const { second } = await wearing(card);
  await breakIt();
  const host = second.querySelector<HTMLElement>('.kb-row-cover')!;
  expect(within(host).getByText(BROKE)).toBeInTheDocument();
  expect(host.querySelector('.kb-row-cover-wait')).not.toBeNull();
  expect([...host.parentElement!.children].filter((el) => el !== host).every((el) => el.hasAttribute('inert'))).toBe(true);
});

test.each(SAYS)('%s, working: its cover is gone once its play ends, and nothing is said', async (card) => {
  const { fake, play, second, store } = await wearing(card);
  expect(store().all()).toHaveLength(1);
  await act(async () => { expect((await fake.reverseCard(play)).ok).toBe(true); });
  await waitFor(() => expect(store().all()).toEqual([]));
  expect(within(second).queryByText(BROKE)).toBeNull();
});
