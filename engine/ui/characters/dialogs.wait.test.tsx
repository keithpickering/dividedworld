/** The character dialogs' Cancel and Keep it while their write is out (the glass-loading plan, Task 6), the flag lit and dark. */
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { attrs, BUSY, DEAD, HELD, hold, REST } from '../test-wait.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import { GiveUpDialog } from './GiveUpDialog.tsx';
import { RevealOverlay } from './RevealOverlay.tsx';
import { TurnDialog } from './TurnDialog.tsx';

const where = vi.hoisted(() => ({ value: 'dev' as 'dev' | 'deployed' }));
vi.mock('../where.ts', () => ({ get WHERE() { return where.value; } }));

beforeEach(() => { where.value = 'dev'; localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

async function world() {
  const fake = buildWorld({ charactersPerPlayer: 4 });
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  fake.seed.character(me, 'Pipewrench', 'face', { at: Date.parse('2026-10-01T12:00:00Z') });
  const stranger = fake.seed.character(other, 'Stranger', 'heel', { at: Date.parse('2026-10-01T12:00:00Z') });
  const thread = fake.seed.thread('general', stranger, 'The tea thread', 'x');
  fake.signInAs(me);
  const character = (await fake.myCharacters()).find((c) => c.name === 'Pipewrench')!;
  return { fake, character, at: { id: thread.thread, title: 'The tea thread', board: 'general' } };
}
const onClose = vi.fn();
const button = (name: string) => screen.getByRole('button', { name });
const DIALOGS = [
  ['give up', 'giveUp', 'Give it up', 'Keep it'],
  ['turn', 'turn', 'Confirm Turn', 'Cancel'],
  ['reveal', 'unmask', 'Reveal', 'Cancel'],
] as const;
async function open(kind: (typeof DIALOGS)[number][0], call: string) {
  onClose.mockClear();
  const { fake, character, at } = await world();
  const noop = () => {};
  renderIn(fake, kind === 'give up' ? <GiveUpDialog character={character} onClose={onClose} onDone={noop} onRefused={noop} />
    : kind === 'turn' ? <TurnDialog character={character} nextSettlement={null} onClose={onClose} onDone={noop} at={at} />
      : <RevealOverlay character={character} kicker="k" onClose={onClose} onDone={noop} at={at} />, { path: '/characters' });
  const dialog = await screen.findByRole('dialog');
  if (kind === 'turn') await userEvent.click(within(dialog).getByRole('radio', { name: /Heel/u }));
  return hold(fake, call as 'giveUp');
}

describe.each(DIALOGS)('%s', (kind, call, go, back) => {
  const name = () => screen.getByRole('button', { name: new RegExp(`^${go}`, 'u') });

  test('lit: the way back is held while the write is out, does not close, and rests after a refusal', async () => {
    const held = await open(kind, call);
    await userEvent.click(name());
    expect(attrs(name())).toEqual(BUSY);
    expect(attrs(button(back))).toEqual(HELD);
    await userEvent.click(button(back));
    await userEvent.click(name());
    expect(onClose).not.toHaveBeenCalled();
    expect(held.spy).toHaveBeenCalledTimes(1);
    await held.answer({ ok: false, error: 'No.' });
    await screen.findByRole('alert');
    expect(attrs(button(back))).toEqual(REST);
    expect(attrs(name())).toEqual(REST);
  });

  test('dark: the way back is disabled, as it was', async () => {
    where.value = 'deployed';
    await open(kind, call);
    await userEvent.click(name());
    expect(attrs(name())).toEqual(BUSY);
    expect(attrs(button(back))).toEqual(DEAD);
  });
});
