/**
 * For the tests that read a stylesheet as text: the rules it draws in one room only (engine/ui/room.ts), which stand under the
 * root's `data-kb-room` rather than in a media query. Comments must be out of the text already.
 */
const under = (room: 'narrow' | 'wide'): string => `:where(:root[data-kb-room='${room}']) `;

/* One rule: its selector list and its declarations. No rule under a room holds another. */
const RULE = /([^{}]+)\{([^{}]*)\}/gu;
const starts = (selectors: string, prefix: string): boolean => selectors.trim().startsWith(prefix);

/** The room's rules in the sheet's order, the room taken off each selector. */
export const roomRules = (css: string, room: 'narrow' | 'wide'): string => [...css.matchAll(RULE)]
  .filter((m) => starts(m[1]!, under(room)))
  .map((m) => `${m[1]!.trim().replaceAll(under(room), '')} {${m[2]!}}\n`)
  .join('');

/** The sheet without either room's rules: what it draws whatever the room. */
export const withoutRoomRules = (css: string): string => css.replace(RULE, (rule, selectors: string) => (starts(selectors, under('narrow')) || starts(selectors, under('wide')) ? '' : rule));

/** Where the room's first and last rules begin in the sheet; -1 where it has none. */
export const roomSpan = (css: string, room: 'narrow' | 'wide'): { readonly first: number; readonly last: number } =>
  ({ first: css.indexOf(under(room)), last: css.lastIndexOf(under(room)) });
