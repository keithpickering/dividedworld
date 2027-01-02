/** Back to the board on the settlement's summary while the board is loading, the flag lit and dark. */
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LoadedLog } from '../loaded.tsx';
import { Routes, type Route } from '../routes.tsx';
import { attrs, BUSY, REST } from '../test-wait.ts';
import { buildWorld, renderIn } from '../test-world.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

async function open() {
  const fake = buildWorld();
  fake.signInAs(fake.seed.account('me'));
  let reads = 0;
  let land!: () => void;
  const routes: Route[] = [
    { path: '/log/settlement', render: () => <LoadedLog /> },
    { path: '/', load: () => new Promise<unknown>((resolve) => { reads += 1; land = () => resolve('doc'); }), render: () => <p>the board</p> },
  ];
  renderIn(fake, <Routes routes={routes} />, { path: '/log/settlement', boot: await fake.boot() });
  const back = await screen.findByRole('link', { name: 'Back to the board' });
  await act(async () => {});
  return { back, reads: () => reads, land: () => act(async () => { land(); }) };
}

describe('lit', () => {
  test.each([
    ['a press', (back: HTMLElement) => userEvent.click(back)],
    ['Esc', async () => { fireEvent.keyDown(document, { key: 'Escape' }); }],
  ] as const)('%s: busy with a meter until the board lands, and a press on it loads nothing more', async (_, go) => {
    const o = await open();
    expect(attrs(o.back)).toEqual(REST);
    await go(o.back);
    expect(attrs(o.back)).toEqual(BUSY);
    await waitFor(() => expect(o.back).toHaveAttribute('data-kb-waiting'));
    await userEvent.click(o.back);
    expect(o.reads()).toBe(1);
    await o.land();
    expect(await screen.findByText('the board')).toBeInTheDocument();
  });
});

describe('dark', () => {
  beforeEach(() => { where.value = 'deployed'; });

  test('it says nothing of the load', async () => {
    const o = await open();
    await userEvent.click(o.back);
    expect(o.reads()).toBe(1);
    expect(attrs(o.back)).toEqual(REST);
    expect(o.back).not.toHaveAttribute('data-kb-waiting');
  });
});
