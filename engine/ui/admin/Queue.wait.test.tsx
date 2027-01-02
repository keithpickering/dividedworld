/** The to-do list's Dismiss buttons while one is out (the glass-loading plan, Task 6), the flag lit and dark. */
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LoadedQueue } from '../loaded.tsx';
import { attrs, BUSY, DEAD, HELD, hold, REST } from '../test-wait.ts';
import { buildWorld, renderIn } from '../test-world.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

async function open() {
  const fake = buildWorld();
  fake.seed.staff('old-boss', 'Old Boss', 'boss');
  fake.seed.staff('comptroller', 'Comptroller', 'mod');
  fake.seed.handover({ outgoing: 'old-boss', boss: 'comptroller', at: fake.clock.now() - 7_200_000, how: 'rotation', bossWas: 'mod', outgoingOffice: 'member' });
  fake.seed.staff('third', 'Third', 'mod');
  fake.seed.handover({ outgoing: 'comptroller', boss: 'third', at: fake.clock.now() - 3_600_000, how: 'rotation', bossWas: 'mod', outgoingOffice: 'member' });
  fake.signInAs(fake.seed.account('queue-admin', { admin: true }));
  renderIn(fake, <LoadedQueue />, { path: '/admin/queue' });
  const todo = await screen.findByRole('region', { name: /^To do/u });
  const dismiss = (season: number) => within(todo).getByRole('button', { name: `Dismiss the season ${season} to-do` });
  const held = hold(fake, 'dismissHandoverTodo');
  await userEvent.click(dismiss(2));
  return { held, two: dismiss(2), three: dismiss(3) };
}

describe('Dismiss', () => {
  test('lit: the one pressed is busy with focus, the other held, and a held press calls nothing', async () => {
    const { held, two, three } = await open();
    expect(attrs(two)).toEqual(BUSY);
    expect(attrs(three)).toEqual(HELD);
    expect(two).toHaveFocus();
    await userEvent.click(three);
    await userEvent.click(two);
    expect(held.spy).toHaveBeenCalledTimes(1);
    await held.answer({ ok: false, error: 'No.' });
    expect(await screen.findByText('No.')).toHaveAttribute('role', 'alert');
    expect(attrs(two)).toEqual(REST);
    expect(attrs(three)).toEqual(REST);
  });

  test('dark: the other is disabled, as it was', async () => {
    where.value = 'deployed';
    const { two, three } = await open();
    expect(attrs(two)).toEqual(BUSY);
    expect(attrs(three)).toEqual(DEAD);
  });
});
