/** Try again while its read is out (the glass-loading plan, Task 6): the glass's button on the glass with the flag lit, the board's everywhere else. */
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { attrs, BUSY, DEAD, hold, REST } from '../test-wait.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { GlassWaits } from '../wait.ts';
import { CharactersFailed } from './CharactersFailed.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

async function open(glass: boolean) {
  const fake = buildWorld();
  fake.signInAs(fake.seed.account('me'));
  renderIn(fake, <GlassWaits value={glass}><CharactersFailed /></GlassWaits>, { path: '/' });
  await new Promise((r) => { setTimeout(r, 50); });
  const read = hold(fake, 'myCharacters');
  const button = screen.getByRole('button', { name: 'Try again' });
  await userEvent.click(button);
  return { read, button };
}

describe('Try again', () => {
  test('lit on the glass: the glass button, busy with focus, not disabled, reading once, then at rest', async () => {
    const { read, button } = await open(true);
    expect(button).toHaveClass('kb-glass-button');
    expect(button).toHaveAttribute('data-kb-size', 's');
    expect(attrs(button)).toEqual(BUSY);
    expect(button).toHaveFocus();
    await userEvent.click(button);
    expect(read.spy).toHaveBeenCalledTimes(1);
    await read.fail();
    await vi.waitFor(() => expect(attrs(button)).toEqual(REST));
    expect(button).toHaveFocus();
  });

  test.each([
    ['lit off the glass', 'dev', false],
    ['dark on the glass', 'deployed', true],
  ] as const)('%s: the board button, disabled while the read is out', async (_, build, glass) => {
    where.value = build;
    const { button } = await open(glass);
    expect(button).toHaveClass('kb-button');
    expect(button).not.toHaveClass('kb-glass-button');
    expect(attrs(button)).toEqual(DEAD);
  });
});
