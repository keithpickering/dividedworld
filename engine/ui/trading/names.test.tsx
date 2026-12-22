/** A trade line's picture of a card is the card at the line's width, so its art is asked for at that width (docs/plans/2026-12-19-art-copies-plan.md, Task 3). */
import { expect, test } from 'vitest';
import type { CardUi } from '../cards/types.ts';
import { buildWorld, renderIn, testCutter, testInstance } from '../test-world.tsx';
import { ItemArt } from './names.tsx';

const cutter: CardUi = { key: testCutter.key, art: { color: 'red', ink: '#000', canvas: '/a.webp', canvasSet: [{ src: '/b3.webp', width: 324 }], mark: '/m.svg', credit: 'Test' }, summary: 'x', lasts: () => 'Until it ends', effect: () => 'Cuts.' };

test('a card\'s picture is as wide as asked, and its art\'s sizes says so', () => {
  const { container } = renderIn(buildWorld(), <ItemArt of={{ kind: 'card', key: testCutter.key }} width={52} />, { cards: [cutter], instance: { ...testInstance, cards: [testCutter] } });
  const card = container.querySelector<HTMLElement>('.kb-postcard.kb-trade-art')!;
  expect(card.style.getPropertyValue('--kb-pc-w')).toBe('52px');
  expect(card.querySelector('img.kb-postcard-art')!.getAttribute('sizes')).toBe('52px');
});
