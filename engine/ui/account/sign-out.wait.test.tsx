/** The sign-out question's Stay signed in while the sign-out is out (the glass-loading plan, Task 6), the flag lit and dark. */
import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { draftKey, writeDraft } from '../composer/draft.ts';
import { attrs, BUSY, DEAD, HELD, hold, REST } from '../test-wait.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { useSignOut } from './sign-out.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

function Probe() {
  const signOut = useSignOut();
  return <><button type="button" onClick={signOut.press}>Leave now</button>{signOut.question}</>;
}
async function asked() {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  fake.signInAs(me);
  writeDraft(draftKey(me, 't1'), { text: 'not sent', as: null });
  renderIn(fake, <Probe />, { path: '/' });
  await new Promise((r) => { setTimeout(r, 50); });
  const out = hold(fake, 'signOut');
  await userEvent.click(screen.getByRole('button', { name: 'Leave now' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Sign out' }));
  return { out, stay: screen.getByRole('button', { name: 'Stay signed in' }), leave: screen.getByRole('button', { name: 'Sign out' }) };
}

describe('the sign-out question', () => {
  test('lit: Stay signed in is held, a press on it does not close the question, and it rests after a failure', async () => {
    const { out, stay, leave } = await asked();
    expect(attrs(leave)).toEqual(BUSY);
    expect(attrs(stay)).toEqual(HELD);
    await userEvent.click(stay);
    await userEvent.click(leave);
    expect(screen.getByRole('dialog', { name: 'Sign out?' })).toBeInTheDocument();
    expect(out.spy).toHaveBeenCalledTimes(1);
    await out.fail();
    expect(attrs(stay)).toEqual(REST);
    expect(attrs(leave)).toEqual(REST);
  });

  test('dark: Stay signed in is disabled, as it was', async () => {
    where.value = 'deployed';
    const { stay, leave } = await asked();
    expect(attrs(leave)).toEqual(BUSY);
    expect(attrs(stay)).toEqual(DEAD);
  });
});
