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

  /* The answer for each card with an effect. A new card fails here until its answer is written: ask what a reader sees of the words when the effect is not drawn. */
  const answers = {
    'the post is covered, with the message': ['adflock', 'autocorrect', 'console-slog', 'graffiti', 'hot-box', 'stick-around', 'whoops'],
    'the row is covered or folded': ['below-the-fold', 'cut-to-pieces', 'its-curtains', 'tune-it-out'],
    'it is simply not drawn, for it hides no words': ['blind-study', 'feelin-fab', 'glitter-bomb', 'heads-will-roll', 'jimmy-wails', 'kick-me', 'laugh-track', 'present-for-you', 'steel-chair', 'this', 'time-machine', 'whodunnit', 'you-were-saying'],
  };
  test('every card with an effect has its answer', () => {
    const drawn = cardsUi.filter((c) => c.Effect !== undefined);
    const row = (c: (typeof drawn)[number]) => c.coversRow === true || c.foldsRow === true;
    const keys = (is: (c: (typeof drawn)[number]) => boolean) => drawn.filter(is).map((c) => c.key).sort();
    expect({
      'the post is covered, with the message': keys(hidesWords),
      'the row is covered or folded': keys((c) => !hidesWords(c) && row(c)),
      'it is simply not drawn, for it hides no words': keys((c) => !hidesWords(c) && !row(c)),
    }).toEqual(answers);
  });
});
