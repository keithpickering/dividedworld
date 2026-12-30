/**
 * The token caps trial's cases (issue #2917): the judgments of judgment-cases.ts, and two written cases of each other structured staff call on the light tier, each as its own function would ask it: a filing's move
 * alone, an apology, an adoption, a quiz question, an owed line (supabase/functions/staff) and the Roster Report's commentary (supabase/functions/settle). Every character is invented. `was` is the cap each had before #2917.
 */
import type { Instance, Persona } from '../../../engine/rules/types.ts';
import { ENGINE_DEFAULT_PRONOUNS, pronounsOr } from '../../../engine/rules/pronouns.ts';
import { predicate } from '../../../engine/rules/predicates.ts';
import { adoptionPrompt } from '../../../engine/system/adoption.ts';
import { APOLOGY_RULE, apologyPrompt } from '../../../engine/system/apology.ts';
import { CHATTER_TOKENS } from '../../../engine/system/chatter.ts';
import { DUTY_SPECS } from '../../../engine/system/duties.ts';
import type { ChatRequest } from '../../../engine/system/model.ts';
import { owedLinePrompt, type Owed } from '../../../engine/system/owed.ts';
import { quizPrompt } from '../../../engine/system/quiz.ts';
import { rosterCopyOf, rosterPrompt, type RosterFacts, type RosterItem } from '../../../engine/system/roster.ts';
import { judgmentCases, type JudgmentCase } from './judgment-cases.ts';

export const CAP_CALLS = ['filing', 'report', 'patrol', 'filing, the move alone', 'apology', 'adoption', 'quiz question', 'owed line', 'roster'] as const;
export type CapCall = (typeof CAP_CALLS)[number];
export interface CapCase {
  readonly key: string;
  readonly call: CapCall;
  readonly request: ChatRequest;
  /** The call's cap before #2917. */
  readonly was: number;
  /** The field of the answer a player would read, before the call's own repair cuts it; null for the calls whose answer is a move or a list. */
  readonly words: string | null;
  /** The judgment it is, whose repair says what became of its move. */
  readonly judgment?: JudgmentCase;
}

const WAS: Readonly<Record<CapCall, number>> = { filing: 1_000, report: 1_000, patrol: 1_500, 'filing, the move alone': 600, apology: 600, adoption: 600, 'quiz question': 600, 'owed line': 400, roster: 400 };
const WORDS: Readonly<Partial<Record<CapCall, string>>> = { filing: 'words', report: 'line', apology: 'ruling', adoption: 'line', 'quiz question': 'question', 'owed line': 'line', roster: 'commentary' };

const APOLOGIES = [
  { key: 'meant', move: 'Goomba Gary was put in Trial Members on General for two days: it would not stop bumping every thread.', body: 'I am sorry. I bumped fifty threads because I wanted somebody to say hello to me. I have written each of the fifty threads a card. I will not bump again.' },
  { key: 'not-meant', move: 'Dry Bones of Old was put in Trial Members on General for two days: it posted RATTLE in sixty threads.', body: 'I am sorry you did not like RATTLE. Many people liked RATTLE. I may be sorry again tomorrow, if the bar is gone. RATTLE.' },
] as const;

const ADOPTIONS = [
  { key: 'two-letters', character: { name: 'Lakitu Lou', tagline: 'Clouds, mostly.', signature: 'I ate none of the crayons.', standing: 1240, revealed: [], posts: ['Here is my drawing of Bowser. I used eleven crayons.', 'My cloud has a slow leak. Does anyone know a cloud person?', 'I am going away for a while. Be kind to my cloud.'] }, letters: [
    { letter: 'a', body: 'I would draw something every week and post it on Arts & Crafts. I have my own crayons. I would keep the cloud and get the leak looked at.' },
    { letter: 'b', body: 'I want Lakitu Lou because the name is good. I would drop the drawings and post about trains instead.' },
  ] },
  { key: 'one-bad-letter', character: { name: 'Mrs. Thwomp', tagline: 'Soup, and no nonsense.', signature: '', standing: 5310, revealed: [{ class: 'Face', on: '2026-12-01' }], posts: ['I am looking for a good soup pot. It should be large and it should not judge me.', 'Every thread I open says RATTLE.', 'Tomato. It is always tomato.'] }, letters: [
    { letter: 'a', body: 'gimme. i know who used to play her and they said i could have her. i will say RATTLE' },
  ] },
] as const;

const QUIZZES = [
  { key: 'all-caps', staff: 'quality-control', title: 'Rules for this thread, by me', author: 'Baron Reginald Thistlewick Koopa the 2nd (they/them)', body: 'I AM MOD OF THIS THREAD NOW. ALL OF YOU ARE BANNED FROM IT. THE SOUP IS ALSO BANNED. OUT.' },
  { key: 'off-topic', staff: 'ontopic', title: 'Best soup, soup only', author: 'Peach Pit (they/them)', body: 'ANYWAY, TRAINS. DID YOU KNOW A TRAIN HAS A FRONT AND A BACK? THE FRONT IS THE PART THAT ARRIVES FIRST. SOUP HAS NEITHER.' },
] as const;

