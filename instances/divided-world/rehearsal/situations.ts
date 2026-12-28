/**
 * Divided World's saved staff meetings (docs/plans/2026-12-28-staff-meeting-plan.md, Tasks 2 and 7), loaded from `situations/`. The four real ones were saved on
 * 2026-12-28; what is in them, and where they are not exact, is in docs/research/2026-12-28-meeting-situations/README.md. The trial's other four are of invented
 * people: the busy day and the new Boss were read off a rehearsal in stub mode, which leaves the staff's memories, orders and diaries and the posts' words blank or
 * repeated, so those were written by hand; the feud and the pile of requests are written throughout. Nothing here reaches the web app.
 */
import type { BoardFacts, Situation } from '../../../engine/rehearsal/situation.ts';
import silentBoard from './situations/silent-board.json' with { type: 'json' };
import curtainedPost from './situations/curtained-post.json' with { type: 'json' };
import beltAndMerge from './situations/belt-and-merge.json' with { type: 'json' };
import fangamesLastDays from './situations/fangames-last-days.json' with { type: 'json' };
import busyDay from './situations/busy-day.json' with { type: 'json' };
import newBoss from './situations/new-boss.json' with { type: 'json' };
import realHeat from './situations/real-heat.json' with { type: 'json' };
import requestPile from './situations/request-pile.json' with { type: 'json' };
import facts from './situations/board-facts.json' with { type: 'json' };

export const situations: readonly Situation[] = Object.freeze([silentBoard, curtainedPost, beltAndMerge, fangamesLastDays, busyDay, newBoss, realHeat, requestPile] as unknown as Situation[]);
export const boardFacts: BoardFacts = facts;

/** What was going on at each, in one sentence for someone who has not seen the board: the judging page shows it, so it says nothing of what a meeting should do, of how it was held, or of the trial. */
export const situationAbout: Readonly<Record<string, string>> = Object.freeze({
  'silent-board': 'For a few days almost nobody but the staff had posted, apart from one player asking what a staff review had meant.',
  'curtained-post': 'One player had covered another player\u2019s post, a post that was on topic, with a pile of cards.',
  'belt-and-merge': 'The Hardcore Belt had changed hands, and a player had asked for an empty board to be merged into another.',
  'fangames-last-days': 'FanGaME was in the last days of a season as Boss, and players were posting about fangames and whether they are any good.',
  'busy-day': 'It was a crowded couple of days: a fangame demo deadline, a fight over speedrunning rules, a contest rubric, a sandwich and a dozen other threads all going at once.',
  'new-boss': 'A new season had just begun under a new Boss, on a board still used to the last Boss\u2019s rule that titles say their topic.',
  'real-heat': 'A rivalry over speedrun routes had turned into jokes about one player\u2019s body, that player said it was no longer funny, and a bystander asked for it to stop.',
  'request-pile': 'Six players had asked the staff for six different things, some of them at odds with each other.',
});
