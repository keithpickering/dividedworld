/** The play form's Play and Clear while a play is out, the flag lit and dark. */
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { attrs, BUSY, DEAD, HELD, hold, REST } from '../test-wait.ts';
import { arm, open, post, resetPlay, restorePlay, world } from './test-play.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));
vi.mock('./Landing.tsx', () => ({ Landing: () => null }));

beforeEach(() => { where.value = 'dev'; resetPlay(); });
afterEach(() => { cleanup(); restorePlay(); });

/** A form on post 2 with the words of a refused play back in it, so that Clear is drawn; the next play is held. */
async function back() {
  const user = userEvent.setup();
  const w = world();
  await open(w);
  const press = async () => {
    await user.click(within(post(2)).getByRole('button', { name: 'Play Whoops! on post 2' }));
    return screen.findByRole('dialog', { name: 'Whoops!' });
  };
  await arm(user);
  const first = await press();
  const refused = vi.spyOn(w.fake, 'playCard').mockResolvedValueOnce({ ok: false, error: 'No.' });
  await user.type(within(first).getByRole('textbox', { name: 'Your message' }), 'hello');
  await user.click(within(first).getByRole('button', { name: 'Play as Pipewrench' }));
  await within(first).findByRole('alert');
  await user.click(within(first).getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Whoops!' })).toBeNull());
  refused.mockRestore();
  const form = await press();
  const play = within(form).getByRole<HTMLButtonElement>('button', { name: 'Play as Pipewrench' });
  const button = (name: string) => within(form).getByRole<HTMLButtonElement>('button', { name });
  return { user, w, form, play, clear: button('Clear'), cancel: button('Cancel'), held: hold(w.fake, 'playCard') };
}

describe('lit', () => {
  test('Play is busy with focus from the press and never disabled, Clear is held, Cancel rests, and no second press plays', async () => {
    const { user, form, play, clear, cancel, held } = await back();
    await user.click(play);
    expect(attrs(play)).toEqual(BUSY);
    expect(attrs(clear)).toEqual(HELD);
    expect(attrs(cancel)).toEqual(REST);
    expect(play).toHaveFocus();
    await waitFor(() => expect(play).toHaveAttribute('data-kb-waiting', ''));
    expect(clear).not.toHaveAttribute('data-kb-waiting');
    await user.click(play);
    await user.click(clear);
    await act(async () => { fireEvent.submit(form.querySelector('form')!); });
    expect(held.spy).toHaveBeenCalledTimes(1);
    expect(within(form).getByRole('textbox', { name: 'Your message' })).toHaveValue('hello');
    await held.answer({ ok: false, error: 'No.' });
    await waitFor(() => expect(attrs(play)).toEqual(REST));
    expect(attrs(clear)).toEqual(REST);
    expect(play).not.toHaveAttribute('data-kb-waiting');
  });

  test('a thrown error returns both to rest', async () => {
    const { user, play, clear, held } = await back();
    await user.click(play);
    expect(attrs(play)).toEqual(BUSY);
    await held.fail();
    await waitFor(() => expect(attrs(play)).toEqual(REST));
    expect(attrs(clear)).toEqual(REST);
  });
});

describe('dark', () => {
  beforeEach(() => { where.value = 'deployed'; });

  test('Play and Clear are disabled, as they were', async () => {
    const { user, play, clear, cancel, held } = await back();
    await user.click(play);
    expect(attrs(play)).toEqual(DEAD);
    expect(attrs(clear)).toEqual(DEAD);
    expect(attrs(cancel)).toEqual(REST);
    expect(play).not.toHaveAttribute('data-kb-waiting');
    await held.answer({ ok: false, error: 'No.' });
    await waitFor(() => expect(attrs(play)).toEqual(REST));
    expect(attrs(clear)).toEqual(REST);
  });
});
