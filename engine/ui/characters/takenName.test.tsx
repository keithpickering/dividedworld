/** `useTakenName`: when the application is read, how often, and whom its answer is for. */
import { act, cleanup, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { TEST_CODE } from '../data/fake.ts';
import { PRONOUN_PRESETS } from '../../rules/pronouns.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { useTakenName } from './takenName.ts';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { localStorage.clear(); where.value = 'dev'; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 100)));
const form = { name: 'Gloomba', class: 'heel', pronouns: PRONOUN_PRESETS.he };

/** Signed in to the account an application opened after its name was taken. */
async function taken() {
  const fake = buildWorld({ registrationMode: 'open' });
  const rival = fake.seed.account('rival');
  await fake.requestCode('new@example.test', null, null, 3, undefined, form);
  fake.seed.character(rival, 'Gloomba', 'face');
  await fake.verifyCode('new@example.test', TEST_CODE);
  return { fake, rival, account: (await fake.session()).account! };
}

function Probe() {
  const taken = useTakenName();
  return <p data-testid="taken">{taken === undefined ? 'waiting' : taken?.name ?? 'none'}</p>;
}
const shown = () => screen.getByTestId('taken').textContent;

test('reads once, and keeps the answer after a character is made', async () => {
  const { fake } = await taken();
  const read = vi.spyOn(fake, 'myApplication');
  renderIn(fake, <Probe />);
  await waitFor(() => expect(shown()).toBe('Gloomba'));
  await act(async () => { await fake.createCharacter('Another', 'face'); });
  await settle();
  expect(shown()).toBe('Gloomba');
  expect(read).toHaveBeenCalledTimes(1);
});

test('a failed read is no answer, and is not tried again', async () => {
  const { fake } = await taken();
  const read = vi.spyOn(fake, 'myApplication').mockRejectedValue(new Error('down'));
  renderIn(fake, <Probe />);
  await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
  await settle();
  expect(shown()).toBe('none');
  expect(read).toHaveBeenCalledTimes(1);
});

test('an application whose class the instance no longer has is not said to have lost its name: the player starts afresh', async () => {
  const { fake } = await taken();
  const read = vi.spyOn(fake, 'myApplication').mockResolvedValue({ ...form, class: 'jobber' });
  renderIn(fake, <Probe />);
  await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
  await settle();
  expect(shown()).toBe('none');
});

test('is not read for a player who has a character', async () => {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  fake.seed.character(me, 'Pipewrench', 'face');
  fake.signInAs(me);
  const read = vi.spyOn(fake, 'myApplication');
  renderIn(fake, <Probe />);
  await settle();
  expect(read).not.toHaveBeenCalled();
});

test('one account\'s answer is not given to another', async () => {
  const { fake, account } = await taken();
  const other = fake.seed.account('other');
  renderIn(fake, <Probe />);
  await waitFor(() => expect(shown()).toBe('Gloomba'));
  act(() => fake.signInAs(other));
  await waitFor(() => expect(shown()).toBe('none'));
  await settle();
  expect(shown()).toBe('none');
  act(() => fake.signInAs(account));
  await waitFor(() => expect(shown()).toBe('Gloomba'));
});

test('an answer that lands after a switch is dropped', async () => {
  const { fake } = await taken();
  const other = fake.seed.account('other');
  let land!: (v: typeof form) => void;
  const read = vi.spyOn(fake, 'myApplication').mockImplementationOnce(() => new Promise((r) => { land = r; }));
  renderIn(fake, <Probe />);
  await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
  act(() => fake.signInAs(other));
  await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  await act(async () => { land(form); });
  expect(shown()).toBe('none');
});

test('the last account\'s answer is not shown while the next one\'s is read, and its late failure takes nothing from it', async () => {
  const { fake, account } = await taken();
  const other = fake.seed.account('other');
  let fail!: (e: Error) => void;
  let land!: (v: typeof form) => void;
  const read = vi.spyOn(fake, 'myApplication');
  renderIn(fake, <Probe />);
  await waitFor(() => expect(shown()).toBe('Gloomba'));
  read.mockImplementationOnce(() => new Promise((_, r) => { fail = r; }));
  act(() => fake.signInAs(other));
  await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
  expect(shown()).toBe('waiting');
  read.mockImplementationOnce(() => new Promise((r) => { land = r; }));
  act(() => fake.signInAs(account));
  await waitFor(() => expect(read).toHaveBeenCalledTimes(3));
  await act(async () => { land(form); });
  await act(async () => { fail(new Error('down')); });
  expect(shown()).toBe('Gloomba');
});

test('dark, it asks nothing', async () => {
  where.value = 'deployed';
  const { fake } = await taken();
  const read = vi.spyOn(fake, 'myApplication');
  renderIn(fake, <Probe />);
  await settle();
  expect(read).not.toHaveBeenCalled();
  expect(shown()).toBe('none');
});
