/**
 * What the e2e files' fake model needs to read a request the way the real adapter writes it (`system` and each message's content
 * as plain strings), and to answer the meeting's calls (MEETING_PARTS in engine/system/meeting.ts). The meeting is
 * answered one part at a time: `partOf` says which part a request asks for (the last message ends with that turn's ask), and
 * `partAnswer` keeps of the whole answer only the fields that part owns, as the real model's structured output would.
 */
import { MEETING_PARTS, partAsk, type MeetingPartKey } from '../../../engine/system/meeting.ts';

type Content = string | undefined;
type Body = { system?: Content; messages?: { role?: string; content?: Content }[] };

/** The text of a request's string content, or nothing. */
export const textOf = (content: Content): string => content ?? '';

export const systemOf = (body: Body): string => textOf(body.system);
export const firstMessageOf = (body: Body): string => textOf(body.messages?.[0]?.content);
const lastMessageOf = (body: Body): string => textOf(body.messages?.[(body.messages?.length ?? 1) - 1]?.content);

/**
 * Whether a request is a persona's recap (supabase/functions/meet/recaps.ts), which the meeting makes for each posting persona whose day was not quiet before its parts: its system prompt
 * says what a recap is in this sentence (recapPrompt in engine/system/recap.ts). A file that counts model calls reads a recap by it, so a recap is never counted as another duty.
 */
export const isRecap = (body: Body): boolean => systemOf(body).includes('This is the end of your day, and you are writing your diary.');

/** Every ask a turn after the moves can open with (partAsk): with a successor allowed or not, and with a bundle or without one. The bundle's turn with neither is no turn. */
const ASKS = MEETING_PARTS.filter((p) => p.key !== 'moves').flatMap(({ key }) =>
  [{ successor: true, bundle: true }, { successor: false, bundle: true }, { successor: true, bundle: false }, { successor: false, bundle: false }]
    .filter((o) => key !== 'bundle' || o.bundle || o.successor)
    .map((o) => ({ key, ask: partAsk(key, o) })));

/** Which meeting part a request asks for, or null when it is not a meeting call. The turn that asks for the successor alone is the bundle part's. */
export function partOf(body: Body): MeetingPartKey | null {
  const last = lastMessageOf(body).trimEnd();
  /* The first part's ask names only the fields the meeting offers (movesAsk), so it is read by its stem; the others are fixed text. */
  if (/Hold your meeting\. This first turn is your moves: answer moves[a-z, ]*\. .*$/.test(last)) return 'moves';
  return ASKS.find((a) => last.endsWith(a.ask))?.key ?? null;
}

/** The fields of a whole meeting answer that one part answers. */
export function partAnswer(answer: Record<string, unknown>, key: MeetingPartKey): Record<string, unknown> {
  const fields: readonly string[] = MEETING_PARTS.find((p) => p.key === key)!.fields;
  return Object.fromEntries(Object.entries(answer).filter(([k]) => fields.includes(k)));
}
