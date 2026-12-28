/**
 * A persona's system prompt, assembled for the office it holds (the FanGaME design, section 5). A persona writes only who it is
 * (`selfPrompt`) and, if it likes, a line for an office (`officeLines`); the instance writes what each office is (`offices`: a
 * premise and the answer rules). The engine sets the one in the frame of the other, so a persona never carries a premise that is
 * wrong for the office it holds now: a Boss benched to a member is told it holds no office, not that it is the Boss. Every such prompt
 * ends with the instance's never-amplify list (`realWorld`), where it is handed one (`neverAmplify`).
 *
 * It also holds the words said wherever a move's line is asked for (`MOVE_LINE_WORDS`), and the frame a persona's announcing voice is set in (`announcingText`).
 *
 * Pure: nothing here calls a model, and the engine knows no instance.
 */
import type { Persona, SystemContent } from '../rules/types.ts';
import type { PostingOffice } from './pool.ts';

/** The never-amplify list as one paragraph, an entry to a line in the order given, or nothing where there is no list. */
export const neverAmplify = (realWorld: readonly string[] | undefined): string[] =>
  realWorld === undefined || realWorld.length === 0 ? [] : [['The never-amplify list. Leave these subjects alone, in play and out of it:', ...realWorld.map((e) => `- ${e}`)].join('\n')];

/** The office's premise, the persona's own words, its line for this office only (if it has one), the office's answer rules, then the never-amplify list, joined by blank lines. */
export function personaPrompt(system: Pick<SystemContent, 'offices'> & Partial<Pick<SystemContent, 'realWorld'>>, persona: Pick<Persona, 'selfPrompt' | 'officeLines'>, office: PostingOffice): string {
  const frame = system.offices[office];
  const line = persona.officeLines?.[office];
  return [frame.premise, persona.selfPrompt, ...(line !== undefined ? [line] : []), frame.answerRules, ...neverAmplify(system.realWorld)].join('\n\n');
}

/** The most characters of a landing line a move carries (the database holds the same in `queued_moves.line`). Here, not in stock.ts, so this module imports nothing at run time: `MOVE_LINE_WORDS` reads it as the module loads. */
export const LANDING_LINE_MOST = 280;

/** What a move's line is, said wherever one is asked for: the meeting, a request granted and a Mod's one move. */
export const MOVE_LINE_WORDS = `A move's line is the post your move lands with, in your voice, at most ${LANDING_LINE_MOST} characters. Say in it, once and plainly, what the move did, by name and number: the card and its price, the winner and the reason, the board and its rule, the thread and where it went. Never write an id.`;

/** The most characters of a persona's `announcing` (`instanceProblems` holds it). */
export const ANNOUNCING_MOST = 1000;

const ANNOUNCING_SCOPE = 'This is only for words about what you did yourself or what is yours: the line a move of yours lands with, a post about how it ended, your minutes, an announcement, a board\'s description, your arrival, your farewell and your line on your season. When you answer, judge or review a character or its post, you keep your usual way.';

/** The persona's announcing voice in the engine's frame, or nothing for a persona that has none. */
export const announcingText = (persona: Pick<Persona, 'announcing'>): string[] =>
  persona.announcing === undefined || persona.announcing.trim() === '' ? [] : [`Announcing your own acts. ${persona.announcing.trim()} ${ANNOUNCING_SCOPE}`];
