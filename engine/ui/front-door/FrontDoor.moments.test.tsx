/**
 * The front door's row in a moment, and the wall's draws (builder's tests beside the acceptance pack). A door post wearing a row card (a fold) is drawn with the moment's
 * row while As it landed shows it, as a thread's post is (thread/Post.tsx): what the visitor opens in a moment (of the post's later play) is kept apart from the live row's, and Reset shuts it. A surface play's draws are each a live Act of their own.
 */
import * as React from 'react';
import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, test } from 'vitest';
import { ok, refuse } from '../../rules/cards.ts';
import type { SurfaceStroke } from '../../rules/surface.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { FrontDoor } from './FrontDoor.tsx';

const art = { color: 'currentColor', ink: 'currentColor', canvas: '', mark: '', credit: 'Test' };
const cardUi = (key: string, extra: object = {}) => ({
  key, summary: 'x', lasts: () => 'Until it ends', effect: () => key, art,
  Effect: ({ children }: { children?: React.ReactNode }) => <div data-kb-fx={key}>{children}</div>,
  ...extra,
});
const rulesOf = (key: string, extra: object = {}) => ({ ...testInstance.cards[0]!, key, name: key, stack: 1, reaches: ['post' as const], ...extra });
const stroke = (y: number): SurfaceStroke => ({ width: 0.1, aspect: 1, points: [[0.1, y], [0.9, y]] });
const checkDraw = (input: unknown) => (typeof input === 'object' && input !== null && Array.isArray((input as { strokes?: unknown }).strokes)
  ? ok({ strokes: (input as { strokes: SurfaceStroke[] }).strokes, payload: { strokes: (input as { strokes: unknown[] }).strokes } }) : refuse('strokes'));
const slab = rulesOf('slab', { surface: { limitKey: 'slab.limit', mostLive: 48, coats: { line: 20, most: 40 }, validateDraw: checkDraw, validateWash: () => refuse('no') } });
const instance = { ...testInstance, cards: [...testInstance.cards, rulesOf('folder'), rulesOf('plain'), slab], settings: { ...testInstance.settings, cardSettings: { 'slab.limit': 40 } } };

let wallActs: readonly { id: string }[] = [];
const cards = [
  cardUi('folder', { foldsRow: true }), cardUi('plain'),
  cardUi('slab', { Effect: ({ children, surface }: { children?: React.ReactNode; surface?: { acts?: readonly { id: string }[] } }) => { wallActs = surface?.acts ?? []; return <div>{children}</div>; } }),
] as never;

/* Post 1: a fold's play, then a plain one: folded live, and in the moment of either play. */
const door = {
  title: 'A door', label: 'Sample thread, made up', note: 'A note.', prompt: { title: 'Who?', line: 'A game.' },
  cast: [{ key: 'ann', name: 'Ann', rank: 0, posts: 12 }, { key: 'bo', name: 'Bo', rank: 1, posts: 3 }],
  posts: [
    { by: 'ann', body: 'First post.', reactions: {}, plays: [{ id: 'f', card: 'folder', by: 'ann', config: {} }, { id: 'a', card: 'plain', by: 'bo', config: {} }] },
    { by: 'bo', body: 'A wall.', reactions: {}, plays: [{ id: 'w', card: 'slab', by: 'ann', config: {}, draws: [{ by: 'ann', draw: { strokes: [stroke(0.2)] } }, { by: 'bo', draw: { strokes: [stroke(0.6)] } }] }] },
    /* Post 3: a plain play, then a fold's: folded live, and not in the moment of the plain play, which landed before the fold. */
    { by: 'ann', body: 'Third post.', reactions: {}, plays: [{ id: 'q', card: 'plain', by: 'bo', config: {} }, { id: 'g', card: 'folder', by: 'ann', config: {} }] },
  ],
} as never;

