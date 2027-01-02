/**
 * Divided World's System content: the roster of personas, who does each duty, the stock lines,
 * the outside feeds, the never-amplified subjects, the wheelhouse, and the
 * PPP name style. It reaches the engine as `Instance.system`; the engine never names anything here
 * ("KayfaBB never knows which instance it runs"). The numbers are settings (../settings.ts).
 *
 * The roster holds FanGaME, the first Boss (the FanGaME design), then ONTOPIC 5.0 and QC-1000, the first staff, then
 * coolguy2003. Its order is the succession's: seed_instance keeps it as `bossRoster`
 * (docs/plans/2026-11-13-launch-design.md, section 4). The placeholder Bosses and the placeholder Mod Bot are test
 * fixtures (`instances/divided-world/system/fixtures/`), never in the roster.
 *
 * coolguy2003 is last, so last in the succession: the one core who is only a poster, seated as a member from the start
 * (`firstMembers`) with no beat to patrol until an office comes to him (the staff loop design, section 4).
 */
import type { SystemContent } from '../../../engine/rules/types.ts';
import { deepFreeze } from '../../../engine/rules/instance.ts';
import { agency } from './agency.ts';
import { drawing } from './drawing.ts';
import { fangame } from './personas/fangame.ts';
import { ontopic } from './personas/ontopic.ts';
import { qualityControl } from './personas/quality-control.ts';
import { coolguy } from './personas/coolguy.ts';
import { feeds } from './feeds.ts';
import { stockLines } from './lines.ts';
import { nameStyle, nameStyleBrief } from './name-style.ts';
import { offices } from './persona.ts';
import { realWorld } from './real-world.ts';
import { scrubWords } from './scrub-words.ts';
import { wheelhouse } from './wheelhouse.ts';

export const system: SystemContent = Object.freeze({
  roster: deepFreeze([fangame, ontopic, qualityControl, coolguy]),
  firstBoss: fangame.key,
  drawing,
  offices,
  // The title of each staff thread a landed move opens, by kind (0437); a kind not named is titled by its plain words.
  threadTitles: Object.freeze({
    renameBoard: '{board} is now {name}', nameSuccessor: 'On the matter of succession', setRule: 'New rule in {board}', conferGroup: 'Welcome to {groupName}',
    pullSlot: 'Machine notice: {slotName} is pulled', repriceSlot: 'Machine notice: {slotName} has a new price', flashSale: 'Flash sale: {slotName}!', createBoard: 'New board: {name}',
    moveThread: 'A thread moves to {board}', mergeBoard: '{board} is closing', awardTrophy: '{trophyName} goes to {characterName}',
  }),
  handoverThreadTitle: '{boss} takes the chair',
  rosterHeadings: Object.freeze({ newcomers: 'New faces', announced: 'Turns announced', landed: 'Turns taking effect', reveals: 'Reveals' }),
  rosterStockHeading: 'The roster, as of the last settlement.',
  firstStaff: Object.freeze([ontopic.key, qualityControl.key]),
  firstMembers: Object.freeze([coolguy.key]),
  // The staff character that rules on the letters for a character given up (the Pound): no office, one duty, outside the roster.
  agency,
  // The Boss's own duties stay the season's Boss's; a visit's filing, a report's verdict and a patrol's finding are the Mod on the board's beat, and an appeal is
  // the Mod that filed (the Mod Bots plan, Task 7). A quiz visit's question is written by the visit's own Mod (the written quiz plan, Task 2): `filer`, the bot that
  // filed the act in question, whoever is on the board's beat now.
  duties: Object.freeze({ meeting: 'boss', standingOrderLine: 'boss', microEvent: 'boss', renameJudge: 'boss', appeal: 'filer', chatter: 'boss', filing: 'beat', reportJudge: 'beat', patrolJudge: 'beat', apologyJudge: 'filer', conversation: 'boss', roster: 'boss', quizQuestion: 'filer', concession: 'filer', banEntry: 'filer', recap: 'boss', adoption: 'agency' } as const),
  stockLines,
  // Told to the model that describes a posted picture (docs/plans/2027-01-01-picture-descriptions-design.md, section 4).
  picturesAre: 'The board is for people who make and talk about fan games, so sprites, sprite sheets, screenshots and jokes about them are common.',
  feeds,
  realWorld,
  scrubWords,
  // The line code ends a pitched thread's opening post with when its headline came from a feed item that has a link, the way
  // somebody on a forum shares an article (docs/plans/2026-12-21-pitch-source-links-design.md, section 1).
  pitchSourceLine: 'Source: {url}',
  wheelhouse,
  nameStyle,
  nameStyleBrief,
});
