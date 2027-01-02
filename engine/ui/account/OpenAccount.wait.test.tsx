/** The open-account form's three buttons while one is out (the glass-loading plan, Task 6), the flag lit and dark. */
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { TEST_CODE } from '../data/fake.ts';
import { attrs, BUSY, HELD, hold, REST } from '../test-wait.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { OpenAccount } from './OpenAccount.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

async function open() {
  const fake = buildWorld();
  fake.seed.login('linked@example.test');
  await fake.verifyCode('linked@example.test', TEST_CODE);
  renderIn(fake, <OpenAccount />, { path: '/' });
  await screen.findByRole('button', { name: 'Sign out' });
  return { opening: hold(fake, 'openAccount'), out: hold(fake, 'signOut') };
}
const OPEN = 'Open the account';
const OUT = 'Sign out';
const OTHER = 'Use another address';
const ALL = [OPEN, OUT, OTHER];
const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => userEvent.click(button(name));
const OPENED = { ok: true, value: { opened: true } };

describe('lit', () => {
  test.each(ALL)('%s pressed is busy with focus, the others held, and no press calls anything more', async (pressed) => {
    const { opening, out } = await open();
    await press(pressed);
    for (const name of ALL) expect([name, attrs(button(name))]).toEqual([name, name === pressed ? BUSY : HELD]);
    expect(button(pressed)).toHaveFocus();
    for (const name of [...ALL.filter((n) => n !== pressed), pressed]) await press(name);
    expect(opening.spy.mock.calls.length + out.spy.mock.calls.length).toBe(1);
    if (pressed === OPEN) await opening.answer({ ok: false, error: 'No.' });
    else await out.fail();
    await screen.findByRole('alert');
    for (const name of ALL) expect([name, attrs(button(name))]).toEqual([name, REST]);
    expect(button(pressed)).toHaveFocus();
  });

  test('landing keeps Open busy and the ways out pressable, and busy still while one of them is out', async () => {
    const { opening, out } = await open();
    await press(OPEN);
    await opening.answer(OPENED);
    expect(attrs(button(OPEN))).toEqual(BUSY);
    expect(attrs(button(OUT))).toEqual(REST);
    expect(attrs(button(OTHER))).toEqual(REST);
    await press(OUT);
    expect(out.spy).toHaveBeenCalledTimes(1);
    expect(attrs(button(OPEN))).toEqual(BUSY);
    expect(attrs(button(OUT))).toEqual(BUSY);
    expect(attrs(button(OTHER))).toEqual(HELD);
  });
});

describe('dark', () => {
  beforeEach(() => { where.value = 'deployed'; });

  test.each(ALL)('%s pressed spins all three, as it did', async (pressed) => {
    await open();
    await press(pressed);
    for (const name of ALL) {
      expect(attrs(button(name))).toEqual(BUSY);
      expect(button(name)).toHaveAttribute('data-kb-waiting', '');
    }
  });

  test('landing spins Open alone', async () => {
    const { opening } = await open();
    await press(OPEN);
    await opening.answer(OPENED);
    expect(attrs(button(OPEN))).toEqual(BUSY);
    expect(attrs(button(OUT))).toEqual(REST);
    expect(attrs(button(OTHER))).toEqual(REST);
  });
});
