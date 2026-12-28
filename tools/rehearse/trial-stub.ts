/**
 * The trial's stand-in for the live model factory (`--stub`, docs/plans/2026-12-28-staff-meeting-plan.md, Task 7): it goes through the cassette, the spend ledger, the cap and
 * resume as a live run does, with no network and no key. Its answers follow the request's schema, differ from one request to the next and are the same for the same request;
 * its dollars are pretend, sized so the whole trial of 160 meetings comes to about $30, so a low `--cap` stops partway.
 */
import { canonicalJson } from '../../engine/rehearsal/cassette.ts';
import { leastAnswer } from '../../engine/rehearsal/stub.ts';
import type { ChatRequest, Models, Tier } from '../../engine/system/model.ts';
import { repair } from '../../engine/system/validate.ts';
import { seededRng } from '../../engine/ui/chance.ts';
import { AnswerRejected, type models as realModels } from '../../supabase/functions/_shared/models/index.ts';

/** Pretend microdollars a call, by tier, each drawn within 30% of it. */
export const PRETEND_MICRODOLLARS: Readonly<Record<Tier, number>> = { strong: 86_000, steady: 35_000, light: 7_000 };

const SENTENCES = [
  'The puns have gone on long enough.', 'I want a belt for whoever posts first.', 'Somebody has to say it: the boards are quiet.', 'Let us not rename anything today.',
  'I have seen this thread before and it did not end well.', 'Give them a reason to come back tomorrow.', 'My patrol found nothing but enthusiasm.', 'A new board would stir things up.',
];

type Props = Readonly<Record<string, any>>;

/** The ids listed under one heading of the meeting's reference list. */
const listed = (text: string, heading: string): string[] => {
  // The digest has a heading of the same name further up, with no ids; the reference list's comes last.
  const section = text.split(`\n## ${heading}\n`).slice(1).at(-1)?.split('\n## ')[0] ?? '';
  return [...section.matchAll(/: ([0-9a-f]{8}-[0-9a-f-]{27})$/gm)].map((m) => m[1]!);
};

function answer(request: ChatRequest, rng: () => number): unknown {
  const draw = <T,>(of: readonly T[]): T => of[Math.floor(rng() * of.length)]!;
  const words = (): string => `${draw(SENTENCES)} ${draw(SENTENCES)}`;
  const props = (request.schema['properties'] ?? {}) as Props;
  const value = leastAnswer(request.schema) as Record<string, any>;
  const text = request.messages.map((m) => m.content).join('\n');
  if (props['body']) {
    const floor = draw(['settled', 'settled', 'more', 'disagree']);
    const others = ((props['with']?.enum ?? []) as string[]).filter((k) => k !== '');
    return { body: words(), floor, with: floor === 'settled' || !others.length ? '' : draw(others) };
  }
  if (props['post']) return { post: `${words()} See you at the next one.` };
  if (props['agreed']) return { agreed: Array.from({ length: Math.floor(rng() * 4) }, () => ({ what: draw(SENTENCES), done: rng() < 0.6 })) };
  if (props['moves']) {
    const boards = listed(text, 'Boards');
    const blank = leastAnswer(props['moves'].items) as Record<string, any>;
    const empty = (of: Props): Record<string, unknown> => Object.fromEntries(Object.entries(of).map(([k, v]) => [k, typeof v === 'number' ? 0 : '']));
    value['moves'] = Array.from({ length: boards.length ? Math.floor(rng() * 3) + (rng() < 0.5 ? 1 : 0) : 0 }, () => {
      const rename = rng() < 0.6;
      const board = draw(boards);
      // Three words of one letter, which is the instance's board name style; a name out of style would only be dropped.
      const name = `${draw(['Pipe', 'Pixel', 'Plumber'])} ${draw(['Pun', 'Puzzle', 'Pirate'])} ${draw(['Palace', 'Parlor', 'Pit'])}`;
      return {
        ...blank,
        kind: rename ? 'renameBoard' : 'createBoard',
        params: { ...empty(blank['params']), ...(rename ? { board } : {}), name, premise: draw(SENTENCES), description: draw(SENTENCES) },
        demand: { kind: rename ? 'postsOnBoard' : '', params: { ...empty(blank['demand'].params), ...(rename ? { board, count: 3 + Math.floor(rng() * 6) } : {}) } },
        go_live_at: '', expires_in_hours: rename ? 48 : 0, why: draw(SENTENCES), line: '', place: '',
      };
    });
  }
  if (props['requests']) {
    const ids = [...text.matchAll(/^Request (\d+) in /gm)].map((m) => Number(m[1]));
    if (ids.length) value['requests'] = ids.filter(() => rng() < 0.7).map((id) => ({ id, ruling: 'reject', line: draw(SENTENCES) }));
  }
  if (props['minutes']) value['minutes'] = words();
  return value;
}

export const stubModels = ((_env, record, options): Models => ({
  async chat(request) {
    const rng = seededRng(canonicalJson(request));
    let value = answer(request, rng);
    const cost = Math.round(PRETEND_MICRODOLLARS[request.tier] * (0.7 + 0.6 * rng()));
    const model = options.tiers[request.tier];
    // Repaired as the real adapter repairs, so what reaches the meeting has passed the same rule.
    const fixed = request.rules ? repair(value, request.rules) : null;
    const trims = fixed?.trims ?? [];
    await record({
      duty: request.duty, staff: request.staff ?? null, provider: 'stub', model, serviceTier: null, inputTokens: null, outputTokens: null, cacheReadTokens: null, cacheWrite5mTokens: null,
      cacheWrite1hTokens: null, gpuSeconds: null, costMicrodollars: cost, outcome: fixed && !fixed.ok ? 'rejected' : 'ok', predicate: fixed && !fixed.ok ? fixed.predicate : null, trims, retries: 0,
      meeting: request.meeting ?? null, play: request.play ?? null,
    });
    if (fixed && !fixed.ok) throw new AnswerRejected(`the answer failed ${fixed.predicate} at ${fixed.path || 'the top'}`, fixed.predicate);
    if (fixed?.ok) value = fixed.value;
    return { value, usage: {}, provider: 'stub', model, trims, retries: 0, costMicrodollars: cost };
  },
  async complete() {
    throw new Error('the trial asks for no completion');
  },
})) as typeof realModels;
