/**
 * Divided World's starting gear (`Instance.gear`): twenty-eight pieces a character can wear over its portrait: the baseball cap and the plumber's cap, each in five colors, fourteen pieces of neckwear, and four more. The names and lines are
 * placeholders the owner replaces with the Minus World gear. Each piece's art is `ui/gear/` (`InstanceUi.gear`): the caps, the Button, the Nostalgic Hat and the neckwear are rendered, and the other two are placeholders.
 * The Nostalgic Hat is event-only: it is found only in the attic (`events.ts`).
 */
import type { GearRules } from '../../engine/rules/cosmetics.ts';
import { deepFreeze } from '../../engine/rules/instance.ts';

export const gear: readonly GearRules[] = deepFreeze<readonly GearRules[]>([
  { key: 'baseball-cap', name: 'Baseball Cap', line: 'Peanuts and Cracker Jack not included.', rarity: 'common' },
  { key: 'baseball-cap-green', name: 'Green Baseball Cap', line: 'Worn forwards, as the moderns insist.', rarity: 'common' },
  { key: 'baseball-cap-blue', name: 'Blue Baseball Cap', line: 'Matches nothing. Goes with everything.', rarity: 'uncommon' },
  { key: 'baseball-cap-yellow', name: 'Yellow Baseball Cap', line: 'Not a popular look, but maybe you can pull it off.', rarity: 'uncommon' },
  { key: 'baseball-cap-purple', name: 'Purple Baseball Cap', line: 'For a team that folded in 1997.', rarity: 'rare' },
  { key: 'plumbers-cap', name: "Plumber's Cap", line: 'Show off your love for fangames with this familiar and comfortable cap.', rarity: 'uncommon' },
  { key: 'plumbers-cap-green', name: "Green Plumber's Cap", line: 'Don\'t get caught dead in a haunted mansion without one of these.', rarity: 'rare' },
  { key: 'plumbers-cap-blue', name: "Blue Plumber's Cap", line: 'For those days when you feel like a brother who doesn\'t even exist.', rarity: 'uncommon' },
  { key: 'plumbers-cap-yellow', name: "Yellow Plumber's Cap", line: 'For a plumber who charges extra.', rarity: 'rare' },
  { key: 'plumbers-cap-purple', name: "Purple Plumber's Cap", line: 'Perfect for tennis.', rarity: 'rare' },
  { key: 'mustache', name: 'Mustache', line: 'Not a disguise. Do not ask.', rarity: 'uncommon' },
  { key: 'shades', name: 'Shades', line: 'Indoors, at night, for no reason.', rarity: 'common' },
  { key: 'button', name: '"I Really Wish I Weren\'t Here Right Now!" Button', line: 'A pin for a long meeting.', rarity: 'rare' },
  { key: 'nostalgic-hat', name: 'Nostalgic Hat', line: 'It smells like a summer that never ended.', rarity: 'rare', eventOnly: true },
  { key: 'bow-tie', name: 'Bow Tie', line: 'It is a clip-on. Nobody has to know.', rarity: 'uncommon' },
  { key: 'bow-tie-red', name: 'Red Bow Tie', line: 'Move it to the top of your head and it\'s a whole different maze game.', rarity: 'uncommon' },
  { key: 'bow-tie-blue', name: 'Blue Bow Tie', line: 'For explaining the type chart to people who did not ask.', rarity: 'uncommon' },
  { key: 'bow-tie-pink', name: 'Pink Bow Tie', line: 'For someone small and round who just ate the caterer.', rarity: 'uncommon' },
  { key: 'necktie', name: 'Necktie', line: 'For throwing barrels, but in a meeting.', rarity: 'uncommon' },
  { key: 'necktie-blue', name: 'Blue Necktie', line: 'Worn to the interview, and to the exit interview.', rarity: 'uncommon' },
  { key: 'necktie-green', name: 'Green Necktie', line: 'The color of money, and the closest it will get you.', rarity: 'uncommon' },
  { key: 'necktie-yellow', name: 'Yellow Necktie', line: 'A power tie, during a brownout.', rarity: 'uncommon' },
  { key: 'bandana', name: 'Bandana', line: 'Does not come with infinite ammo. Someone checked.', rarity: 'uncommon' },
  { key: 'bandana-blue', name: 'Blue Bandana', line: 'For a loyal friend with a spear and no speaking lines.', rarity: 'uncommon' },
  { key: 'bandana-green', name: 'Green Bandana', line: 'Hides you in tall grass. Nowhere else, though.', rarity: 'uncommon' },
  { key: 'bandana-purple', name: 'Purple Bandana', line: 'Smells of pizza, machine oil and sewer.', rarity: 'uncommon' },
  { key: 'gold-chain', name: 'Gold Chain', line: 'Rings not included.', rarity: 'uncommon' },
  { key: 'silver-chain', name: 'Silver Chain', line: 'Whatever was on the other end got loose.', rarity: 'uncommon' },
]);
