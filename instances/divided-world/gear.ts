/**
 * Divided World's starting gear (`Instance.gear`): forty-two pieces a character can wear over its portrait: the baseball cap and the
 * plumber's cap, each in five colors, eighteen knit hats (four shapes in their colors), headphones and a cell phone earpiece, each in
 * five colors, and four more. The names and lines are the owner's to change. Each piece's art is `ui/gear/` (`InstanceUi.gear`): all
 * but the mustache and the shades, which are placeholders, are rendered.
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
  { key: 'beanie', name: 'Beanie', line: 'Warm, plain, and first on every witness statement.', rarity: 'common' },
  { key: 'beanie-blue', name: 'Blue Beanie', line: 'For the ice level. You will still slide.', rarity: 'common' },
  { key: 'beanie-green', name: 'Green Beanie', line: 'Always handed to the second player.', rarity: 'common' },
  { key: 'beanie-orange', name: 'Orange Beanie', line: 'Visible from space, and from the ski lodge.', rarity: 'uncommon' },
  { key: 'beanie-pink', name: 'Pink Beanie', line: 'It was white until laundry day.', rarity: 'uncommon' },
  { key: 'pom-pom-beanie', name: 'Pom-Pom Beanie', line: 'The pom-pom is load-bearing.', rarity: 'common' },
  { key: 'pom-pom-beanie-red', name: 'Red Pom-Pom Beanie', line: 'Ski faster. Something hungry is behind you.', rarity: 'common' },
  { key: 'pom-pom-beanie-green', name: 'Green Pom-Pom Beanie', line: 'Every platformer has a Christmas level. Be ready.', rarity: 'common' },
  { key: 'pom-pom-beanie-purple', name: 'Purple Pom-Pom Beanie', line: 'Your grandmother asked what you like, and then made this.', rarity: 'uncommon' },
  { key: 'pom-pom-beanie-yellow', name: 'Yellow Pom-Pom Beanie', line: 'Matches some of the snow. Don\'t ask which.', rarity: 'uncommon' },
  { key: 'trapper-hat', name: 'Trapper Hat', line: 'You have died of a cold head.', rarity: 'common' },
  { key: 'trapper-hat-red', name: 'Red Trapper Hat', line: 'For logging, and for logging on.', rarity: 'common' },
  { key: 'trapper-hat-green', name: 'Green Trapper Hat', line: 'You shot 1,847 pounds of meat. You can carry 100 back.', rarity: 'common' },
  { key: 'trapper-hat-pink', name: 'Pink Trapper Hat', line: 'The bears will be confused, then impressed.', rarity: 'uncommon' },
  { key: 'propeller-beanie', name: 'Propeller Beanie', line: 'Spin it fast enough and you can leave the thread.', rarity: 'rare' },
  { key: 'propeller-beanie-blue', name: 'Blue Propeller Beanie', line: 'Cleared for takeoff. Nobody has mentioned landing.', rarity: 'rare' },
  { key: 'propeller-beanie-green', name: 'Green Propeller Beanie', line: 'Good for one extra jump, if you believe the manual.', rarity: 'rare' },
  { key: 'propeller-beanie-purple', name: 'Purple Propeller Beanie', line: 'The top speed is a secret. The secret is zero.', rarity: 'rare' },
  { key: 'headphones', name: 'Headphones', line: 'Nothing is playing. It just stops people from talking to you.', rarity: 'uncommon' },
  { key: 'headphones-blue', name: 'Blue Headphones', line: 'For the water level, where the good music is.', rarity: 'uncommon' },
  { key: 'headphones-green', name: 'Green Headphones', line: 'The sound test is under Options. See you in four hours.', rarity: 'uncommon' },
  { key: 'headphones-purple', name: 'Purple Headphones', line: 'You liked the soundtrack before the game came out.', rarity: 'uncommon' },
  { key: 'headphones-yellow', name: 'Yellow Headphones', line: 'Forty seconds of skip protection. Walk carefully.', rarity: 'uncommon' },
  { key: 'earpiece', name: 'Cell Phone Earpiece', line: 'No, not you. I\'m on the phone.', rarity: 'uncommon' },
  { key: 'earpiece-blue', name: 'Blue Cell Phone Earpiece', line: 'Free nights and weekends. It is Tuesday.', rarity: 'uncommon' },
  { key: 'earpiece-gold', name: 'Gold Cell Phone Earpiece', line: 'For closing a very big deal in a very small food court.', rarity: 'uncommon' },
  { key: 'earpiece-pink', name: 'Pink Cell Phone Earpiece', line: 'The ringtone cost three dollars, and everyone will hear it.', rarity: 'uncommon' },
  { key: 'earpiece-red', name: 'Red Cell Phone Earpiece', line: 'A direct line to somebody important. They let it ring.', rarity: 'uncommon' },
  { key: 'mustache', name: 'Mustache', line: 'Not a disguise. Do not ask.', rarity: 'uncommon' },
  { key: 'shades', name: 'Shades', line: 'Indoors, at night, for no reason.', rarity: 'common' },
  { key: 'button', name: '"I Really Wish I Weren\'t Here Right Now!" Button', line: 'A pin for a long meeting.', rarity: 'rare' },
  { key: 'nostalgic-hat', name: 'Nostalgic Hat', line: 'It smells like a summer that never ended.', rarity: 'rare', eventOnly: true },
]);
