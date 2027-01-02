/** The address the open-account form says while a provider's account waits to be connected (OpenAccount.tsx). */
import { act, cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { TEST_CODE } from '../data/fake.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { OpenAccount } from './OpenAccount.tsx';
import { writeWaiting } from './providers/waiting.ts';

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 50)); });
async function world() {
  const fake = buildWorld();
  for (const login of ['first@example.test', 'second@example.test']) fake.seed.login(login);
  await fake.verifyCode('first@example.test', TEST_CODE);
  return fake;
}

test('with nothing waiting the address is neither asked for nor said; once something waits, it is said', async () => {
  const fake = await world();
  const asked = vi.spyOn(fake, 'signInAddress');
  renderIn(fake, <OpenAccount />, { path: '/' });
  await screen.findByRole('button', { name: 'Sign out' });
  await settle();
  expect(asked).not.toHaveBeenCalled();
  act(() => { writeWaiting(fake, 'c1', 'discord'); });
  expect(await screen.findByText('You are signed in as first@example.test.')).toBeInTheDocument();
});

test('an address read for a session that has since changed is not said over the one signed in now', async () => {
  const fake = await world();
  writeWaiting(fake, 'c1', 'discord');
  let late: (address: string) => void = () => {};
  vi.spyOn(fake, 'signInAddress').mockReturnValueOnce(new Promise((done) => { late = done; }));
  renderIn(fake, <OpenAccount />, { path: '/' });
  await screen.findByRole('button', { name: 'Sign out' });
  await settle();
  await act(async () => { await fake.verifyCode('second@example.test', TEST_CODE); });
  expect(await screen.findByText('You are signed in as second@example.test.')).toBeInTheDocument();
  await act(async () => { late('first@example.test'); });
  await settle();
  expect(screen.getByText('You are signed in as second@example.test.')).toBeInTheDocument();
});
