/**
 * Each real post's character's pictures, by name (docs/plans/2026-12-23-deck-real-posts-plan.md, Task 1): the film's world is read from a file
 * that holds no picture, so `seedDeck` gives them as it makes each character. Hotel Mario and Snuckles use the Front Door's files, as the owner
 * asked (../front-door.ts); the other three are the pictures the owner's instance serves, credited in ../../licenses.json.
 */
import grokPortrait from '../avatars/grok-portrait.webp?url';
import grokSquare from '../avatars/grok-square.webp?url';
import hotelPortrait from '../avatars/hotelmario_portrait.png?url';
import hotelSquare from '../avatars/hotelmario_square.png?url';
import johnnyPortrait from '../avatars/johnny-portrait.webp?url';
import johnnySquare from '../avatars/johnny-square.webp?url';
import snucklesPortrait from '../avatars/snuckles_portrait.png?url';
import snucklesSquare from '../avatars/snuckles_square.png?url';
import spriteyPortrait from '../avatars/spritey-portrait.webp?url';
import spriteySquare from '../avatars/spritey-square.webp?url';

export const PICTURES: Readonly<Record<string, { square: string; portrait: string }>> = {
  Grok: { square: grokSquare, portrait: grokPortrait },
  'Hotel Mario': { square: hotelSquare, portrait: hotelPortrait },
  Johnny: { square: johnnySquare, portrait: johnnyPortrait },
  Snuckles: { square: snucklesSquare, portrait: snucklesPortrait },
  Spritey: { square: spriteySquare, portrait: spriteyPortrait },
};
