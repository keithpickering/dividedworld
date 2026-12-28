/**
 * Acceptance: docs/plans/2026-12-22-plural-item-names-plan.md, Task 1. The Random Event dialog says "a pair of" before a
 * found gear that is spoken of as a pair, with only its name set apart.
 */
import { cleanup, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { RandomEvent } from './RandomEvent.tsx';

type World = typeof testInstance;

const shop: World = {
  ...testInstance,
  cards: [...testInstance.cards, { ...testInstance.cards[0]!, key: 'trap', name: 'Trap Card', rarity: 'rare' }],
  gear: [
    { key: 'shades', name: 'Shades', line: 'Indoors, at night.', rarity: 'common', pair: true },
    { key: 'orange', name: 'Orange Beanie', line: 'Hard to rhyme.', rarity: 'common' },
  ],
  events: { lines: [
    { key: 'slot', outcome: 'gear', text: 'A {item} fell out of a machine.' },
    { key: 'shoe', outcome: 'card', text: 'A {item} was stuck to your shoe.' },
  ] },
};

async function found(outcome: 'gear' | 'card', item: string, line: string): Promise<{ readonly line: string | null; readonly strong: readonly (string | null)[] }> {
  const fake = buildWorld(undefined, shop);
  const account = fake.seed.account('ana');
  fake.seed.character(account, 'Pipewrench', 'heel');
  fake.signInAs(account);
  fake.seed.nextEvent({ outcome, item, line });
  renderIn(fake, <RandomEvent />, { instance: shop, path: '/b/general' });
  const dialog = await screen.findByRole('dialog', { name: 'SOMETHING HAPPENED!' });
  const said = dialog.querySelector('.kb-event-line')!;
  return { line: said.textContent, strong: [...said.querySelectorAll('strong')].map((s) => s.textContent) };
}

beforeEach(() => { document.documentElement.setAttribute('data-kb-motion', 'reduce'); });
afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); });

describe('a found item in the Random Event dialog', () => {
  test('a gear spoken of as a pair reads "A pair of Shades", with only "Shades" set apart', async () => {
    expect(await found('gear', 'shades', 'slot')).toEqual({ line: 'A pair of Shades fell out of a machine.', strong: ['Shades'] });
  });

  test('[holds] a gear without the setting reads as before', async () => {
    expect(await found('gear', 'orange', 'slot')).toEqual({ line: 'An Orange Beanie fell out of a machine.', strong: ['Orange Beanie'] });
  });

  test('[holds] a card reads as before', async () => {
    expect(await found('card', 'trap', 'shoe')).toEqual({ line: 'A Trap Card was stuck to your shoe.', strong: ['Trap Card'] });
  });
});
