/** Unfollow on Alerts while its call is out: each row's wait is its own, and focus moves only when it is not on a control still listed. */
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { attrs, BUSY, hold, REST } from '../test-wait.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { AlertsScreen } from './Alerts.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const HOUR = 3_600_000;
const T0 = Date.UTC(2026, 10, 2);
const unfollowName = (title: string) => `Unfollow \u2018${title}\u2019`;
const button = (title: string) => screen.getByRole<HTMLButtonElement>('button', { name: unfollowName(title) });
const gone = (title: string) => waitFor(() => expect(screen.queryByRole('button', { name: unfollowName(title) })).toBeNull());

/** Three followed threads, listed newest first: cherry, banana, apple. */
async function open() {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const spritey = fake.seed.character(fake.seed.account('other'), 'Spritey', 'face');
  ['apple', 'banana', 'cherry'].forEach((title, i) => {
    const { thread } = fake.seed.thread('general', pipe, title, 'opening', { at: T0 + i * HOUR });
    fake.seed.post(thread, spritey, 'more words', { at: T0 + (10 + i) * HOUR });
  });
  fake.signInAs(me);
  const doc = await fake.alertsPage(null);
  const boot = await fake.boot();
  const held = hold(fake, 'follow');
  renderIn(fake, <AlertsScreen doc={doc} />, { path: '/alerts', boot });
  await screen.findByRole('button', { name: unfollowName('apple') });
  return { fake, held };
}

describe('lit', () => {
  test('one out is busy with focus and a meter, its words still underlined; another row is pressable and waits on its own', async () => {
    const { held } = await open();
    const words = button('cherry').querySelector('.kb-alerts-word');
    expect(words).not.toBeNull();
    expect(words!.parentElement).toHaveClass('kb-wait-swap');
    await userEvent.click(button('cherry'));
    expect(attrs(button('cherry'))).toEqual(BUSY);
    expect(button('cherry')).toHaveFocus();
    expect(attrs(button('banana'))).toEqual(REST);
    await waitFor(() => expect(words!.parentElement).toHaveAttribute('data-kb-waiting'));
    await userEvent.click(button('banana'));
    expect(attrs(button('banana'))).toEqual(BUSY);
    await userEvent.click(button('cherry'));
    await userEvent.click(button('banana'));
    expect(held.spy).toHaveBeenCalledTimes(2);
  });

  test.each(['refused', 'thrown'] as const)('%s: back at rest, and it can be pressed again', async (how) => {
    const { held } = await open();
    await userEvent.click(button('cherry'));
    if (how === 'refused') await held.answer({ ok: false, error: 'No.' }); else await held.fail();
    await waitFor(() => expect(attrs(button('cherry'))).toEqual(REST));
    expect(button('cherry')).toHaveFocus();
    await userEvent.click(button('cherry'));
    expect(held.spy).toHaveBeenCalledTimes(2);
  });

  test('two out: the first to land leaves focus on the second, and the second then moves it on', async () => {
    const { held } = await open();
    await userEvent.click(button('cherry'));
    await userEvent.click(button('banana'));
    await held.answer();
    await gone('cherry');
    expect(button('banana')).toHaveFocus();
    await held.answer();
    await gone('banana');
    expect(document.activeElement!.closest('li')).toHaveTextContent('apple');
  });

  test('two out that each had the other as the row to go to: focus goes to the row that is left', async () => {
    const { held } = await open();
    await userEvent.click(button('banana'));
    await userEvent.click(button('apple'));
    await held.answer();
    await gone('banana');
    await held.answer();
    await gone('apple');
    expect(document.activeElement!.closest('li')).toHaveTextContent('cherry');
  });

  test('a focus on a control still in the list is left where it is', async () => {
    const { held } = await open();
    await userEvent.click(button('cherry'));
    button('apple').focus();
    await held.answer();
    await gone('cherry');
    expect(button('apple')).toHaveFocus();
  });

  test('a focus on the list itself is moved to the row that took the place', async () => {
    const { held } = await open();
    await userEvent.click(button('cherry'));
    screen.getByRole('group', { name: 'Your alerts' }).focus();
    await held.answer();
    await gone('cherry');
    expect(document.activeElement!.closest('li')).toHaveTextContent('banana');
  });

  test('a refused one claims no later change of rows', async () => {
    const { held } = await open();
    await userEvent.click(button('cherry'));
    await held.answer({ ok: false, error: 'No.' });
    await userEvent.click(button('banana'));
    (document.activeElement as HTMLElement).blur();
    await held.answer();
    await gone('banana');
    expect(document.activeElement!.closest('li')).toHaveTextContent('apple');
  });
});

describe('dark', () => {
  beforeEach(() => { where.value = 'deployed'; });

  test('it draws nothing of the wait, and a second press calls nothing', async () => {
    const { held } = await open();
    await userEvent.click(button('cherry'));
    expect(attrs(button('cherry'))).toEqual(REST);
    expect(button('cherry').querySelector('.kb-wait-swap, .kb-spinner')).toBeNull();
    await userEvent.click(button('cherry'));
    expect(held.spy).toHaveBeenCalledTimes(1);
    await act(async () => {});
  });
});
