/**
 * What a later prompt reads of a persona's diary (docs/plans/2026-12-04-staff-recap-plan.md, Task 7; design section 7): its last `recap.diaryDays` entries, its loose ends with their facts, and the notes it
 * has written since its last recap. Shared by the chat voice's turn (`chatter`), a Mod's calls (`staff`) and the Boss's meeting (`meet`), so the three read one way. The reads are the persona's own record in public
 * relations: `staff_diary` and `staff_loose_ends` read `acts_public`, never an owner or a class. Nothing here is a rule of the game.
 */
import type { Instance } from '../../../engine/rules/types.ts';
import { diaryBodies, type DiaryDay, type LooseEndFacts, type SeeOptions } from '../../../engine/system/recap.ts';
import type { PictureWords } from '../../../engine/system/pictures.ts';
import { picturesOf } from './pictures/words.ts';
import type { Db } from './rpc.ts';

/**
 * How a record's Acts are shown at `now`: each play by its card's sentence, a card and a reaction by name, a word the database cut marked. The recaps, the Boss's meeting and a persona's later prompts all take it.
 */
export function seeOf(instance: Pick<Instance, 'cards' | 'reactions' | 'settings'>, now: number): SeeOptions {
  const cardsByKey = new Map(instance.cards.map((c) => [c.key, c]));
  const emoji = new Map(instance.reactions.map((r) => [r.key, r.emoji]));
  return {
    now,
    seen: (card, p) => (card === null ? null : cardsByKey.get(card)?.seen?.(p) ?? null),
    cardName: (key) => cardsByKey.get(key)?.name,
    reactionName: (kind) => emoji.get(kind) ?? kind,
    cutAt: instance.settings.digestExcerptChars,
  };
}

/** A persona's diary, loose ends and the time its notes are read since. A persona with no row has none of the three: no entries, no loose ends and `since` null (its notes are read from the beginning, bounded by `notesRead`). */
export interface DiaryReads {
  readonly diary: readonly DiaryDay[];
  readonly looseEnds: readonly LooseEndFacts[];
  /** When its last recap was written (`staff_day_last`'s `at`): the notes it reads are the ones written after it. */
  readonly since: string | null;
  /** What is known of the pictures in the words the diary quotes (`SeeOptions.pictures`). */
  readonly pictures: (address: string) => PictureWords | null;
}

/** The diary reads for one persona at `now` (ms). */
export async function readDiary(db: Db, settings: Pick<Instance['settings'], 'recap'>, staff: string, now: number): Promise<DiaryReads> {
  const at = new Date(now).toISOString();
  const [diary, looseEnds, last] = await Promise.all([
    db.rpc<DiaryDay[]>('staff_diary', { of_staff: staff, days: settings.recap.diaryDays, at }),
    db.rpc<LooseEndFacts[]>('staff_loose_ends', { of_staff: staff, at, days: settings.recap.looseEndDays }),
    db.rpc<{ until: string; at: string } | null>('staff_day_last', { of_staff: staff }),
  ]);
  return { diary, looseEnds, since: last ? new Date(Date.parse(last.at)).toISOString() : null, pictures: await picturesOf(db, diaryBodies(diary)) };
}

/** The notes a persona wrote since its last recap, newest `notesRead` of them, oldest first. */
export const readNotes = (db: Db, settings: Pick<Instance['settings'], 'pool'>, staff: string, since: string | null): Promise<string[]> =>
  db.rpc<string[]>('staff_notes_recent', { of_staff: staff, since, most: settings.pool.notesRead });

/** Every character the diary names: its items' Acts' authors and the Act a stance is about. */
export function diaryCharacters(diary: readonly DiaryDay[]): string[] {
  const ids = new Set<string>();
  for (const d of diary) {
    for (const i of d.items) if (i.act?.character) ids.add(i.act.character);
    if (d.about?.character) ids.add(d.about.character);
  }
  return [...ids];
}
