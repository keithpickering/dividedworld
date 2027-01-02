/** I agree and Sign out while one is out (the glass-loading plan, Task 6), the flag lit and dark. */
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { attrs, BUSY, HELD, hold, REST } from '../test-wait.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { Accept } from './Accept.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

async function open() {
  const fake = buildWorld();
  fake.signInAs(fake.seed.account('me'));
  renderIn(fake, <Accept />, { path: '/' });
  await userEvent.click(screen.getByRole('checkbox', { name: /18 or older/u }));
  return { agreeing: hold(fake, 'acceptConduct'), out: hold(fake, 'signOut') };
}
const AGREE = 'I agree';
const OUT = 'Sign out';
const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => userEvent.click(button(name));

describe('lit', () => {
  test.each([[AGREE, OUT], [OUT, AGREE]])('%s pressed is busy with focus and %s held', async (pressed, other) => {
    const { agreeing, out } = await open();
    await press(pressed);
    expect(attrs(button(pressed))).toEqual(BUSY);
    expect(attrs(button(other))).toEqual(HELD);
    expect(button(pressed)).toHaveFocus();
    await press(other);
    await press(pressed);
    expect(agreeing.spy.mock.calls.length + out.spy.mock.calls.length).toBe(1);
    if (pressed === AGREE) await agreeing.answer({ ok: false, error: 'No.' });
    else await out.fail();
    await screen.findByRole('alert');
    expect(attrs(button(pressed))).toEqual(REST);
    expect(attrs(button(other))).toEqual(REST);
    expect(button(pressed)).toHaveFocus();
  });

  test('landing keeps I agree busy and Sign out pressable', async () => {
    const { agreeing, out } = await open();
    await press(AGREE);
    await agreeing.answer({ ok: true, value: null });
    expect(attrs(button(AGREE))).toEqual(BUSY);
    expect(attrs(button(OUT))).toEqual(REST);
    await press(OUT);
    expect(out.spy).toHaveBeenCalledTimes(1);
    expect(attrs(button(AGREE))).toEqual(BUSY);
  });
});

describe('dark', () => {
  beforeEach(() => { where.value = 'deployed'; });

  test.each([AGREE, OUT])('%s pressed spins both, as it did', async (pressed) => {
    await open();
    await press(pressed);
    for (const name of [AGREE, OUT]) {
      expect(attrs(button(name))).toEqual(BUSY);
      expect(button(name)).toHaveAttribute('data-kb-waiting', '');
    }
  });

  test('landing spins I agree alone', async () => {
    const { agreeing } = await open();
    await press(AGREE);
    await agreeing.answer({ ok: true, value: null });
    expect(attrs(button(AGREE))).toEqual(BUSY);
    expect(attrs(button(OUT))).toEqual(REST);
  });
});
