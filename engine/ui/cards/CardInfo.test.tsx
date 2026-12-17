/**
 * The card info dialog's body, shared by the Vending Machine and the Cards page (docs/plans/2026-12-17-card-browser-plan.md, Task 3):
 * the sheet-size face beside the price line, the card's words and the optional steps; and `CardPrice`, the browser's price line.
 */
import { render } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import type { Slot } from '../data/api.ts';
import { CardInfo } from './CardInfo.tsx';
import type { CardFace } from './faces.ts';
import { CardPrice, packNames, type PriceLook } from './priceLine.tsx';
import { cardLabel } from './Postcard.tsx';

const face = (over: Partial<CardFace> = {}): CardFace => ({
  key: 'whoops', name: 'Whoops!', alignment: 'salty', tag: 'Salty', extra: 0, stack: 1, art: { color: '#f0f', ink: '#000' }, tagline: '', summary: 'Ink.',
  says: 'Splats a post in your ink.', rarity: 'common', play: 'cast', kind: 'Cast', ...over,
});
const slot = (availability: Slot['availability'], price = 100): Slot => ({ id: 's', position: 1, item: { card: 'whoops' }, rarity: 'common', availability, price, move: null });
const ready = (...slots: Slot[]): PriceLook => ({ slots, status: 'ready' });
const line = (look: PriceLook, over: { face?: CardFace; inPrint?: boolean; packs?: readonly string[] } = {}) =>
  render(<p><CardPrice face={over.face ?? face()} look={look} inPrint={over.inPrint ?? true} packs={over.packs ?? []} /></p>).container.textContent;

describe('CardPrice', () => {
  test('on sale it says the price as the machine does, and the long-post note where the card has an extra', () => {
    expect(line(ready(slot('onSale', 100)))).toBe('1.00 to buy');
    expect(line(ready(slot('onSale', 150)), { face: face({ extra: 50 }) })).toBe('1.50 to buy · more to play on a long post');
  });
  test('on sale it names no packs', () => {
    expect(line(ready(slot('onSale')), { packs: ['Booster'] })).toBe('1.00 to buy');
  });
  test('not on sale names the packs that hold it', () => {
    expect(line(ready(), { packs: ['Booster'] })).toBe('Not on sale · in the Booster');
    expect(line(ready(), { packs: ['Starter Pack', 'Booster'] })).toBe('Not on sale · in the Starter Pack or the Booster');
    expect(line(ready(), { packs: ['A', 'B', 'C'] })).toBe('Not on sale · in the A, the B or the C');
  });
  test('sold out names the packs that hold it', () => {
    expect(line(ready(slot('soldOut')), { packs: ['Starter Pack', 'Booster'] })).toBe('Sold out · in the Starter Pack or the Booster');
  });
  test('in no pack it says only Not on sale or Sold out', () => {
    expect(line(ready())).toBe('Not on sale');
    expect(line(ready(slot('soldOut')))).toBe('Sold out');
  });
  test('out of print says so and names no packs, whatever the machine shows', () => {
    expect(line(ready(), { inPrint: false, packs: ['Booster'] })).toBe('Out of print');
    expect(line(ready(slot('soldOut')), { inPrint: false })).toBe('Out of print');
    expect(line(ready(slot('onSale')), { inPrint: false })).toBe('Out of print');
  });
  test('while the machine is unread it says the machine\'s own words', () => {
    expect(line({ slots: null, status: 'loading' }, { packs: ['Booster'] })).toBe('');
    expect(line({ slots: null, status: 'failed' }, { packs: ['Booster'] })).toBe('Price unavailable');
  });
});

describe('packNames', () => {
  test('names a pack by its own name, and a pack the instance does not name by its key', () => {
    expect(packNames(['booster', 'mystery'], { booster: { name: 'Booster' } })).toEqual(['Booster', 'mystery']);
  });
});

describe('CardInfo', () => {
  test('draws the face, the price line, the card\'s words and its name on the sheet-size card', () => {
    const { container } = render(<CardInfo face={face()} price="1.00 to buy" />);
    expect(container.querySelector('.kb-vending-about-card')).toHaveAttribute('data-kb-alignment', 'salty');
    expect(container.querySelector('.kb-postcard')).toHaveAttribute('data-size', 'sheet');
    expect(container.querySelector('article.kb-postcard')).toHaveAttribute('aria-label', cardLabel(face(), 'sheet'));
    expect(container.querySelector('.kb-vending-about-price')).toHaveTextContent(/^1\.00 to buy$/u);
    expect(container.querySelector('.kb-vending-about-says')).toHaveTextContent('Splats a post in your ink.');
  });
  test('a face with no facts and no words draws no empty words paragraph', () => {
    const { container } = render(<CardInfo face={face({ says: '' })} price="x" />);
    expect(container.querySelector('.kb-vending-about-says')).toBeNull();
  });
  test('draws steps under the words only when given', () => {
    const none = render(<CardInfo face={face()} price="x" />);
    expect(none.container.querySelector('.kb-vending-about-text')!.children).toHaveLength(2);
    none.unmount();
    const { container, getByText } = render(<CardInfo face={face()} price="x" steps={<nav>Previous</nav>} />);
    const text = container.querySelector('.kb-vending-about-text')!;
    expect(text.lastElementChild).toBe(getByText('Previous'));
    expect(text.querySelector('.kb-vending-about-says')!.nextElementSibling).toBe(getByText('Previous'));
  });
});

describe('the info body\'s layout', () => {
  test('the card\'s grid holds over the machine\'s body rule whichever sheet loads first', async () => {
    const { readFileSync } = await import('node:fs');
    const sheet = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
    for (const order of [['./card-info.css', '../vending/vending.css'], ['../vending/vending.css', './card-info.css']]) {
      const styles = order.map((path) => { const s = document.createElement('style'); s.textContent = sheet(path); document.head.append(s); return s; });
      const { container, unmount } = render(<CardInfo face={face()} price="1.00 to buy" />);
      const body = container.querySelector('.kb-vending-about-card')!;
      expect(getComputedStyle(body).display, order.join(' then ')).toBe('grid');
      expect(getComputedStyle(body).maxWidth, order.join(' then ')).toBe('none');
      unmount();
      styles.forEach((s) => s.remove());
    }
  });
});
