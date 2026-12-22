/**
 * Divided World's starting gear (`Instance.gear`): thirty pieces a character can wear over its portrait: the baseball cap and the plumber's cap, each in five colors; the mustache,
 * the shades, the button and the Nostalgic Hat; and sixteen pieces of eyewear (round glasses, aviators, taped glasses and a monocle, in colors, and 3D glasses). The names and lines are
 * placeholders the owner replaces with the Minus World gear. Each piece's art is `ui/gear/` (`InstanceUi.gear`): all are rendered but the mustache and the shades, which are drawn
 * placeholders. The Nostalgic Hat is event-only: it is found only in the attic (`events.ts`).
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
  { key: 'round-glasses', name: 'Round Glasses', line: 'For reading the manual. Nobody reads the manual.', rarity: 'uncommon' },
  { key: 'round-glasses-rose', name: 'Rose-Colored Glasses', line: 'The sequel looks fine through these.', rarity: 'uncommon' },
  { key: 'round-glasses-green', name: 'Green Round Glasses', line: 'Four shades of green. That used to be plenty.', rarity: 'uncommon' },
  { key: 'round-glasses-purple', name: 'Purple Round Glasses', line: 'Makes every level the spooky level.', rarity: 'uncommon' },
  { key: 'aviators', name: 'Aviators', line: 'Keep them on through the barrel roll.', rarity: 'uncommon' },
  { key: 'aviators-amber', name: 'Amber Aviators', line: 'Makes any parking lot look like the desert level.', rarity: 'uncommon' },
  { key: 'aviators-blue', name: 'Blue Aviators', line: 'For the water level. They do not help you breathe.', rarity: 'uncommon' },
  { key: 'aviators-red', name: 'Red Aviators', line: 'The weak point is always the red part.', rarity: 'uncommon' },
  { key: '3d-glasses', name: '3D Glasses', line: 'Two dimensions was enough for most of us.', rarity: 'uncommon' },
  { key: 'nerd-glasses', name: 'Taped Glasses', line: 'The warranty covered everything but dodgeball.', rarity: 'uncommon' },
  { key: 'nerd-glasses-red', name: 'Red Taped Glasses', line: 'Broken in a disagreement about frame rates.', rarity: 'uncommon' },
  { key: 'nerd-glasses-blue', name: 'Blue Taped Glasses', line: 'Someone threw a controller. No one will say who.', rarity: 'uncommon' },
  { key: 'nerd-glasses-green', name: 'Green Taped Glasses', line: 'For correcting people about which one was the real sequel.', rarity: 'uncommon' },
  { key: 'monocle', name: 'Monocle', line: 'Falls out when you are shocked. Stay calm.', rarity: 'rare' },
  { key: 'monocle-green', name: 'Emerald Monocle', line: 'One down. Six to go.', rarity: 'rare' },
  { key: 'monocle-red', name: 'Ruby Monocle', line: 'Worth twenty, in the right kingdom.', rarity: 'rare' },
]);
