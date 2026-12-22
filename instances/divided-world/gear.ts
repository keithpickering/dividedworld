/**
 * Divided World's starting gear (`Instance.gear`): thirty-three pieces a character can wear over its portrait: the baseball cap and the plumber's cap, each in five colors, the bucket hat, fedora, cowboy hat, sun visor (four colors each) and top hat (three), and four more. The names and lines are
 * placeholders the owner replaces with the Minus World gear. Each piece's art is `ui/gear/` (`InstanceUi.gear`): the caps, the brimmed hats, the button and the Nostalgic Hat are rendered, and the mustache and shades are placeholders.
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
  { key: 'bucket-hat', name: 'Bucket Hat', line: "Holds one bucket's worth of head.", rarity: 'common' },
  { key: 'bucket-hat-green', name: 'Green Bucket Hat', line: 'You came for the quest and stayed for the fishing minigame.', rarity: 'common' },
  { key: 'bucket-hat-blue', name: 'Blue Bucket Hat', line: 'Every game has a water level. This is yours.', rarity: 'uncommon' },
  { key: 'bucket-hat-pink', name: 'Pink Bucket Hat', line: 'Approved for both raves and gardening.', rarity: 'uncommon' },
  { key: 'fedora', name: 'Fedora', line: 'Found in a temple, just ahead of the boulder.', rarity: 'common' },
  { key: 'fedora-red', name: 'Red Fedora', line: 'Everyone asks where in the world you got it.', rarity: 'uncommon' },
  { key: 'fedora-blue', name: 'Blue Fedora', line: 'The case went cold. So did the coffee.', rarity: 'uncommon' },
  { key: 'fedora-purple', name: 'Purple Fedora', line: 'For a wizard on casual Friday.', rarity: 'uncommon' },
  { key: 'cowboy-hat', name: 'Cowboy Hat', line: 'Horse sold separately.', rarity: 'common' },
  { key: 'cowboy-hat-red', name: 'Red Cowboy Hat', line: "It's high noon in somebody's time zone.", rarity: 'uncommon' },
  { key: 'cowboy-hat-blue', name: 'Blue Cowboy Hat', line: 'Rides off into the blue screen.', rarity: 'uncommon' },
  { key: 'cowboy-hat-pink', name: 'Pink Cowboy Hat', line: 'The last call was hours ago. The hat stayed.', rarity: 'uncommon' },
  { key: 'top-hat', name: 'Top Hat', line: 'Dress code: taller than everyone else.', rarity: 'rare' },
  { key: 'top-hat-purple', name: 'Purple Top Hat', line: 'For a candy maker with a lot of missing visitors.', rarity: 'rare' },
  { key: 'top-hat-green', name: 'Green Top Hat', line: 'The other end of the rainbow has the gold. This end has the hat.', rarity: 'rare' },
  { key: 'sun-visor', name: 'Sun Visor', line: 'All brim, no hat.', rarity: 'common' },
  { key: 'sun-visor-green', name: 'Green Sun Visor', line: 'The house always wins.', rarity: 'common' },
  { key: 'sun-visor-pink', name: 'Pink Sun Visor', line: 'Laps the mall before it opens.', rarity: 'uncommon' },
  { key: 'sun-visor-yellow', name: 'Yellow Sun Visor', line: 'Beats the sun by joining it.', rarity: 'uncommon' },
  { key: 'nostalgic-hat', name: 'Nostalgic Hat', line: 'It smells like a summer that never ended.', rarity: 'rare', eventOnly: true },
]);
