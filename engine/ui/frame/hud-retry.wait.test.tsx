/** The HUD's Try again while the player's rows are read again, the flag lit and dark. */
import { act, cleanup, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { attrs, BUSY, REST } from '../test-wait.ts';
import { hud, resetFrame, restoreFrame, setup } from './test-frame.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; resetFrame(); });
afterEach(() => { cleanup(); restoreFrame(); });

async function open() {
  const { api } = setup(true, 'fails');
  const h = await hud();
  const button = await within(h).findByRole('button', { name: 'Try again' });
  let fail!: () => void;
  const read = vi.spyOn(api, 'myCharacters').mockImplementation(() => new Promise((_, reject) => { fail = () => reject(new Error('down')); }));
  await userEvent.click(button);
  return { button, read, fail: () => act(async () => { fail(); }) };
}

describe('Try again', () => {
  test('lit: busy with focus and a meter, reading once, then at rest and pressable again', async () => {
    const o = await open();
    expect(attrs(o.button)).toEqual(BUSY);
    expect(o.button).toHaveFocus();
    await waitFor(() => expect(o.button).toHaveAttribute('data-kb-waiting'));
    await userEvent.click(o.button);
    expect(o.read).toHaveBeenCalledTimes(1);
    await o.fail();
    await waitFor(() => expect(attrs(o.button)).toEqual(REST));
    await userEvent.click(o.button);
    expect(o.read).toHaveBeenCalledTimes(2);
  });

  test('dark: nothing of the wait is drawn, and a second press reads nothing', async () => {
    where.value = 'deployed';
    const o = await open();
    expect(attrs(o.button)).toEqual(REST);
    expect(o.button).not.toHaveAttribute('data-kb-waiting');
    await userEvent.click(o.button);
    expect(o.read).toHaveBeenCalledTimes(1);
  });
});
