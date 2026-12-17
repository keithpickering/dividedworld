/** The facts table's builder tests: its structure beyond the acceptance pack's, the dialog drawing it, and the glass's small-screen rule. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { CardInfo } from './CardInfo.tsx';
import { FactsTable } from './FactsTable.tsx';
import type { CardFace } from './faces.ts';
import type { CardFacts } from './facts.ts';

const facts: CardFacts = {
  rows: [
    { key: 'rarity', label: 'Rarity', value: 'Common', gem: '◆' },
    { key: 'faceDown', label: 'Face down', value: 'Can set', explain: 'Set it face down.' },
  ],
  effect: 'Splats a post in your ink.',
};
const face = (over: Partial<CardFace> = {}): CardFace => ({
  key: 'whoops', name: 'Whoops!', alignment: 'salty', tag: 'Salty', extra: 0, stack: 1, art: { color: '#f0f', ink: '#000' }, tagline: '', summary: 'Ink.',
  says: 'Old words.', rarity: 'common', play: 'cast', kind: 'Cast', ...over,
});

describe('FactsTable', () => {
  test('the (?) control is a round glass button with the question mark visible', () => {
    render(<FactsTable facts={facts} />);
    const button = screen.getByRole('button', { name: 'What face down means for this card' });
    expect(button.textContent).toBe('(?)');
    expect(button.className).toContain('kb-facts-help');
  });
  test('the explanation sits in the table, under the face-down row, when open', async () => {
    render(<FactsTable facts={facts} />);
    await userEvent.click(screen.getByRole('button'));
    const text = screen.getByText('Set it face down.');
    expect(text.closest('table')).not.toBeNull();
    expect(text.closest('tr')!.previousElementSibling).toBe(screen.getByRole('rowheader', { name: 'Face down' }).closest('tr'));
  });
  test('the sheet stacks each row below 600px, holds a 44px target and a focus ring, in glass tokens', () => {
    const css = readFileSync('engine/ui/cards/facts-table.css', 'utf8');
    expect(css).toMatch(/max-width:\s*600px/u);
    expect(css).toMatch(/min-(width|height):\s*44px/u);
    expect(css).toMatch(/focus-visible/u);
    expect(css).toMatch(/text-transform:\s*uppercase/u);
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/iu);
  });
});

describe('the dialog\'s facts', () => {
  test('a card with facts draws the table at level 3 under the price line, and not its old words', () => {
    render(<CardInfo face={face({ facts })} price="1.00 to buy" />);
    expect(screen.getByRole('table')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Effect' }).tagName).toBe('H3');
    expect(screen.queryByText('Old words.')).toBeNull();
  });
  test('a card without facts keeps its words and draws no table', () => {
    render(<CardInfo face={face()} price="x" />);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getByText('Old words.')).toBeTruthy();
  });
  test('a pack draws no table', () => {
    render(<CardInfo face={face({ play: 'pack' as never })} price="x" />);
    expect(screen.queryByRole('table')).toBeNull();
  });
});
