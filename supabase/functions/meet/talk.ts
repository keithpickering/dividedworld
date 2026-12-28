/**
 * The talk's calls (docs/plans/2026-12-28-staff-meeting-design.md, section 3): the staff's posts before the Boss decides, and the Boss's closing post after. The
 * rules and the words are engine/system/talk.ts; this asks the model and keeps what came back. A talk is at most `TALK_STOP` posts and the closing post one call,
 * however large the instance is.
 */
import { DUTY_SPECS } from '../../../engine/system/duties.ts';
import { MINUTES_MOST } from '../../../engine/system/meeting.ts';
import type { ChatRequest, Models } from '../../../engine/system/model.ts';
import { cutBody, nextSpeaker, repairTurn, talkSchema, TALK_POST_MOST, type Next, type TalkTurn } from '../../../engine/system/talk.ts';
import type { Trim } from '../../../engine/system/validate.ts';
import { isInfrastructure } from './recaps.ts';

/**
 * The most tokens a post, the talk's or the closing one, may answer with. The post itself is a few hundred, and its length is cut by the code here; the rest is room for
 * the model to think, which every tier does unasked and which the provider counts against the same cap. A cap near the post's own size would lose posts to it.
 */
const POST_TOKENS = 8_000;

/** An error as a record keeps it: a provider's can carry a response body. */
export const said = (e: unknown): string => (e instanceof Error ? e.message : String(e)).slice(0, 500);

/** The talk as the meeting's row keeps it, filled as it goes, so a run that dies in the middle still closes its row with what was said. */
export interface TalkRecord {
  readonly turns: TalkTurn[];
  /** The calls that gave no post, each one's speaker gone from the seats. */
  readonly failed: { readonly staff: string; readonly error: string }[];
  /** Absent only where the run died during the talk. */
  ended?: Extract<Next, { staff: null }>['because'];
}

export interface Ask {
  readonly system: string;
  readonly message: string;
}

/** A call's rule: none, so that no answer is lost to the model layer and the code here says what of it is kept. */
const ANY: ChatRequest['rules'] = { type: 'any', optional: true };

/** The field of an answer that is text, trimmed; blank where it is not. */
const textOf = (value: unknown, field: string): string => {
  const given = (value as Record<string, unknown> | null | undefined)?.[field];
  return typeof given === 'string' ? given.trim() : '';
};

const cutTrim = (path: string, given: string, most: number, kept: string): Trim[] =>
  given.length > most ? [{ path, predicate: `maxLength(${most})`, before: given.length, after: kept.length }] : [];

/**
 * Runs turns until `nextSpeaker` gives nobody. A call that fails, or answers with no words, takes its speaker out of the seats: asked again it would be the next
 * speaker forever, a paid call each. An infrastructure error ends the meeting, as anywhere in it.
 */
export async function holdTalk(
  models: Models,
  o: { meeting: number; seats: readonly string[]; rng: () => number; ask: (next: Extract<Next, { staff: string }>, turns: readonly TalkTurn[], here: readonly string[]) => Ask },
  record: TalkRecord,
): Promise<{ trims: Trim[] }> {
  let seats = [...o.seats];
  const { turns, failed } = record;
  const trims: Trim[] = [];
  for (;;) {
    const next = nextSpeaker(turns, seats, o.rng);
    if (next.staff === null) {
      record.ended = next.because;
      return { trims };
    }
    const { staff } = next;
    const ask = o.ask(next, turns, seats);
    let turn: TalkTurn | null = null;
    let error = 'the answer was blank';
    try {
      const answered = await models.chat({
        duty: 'meeting',
        tier: 'light',
        staff,
        meeting: o.meeting,
        system: ask.system,
        messages: [{ role: 'user', content: ask.message }],
        schema: talkSchema(seats.filter((key) => key !== staff)),
        rules: ANY,
        maxTokens: POST_TOKENS,
      });
      turn = repairTurn(answered.value, { speaker: staff, seats });
      if (turn) trims.push(...cutTrim(`talk[${turns.length}].body`, textOf(answered.value, 'body'), TALK_POST_MOST, turn.body));
    } catch (e) {
      if (isInfrastructure(e)) throw e;
      error = said(e);
    }
    if (turn) turns.push(turn);
    else {
      failed.push({ staff, error });
      seats = seats.filter((key) => key !== staff);
    }
  }
}

/** The Boss's closing post, on the meeting's own tier. Where it cannot be had there is none, and `note` says so. */
export async function writeClosing(
  models: Models,
  o: { meeting: number; boss: string; system: string; message: string; schema: Record<string, unknown> },
): Promise<{ post: string | null; note: string | null; trims: Trim[] }> {
  let why = 'it came back blank';
  try {
    const answered = await models.chat({
      duty: 'meeting',
      tier: DUTY_SPECS.meeting.tier,
      staff: o.boss,
      meeting: o.meeting,
      system: o.system,
      messages: [{ role: 'user', content: o.message }],
      schema: o.schema,
      rules: ANY,
      maxTokens: POST_TOKENS,
    });
    const given = textOf(answered.value, 'post');
    const post = cutBody(given, MINUTES_MOST);
    if (post !== '') return { post, note: null, trims: cutTrim('minutes', given, MINUTES_MOST, post) };
  } catch (e) {
    if (isInfrastructure(e)) throw e;
    why = said(e).slice(0, 200);
  }
  return { post: null, note: `The closing post could not be written (${why}); the meeting has no minutes.`, trims: [] };
}
