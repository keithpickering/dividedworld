import { describe, expect, test } from 'vitest';
import { hidesWords } from '../../../engine/ui/cards/unloaded.tsx';
import { cardsUi } from './cards.ts';

/**
 * A card whose code cannot be loaded leaves the post covered only where its entry says it hides the words (issue #2772), so a card that hides them and does not say so shows them bare. A cue is given to a card whose
 * effect stands between the reader and the post (`CardUi.cue`), so each card with one says how it stands there.
 */
describe('what a post shows when a card did not load', () => {
  const obstacles = cardsUi.filter((c) => c.cue !== undefined);

  test.each(obstacles.map((c) => [c.key, c] as const))('%s has a cue, so its entry says what it covers: the words, the row, the fold or the reactions', (_key, card) => {
    expect(hidesWords(card) || card.coversRow === true || card.foldsRow === true || card.drawsReactions === true).toBe(true);
  });

  test('the cards whose post is covered by the message are these', () => {
    expect(cardsUi.filter(hidesWords).map((c) => c.key).sort()).toEqual(['adflock', 'autocorrect', 'console-slog', 'graffiti', 'hot-box', 'stick-around', 'whoops']);
  });
});
