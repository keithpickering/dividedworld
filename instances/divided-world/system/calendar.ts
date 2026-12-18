/**
 * Divided World's On this day calendar (the staff pitches design, sections 4, 5 and 7): the
 * history of the games the community argues about, a day's entries shown to the staff meeting
 * beside the outside feeds, so it may pitch a thread about one. The facts were drawn from
 * Wikipedia's "YYYY in video games" articles and from Wikidata, and each entry's line is written
 * in the calendar's own words, never copied (section 7). `tools/calendar/` extracts the facts; its
 * pages and facts are kept outside the repository, and only these own-words entries are
 * committed. A memorial is held back until the death is ten years old
 * (`memorialYears`, section 5).
 */
import type { Calendar, CalendarEntry } from '../../../engine/system/calendar.ts';
import entries from './calendar.json' with { type: 'json' };

export const calendar: Calendar = Object.freeze({
  entries: Object.freeze(entries as CalendarEntry[]),
  memorialYears: 10,
});
