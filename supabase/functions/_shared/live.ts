/**
 * The live messages of a written Act and of the cards it sprang: one list, sent by the act function after a player's write (act/core.ts) and, after a staff reply, by the summons run (summons/core.ts) and the chatter's round (chatter/core.ts).
 * Each payload is the public projection the SQL function returned, never more.
 */
import type { Broadcast } from './broadcast.ts';

type Row = Record<string, unknown>;

export const act = (a: unknown): Broadcast[] => (a && typeof a === 'object' && (a as Row).thread ? [{ topic: `thread:${(a as Row).thread}`, event: 'act', payload: a }] : []);
export const without = (a: Row, key: string): Row => { const { [key]: _gone, ...rest } = a; return rest; };
/** A write's own Act, without the springs its answer carries. */
export const unsprung = (a: Row): Row => without(without(a, 'sprung'), 'sprungMore');
/**
 * A write that sprang a trap answers with the spring (`sprung`, 0054_card_plays.sql), and a strike's card play under it
 * (`struck`): each goes out as an Act of its own, after the write's own, so a reader sees the back revealed in place. A write that quotes
 * several posts can spring several (0698_quotes_spring.sql): the rest are in `sprungMore`, in the order quoted, and go out the same way, each
 * on its own Act's thread. A spring is public; it carries no amount and no account.
 */
export const withSprung = (a: Row, own: Broadcast[]): Broadcast[] => {
  const sprung = a.sprung as Row | undefined;
  if (!sprung || typeof sprung !== 'object') return own;
  const all = [sprung, ...(Array.isArray(a.sprungMore) ? a.sprungMore as unknown[] : [])];
  return [...own, ...all.flatMap((s) => {
    if (!s || typeof s !== 'object') return [];
    const { struck, ...spring } = s as Row;
    return [...act(spring), ...act(struck)];
  })];
};
/** A staff write's answer where it sprang something: its post, then the springs, so a page shows what set them off as it does for a player's post (#2759). Nothing where it sprang nothing. */
export const sprungLive = (a: Row): Broadcast[] => (a.sprung ? withSprung(a, act(unsprung(a))) : []);
