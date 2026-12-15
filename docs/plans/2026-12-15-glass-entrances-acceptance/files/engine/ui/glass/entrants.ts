// A stub the build replaces: reading a screen's entrants (names and types only, none of the behavior).
import type { EntranceRole } from './entrance.ts';

export const MAX_ENTRANTS = 1;
export interface Found { readonly el: HTMLElement; readonly role: EntranceRole; readonly within: number; readonly head: boolean }

export function readEntrants(_screen: HTMLElement, _viewport?: number): Found[] {
  return [];
}
