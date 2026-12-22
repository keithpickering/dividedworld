/**
 * Divided World's starting gear (`Instance.gear`): twenty-eight pieces a character can wear over its portrait: the baseball cap and the plumber's cap, each in five colors, four more, and fourteen pins. The names and lines are
 * placeholders the owner replaces with the Minus World gear. Each piece's art is `ui/gear/` (`InstanceUi.gear`): the mustache and the shades are drawn placeholders, and the rest are rendered.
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
  { key: 'name-tag', name: 'Name Tag', line: 'Somebody filled it in. Somebody else thought better of it.', rarity: 'uncommon' },
  { key: 'name-tag-blue', name: 'Blue Name Tag', line: 'From a convention nobody remembers attending.', rarity: 'uncommon' },
  { key: 'name-tag-green', name: 'Green Name Tag', line: 'The marker was permanent. The name was not.', rarity: 'uncommon' },
  { key: 'name-tag-purple', name: 'Purple Name Tag', line: 'Yes, that is how it\'s spelled.', rarity: 'uncommon' },
  { key: 'smiley-pin', name: 'Smiley Pin', line: 'It knows something you don\'t.', rarity: 'uncommon' },
  { key: 'smiley-pin-pink', name: 'Pink Smiley Pin', line: 'Smiling about something else entirely.', rarity: 'uncommon' },
  { key: 'smiley-pin-blue', name: 'Blue Smiley Pin', line: 'Feeling down. Hiding it well.', rarity: 'uncommon' },
  { key: 'smiley-pin-green', name: 'Green Smiley Pin', line: 'Jealous, but being very nice about it.', rarity: 'uncommon' },
  { key: 'not-my-main-pin', name: '"Not My Main" Pin', line: 'What everybody says about the one they\'re losing with.', rarity: 'rare' },
  { key: 'not-my-main-pin-orange', name: 'Orange "Not My Main" Pin', line: 'Please judge the other one instead.', rarity: 'rare' },
  { key: 'not-my-main-pin-purple', name: 'Purple "Not My Main" Pin', line: 'The controller was broken, and the sun was in your eyes.', rarity: 'rare' },
  { key: 'first-pin', name: '"FIRST!" Pin', line: 'Pinned on one second after somebody else\'s.', rarity: 'rare' },
  { key: 'first-pin-red', name: 'Red "FIRST!" Pin', line: 'Red is for second place. Nobody tell them.', rarity: 'rare' },
  { key: 'first-pin-green', name: 'Green "FIRST!" Pin', line: 'For being first to show up, once, in 2003.', rarity: 'rare' },
]);
