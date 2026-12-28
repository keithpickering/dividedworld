/** Stub for the acceptance tests (Task 2): holds no meeting. */
import type { BoardFacts, Situation } from '../../engine/rehearsal/situation.ts';
import type { Instance } from '../../engine/rules/types.ts';
import type { Models } from '../../engine/system/model.ts';

export interface HeldMeeting {
  readonly situation: string;
  readonly boss: string;
  readonly status: string;
  readonly payload: Readonly<Record<string, any>> | null;
  readonly error: string | null;
}

export async function playMeeting(_o: { situation: Situation; facts: BoardFacts; instance: Instance; models: Models; boss?: string }): Promise<HeldMeeting> {
  return { situation: '', boss: '', status: '', payload: null, error: null };
}
