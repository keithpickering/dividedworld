/** The hand's sealed packs while one is being opened, the flag lit and dark (the lit press itself is pack-wait.acceptance.test.tsx's). */
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { attrs, BUSY, HELD, hold, REST } from '../test-wait.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { Hand } from './Hand.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

const instance: typeof testInstance = { ...testInstance, settings: { ...testInstance.settings, startingPack: 'starter' }, packs: [{ key: 'starter', contents: ['whoops'] }] as never };
const packs = { starter: { name: 'Starter Pack', tagline: 'One card.', art: { color: '#ffd93d', ink: '#1a1403', canvas: '', mark: '', credit: 'Test' } } };
const sealed = [1, 2].map((n) => ({ pack: `00000000-0000-0000-0000-00000000000${n}`, kind: 'starter', at: `2026-11-1${n}T00:00:00Z` }));

beforeEach(() => { where.value = 'dev'; document.documentElement.setAttribute('data-kb-motion', 'reduce'); });
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.restoreAllMocks(); });

async function draw() {
  const fake = buildWorld(undefined, instance);
  fake.signInAs(fake.seed.account('ana'));
  const held = hold(fake, 'openPack');
  renderIn(fake, <Hand held={[]} sealed={sealed as never} faces={[]} vendingHref="/vending" onClose={() => {}} />, { instance, packs: packs as never });
  const [first, second] = await screen.findAllByRole<HTMLButtonElement>('button', { name: 'Starter Pack, sealed: open it' });
  return { held, first: first!, second: second! };
}
const swap = (b: Element) => b.querySelector('.kb-wait-swap.kb-hand-pack-wait');
const classes = (e: Element) => [...e.children].map((c) => c.classList[0]);

describe('lit', () => {
  test('the pressed pack is busy with the meter over its art, the other is held, and a thrown error returns both to rest', async () => {
    const { held, first, second } = await draw();
    expect(attrs(first)).toEqual(REST);
    expect(attrs(second)).toEqual(REST);
    await userEvent.click(second);
    expect(attrs(second)).toEqual(BUSY);
    expect(attrs(first)).toEqual(HELD);
    expect(second).toHaveFocus();
    expect(classes(swap(second)!)).toEqual(['kb-pack', 'kb-spinner']);
    expect(swap(second)).not.toHaveAttribute('data-kb-waiting');
    await waitFor(() => expect(swap(second)).toHaveAttribute('data-kb-waiting', ''));
    expect(swap(first)).not.toHaveAttribute('data-kb-waiting');
    await userEvent.click(first);
    await userEvent.click(second);
    expect(held.spy).toHaveBeenCalledTimes(1);
    await held.fail();
    expect(screen.getByRole('alert')).toHaveTextContent('The pack could not be opened. Try again.');
    expect(attrs(first)).toEqual(REST);
    expect(attrs(second)).toEqual(REST);
    expect(swap(second)).not.toHaveAttribute('data-kb-waiting');
    await userEvent.click(first);
    expect(attrs(first)).toEqual(BUSY);
    await act(async () => { await held.answer({ ok: false, error: 'No.' }); });
  });

  test('the art dims under a meter about 40px tall, in a box the size of the art', () => {
    const css = readFileSync('engine/ui/frame/frame.css', 'utf8');
    expect(css).toContain('.kb-wait-swap.kb-hand-pack-wait { display: grid; width: max-content; }');
    expect(css).toContain('.kb-hand-pack-wait[data-kb-waiting] > .kb-pack { opacity: 0.35; }');
    expect(css).toContain('.kb-hand-pack-wait > .kb-spinner { position: relative; height: 40px; color: var(--kb-glass-text-hi); }');
  });
});

describe('dark', () => {
  beforeEach(() => { where.value = 'deployed'; });

  test('no pack says anything of the wait, its art stands alone, and a second press still opens nothing', async () => {
    const { held, first, second } = await draw();
    await userEvent.click(first);
    expect(attrs(first)).toEqual(REST);
    expect(attrs(second)).toEqual(REST);
    expect(classes(first)).toEqual(['kb-pack']);
    expect(classes(second)).toEqual(['kb-pack']);
    await userEvent.click(second);
    expect(held.spy).toHaveBeenCalledTimes(1);
  });
});
