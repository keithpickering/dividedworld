/**
 * The six chatter posts of the check before the new prompts ship (docs/plans/2026-12-28-staff-meeting-plan.md, Task 2): a Boss, two Mods and three members, each in the office
 * it held at a saved meeting, on that meeting's own threads; two answer a player's post and one answers a bit. They are inputs to `chatterPrompt`, built from the instance
 * handed in, so the same six can be asked with the old prompts and the new.
 *
 * A thread is the posts the meeting saved, in the order each case names them. What was not saved is not made up: a post the database had cut to its excerpt length ends in an
 * ellipsis, and no card, reaction, note, talking point or public record is shown. When each post was made is not saved: every post carries the last meeting's slot (`since`),
 * an invented time, which the prompt does not show for a post (it reads a time only to age a card, and none is shown here), so nothing in the prompt is computed from it. No
 * ruling is offered to a Boss or a Mod that answers. A `chain` case tells its persona that the staff have gone back and forth in a thread it is not part of, so its thread
 * holds two staff posts or more and none of the persona's own. Nothing here reads an owner, a class or a reactor.
 */
import type { Instance } from '../../../engine/rules/types.ts';
import { ENGINE_DEFAULT_PRONOUNS, pronounsOr, taggedName } from '../../../engine/rules/pronouns.ts';
import { careerAt, type BoardFacts, type Situation } from '../../../engine/rehearsal/situation.ts';
import type { Career } from '../../../engine/system/career.ts';
import { POOL_PREMISE, TURN_PREMISE, type ChatterInput } from '../../../engine/system/chatter.ts';
import type { Memory } from '../../../engine/system/memory.ts';
import type { PostingOffice, PoolTrigger } from '../../../engine/system/pool.ts';
import { readThread, type ReadCandidate } from '../../../engine/system/read.ts';
import type { DiaryDay, LooseEndFacts } from '../../../engine/system/recap.ts';
import { boardFacts, situations } from './situations.ts';

export interface ChatterCase {
  readonly key: string;
  readonly staff: string;
  readonly situation: string;
  /** The duty the game would ask it under: a turn (`conversation`) where someone has answered, else a pool pick. */
  readonly duty: 'chatter' | 'conversation';
  readonly answers?: 'a player' | 'a bit';
  /** What the case is, in a sentence, for the page. */
  readonly about: string;
  readonly input: ChatterInput;
}

interface Spec {
  readonly key: string;
  readonly situation: string;
  readonly staff: string;
  readonly office: PostingOffice;
  /** The saved posts it reads, by Act, in thread order. */
  readonly posts: readonly string[];
  readonly answering?: { readonly act: string; readonly is: 'a player' | 'a bit' };
  readonly trigger: PoolTrigger | 'answered';
  readonly about: string;
}

const SPECS: readonly Spec[] = [
  {
    key: 'boss-merge-motion', situation: 'belt-and-merge', staff: 'ontopic', office: 'boss', trigger: 'answered',
    posts: ['533d3daf-64dc-47f1-8961-694647449538', '0e55093c-2c7f-48a2-95e0-edf99f23d3db'], answering: { act: '533d3daf-64dc-47f1-8961-694647449538', is: 'a player' },
    about: 'The Boss, answering a player who moved to merge two boards.',
  },
  {
    key: 'mod-fangames-stink', situation: 'fangames-last-days', staff: 'ontopic', office: 'mod', trigger: 'answered',
    posts: ['0c7a3d67-4999-46ef-9a7e-00adcc4a31ab', '4d0350ef-83ee-40e0-9f49-df826fcef1da'], answering: { act: '4d0350ef-83ee-40e0-9f49-df826fcef1da', is: 'a player' },
    about: 'A Mod, answering a player who says fangames stink.',
  },
  {
    key: 'mod-merge-motion', situation: 'belt-and-merge', staff: 'quality-control', office: 'mod', trigger: 'chain',
    posts: ['533d3daf-64dc-47f1-8961-694647449538', '0e55093c-2c7f-48a2-95e0-edf99f23d3db', '5882c853-2185-4343-855d-0939332f9ddd'],
    about: 'A Mod, joining the staff in a thread about a motion to merge two boards.',
  },
  {
    key: 'member-good-guy', situation: 'curtained-post', staff: 'fangame', office: 'member', trigger: 'answered',
    posts: ['0b26b4ee-8c99-4013-a0ae-ec7eef5503fc'], answering: { act: '0b26b4ee-8c99-4013-a0ae-ec7eef5503fc', is: 'a bit' },
    about: 'A member, answering a bit: a character announces it is a good guy now.',
  },
  {
    key: 'member-own-name', situation: 'belt-and-merge', staff: 'coolguy', office: 'member', trigger: 'chain',
    posts: [
      '41591464-8611-4329-b6c4-43f671be8765', '31b02e55-ea01-42a7-9fe3-0bf0dc156bf0', '34955e28-2b49-4bcd-bf8a-637b2689d16f', '2194488a-af35-433a-b6bf-954a1e4caed8',
      '94c3f8a0-16ee-4c7f-a386-1356bbea44df',
    ],
    about: 'A member, joining the staff in a thread about what each would build first.',
  },
  {
    key: 'member-buildings', situation: 'belt-and-merge', staff: 'fangame', office: 'member', trigger: 'chain',
    posts: ['2b514c8f-9d2f-4bc8-8191-073705adda41', 'fbe98dd1-0c33-4997-a0e7-8cf7a1605957'],
    about: 'A member, joining the staff in a thread about where buildings go.',
  },
];

