/** "Not you? Sign out" on the link's panel while the sign-out is out, the flag lit and dark. */
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { attrs, BUSY, HELD, hold, REST } from '../test-wait.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { LinkPanel } from './LinkPanel.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));
/* A player that takes the press and never ends the arrival, so that Continue stays busy on the notice. */
vi.mock('../player.tsx', async (original) => ({ ...(await original<object>()), usePlayerIfAny: () => ({ arriving: false, heard: null, holdArrival: () => () => {}, dropArrival: () => {} }) }));
vi.mock('./session.ts', async (original) => ({ ...(await original<object>()), useSession: () => ({ signedIn: false, account: null }) }));

beforeEach(() => { where.value = 'dev'; localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const OUT = 'Not you? Sign out';
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const press = (name: string) => userEvent.click(button(name));

/** The panel signed in, as the screen starts it afresh after its press. */
async function open({ signedIn = true } = {}) {
  const fake = buildWorld();
  fake.signInAs(fake.seed.account('me', { email: 'me@example.test' }));
  const onAside = vi.fn();
  const signOut = hold(fake, 'signOut');
  renderIn(fake, <LinkPanel tokenHash="hash" signedIn={signedIn} registering={false} onAside={onAside} onRefused={() => {}} onBarred={() => {}} />, { path: '/sign-in' });
  await screen.findByRole('button', { name: signedIn ? 'Continue' : 'Sign in' });
  return { fake, onAside, signOut };
}

describe('lit', () => {
  test('a press: it is busy with focus, Continue held, and neither press does anything more', async () => {
    const o = await open();
    await press(OUT);
    expect(attrs(button(OUT))).toEqual(BUSY);
    expect(button(OUT)).toHaveFocus();
    expect(attrs(button('Continue'))).toEqual(HELD);
    await waitFor(() => expect(button(OUT)).toHaveAttribute('data-kb-waiting'));
    await press(OUT);
    await press('Continue');
    expect(o.signOut.spy).toHaveBeenCalledTimes(1);
    expect(o.onAside).not.toHaveBeenCalled();
    await o.signOut.answer();
    expect(o.onAside).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(attrs(button('Continue'))).toEqual(REST));
    expect(attrs(button(OUT))).toEqual(REST);
  });

  test('a sign-out that fails: both at rest, said as now, and the press can be made again', async () => {
    const o = await open();
    await press(OUT);
    await o.signOut.fail();
    expect(await screen.findByRole('alert')).toHaveTextContent('Signing out did not work.');
    expect(attrs(button(OUT))).toEqual(REST);
    expect(attrs(button('Continue'))).toEqual(REST);
    await press(OUT);
    expect(o.signOut.spy).toHaveBeenCalledTimes(2);
  });

  test('while Continue is busy it is still pressable', async () => {
    const o = await open({ signedIn: false });
    vi.spyOn(o.fake, 'verifyLink').mockResolvedValue({ ok: true, value: { account: 'a', barred: null } } as never);
    await press('Sign in');
    await screen.findByRole('button', { name: 'Continue' });
    await press('Continue');
    expect(attrs(button('Continue'))).toEqual(BUSY);
    expect(attrs(button(OUT))).toEqual(REST);
    await press(OUT);
    expect(o.signOut.spy).toHaveBeenCalledTimes(1);
  });
});

describe('dark', () => {
  beforeEach(() => { where.value = 'deployed'; });

  test('nothing of the wait is drawn, Continue stays pressable, and a second press signs out once', async () => {
    const o = await open();
    await press(OUT);
    expect(attrs(button(OUT))).toEqual(REST);
    expect(attrs(button('Continue'))).toEqual(REST);
    expect(button(OUT)).not.toHaveAttribute('data-kb-waiting');
    await press(OUT);
    expect(o.signOut.spy).toHaveBeenCalledTimes(1);
    await press('Continue');
    await act(async () => {});
    expect(o.onAside).toHaveBeenCalledTimes(1);
  });
});
