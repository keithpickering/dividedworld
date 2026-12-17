/**
 * The Set button of a card set face down, held from sending by two things at once, and named for no one. A set card (`play: 'set'`) whose settings the player has not
 * yet accepted is "unsettled"; opened on a board (a reach beyond a post) with no thread picked it also waits on the thread. The button then points at both notes,
 * and a player with no character to speak as has a button that names none.
 */
import { useEffect } from 'react';
import { cleanup, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, refuse, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { Frame } from '../frame/Frame.tsx';
import { hudKey } from '../player.tsx';
import { createPlays } from './plays.ts';
import { usePlay, type PlayTarget } from './play.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import type { CardUi } from './types.ts';

const hush: CardRules<{ pick: string }> = {
  key: 'hush', name: 'Hush', alignment: 'pepperoni', rarity: 'common', play: 'set', reaches: ['board'], trap: { trigger: { on: 'visit' } },
  playPrice: () => 0,
  canApply: (target, effects, _config, now) => landsOn({ key: 'hush', reaches: ['board'] }, target, effects, now),
  validateConfig: (config) => {
    const pick = typeof config === 'object' && config !== null ? (config as { pick?: unknown }).pick : undefined;
    return typeof pick === 'string' ? ok({ pick }) : refuse('a pick is needed');
  },
};
const served: Instance = { ...testInstance, cards: [hush] };
const faces: CardUi[] = [{ key: 'hush', art: { color: '#2ee6ff', ink: '#03141a', canvas: '', mark: '', credit: 'Test' }, summary: 'A test card, said short.', lasts: () => 'Until it ends', effect: () => 'A test card.' }];

class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
beforeEach(() => { vi.stubGlobal('IntersectionObserver', Observer); Element.prototype.scrollIntoView = vi.fn(); localStorage.clear(); window.history.replaceState(null, '', '/'); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function Open({ board }: { readonly board: string }) {
  const openForm = usePlay()!.openForm;
  useEffect(() => {
    const target: PlayTarget = { title: 'General', author: 'Spritey', to: '/b/general', plays: createPlays(), know: async () => {}, post: null, reach: { reach: 'board', target: board, name: 'General' } };
    openForm('hush', target);
  }, [openForm, board]);
  return null;
}

async function form(withCharacter: boolean) {
  const fake = buildWorld({ postMaxLength: 1000 }, served);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = withCharacter ? fake.seed.character(me, 'Pipewrench', 'heel') : null;
  const gloomba = fake.seed.character(other, 'Gloomba', 'heel');
  fake.seed.thread('general', gloomba, 'a thread', 'the first post');
  fake.seed.cards(me, { hush: 1 });
  fake.seed.wallet(me, 462);
  fake.signInAs(me);
  if (pipe) localStorage.setItem(hudKey(me), pipe);
  renderIn(fake, <Frame><Open board="general" /></Frame>, { path: '/', instance: served, cards: faces, settings: { postMaxLength: 1000, cardEconomy: (await fake.settings()).cardEconomy } });
  return screen.findByRole('dialog', { name: /Hush/u });
}

describe('the Set button of a set card opened on a board', () => {
  test('points at the thread note and the settings note, both ids, joined by one space', async () => {
    const dialog = await form(true);
    const send = within(dialog).getByRole('button', { name: 'Set face down as Pipewrench' });
    expect(send).toBeDisabled();
    const thread = within(dialog).getByRole('status', { name: 'Where to play it' });
    const settings = within(dialog).getByText("Choose the card's settings above to set it.");
    expect(send.getAttribute('aria-describedby')).toBe(`${thread.id} ${settings.id}`);
  });

  test('names no one when the player has no character to set it as', async () => {
    const dialog = await form(false);
    expect(within(dialog).getByRole('button', { name: 'Set face down' })).toBeDisabled();
  });
});
