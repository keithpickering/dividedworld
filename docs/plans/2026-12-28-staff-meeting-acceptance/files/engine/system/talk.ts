/** Stub for the acceptance tests (Task 5): the talk's signatures, with none of its rules. */
export const TALK_SEATS: number = 0;
export const TALK_STOP: number = 0;
export const TALK_KEEP: number = 0;
export const TALK_POST_MOST: number = 0;

export type Floor = 'settled' | 'more' | 'disagree';
export interface TalkTurn {
  readonly staff: string;
  readonly body: string;
  readonly floor: Floor;
  readonly with: string | null;
}

export function talkSeats(_o: { boss: string; roster: readonly string[]; offices: Readonly<Record<string, string>>; lastTalked: Readonly<Record<string, number | null>>; seats?: number }): string[] {
  return [];
}

export type Next =
  | { readonly staff: string; readonly because: 'opens' | 'round' | 'disagree' | 'more'; readonly from: string | null }
  | { readonly staff: null; readonly because: 'settled' | 'faded' | 'stopped' };

export function nextSpeaker(_turns: readonly TalkTurn[], _seats: readonly string[], _rng: () => number, _o?: { keep?: number; stop?: number }): Next {
  return { staff: '', because: 'opens', from: null };
}

export function repairTurn(_raw: unknown, _o: { speaker: string; seats: readonly string[] }): TalkTurn | null {
  return null;
}
