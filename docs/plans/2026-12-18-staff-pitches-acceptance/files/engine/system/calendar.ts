/**
 * STUB (acceptance pack, staff pitches): the calendar's shape and checks, doing nothing yet. The build replaces this file.
 */
export const CALENDAR_KINDS = ['release', 'hardware', 'event', 'business', 'legal', 'memorial', 'birthday'] as const;
export type CalendarKind = (typeof CALENDAR_KINDS)[number];
export interface CalendarEntry {
  readonly day: string;
  readonly year: number;
  readonly kind: CalendarKind;
  readonly names: readonly string[];
  readonly line: string;
  readonly source: string;
}
export interface Calendar { readonly entries: readonly CalendarEntry[]; readonly memorialYears: number }
export const CALENDAR_LINE_MOST = 200;
export const CALENDAR_DAY_MOST = 12;
export function calendarDay(_calendar: Calendar, _at: number, _most: number = CALENDAR_DAY_MOST): CalendarEntry[] {
  return [];
}
export function calendarProblems(_calendar: unknown): string[] {
  return [];
}