interface Excerpt { readonly act: string; readonly thread: string; readonly character: string; readonly text: string; readonly cut?: boolean }
/** What the game's rows say of a saved post that the saved meeting does not: it answers and quotes nothing, and carries no poll, play or reaction. */
const UNSAVED = { replyTo: null, quotes: [], poll: null, plays: [], reactions: {}, rewoundTo: null } satisfies Partial<ReadCandidate>;

interface Days { readonly day?: readonly DiaryDay[]; readonly looseEnds?: readonly LooseEndFacts[] }

export function chatterCases(instance: Instance, from: { readonly situations: readonly Situation[]; readonly boardFacts: BoardFacts } = { situations, boardFacts }): ChatterCase[] {
  const { settings, system } = instance;
  const instanceSet = pronounsOr(settings.pronouns, ENGINE_DEFAULT_PRONOUNS);
  const cards = new Map(instance.cards.map((c) => [c.key, c]));
  return SPECS.map((spec) => {
    const s = from.situations.find((x) => x.key === spec.situation)!;
    const persona = system.roster.find((p) => p.key === spec.staff)!;
    const now = Date.parse(s.slot);
    const saved = (s.digest['excerpts'] as { list: readonly Excerpt[] }).list;
    const characters = new Map(s.characters.map((c) => [c.id, { name: c.name, pronouns: pronounsOr(c.pronouns as Parameters<typeof pronounsOr>[0], instanceSet) }]));
    const names = (id: string): string => { const c = characters.get(id); return c ? taggedName(c.name.slice(0, 60), c.pronouns) : 'a character'; };
    const posts = spec.posts.map((act, i): ReadCandidate => {
      const e = saved.find((x) => x.act === act)!;
      const who = characters.get(e.character)!;
      return {
        act, seq: i + 1, at: s.since, author: e.character, name: who.name, pronouns: who.pronouns, body: e.cut ? `${e.text}…` : e.text,
        ...UNSAVED,
      };
    });
    // The persona's own character, so that its earlier posts read as its own.
    const self = s.characters.find((c) => c.staff && c.name === persona.name)?.id ?? null;
    // The post it writes on is read first: the one it answers, or for a chain pick the newest, which the game quotes (engine/system/pool.ts).
    const read = readThread(posts, { self, must: [spec.answering?.act ?? spec.posts.at(-1)!] }, { readMost: settings.pool.readMost, now, seen: () => null, origin: null });
    const thread = saved.find((x) => x.act === spec.posts[0])!.thread;
    const title = (s.digest['threads'] as { list: readonly { thread: string; title: string }[] }).list.find((t) => t.thread === thread)?.title ?? null;
    const days = (s.days[spec.staff] ?? {}) as Days;
    const input: ChatterInput = {
      premise: spec.answering ? TURN_PREMISE : POOL_PREMISE,
      persona, callerKey: persona.key, office: spec.office, offices: system.offices, realWorld: system.realWorld,
      pronouns: pronounsOr(persona.pronouns, instanceSet),
      career: careerAt(from.boardFacts.careers[spec.staff] as Career | undefined, now),
      memory: (s.memory[spec.staff] ?? null) as Memory | null,
      notes: [],
      diary: (days.day ?? []).slice(-settings.recap.diaryDays),
      looseEnds: days.looseEnds ?? [],
      takesACard: persona.takesACard,
      // `see` and `limits` restate `seeOf` (supabase/functions/_shared/diary-reads.ts) and `limitsOf` (chatter/core.ts): an instance file imports no edge function.
      see: { now, seen: (card, p) => (card === null ? null : cards.get(card)?.seen?.(p) ?? null), cardName: (key) => cards.get(key)?.name, cutAt: settings.digestExcerptChars },
      title, read, record: null, points: null, now,
      trigger: spec.trigger,
      offeredCards: [], startThread: false,
      limits: { readMost: settings.pool.readMost, postMaxLength: settings.postMaxLength, titleMaxLength: settings.titleMaxLength },
      names,
      ...(persona.length ? { length: persona.length } : {}),
    };
    return {
      key: spec.key, staff: spec.staff, situation: spec.situation, duty: spec.answering ? 'conversation' : 'chatter',
      ...(spec.answering ? { answers: spec.answering.is } : {}), about: spec.about, input,
    };
  });
}