const article = (n: number) => document.querySelector<HTMLElement>(`[data-kb-seq="${n}"]`)!;
const PLAY_CARD: Record<string, string> = { a: 'plain', f: 'folder' };
async function landed(id: string) {
  /* The marks are in the fold's bar while the post is folded, and in its header otherwise. */
  await userEvent.click(within(article(1)).getAllByRole('button', { name: new RegExp(PLAY_CARD[id]!, 'u') })[0]!);
  const lens = await screen.findByRole('dialog', { name: 'Cards on this post' });
  await userEvent.click(within(lens.querySelector<HTMLElement>(`[data-kb-play="front-door:play:${id}"]`)!).getByRole('button', { name: 'As it landed' }));
  return within(article(1)).findByRole('group', { name: /^As it landed/u, hidden: true });
}
function draw() {
  renderIn(buildWorld(undefined, instance), <FrontDoor />, { instance, cards, frontDoor: door } as never);
}
afterEach(() => cleanup());

describe('the door post\'s row in a moment', () => {
  test('a later play\'s moment is drawn with the moment\'s row: what the visitor opens in it is kept apart from the live row, which Back to now finds as it was', async () => {
    draw();
    expect(article(1)).toHaveAttribute('data-kb-fold', 'folded');
    const frame = await landed('a');
    expect(article(1)).toHaveAttribute('data-kb-fold', 'folded');
    await userEvent.click(within(article(1)).getByRole('button', { name: /^Show post #1/u }));
    expect(article(1)).toHaveAttribute('data-kb-fold', 'open');
    await userEvent.click(within(frame).getByRole('button', { name: 'Back to now' }));
    expect(article(1)).toHaveAttribute('data-kb-fold', 'folded');
  });

  test('Reset shuts what the visitor opened in the moment (each run keeps its own state)', async () => {
    draw();
    const frame = await landed('a');
    await userEvent.click(within(article(1)).getByRole('button', { name: /^Show post #1/u }));
    expect(article(1)).toHaveAttribute('data-kb-fold', 'open');
    await userEvent.click(within(frame).getByRole('button', { name: 'Reset' }));
    await within(article(1)).findByRole('group', { name: /^As it landed/u, hidden: true });
    expect(article(1)).toHaveAttribute('data-kb-fold', 'folded');
  });

  test('the moment\'s plate stands in the post\'s slot, clear of its content area, and the post is marked as shown in a moment', async () => {
    draw();
    const plate = await landed('a');
    expect(article(1)).toHaveAttribute('data-kb-moment');
    const slot = plate.closest('.kb-moment-plate-slot');
    expect(slot).not.toBeNull();
    expect(article(1).contains(slot)).toBe(true);
    expect(plate.closest('[data-kb-content-area]')).toBeNull();
  });

  test('As it landed on a play whose moment does not fold a post folded now keeps the Lens open and the moment shown, with the same strip on the date row (#2130)', async () => {
    draw();
    expect(article(3)).toHaveAttribute('data-kb-fold', 'folded');
    const strip = article(3).querySelector('.kb-marks-anchor')!;
    expect(strip.closest('.kb-fold-bar')).not.toBeNull();
    await userEvent.click(within(article(3)).getAllByRole('button', { name: /plain/u })[0]!);
    const lens = await screen.findByRole('dialog', { name: 'Cards on this post' });
    await userEvent.click(within(lens.querySelector<HTMLElement>('[data-kb-play="front-door:play:q"]')!).getByRole('button', { name: 'As it landed' }));
    expect(await within(article(3)).findByRole('group', { name: /^As it landed/u, hidden: true })).toBeInTheDocument();
    expect(article(3)).not.toHaveAttribute('data-kb-fold');
    expect(screen.getByRole('dialog', { name: 'Cards on this post' })).toBeInTheDocument();
    expect(article(3).querySelector('.kb-marks-anchor')).toBe(strip);
    expect(strip.closest('header.kb-act-meta')).not.toBeNull();
  });

  test('the post is named by its hidden heading, which stands above the slot', () => {
    draw();
    expect(screen.getByRole('article', { name: 'Post 1 by Ann' })).toBe(article(1));
  });
});

describe('a staged wall\'s draws', () => {
  test('each draw is its own Act, with an id of its own', async () => {
    draw();
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(wallActs).toHaveLength(2);
    const ids = wallActs.map((a) => a.id);
    expect(new Set(ids).size).toBe(2);
    expect(ids.every((i) => i !== '')).toBe(true);
  });
});
