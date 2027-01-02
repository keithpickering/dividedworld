/** The two ghost marks while the form they open is read for, the flag lit and dark. */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { attrs, BUSY, hold, REST } from '../test-wait.ts';
import { arm, cards, drawer, handButton, instance, open, post, resetPlay, restorePlay, world } from './test-play.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));
vi.mock('./Landing.tsx', () => ({ Landing: () => null }));

beforeEach(() => { where.value = 'dev'; resetPlay(); });
afterEach(() => { cleanup(); restorePlay(); });

/* A card for a character, so a postbit offers the second ghost mark. */
const badge: CardRules = { key: 'badge', name: 'Badge', alignment: 'sweet', rarity: 'common', reaches: ['character'], lasts: { unit: 'day', count: 1 }, playPrice: () => 0, validateConfig: (c) => ok(c ?? {}), canApply: (t, e, _c, now) => landsOn(badge, t, e, now) };

const GHOSTS = {
  post: async () => {
    const w = world();
    await open(w);
    const user = userEvent.setup();
    await arm(user);
    return { w, user, ghost: () => within(post(2)).getByRole<HTMLButtonElement>('button', { name: 'Play Whoops! on post 2' }) };
  },
  reach: async () => {
    const served: Instance = { ...instance, cards: [...instance.cards, badge] };
    const w = world(served);
    w.fake.seed.cards(w.me, { whoops: 2, 'stick-around': 1, badge: 1 });
    await open(w, [...cards, { key: 'badge', art: { ...cards[1]!.art, mark: '/badge-mark.svg' }, summary: 'x', lasts: () => 'Until it ends', effect: () => 'A badge.' }], served, 4);
    const user = userEvent.setup();
    await user.click(handButton());
    await user.click(within(drawer()).getByRole('button', { name: /^Badge, /u }));
    return { w, user, ghost: () => within(post(2)).getByRole<HTMLButtonElement>('button', { name: 'Play Badge on Gloomba' }) };
  },
} as const;

describe.each(['post', 'reach'] as const)('the %s ghost mark', (which) => {
  test('lit: busy with focus from the press, the meter after it shows over the mark, one read for two presses, and rest when it fails', async () => {
    const { w, user, ghost } = await GHOSTS[which]();
    const reads = hold(w.fake, 'actsById');
    expect(ghost().querySelector('.kb-wait-swap')).not.toBeNull();
    await user.click(ghost());
    expect(attrs(ghost())).toEqual(BUSY);
    expect(ghost()).toHaveFocus();
    const swap = ghost().querySelector('.kb-wait-swap')!;
    expect([...swap.children].map((c) => c.classList[0])).toEqual(['kb-meta-tile-in', 'kb-spinner']);
    await waitFor(() => expect(swap).toHaveAttribute('data-kb-waiting', ''));
    const asked = reads.spy.mock.calls.length;
    await user.click(ghost());
    expect(reads.spy.mock.calls.length).toBe(asked);
    await reads.fail();
    await waitFor(() => expect(attrs(ghost())).toEqual(REST));
    expect(swap).not.toHaveAttribute('data-kb-waiting');
    expect(screen.queryByRole('dialog', { name: /Whoops!|Badge/u })).toBeNull();
  });

  test('dark: busy, with no swap and no meter', async () => {
    where.value = 'deployed';
    const { w, user, ghost } = await GHOSTS[which]();
    hold(w.fake, 'actsById');
    await user.click(ghost());
    expect(attrs(ghost())).toEqual(BUSY);
    expect([...ghost().children].map((c) => c.classList[0])).toEqual(['kb-meta-tile-in']);
  });

  test('its icon is no picture to drag away', async () => {
    const { ghost } = await GHOSTS[which]();
    expect(ghost().querySelector('.kb-ghost-icon')).toHaveAttribute('draggable', 'false');
  });
});

test('the mark\'s meter is as tall as its line, so it fits the tile', () => {
  const css = readFileSync('engine/ui/cards/marks.css', 'utf8');
  expect(css).toMatch(/\n\.kb-ghost-mark \.kb-spinner \{ height: 1em; \}\n/u);
});
