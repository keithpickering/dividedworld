/**
 * Acceptance (the move band titles plan, Task 2): the move face's headline, `.kb-event-name`, draws the card's short title and never its
 * long label; it is hidden from a screen reader, whose sentence (`card.said`) says the move once. Its `--kb-event-word` is the longest word of
 * the title in characters.
 */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, test } from 'vitest';
import { MoveFace } from './MoveFace.tsx';
import type { MoveCard } from './move-card.ts';

afterEach(cleanup);

const card = (over: Partial<MoveCard> = {}): MoveCard => ({
  state: 'force', story: 'land', label: 'The Boss gave out a trophy', title: 'Trophy awarded', chip: { text: 'IN FORCE', meter: null, lit: false }, plate: null,
  ghost: 'In force', sub: 'Landed Dec 10', said: 'The Boss gave out a trophy. It is in force.', playKey: 'move-1', ...over,
});
const draw = (c: MoveCard) => {
  const { container } = render(<MoveFace card={c} star={<span>S</span>} meta={<a href="#act">Dec 10</a>} line={<span>The Boss has spoken.</span>} />);
  return container.firstElementChild as HTMLElement;
};
const name = (root: HTMLElement): HTMLElement => {
  const got = [...root.querySelectorAll<HTMLElement>('.kb-event-name')];
  expect(got).toHaveLength(1);
  return got[0]!;
};

describe('the move face\'s headline', () => {
  test('draws the card\'s title and not its label', () => {
    const el = name(draw(card()));
    expect(el.textContent).toBe('Trophy awarded');
    expect(el.textContent).not.toBe('The Boss gave out a trophy');
  });

  test('draws whatever title the card holds', () => {
    expect(name(draw(card({ title: 'Board renamed', label: 'The Boss renamed this board' }))).textContent).toBe('Board renamed');
  });

  test('[holds] is hidden from a screen reader', () => {
    expect(name(draw(card())).getAttribute('aria-hidden')).toBe('true');
  });

  test('sets --kb-event-word to the title\'s longest word in characters', () => {
    expect(name(draw(card())).style.getPropertyValue('--kb-event-word')).toBe('7');
    cleanup();
    expect(name(draw(card({ title: 'Flash sale' }))).style.getPropertyValue('--kb-event-word')).toBe('5');
    cleanup();
    expect(name(draw(card({ title: 'Successor named' }))).style.getPropertyValue('--kb-event-word')).toBe('9');
  });

  test('[holds] the screen reader\'s sentence still says the card\'s said', () => {
    const root = draw(card());
    const said = root.querySelector<HTMLElement>('.kb-event-said')!;
    expect(said.textContent).toBe('The Boss gave out a trophy. It is in force.');
    expect(said.closest('[aria-hidden="true"]')).toBeNull();
  });
});
