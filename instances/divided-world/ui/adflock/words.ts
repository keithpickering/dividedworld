/** AdFlock Minus's rules in plain words (the card's Lens and the Vending Machine). Apart from ui.ts so a test can read it without the art. */
import type { Settings } from '../../../../engine/rules/types.ts';
import { adflockMinus } from '../../cards/adflock-minus.ts';
import { setMoveWords } from '../cards/words.ts';

export function describeWords(_settings: Settings): string {
  return `A Salty card, ${adflockMinus.rarity}. Each time the page loads, it covers the post with a fresh flock of pop-up ads, enough to hide the words. A reader drags an ad aside by its title bar, or closes it, though not every close button is honest: some dodge, some open another ad, and some do nothing until you find the ad's small print. Closing is for this load only, and the ads come back the next time the page loads. The ads are the same kind for every reader, the post's author included, and the post has no clear. One fits on a post. ${setMoveWords('the quoting post')} It costs nothing more to play.`;
}
