/** Settings' Show tips again and Replay the HUD tour while one is out (the glass-loading plan, Task 6), the flag lit and dark. */
import { act, cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LoadedSettings } from '../loaded.tsx';
import { attrs, BUSY, HELD, hold, REST } from '../test-wait.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { pagePreferences } from './pagePreferences.ts';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; Element.prototype.scrollIntoView = vi.fn(); localStorage.clear(); pagePreferences.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const RESTORE = 'Show tips again';
const REPLAY = 'Replay the HUD tour';
async function open() {
  const fake = buildWorld();
  fake.signInAs(fake.seed.account('me'));
  renderIn(fake, <LoadedSettings />, { path: '/settings' });
  await screen.findByRole('button', { name: RESTORE });
  return { fake, restore: hold(fake, 'restoreTips'), replay: hold(fake, 'replayTour') };
}
const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => userEvent.click(button(name));

describe('lit', () => {
  test.each([
    ['restore', RESTORE, REPLAY, { ok: false, error: 'No.' }],
    ['restore', RESTORE, REPLAY, undefined],
    ['replay', REPLAY, RESTORE, null],
  ] as const)('%s: the one pressed is busy with focus, the other held, and it rests on an answer, a refusal or no answer', async (key, pressed, other, answer) => {
    const calls = await open();
    await press(pressed);
    expect(attrs(button(pressed))).toEqual(BUSY);
    expect(attrs(button(other))).toEqual(HELD);
    expect(button(pressed)).toHaveFocus();
    await press(pressed);
    await press(other);
    expect(calls.restore.spy.mock.calls.length + calls.replay.spy.mock.calls.length).toBe(1);
    if (answer === null) {
      await calls[key].fail();
      expect(screen.getByRole('alert')).toHaveTextContent(/no answer came back/iu);
    } else await calls[key].answer(answer);
    expect(attrs(button(RESTORE))).toEqual(REST);
    expect(attrs(button(REPLAY))).toEqual(REST);
  });

  test('an answer that cannot be read is said as a lost one, and both rest', async () => {
    const { restore } = await open();
    await press(RESTORE);
    await restore.answer({ ok: true });
    expect(screen.getByRole('alert')).toHaveTextContent(/no answer came back/iu);
    expect(attrs(button(RESTORE))).toEqual(REST);
    expect(attrs(button(REPLAY))).toEqual(REST);
  });

  test('the switch pressed while one is out leaves it busy', async () => {
    await open();
    await press(RESTORE);
    await userEvent.click(screen.getByRole('switch', { name: 'Tips' }).closest('label')!);
    expect(attrs(button(RESTORE))).toEqual(BUSY);
  });

  test('another account signing in while one is out finds both at rest', async () => {
    const { fake } = await open();
    await press(RESTORE);
    await act(async () => { fake.signInAs(fake.seed.account('other')); });
    await screen.findByRole('button', { name: RESTORE });
    expect(attrs(button(RESTORE))).toEqual(REST);
    expect(attrs(button(REPLAY))).toEqual(REST);
  });
});

test('dark: both are plain buttons, and a second press is sent in its turn, as before', async () => {
  where.value = 'deployed';
  const { restore, replay } = await open();
  await press(RESTORE);
  expect(attrs(button(RESTORE))).toEqual(REST);
  expect(attrs(button(REPLAY))).toEqual(REST);
  await press(REPLAY);
  await restore.answer();
  expect(replay.spy).toHaveBeenCalledTimes(1);
});
