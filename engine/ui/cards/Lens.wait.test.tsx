/** The Lens's As it landed and Take back while their call is out: each on the wait's swap and saying what a raw button says, the flag lit and dark. */
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { attrs, BUSY, hold, REST } from '../test-wait.ts';
import { article, lens, lensHooks, markOf, open, width, world } from './test-lens.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

lensHooks();
beforeEach(() => { where.value = 'dev'; });
afterEach(cleanup);

const TILES = {
  'As it landed': async () => {
    width(false);
    const w = world();
    w.play('k1');
    open(w);
    await userEvent.click(await markOf(2, 'Card 1'));
    return { w, call: 'playMoment' as const };
  },
  'Take back': async () => {
    width(false);
    const w = world();
    const post = w.fake.seed.post(w.thread, w.pipe, 'my own post');
    w.fake.clock.advance(60_000);
    w.fake.seed.set(w.pipe, post, 'k2', { at: w.fake.clock.now() });
    open(w);
    await userEvent.click(await within(await article(4)).findByRole('button', { name: /^A card set face down/u }));
    return { w, call: 'takeBack' as const };
  },
} as const;

describe.each(['As it landed', 'Take back'] as const)('%s', (name) => {
  const tileOf = () => within(lens()).getByRole<HTMLButtonElement>('button', { name });
  /* Whatever holds the label and the meter says the wait shows. */
  const shown = (tile: Element) => tile.querySelector('.kb-kit-tile-label')!.parentElement!.getAttribute('data-kb-waiting');

  test('draws the swap: the label and the meter in it, the tile\'s one child', async () => {
    await TILES[name]();
    expect([...tileOf().children].map((c) => c.classList[0])).toEqual(['kb-wait-swap']);
    expect([...tileOf().firstElementChild!.children].map((c) => c.classList[0])).toEqual(['kb-kit-tile-label', 'kb-spinner']);
  });

  test.each([['lit', 'dev'], ['dark', 'deployed']] as const)('%s: busy with focus, the meter, one call for two presses, and rest when it fails', async (_flag, value) => {
    where.value = value;
    const { w, call } = await TILES[name]();
    const calls = hold(w.fake, call);
    const tile = tileOf();
    expect(attrs(tile)).toEqual(REST);
    await userEvent.click(tile);
    expect(attrs(tile)).toEqual(BUSY);
    expect(tile).toHaveFocus();
    /* Lit, the meter waits its 150ms; dark, it is drawn with the press, as it was. */
    expect(shown(tile)).toBe(value === 'deployed' ? '' : null);
    await waitFor(() => expect(shown(tile)).toBe(''));
    await userEvent.click(tile);
    expect(calls.spy).toHaveBeenCalledTimes(1);
    await calls.fail();
    await waitFor(() => expect(attrs(tile)).toEqual(REST));
    expect(shown(tile)).toBeNull();
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});

test('a tile with a wait shown has the progress cursor, and its meter is as tall as its line', () => {
  const css = readFileSync('engine/ui/cards/lens.css', 'utf8');
  expect(css).toContain('.kb-lens-action:has(> .kb-wait-swap[data-kb-waiting]) { cursor: progress; }');
  expect(css).toMatch(/\.kb-lens-action \.kb-spinner \{ height: 1em; \}/u);
});
