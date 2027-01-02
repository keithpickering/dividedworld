/** The machine's buttons while a write is out (the glass-loading plan, Task 6), the flag lit and dark. */
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { attrs, BUSY, DEAD, HELD, hold, REST } from '../test-wait.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { MachineScreen } from './Machine.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const card = (key: string, name: string) => ({ ...testInstance.cards[0]!, key, name, rarity: 'common' as const });
const machine: typeof testInstance = {
  ...testInstance,
  cards: [card('whoops', 'Whoops!'), card('dud', 'Dud')],
  machine: [{ item: { card: 'whoops' }, availability: 'onSale', price: 100 }, { item: { card: 'dud' }, availability: 'onSale', price: 25 }],
};
const UNPIN_A = 'Unpin: First';
const UNPIN_B = 'Unpin: Second';
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const press = (name: string) => userEvent.click(button(name));
const heading = () => screen.getByRole('heading', { level: 2, name: /pinned/iu });

async function open() {
  const fake = buildWorld(undefined, machine);
  const admin = fake.seed.account('machine-admin', { admin: true });
  for (const [i, title] of ['First', 'Second'].entries()) {
    const t = fake.seed.thread('announcements', null, title, 'Hello.', { at: Date.UTC(2026, 10, 20, 12) });
    fake.seed.stickyPin(t.thread, { at: Date.UTC(2026, 10, 20, 13 + i) });
  }
  fake.signInAs(admin);
  renderIn(fake, <MachineScreen />, { path: '/admin/machine', instance: machine });
  await screen.findByRole('button', { name: UNPIN_A });
  await screen.findByRole('button', { name: 'Save changes' });
  return fake;
}
const change = async () => {
  const price = screen.getByRole('textbox', { name: 'Dud: price' });
  await userEvent.clear(price);
  await userEvent.type(price, '0.50');
};
/* Rows: Whoops! first, Dud second. An arrow at an end is dead of its own accord. */
const ENDS = ['Whoops!: move up', 'Dud: move down'];
const INNER = ['Whoops!: move down', 'Dud: move up'];
const order = () => screen.getAllByRole('rowheader').map((h) => h.textContent!.slice(0, 3));

describe('lit: one wait for the page', () => {
  test('a save: Save busy, each Unpin and inner arrow held, the ends disabled, and a held press does nothing', async () => {
    const fake = await open();
    const save = hold(fake, 'saveMachine');
    const unpin = vi.spyOn(fake, 'unpinStaffThread');
    await change();
    await press('Save changes');
    expect(attrs(button('Save changes'))).toEqual(BUSY);
    for (const name of [UNPIN_A, UNPIN_B, ...INNER]) expect([name, attrs(button(name))]).toEqual([name, HELD]);
    for (const name of ENDS) expect([name, attrs(button(name))]).toEqual([name, DEAD]);
    await press('Whoops!: move down');
    await press(UNPIN_A);
    expect(order()).toEqual(['Who', 'Dud']);
    expect(unpin).not.toHaveBeenCalled();
    expect(document.body.textContent).not.toContain('Saving…');
    await save.answer({ ok: false, error: 'No.' });
    await screen.findByRole('alert');
    for (const name of ['Save changes', UNPIN_A, UNPIN_B, ...INNER]) expect([name, attrs(button(name))]).toEqual([name, REST]);
  });

  test('an unpin: that Unpin busy, the other and Save held; refused with the row standing, focus stays on it', async () => {
    const fake = await open();
    const unpin = hold(fake, 'unpinStaffThread');
    const save = vi.spyOn(fake, 'saveMachine');
    await change();
    await press(UNPIN_A);
    expect(attrs(button(UNPIN_A))).toEqual(BUSY);
    for (const name of [UNPIN_B, 'Save changes', ...INNER]) expect([name, attrs(button(name))]).toEqual([name, HELD]);
    await press(UNPIN_A);
    await press(UNPIN_B);
    await press('Save changes');
    await userEvent.type(screen.getByRole('textbox', { name: 'Dud: price' }), '{Enter}');
    expect(unpin.spy).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
    button(UNPIN_A).focus();
    await unpin.answer({ ok: false, error: 'Not yet.' });
    expect(await screen.findByRole('alert')).toHaveTextContent('Not yet.');
    for (const name of [UNPIN_A, UNPIN_B, 'Save changes', ...INNER]) expect([name, attrs(button(name))]).toEqual([name, REST]);
    expect(button(UNPIN_A)).toHaveFocus();
  });

  test('an unpin with no answer leaves focus on it', async () => {
    const fake = await open();
    const unpin = hold(fake, 'unpinStaffThread');
    await press(UNPIN_A);
    await unpin.fail();
    expect(attrs(button(UNPIN_A))).toEqual(REST);
    expect(button(UNPIN_A)).toHaveFocus();
  });

  test.each([
    ['lands', undefined],
    ['is refused because the pin was already down', { ok: false, error: 'That pin is already down.' }],
  ])('an unpin that %s moves focus to the heading as the row leaves', async (_, answer) => {
    const fake = await open();
    const real = fake.unpinStaffThread.bind(fake);
    const unpin = vi.spyOn(fake, 'unpinStaffThread').mockImplementation(async (thread) => { const a = await real(thread); return answer === undefined ? a : answer as { ok: false; error: string }; });
    await press(UNPIN_A);
    await waitFor(() => expect(screen.queryByRole('button', { name: UNPIN_A })).toBeNull());
    expect(unpin).toHaveBeenCalledTimes(1);
    expect(heading()).toHaveFocus();
  });

  test('a move keeps focus on the moved row and writes nothing', async () => {
    const fake = await open();
    const save = vi.spyOn(fake, 'saveMachine');
    await press('Whoops!: move down');
    expect(order()).toEqual(['Dud', 'Who']);
    expect(button('Whoops!: move up')).toHaveFocus();
    expect(save).not.toHaveBeenCalled();
  });
});

describe('dark: the save and the unpins wait apart, as they did', () => {
  beforeEach(() => { where.value = 'deployed'; });

  test('a save disables Save and the arrows, says Saving…, and leaves Unpin pressable', async () => {
    const fake = await open();
    hold(fake, 'saveMachine');
    const unpin = hold(fake, 'unpinStaffThread');
    await change();
    await press('Save changes');
    for (const name of ['Save changes', ...INNER, ...ENDS]) expect([name, attrs(button(name))]).toEqual([name, DEAD]);
    for (const name of [UNPIN_A, UNPIN_B]) expect([name, attrs(button(name))]).toEqual([name, REST]);
    expect(document.querySelector('.kb-machine-status')!).toHaveTextContent('Saving…');
    await press(UNPIN_A);
    expect(unpin.spy).toHaveBeenCalledTimes(1);
  });

  test('an unpin disables every Unpin and nothing else, and a refusal sends focus to the heading', async () => {
    const fake = await open();
    const unpin = hold(fake, 'unpinStaffThread');
    await press(UNPIN_A);
    for (const name of [UNPIN_A, UNPIN_B]) expect([name, attrs(button(name))]).toEqual([name, DEAD]);
    for (const name of ['Save changes', ...INNER]) expect([name, attrs(button(name))]).toEqual([name, REST]);
    expect(screen.queryByText('Saving…')).toBeNull();
    await unpin.answer({ ok: false, error: 'Not yet.' });
    await screen.findByRole('alert');
    expect(heading()).toHaveFocus();
  });
});
