/**
 * Acceptance tests for the admin screens' buttons while a write is out (Task 6): on Trophies and The machine, the pressed
 * button is busy and keeps focus, every other write button that could be pressed is held and not disabled, and all are at
 * rest once the call answers or is refused.
 * Boundary: engine/ui/admin/Trophies.tsx, engine/ui/admin/Machine.tsx, engine/ui/data/fake.ts, engine/ui/data/api.ts,
 * engine/ui/context.tsx, engine/ui/router.tsx.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Fake } from '../data/fake.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { MachineScreen } from './Machine.tsx';
import { TrophiesScreen } from './Trophies.tsx';

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

/** Holds one call of the backend: `calls` counts the asks, `answer` gives the first one its answer, or lets the backend give its own. */
function hold(fake: Fake, name: 'awardTrophy' | 'saveMachine') {
  const real = (fake[name] as (...a: unknown[]) => Promise<unknown>).bind(fake);
  const waiting: { resolve: (v: unknown) => void; args: unknown[] }[] = [];
  const spy = vi.spyOn(fake, name).mockImplementation(((...args: unknown[]) => new Promise((resolve) => waiting.push({ resolve, args }))) as never);
  return {
    spy,
    answer: async (refusal?: string) => {
      const first = waiting.shift()!;
      await act(async () => { first.resolve(refusal === undefined ? await real(...first.args) : { ok: false, error: refusal }); });
    },
  };
}

const assertHeld = (button: HTMLElement) => {
  expect(button).toHaveAttribute('aria-disabled', 'true');
  expect(button).not.toHaveAttribute('disabled');
};
const assertAtRest = (buttons: readonly HTMLElement[]) => {
  for (const b of buttons) {
    expect(b).not.toHaveAttribute('aria-busy');
    expect(b).not.toHaveAttribute('aria-disabled');
    expect(b).not.toHaveAttribute('data-kb-wait-held');
  }
};

const shop: typeof testInstance = {
  ...testInstance,
  gear: [{ key: 'band', name: 'Headband', line: 'Holds a thought in place.', rarity: 'common' }],
};

/** Trophies with an award to take back and a failed award to give by hand, a character typed and a trophy chosen for Award. */
async function trophies() {
  const fake = buildWorld(undefined, shop);
  const root = fake.seed.account('root', { admin: true });
  const ana = fake.seed.account('ana');
  const pipe = fake.seed.character(ana, 'Pipewrench', 'heel');
  const bones = fake.seed.character(ana, 'Dr. Bones', 'face');
  fake.seed.award(bones, 'p1', { by: 'admin', at: Date.parse('2026-10-01T00:00:00Z') });
  fake.seed.awardFailure({ move: null, season: 3, at: '2026-10-02T00:00:00Z', error: 'it did not write', trophy: null, characters: [{ id: pipe, name: 'Pipewrench', place: 1 }] });
  fake.signInAs(root);
  const call = hold(fake, 'awardTrophy');
  renderIn(fake, <TrophiesScreen />, { instance: shop, path: '/admin/trophies' });
  const form = await screen.findByRole('region', { name: 'Award a trophy' });
  const award = within(form).getByRole('button', { name: 'Award' });
  const others = [
    screen.getByRole('button', { name: 'Grant' }),
    screen.getByRole('button', { name: 'Make it' }),
    screen.getByRole('button', { name: /^Reverse / }),
    screen.getByRole('button', { name: /^Give .+ to Pipewrench$/ }),
  ];
  for (const b of others) expect(b).toBeEnabled();
  await userEvent.selectOptions(within(form).getByRole('combobox', { name: 'Trophy' }), 'p1');
  await userEvent.type(within(form).getByRole('textbox', { name: 'To the character' }), 'Pipewrench');
  await userEvent.click(award);
  await waitFor(() => expect(call.spy).toHaveBeenCalledTimes(1));
  return { call, award, others };
}

describe('Trophies, while an award is out', () => {
  test('Award is busy with focus, the other write buttons are held, and a second press calls nothing', async () => {
    const { call, award, others } = await trophies();
    expect(award).toHaveAttribute('aria-busy', 'true');
    expect(award).not.toHaveAttribute('disabled');
    expect(award).toHaveFocus();
    for (const b of others) assertHeld(b);
    await userEvent.click(award);
    expect(call.spy).toHaveBeenCalledTimes(1);
    await call.answer();
    await screen.findByText('Gave P1 to Pipewrench.');
    await waitFor(() => expect(award).not.toHaveAttribute('aria-busy'));
    expect(award).toHaveFocus();
    assertAtRest(screen.getAllByRole('button'));
  });

  test('a refusal leaves Award with focus and nothing busy or held', async () => {
    const { call, award, others } = await trophies();
    for (const b of others) assertHeld(b);
    await call.answer('No such trophy.');
    await screen.findByRole('alert');
    expect(award).toHaveFocus();
    assertAtRest([award, ...others]);
  });
});

const card = (key: string, name: string) => ({ ...testInstance.cards[0]!, key, name, rarity: 'common' as const });
const machine: typeof testInstance = {
  ...testInstance,
  cards: [card('whoops', 'Whoops!'), card('dud', 'Dud')],
  machine: [{ item: { card: 'whoops' }, availability: 'onSale', price: 100 }, { item: { card: 'dud' }, availability: 'onSale', price: 25 }],
};

/** The machine with a pinned staff thread (its Unpin is the screen's other write) and a price changed, then Save changes pressed. */
async function saving() {
  const fake = buildWorld(undefined, machine);
  const admin = fake.seed.account('machine-admin', { admin: true });
  const thread = fake.seed.thread('announcements', null, 'Improvement Initiative #1', 'Hello.', { at: Date.UTC(2026, 10, 20, 12) });
  fake.seed.stickyPin(thread.thread, { at: Date.UTC(2026, 10, 20, 13) });
  fake.signInAs(admin);
  const call = hold(fake, 'saveMachine');
  renderIn(fake, <MachineScreen />, { path: '/admin/machine', instance: machine });
  const unpin = await screen.findByRole('button', { name: 'Unpin: Improvement Initiative #1' });
  const price = screen.getByRole('textbox', { name: 'Dud: price' });
  await userEvent.clear(price);
  await userEvent.type(price, '0.50');
  const save = screen.getByRole('button', { name: 'Save changes' });
  await userEvent.click(save);
  await waitFor(() => expect(call.spy).toHaveBeenCalledTimes(1));
  return { call, save, unpin };
}

describe('The machine, while a save is out', () => {
  test('Save changes is busy with focus, Unpin is held, a second press calls nothing, and no element says "Saving…"', async () => {
    const { call, save, unpin } = await saving();
    expect(save).toHaveAttribute('aria-busy', 'true');
    expect(save).not.toHaveAttribute('disabled');
    expect(save).toHaveFocus();
    assertHeld(unpin);
    expect(document.body.textContent).not.toContain('Saving…');
    await userEvent.click(save);
    expect(call.spy).toHaveBeenCalledTimes(1);
    await call.answer();
    await waitFor(() => expect(save).not.toHaveAttribute('aria-busy'));
    expect(save).toHaveFocus();
    assertAtRest([save, unpin]);
  });

  test('a refusal leaves Save changes with focus and nothing busy or held', async () => {
    const { call, save, unpin } = await saving();
    assertHeld(unpin);
    await call.answer('That price will not do.');
    await screen.findByRole('alert');
    expect(save).toHaveFocus();
    assertAtRest([save, unpin]);
  });
});