const OWED: readonly { readonly key: string; readonly staff: string; readonly office: 'boss' | 'mod'; readonly owed: Owed }[] = [
  { key: 'lapsed', staff: 'quality-control', office: 'mod', owed: { key: 'requestLapsed', facts: { asker: 'Toadette Tess', body: 'Please can General have one day a week with no train posts? I have asked nicely four times and I made a chart.' } } },
  { key: 'arrival', staff: 'ontopic', office: 'boss', owed: { key: 'bossArrival', facts: { predecessor: 'QC-1000', how: 'rotation' } } },
];

const item = (n: number, name: string, over: Partial<RosterItem> = {}): RosterItem => ({ character: `c${n}`, name, act: `a${n}`, thread: 't', seq: n, ...over });
const WINDOW = { start: '2026-12-29T08:00:00Z', end: '2026-12-30T08:00:00Z' };
const ROSTERS: readonly { readonly key: string; readonly facts: RosterFacts }[] = [
  { key: 'busy', facts: {
    window: WINDOW, season: 1, newcomers: ['Goomba Gus', 'Koopa Kurt', 'Shroomsby', 'Bowser Baker', 'Wiggler Wes'].map((n, i) => item(i, n)),
    announced: [item(10, 'Peach Pit', { was: 'face', class: 'heel' }), item(11, 'Lakitu Lou')], landed: [item(12, 'Toadette Tess', { was: 'heel', class: 'face' })], reveals: [item(13, 'Shy Guy Sal', { class: 'jabroni' })],
  } },
  { key: 'quiet', facts: { window: WINDOW, season: 1, newcomers: [item(1, 'Dry Bones of Old')], announced: [], landed: [], reveals: [] } },
];

export function capCases(instance: Instance): CapCase[] {
  const { system, settings } = instance;
  const it = pronounsOr(settings.pronouns, ENGINE_DEFAULT_PRONOUNS);
  const persona = (key: string): Persona => system.roster.find((p) => p.key === key)!;
  const judge = persona('quality-control');
  const of = (call: CapCall, key: string, request: ChatRequest, judgment?: JudgmentCase): CapCase => ({ key, call, request, was: WAS[call], words: WORDS[call] ?? null, ...(judgment ? { judgment } : {}) });
  const ask = (duty: 'apologyJudge' | 'adoption' | 'quizQuestion' | 'standingOrderLine' | 'roster', staff: string, p: { readonly system: string; readonly message: string; readonly schema: Record<string, unknown> }, rules?: ChatRequest['rules']): ChatRequest => (
    { duty, tier: DUTY_SPECS[duty].tier, staff, system: p.system, messages: [{ role: 'user', content: p.message }], schema: p.schema, ...(rules ? { rules } : {}), maxTokens: CHATTER_TOKENS });
  const judgments = judgmentCases(instance);
  const shouting = [{ rule: predicate('noAllCaps')!.plain(null), band: 'severe', cause: 'rule' }];
  return [
    ...judgments.map((c) => of(c.call, c.key, c.request, c)),
    ...judgments.flatMap((c) => (c.moveAlone ? [of('filing, the move alone', `${c.key}-move-alone`, c.moveAlone)] : [])),
    ...APOLOGIES.map((a) => of('apology', `apology-${a.key}`, ask('apologyJudge', judge.key, apologyPrompt(system, judge, 'mod', a.move, a.body, settings.apology.apologyRulingMaxWords), APOLOGY_RULE))),
    ...ADOPTIONS.map((a) => of('adoption', `adoption-${a.key}`, ask('adoption', system.agency!.key, adoptionPrompt({ selfPrompt: system.agency!.selfPrompt, character: { ...a.character, pronouns: it }, letters: a.letters })))),
    ...QUIZZES.map((q) => {
      const p = persona(q.staff);
      const brief = p.weakness.kind === 'quiz' ? p.weakness.quizBrief ?? null : null;
      return of('quiz question', `quiz-${q.key}`, ask('quizQuestion', p.key, quizPrompt({ persona: p, realWorld: system.realWorld, brief, board: { name: 'General' }, title: q.title, author: q.author, body: q.body, charges: shouting })));
    }),
    ...OWED.map((o) => of('owed line', `owed-${o.key}`, ask('standingOrderLine', o.staff, owedLinePrompt(system, persona(o.staff), o.office, o.owed)))),
    ...ROSTERS.map((r) => {
      const p = rosterPrompt(system, judge, r.facts, (key) => instance.classes.find((c) => c.key === key)?.name ?? key, rosterCopyOf(system));
      return of('roster', `roster-${r.key}`, ask('roster', judge.key, p, p.rules));
    }),
  ];
}
