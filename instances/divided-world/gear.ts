/**
 * Divided World's starting gear (`Instance.gear`): thirty-two pieces a character can wear over its portrait: the baseball cap and the plumber's cap, each in five colors, the party and novelty pieces (a party cone, a paper crown, a halo, devil horns and Martian headbands, with their colors), and four more. The names and lines are
 * placeholders the owner replaces with the Minus World gear. Each piece's art is `ui/gear/` (`InstanceUi.gear`): the caps, the party pieces, the button and the Nostalgic Hat are rendered, and the other two are placeholders.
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
  { key: 'party-cone', name: 'Party Cone', line: 'Somebody remembered your birthday. Check the date.', rarity: 'common' },
  { key: 'party-cone-blue', name: 'Blue Party Cone', line: 'They promised there would be cake.', rarity: 'common' },
  { key: 'party-cone-green', name: 'Green Party Cone', line: 'Good for one party, or fifteen turns, whichever ends the friendship first.', rarity: 'uncommon' },
  { key: 'party-cone-purple', name: 'Purple Party Cone', line: 'Your party is in another castle.', rarity: 'uncommon' },
  { key: 'paper-crown', name: 'Paper Crown', line: 'Heavy is the head. The crown is two grams.', rarity: 'common' },
  { key: 'paper-crown-red', name: 'Red Paper Crown', line: 'Ruler of one (1) booth by the window.', rarity: 'common' },
  { key: 'paper-crown-blue', name: 'Blue Paper Crown', line: 'Long live you. Keep out of the rain.', rarity: 'uncommon' },
  { key: 'paper-crown-green', name: 'Green Paper Crown', line: 'Rightful heir to the ball pit.', rarity: 'uncommon' },
  { key: 'halo', name: 'Halo', line: 'Crouch behind something until you feel holy again.', rarity: 'rare' },
  { key: 'halo-blue', name: 'Blue Halo', line: 'You were good all year, except for the part we saw.', rarity: 'rare' },
  { key: 'halo-pink', name: 'Pink Halo', line: 'Technically an angel. There was a vote.', rarity: 'rare' },
  { key: 'devil-horns', name: 'Devil Horns', line: 'Rip and tear, but be home by ten.', rarity: 'rare' },
  { key: 'devil-horns-purple', name: 'Purple Devil Horns', line: 'For a final boss with a second form and a day job.', rarity: 'rare' },
  { key: 'devil-horns-blue', name: 'Blue Devil Horns', line: 'For the day it finally freezes over.', rarity: 'rare' },
  { key: 'antenna-headband', name: 'Martian Headband', line: 'Take me to your moderator.', rarity: 'uncommon' },
  { key: 'antenna-headband-pink', name: 'Pink Martian Headband', line: 'Gets three channels, and all of them are you.', rarity: 'uncommon' },
  { key: 'antenna-headband-blue', name: 'Blue Martian Headband', line: 'All your head are belong to us.', rarity: 'uncommon' },
  { key: 'antenna-headband-yellow', name: 'Yellow Martian Headband', line: 'The bees have asked you to stop.', rarity: 'uncommon' },
  { key: 'mustache', name: 'Mustache', line: 'Not a disguise. Do not ask.', rarity: 'uncommon' },
  { key: 'shades', name: 'Shades', line: 'Indoors, at night, for no reason.', rarity: 'common' },
  { key: 'button', name: '"I Really Wish I Weren\'t Here Right Now!" Button', line: 'A pin for a long meeting.', rarity: 'rare' },
  { key: 'nostalgic-hat', name: 'Nostalgic Hat', line: 'It smells like a summer that never ended.', rarity: 'rare', eventOnly: true },
]);
