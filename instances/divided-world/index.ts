/**
 * Divided World, the first KayfaBB instance (dw.gripe), for the MFGG and Minus World
 * community: everything the engine reads from it, through the Instance interface. The
 * composition root (supabase/functions/) is the one place this is imported beside the engine.
 */
import type { Instance } from '../../engine/rules/types.ts';
import { PRONOUN_PRESETS } from '../../engine/rules/pronouns.ts';
import { deepFreeze } from '../../engine/rules/instance.ts';
import { cards } from './cards/index.ts';
import { classes } from './classes/index.ts';
import { machine } from './machine.ts';
import { packs } from './packs.ts';
import { gear } from './gear.ts';
import { trophies } from './trophies.ts';
import { events } from './events.ts';
import { groups } from './groups.ts';
import { reactions } from './reactions.ts';
import { defaults, playtest } from './settings.ts';
import { system } from './system/index.ts';

const boards = deepFreeze([
  { slug: 'general', name: 'General', description: 'Anything and everything. The staff are watching.' },
  { slug: 'video-games', name: 'Video Games', description: 'Talk about the games you\'re playing.' },
  { slug: 'movies-tv', name: 'Movies & TV', description: 'What you watched, what you\'re watching, and what you wish you hadn\'t.' },
  { slug: 'arts-crafts', name: 'Arts & Crafts', description: 'Show off what you made: sprites, drawings, music, writing, anything.' },
  { slug: 'help', name: 'Help', description: 'Stuck on something? Ask here.' },
  { slug: 'pointless-post-palace', name: 'Pointless Post Palace', description: 'Post about nothing. The more pointless, the better.' },
  // Only the staff post here: a thread for each decision, each handover, the Roster Report and the meetings' minutes (the board look design, section 7).
  { slug: 'announcements', name: 'Staff Announcements', description: 'Where the staff post. Reply by spinning a thread.', system: true },
]);

/** The System's words, in its own voice. */
const copy = deepFreeze({
  rosterThreadTitle: 'Season {season}: Roster Report',
  meetingsThreadTitle: 'Season {season}: Staff Meetings',
  banlistThreadTitle: 'Season {season}: Banlist',
  poundThreadTitle: 'Season {season}: The Pound',
  banlistEntry: 'Banned: {character}, {days} days, {rule}. [url={post}]The post that did it.[/url]',
  banlistDuelLost: 'Banned: {character}, {days} days, for losing {card} to {against}, {amount} Aura to {againstAmount}. [url={post}]The post it was played on.[/url]',
  banlistDuelTied: 'Banned: {character}, {days} days, for tying {card} with {against} at {amount} Aura. [url={post}]The post it was played on.[/url]',
});

/** A 2003 member rank from the settled season standing. The names are the owner's placeholders, and the thresholds are the owner's to set. */
const ranks = deepFreeze([
  { name: 'Jobber', from: 0 },
  { name: 'Enhancement Talent', from: 100 },
  { name: 'Midcarder', from: 300 },
  { name: 'Main Eventer', from: 600 },
  { name: 'Headliner', from: 1000 },
  { name: 'Legend', from: 2000 },
]);

/**
 * The developer persona, who writes the Updates page (the alerts design, section 3): Gabe, carried from Minus World, "who ostensibly invented
 * the game". His tagline is instance content and travels in the seed as his profile title; `avatar` is the key of his picture in
 * ui/avatars (InstanceUi.avatars). The voice is the admins' to write: it is never a model's, and what it says is always true.
 */
const developer = deepFreeze({ name: 'Gabe', tagline: 'Made this. Sorry.', avatar: 'gabe', pronouns: PRONOUN_PRESETS.he });
/** The character that signs a post whose author a veil withholds (Whodunnit?): no picture of its own until the owner gives one. */
const anonymous = deepFreeze({ name: 'Anonymous', tagline: 'Could be anyone.' });

/** The pips a postbit draws beside a rank: the default for now; more come with the gacha and trophies. */
const pipStyles = deepFreeze([
  { key: 'default', name: 'Default', full: 'pips/default-full.svg', empty: 'pips/default-empty.svg' },
]);

export const instance: Instance = Object.freeze({ key: 'divided-world', name: 'Divided World', providers: ['atproto', 'discord'] as const, copy, classes, cards, withdrawn: [{ key: 'bluff', name: 'Bluff', refund: 100 }], reactions, settings: defaults, boards, ranks, pipStyles, system, developer, anonymous, groups, packs, machine, gear, trophies, events });

/** The same instance on the playtest's shorter season and Turn cooldown. */
export const playtestInstance: Instance = Object.freeze({ ...instance, settings: playtest });
