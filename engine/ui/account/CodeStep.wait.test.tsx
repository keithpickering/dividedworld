/** The code's step's two buttons while one is out (the glass-loading plan, Task 6), the flag lit and dark. */
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { attrs, BUSY, HELD, hold, REST } from '../test-wait.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { CodeStep } from './CodeStep.tsx';
import { useLanding } from './landing.ts';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

type Props = Omit<Parameters<typeof CodeStep>[0], 'landing'>;
function Step(props: Props) { return <CodeStep {...props} landing={useLanding()} />; }
const onResend = vi.fn<Props['onResend']>(() => new Promise(() => {}));
function open() {
  onResend.mockClear();
  const fake = buildWorld();
  renderIn(fake, <Step email="known@example.test" sent={null} onResend={onResend} onBack={() => {}} onBarred={() => {}} />);
  return hold(fake, 'verifyCode');
}
const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => userEvent.click(button(name));
const IN = 'Sign in';
const AGAIN = 'Send a new code';
/* Signed in, and the session not yet heard: the page is landing. */
const LANDED = { ok: true, value: { account: 'a1', barred: null } };

describe('lit', () => {
  test('a code being checked: Sign in busy, Send a new code held, and a press on either calls nothing more', async () => {
    const verify = open();
    await press(IN);
    expect(attrs(button(IN))).toEqual(BUSY);
    expect(attrs(button(AGAIN))).toEqual(HELD);
    expect(button(IN)).toHaveFocus();
    await press(AGAIN);
    await press(IN);
    expect(verify.spy).toHaveBeenCalledTimes(1);
    expect(onResend).not.toHaveBeenCalled();
    await verify.answer({ ok: false, error: 'Wrong.' });
    expect(attrs(button(IN))).toEqual(REST);
    expect(attrs(button(AGAIN))).toEqual(REST);
  });

  test('a new code being sent: it is busy with focus and Sign in held', async () => {
    const verify = open();
    await press(AGAIN);
    expect(attrs(button(AGAIN))).toEqual(BUSY);
    expect(attrs(button(IN))).toEqual(HELD);
    expect(button(AGAIN)).toHaveFocus();
    await press(IN);
    expect(verify.spy).not.toHaveBeenCalled();
  });

  test('landing: Sign in stays busy', async () => {
    const verify = open();
    await press(IN);
    await verify.answer(LANDED);
    expect(attrs(button(IN))).toEqual(BUSY);
    expect(attrs(button(AGAIN))).toEqual(HELD);
  });
});

test.each([['a check', IN], ['a send', AGAIN]])('dark: %s spins both, as it did', async (_, name) => {
  where.value = 'deployed';
  open();
  await press(name);
  for (const b of [IN, AGAIN]) {
    expect(attrs(button(b))).toEqual(BUSY);
    expect(button(b)).toHaveAttribute('data-kb-waiting', '');
  }
});
