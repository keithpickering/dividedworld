/** Trophies' buttons while a write is out (the glass-loading plan, Task 6), the flag lit and dark. */
import { act, cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { attrs, BUSY, DEAD, HELD, hold, REST } from '../test-wait.ts';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { TrophiesScreen } from './Trophies.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const shop: typeof testInstance = { ...testInstance, gear: [{ key: 'band', name: 'Headband', line: 'Holds a thought in place.', rarity: 'common' }] };
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name });
const press = (name: string | RegExp) => userEvent.click(button(name));

/** Two awards to take back, a failed award for two characters and older pages of both lists, so every button of the page is drawn. */
async function open(instance = shop) {
  const fake = buildWorld(undefined, instance);
  const root = fake.seed.account('root', { admin: true });
  const ana = fake.seed.account('ana');
  const pipe = fake.seed.character(ana, 'Pipewrench', 'heel');
  const bones = fake.seed.character(ana, 'Dr. Bones', 'face');
  fake.seed.award(bones, 'p1', { by: 'admin', at: Date.parse('2026-10-01T00:00:00Z') });
  fake.seed.award(pipe, 'p1', { by: 'admin', at: Date.parse('2026-10-02T00:00:00Z') });
  fake.seed.awardFailure({ move: null, season: 3, at: '2026-10-02T00:00:00Z', error: 'it did not write', trophy: null, characters: [{ id: pipe, name: 'Pipewrench', place: 1 }, { id: bones, name: 'Dr. Bones', place: 2 }] });
  fake.signInAs(root);
  const awards = fake.adminAwards.bind(fake);
  vi.spyOn(fake, 'adminAwards').mockImplementation(async (...a) => { const p = await awards(...a); return p.ok ? { ...p, value: { ...p.value, more: true } } : p; });
  const broken = fake.trophyAwardFailures.bind(fake);
  vi.spyOn(fake, 'trophyAwardFailures').mockImplementation(async (...a) => { const p = await broken(...a); return p.ok ? { ...p, value: { ...p.value, more: true } } : p; });
  renderIn(fake, <TrophiesScreen />, { instance, path: '/admin/trophies' });
  await screen.findByRole('heading', { name: 'Recent awards' });
  return fake;
}
const REVERSE_A = 'Reverse P1 given to Pipewrench';
const REVERSE_B = 'Reverse P1 given to Dr. Bones';
const GIVE_A = /^Give .+ to Pipewrench$/;
const GIVE_B = /^Give .+ to Dr\. Bones$/;
const ALL = ['Award', 'Grant', 'Make it', REVERSE_A, REVERSE_B, 'Older awards', GIVE_A, GIVE_B, 'Older failed awards'];
/** Every write button: the one pressed busy, every other held. */
const only = (pressed: string | RegExp) => {
  for (const name of ALL) expect([String(name), attrs(button(name))]).toEqual([String(name), String(name) === String(pressed) ? BUSY : HELD]);
};
const rest = () => { for (const name of ALL) expect([String(name), attrs(button(name))]).toEqual([String(name), REST]); };

describe('lit: one wait for the whole page', () => {
  test.each([
    ['reverseAward', REVERSE_A],
    ['giveFailedAward', GIVE_B],
  ] as const)('%s: the one pressed is busy with focus, the rest held, and no press calls anything', async (call, name) => {
    const fake = await open();
    const held = hold(fake, call);
    await press(name);
    only(name);
    expect(button(name)).toHaveFocus();
    expect(document.body.textContent).not.toContain('Working…');
    await press(REVERSE_B);
    await press(GIVE_A);
    await press(name);
    expect(held.spy).toHaveBeenCalledTimes(1);
    await held.answer({ ok: false, error: 'Not that one.' });
    await screen.findByRole('alert');
    rest();
    expect(button(name)).toHaveFocus();
  });

  test('Older awards and Older failed awards are their own keys', async () => {
    const fake = await open();
    const reads = vi.mocked(fake.adminAwards);
    const before = reads.mock.calls.length;
    let answer!: () => void;
    reads.mockImplementationOnce(() => new Promise((resolve) => { answer = () => resolve({ ok: false, error: 'No older.' }); }));
    await press('Older awards');
    only('Older awards');
    await press('Older awards');
    expect(reads.mock.calls.length).toBe(before + 1);
    await act(async () => { answer(); });
    expect(await screen.findByRole('alert')).toHaveTextContent('No older.');
    rest();

    vi.mocked(fake.trophyAwardFailures).mockImplementationOnce(() => new Promise(() => {}));
    await press('Older failed awards');
    only('Older failed awards');
  });

  test('Make it and Grant are their own keys', async () => {
    const fake = await open();
    const held = hold(fake, 'makeTrophy');
    await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Cup');
    await press('Make it');
    only('Make it');
    await held.answer({ ok: false, error: 'No.' });
    rest();

    const granted = hold(fake, 'grantGear');
    const grant = screen.getByRole('region', { name: 'Grant gear' });
    await userEvent.type(within(grant).getByRole('textbox', { name: 'To the character' }), 'Pipewrench');
    await press('Grant');
    only('Grant');
    await granted.answer();
    await screen.findByText('Gave 1 Headband to Pipewrench.');
    rest();
  });

  test('a button with nothing to choose stays disabled, out or not', async () => {
    const fake = await open(testInstance);
    expect(attrs(button('Grant'))).toEqual(DEAD);
    hold(fake, 'reverseAward');
    await press(REVERSE_A);
    expect(attrs(button('Grant'))).toEqual(DEAD);
    expect(attrs(button('Award'))).toEqual(HELD);
  });
});

describe('dark: each section waits alone, as it did', () => {
  beforeEach(() => { where.value = 'deployed'; });

  test('a write disables its own section, says Working…, and leaves the others pressable', async () => {
    const fake = await open();
    const held = hold(fake, 'reverseAward');
    const made = hold(fake, 'makeTrophy');
    await press(REVERSE_A);
    for (const name of [REVERSE_A, REVERSE_B, 'Older awards']) expect(attrs(button(name))).toEqual(DEAD);
    for (const name of ['Award', 'Grant', 'Make it', GIVE_A, GIVE_B, 'Older failed awards']) expect(attrs(button(name))).toEqual(REST);
    const recent = screen.getByRole('region', { name: 'Recent awards' });
    expect(within(recent).getByRole('status')).toHaveTextContent('Working…');
    expect(screen.getAllByText('Working…')).toHaveLength(1);
    await userEvent.type(screen.getByRole('textbox', { name: 'Name' }), 'Cup');
    await press('Make it');
    expect(made.spy).toHaveBeenCalledTimes(1);
    expect(attrs(button('Make it'))).toEqual(DEAD);
    await held.answer({ ok: false, error: 'No.' });
    for (const name of [REVERSE_A, REVERSE_B, 'Older awards']) expect(attrs(button(name))).toEqual(REST);
  });
});
