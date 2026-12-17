import { isInaccessible, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test } from 'vitest';
import { FactsTable } from './FactsTable.tsx';
import type { CardFacts as Info, Fact } from './facts.ts';

const EXPLAIN = 'Set it face down on your own post instead. It springs on the next quote of that post and lands on the quoting post at no extra cost, using up the card. If nobody quotes it within 7 days, it comes back to your hand.';
const NAME = 'What face down means for this card';

const rows = (faceDown: Pick<Fact, 'value'> & { explain?: string } = { value: 'Can set', explain: EXPLAIN }): readonly Fact[] => [
  { key: 'rarity', label: 'Rarity', value: 'Uncommon', gem: '◆' },
  { key: 'alignment', label: 'Flavor', value: 'Salty' },
  { key: 'type', label: 'Type', value: 'Move' },
  { key: 'landsOn', label: 'Lands on', value: 'Any post' },
  { key: 'lasts', label: 'Lasts', value: 'A week' },
  { key: 'max', label: 'Max', value: '1 per post' },
  { key: 'faceDown', label: 'Face down', ...faceDown },
  { key: 'extra', label: 'Extra Aura to play', value: 'None' },
];
const info = (over: Partial<Info> = {}): Info => ({ rows: rows(), effect: 'Folds the post under a bar. The reader unfolds it.', ...over });

/** Whether any element showing `text` is in the accessible tree. */
const heard = (text: string): boolean => screen.queryAllByText(text).some((el) => !isInaccessible(el));

describe('the table', () => {
  test('has a row header for each row, in order, saying its label', () => {
    render(<FactsTable facts={info()} />);
    const headers = screen.getAllByRole('rowheader');
    expect(headers.map((h) => h.textContent)).toEqual(['Rarity', 'Flavor', 'Type', 'Lands on', 'Lasts', 'Max', 'Face down', 'Extra Aura to play']);
    for (const h of headers) {
      expect(h.tagName).toBe('TH');
      expect(h.getAttribute('scope')).toBe('row');
    }
    expect(screen.getByRole('table')).toBeTruthy();
  });

  test('has a cell beside each header holding the row\'s value', () => {
    render(<FactsTable facts={info()} />);
    for (const row of rows()) {
      const header = screen.getByRole('rowheader', { name: row.label });
      const cell = header.closest('tr')!.querySelector('td')!;
      expect(cell.textContent).toContain(row.value);
    }
  });

  test('the rarity row\'s gem is hidden from a screen reader, so its cell says the value alone', () => {
    render(<FactsTable facts={info()} />);
    const cell = screen.getByRole('rowheader', { name: 'Rarity' }).closest('tr')!.querySelector('td')!;
    const gem = cell.querySelector('[aria-hidden="true"]');
    expect(gem).not.toBeNull();
    expect(gem!.textContent).toBe('◆');
    expect(screen.getByRole('cell', { name: 'Uncommon' })).toBe(cell);
  });

  test('no other row has a gem', () => {
    render(<FactsTable facts={info()} />);
    for (const row of rows().filter((r) => r.key !== 'rarity')) expect(screen.getByRole('rowheader', { name: row.label }).closest('tr')!.textContent).not.toContain('◆');
  });
});

describe('the face-down explanation', () => {
  test('is behind a button named for it, closed at first, and not in the accessible tree until it is pressed', async () => {
    render(<FactsTable facts={info()} />);
    const button = screen.getByRole('button', { name: NAME });
    expect(button.getAttribute('type')).toBe('button');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(heard(EXPLAIN)).toBe(false);
    await userEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(heard(EXPLAIN)).toBe(true);
    await userEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(heard(EXPLAIN)).toBe(false);
  });

  test('the button sits in the face-down row, beside its value', () => {
    render(<FactsTable facts={info()} />);
    const cell = screen.getByRole('rowheader', { name: 'Face down' }).closest('tr')!.querySelector('td')!;
    expect(cell.textContent).toContain('Can set');
    expect(within(cell).getByRole('button', { name: NAME })).toBeTruthy();
  });

  test('Enter and Space press it, as for any button', async () => {
    render(<FactsTable facts={info()} />);
    const button = screen.getByRole('button', { name: NAME });
    button.focus();
    await userEvent.keyboard('{Enter}');
    expect(button.getAttribute('aria-expanded')).toBe('true');
    expect(heard(EXPLAIN)).toBe(true);
    await userEvent.keyboard(' ');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(heard(EXPLAIN)).toBe(false);
  });

  test('a set-only card explains itself the same way', async () => {
    const said = 'Everyone sees a card back on your post. It springs once, the first time what EFFECT names happens.';
    render(<FactsTable facts={info({ rows: rows({ value: 'Set only', explain: said }) })} />);
    expect(heard(said)).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: NAME }));
    expect(heard(said)).toBe(true);
  });

  test('a face-down row with no explanation has no button', () => {
    render(<FactsTable facts={info({ rows: rows({ value: 'No' }) })} />);
    expect(screen.queryAllByRole('button')).toEqual([]);
    expect(screen.getByRole('rowheader', { name: 'Face down' }).closest('tr')!.textContent).toContain('No');
  });

  test('is the only button on the screen', () => {
    render(<FactsTable facts={info()} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });
});

describe('the effect', () => {
  test('is a heading of level 3 by default, saying Effect, then the effect after the table', () => {
    render(<FactsTable facts={info()} />);
    const heading = screen.getByRole('heading', { name: 'Effect' });
    expect(heading.tagName).toBe('H3');
    const table = screen.getByRole('table');
    const effect = screen.getByText('Folds the post under a bar. The reader unfolds it.');
    expect(table.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(heading.compareDocumentPosition(effect) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('takes the level it is given', () => {
    for (const level of [2, 3, 4] as const) {
      const { unmount } = render(<FactsTable facts={info()} headingLevel={level} />);
      expect(screen.getByRole('heading', { name: 'Effect' }).tagName).toBe(`H${level}`);
      unmount();
    }
  });
});
