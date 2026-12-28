/**
 * Divided World's saved staff meetings (docs/plans/2026-12-28-staff-meeting-plan.md, Task 2), loaded from `situations/`. The four real ones were saved on
 * 2026-12-28; what is in them, and where they are not exact, is in docs/research/2026-12-28-meeting-situations/README.md. Nothing here reaches the web app.
 */
import type { BoardFacts, Situation } from '../../../engine/rehearsal/situation.ts';
import silentBoard from './situations/silent-board.json' with { type: 'json' };
import curtainedPost from './situations/curtained-post.json' with { type: 'json' };
import beltAndMerge from './situations/belt-and-merge.json' with { type: 'json' };
import fangamesLastDays from './situations/fangames-last-days.json' with { type: 'json' };
import facts from './situations/board-facts.json' with { type: 'json' };

export const situations: readonly Situation[] = Object.freeze([silentBoard, curtainedPost, beltAndMerge, fangamesLastDays] as unknown as Situation[]);
export const boardFacts: BoardFacts = facts;
