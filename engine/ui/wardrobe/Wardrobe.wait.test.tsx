/** The wardrobe's controls while an outfit is being saved, the flag lit and dark. */
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Instance } from '../../rules/types.ts';
import { attrs, BUSY, DEAD, HELD, hold, REST } from '../test-wait.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { Wardrobe } from './Wardrobe.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const shop: Instance = {
  ...testInstance,
  gear: [{ key: 'band', name: 'Headband', line: 'Holds a thought in place.', rarity: 'common' }, { key: 'visor', name: 'Visor', line: 'Looks where it is told.', rarity: 'common' }],
};

const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const ALWAYS = ['Move left', 'Move up', 'Move down', 'Move right', 'Bigger', 'Smaller', 'Turn left ↺', 'Turn right ↻', 'Take it off'];
const control = (name: string) => name.startsWith('Turn ') ? screen.getByRole<HTMLButtonElement>('button', { name: name.slice(0, -2) }) : button(name);
const radios = () => screen.getAllByRole<HTMLInputElement>('radio', { name: /facing|Front/iu });

/** Two pieces on a mask, the visor chosen and on top (so Bring forward has nowhere to go), and the save held. */
async function open({ save = true, copies = 1 } = {}) {
  const fake = buildWorld(undefined, shop);
  const account = fake.seed.account('ana');
  const pipe = fake.seed.character(account, 'Pipewrench', 'heel');
  fake.seed.avatar(pipe, { square: 'https://img.test/sq.webp', portrait: 'https://img.test/p.webp' });
  fake.seed.gear(account, { band: copies, visor: copies });
  fake.signInAs(account);
  renderIn(fake, <Wardrobe />, { instance: shop, path: '/wardrobe' });
  for (const name of ['Headband', 'Visor']) fireEvent.keyDown(await screen.findByRole('radio', { name }), { key: 'Enter' });
  const held = hold(fake, 'setOutfit');
  if (save) await userEvent.click(button('Save the outfit'));
  return { fake, held };
}
const fieldset = () => screen.getByRole('group', { name: 'Facing' });

describe('lit: a save', () => {
  test.each(['refused', 'thrown'] as const)('%s: Save is busy with focus, the moves held and not disabled, and a held press changes nothing', async (how) => {
    const { held } = await open();
    const before = screen.getByRole('group', { name: 'Visor, selected' }).getAttribute('style');
    expect(attrs(button('Save the outfit'))).toEqual(BUSY);
    expect(button('Save the outfit')).toHaveFocus();
    for (const name of [...ALWAYS, 'Send back']) expect([name, attrs(control(name))]).toEqual([name, HELD]);
    expect(attrs(button('Bring forward'))).toEqual(DEAD);
    for (const name of [...ALWAYS, 'Send back']) await userEvent.click(control(name));
    expect(screen.getByRole('group', { name: 'Visor, selected' }).getAttribute('style')).toBe(before);
    expect(fieldset()).toHaveAttribute('aria-disabled', 'true');
    expect(fieldset()).toHaveAttribute('data-kb-wait-held', '');
    expect(fieldset()).not.toHaveAttribute('disabled');
    expect(held.spy).toHaveBeenCalledTimes(1);
    if (how === 'refused') await held.answer({ ok: false, error: 'No.' }); else await held.fail();
    await waitFor(() => expect(attrs(button('Save the outfit'))).toEqual(REST));
    for (const name of [...ALWAYS, 'Send back']) expect([name, attrs(control(name))]).toEqual([name, REST]);
    expect(fieldset()).not.toHaveAttribute('aria-disabled');
    expect(fieldset()).not.toHaveAttribute('data-kb-wait-held');
  });

  test('Put it on, with a copy free, is held too, and is at rest after', async () => {
    const { held } = await open({ copies: 2 });
    expect(attrs(button('Put it on Pipewrench'))).toEqual(HELD);
    await userEvent.click(button('Put it on Pipewrench'));
    expect(screen.queryByText(/put on, layer 3 of 3 worn/u)).toBeNull();
    await held.answer({ ok: false, error: 'No.' });
    expect(attrs(button('Put it on Pipewrench'))).toEqual({ ...REST, dim: 'false' });
    await userEvent.click(button('Put it on Pipewrench'));
    expect(await screen.findByText(/put on, layer 3 of 3 worn/u)).toBeInTheDocument();
  });

  test('the held Facing radios keep focus, and neither an arrow nor a press turns the piece', async () => {
    await open({ save: false });
    const front = screen.getByRole<HTMLInputElement>('radio', { name: 'Front' });
    await userEvent.click(button('Save the outfit'));
    front.focus();
    expect(front).toHaveFocus();
    fireEvent.keyDown(front, { key: 'ArrowRight' });
    expect(front).toHaveFocus();
    await userEvent.click(screen.getByRole('radio', { name: 'Side, facing right' }));
    expect(front).toBeChecked();
    expect(radios().every((r) => !r.matches(':disabled'))).toBe(true);
  });
});

describe('dark', () => {
  beforeEach(() => { where.value = 'deployed'; });

  test('a save disables the moves and the Facing group, as it did', async () => {
    await open({ copies: 2 });
    for (const name of [...ALWAYS, 'Send back', 'Bring forward']) expect([name, attrs(control(name))]).toEqual([name, DEAD]);
    expect(attrs(button('Put it on Pipewrench'))).toEqual({ ...REST, dim: 'false' });
    expect(attrs(button('Save the outfit'))).toEqual(BUSY);
    expect(fieldset()).toHaveAttribute('disabled');
    expect(fieldset()).not.toHaveAttribute('aria-disabled');
    expect(fieldset()).not.toHaveAttribute('data-kb-wait-held');
  });
});
