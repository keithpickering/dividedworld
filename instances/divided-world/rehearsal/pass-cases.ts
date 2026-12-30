/**
 * The written summonses of pass-summonses.ts as the deployed run would put them to the model (docs/plans/2026-12-29-summoned-staff-plan.md, Task 7): each is the input `chatterPrompt` gets from
 * `oneTurn` (supabase/functions/summons/core.ts), with no career, memory, diary, notes, record or talking points, which would differ with the board. A Mod is asked in office, with a ruling to give
 * (two moves to spend on a beat of General, where the thread is, and Arts & Crafts) and the pass, as core offers both; coolguy2003 is asked as a member.
 */
import type { Instance, Persona } from '../../../engine/rules/types.ts';
import { ENGINE_DEFAULT_PRONOUNS, pronounsOr } from '../../../engine/rules/pronouns.ts';
import { rulingWords, STAFF_TURN_PREMISE, TURN_PREMISE, type ChatterInput, type RulingFacts } from '../../../engine/system/chatter.ts';
import type { ConferredGroup } from '../../../engine/system/meeting.ts';
import { readThread, type ReadCandidate } from '../../../engine/system/read.ts';
import { ME, PASS_SUMMONSES, type PassLabel, type PassSummons } from './pass-summonses.ts';

export interface PassCase {
  readonly key: string;
  readonly staff: string;
  readonly persona: string;
  readonly label: PassLabel;
  readonly request: boolean;
  readonly why: string;
  readonly title: string;
  /** The thread as written, tags as the board stores them. */
  readonly posts: readonly { readonly name: string; readonly body: string }[];
  /** How many of the last posts the turn answers. */
  readonly answers: number;
  readonly input: ChatterInput;
  /** The repair's facts for the ruling offered; null for a member. */
  readonly ruling: { readonly facts: RulingFacts; readonly conferred?: readonly ConferredGroup[] } | null;
}

const id = (n: number): string => `0c4a7000-0000-4000-8000-${String(n).padStart(12, '0')}`;
/** When every post is said to be made, and the call to be asked: no post's time shows in these prompts. */
const AT = '2026-12-30T12:00:00.000Z';
const BOARDS = [{ slug: 'general', id: id(9001) }, { slug: 'arts-crafts', id: id(9002) }] as const;
const ALLOWANCE = 2;

/** Other written summonses put the same way (ruling-cases.ts): `boss`, the persona asked as the Boss, with moves in its bank and every board to name; `conferred`, the groups a Mod is offered. */
export interface CaseOptions {
  readonly boss?: string;
  readonly conferred?: readonly ConferredGroup[];
}

export function passCases(instance: Instance, summonses: Readonly<Record<string, readonly PassSummons[]>> = PASS_SUMMONSES, o: CaseOptions = {}): PassCase[] {
  const { settings, system } = instance;
  const instanceSet = pronounsOr(settings.pronouns, ENGINE_DEFAULT_PRONOUNS);
  const cards = new Map(instance.cards.map((c) => [c.key, c]));
  const beat = BOARDS.map((b) => ({ id: b.id, name: instance.boards.find((x) => x.slug === b.slug)!.name }));
  const everyBoard = instance.boards.map((b, n) => ({ slug: b.slug, id: BOARDS.find((x) => x.slug === b.slug)?.id ?? id(9003 + n) }));

  const build = (persona: Persona, s: PassSummons, n: number): PassCase => {
    const office = persona.key === 'coolguy' ? 'member' as const : persona.key === o.boss ? 'boss' as const : 'mod' as const;
    const self = id(10);
    const names = new Map<string, string>([[self, persona.name]]);
    const authors = s.posts.map(([by]) => {
      if (by === ME) return self;
      const held = [...names].find(([, name]) => name === by)?.[0];
      const author = held ?? id(100 + names.size);
      names.set(author, by);
      return author;
    });
    const posts = s.posts.map(([by, body]) => ({ name: by === ME ? persona.name : by, body: body.replaceAll('{me}', `@[${persona.name}](${self})`) }));
    const act = (i: number): string => id(1000 + n * 20 + i);
    const first = posts.length - (s.answers ?? 1);
    const candidates = posts.map((p, i): ReadCandidate => {
      const own = authors.slice(0, i).lastIndexOf(self);
      return {
        act: act(i), seq: i + 1, at: AT, author: authors[i]!, name: p.name, pronouns: authors[i] === self ? pronounsOr(persona.pronouns, instanceSet) : instanceSet,
        body: p.body, replyTo: i >= first && own >= 0 ? act(own) : null, quotes: [], poll: null, plays: [], reactions: {}, rewoundTo: null,
      };
    });
    const answering = posts.slice(first).map((_, i) => act(first + i));
    const now = Date.parse(AT);
    const read = readThread(candidates, { self, must: answering }, { readMost: settings.pool.readMost, now, seen: () => null, origin: null });
    const threadBoards = new Map([[id(9100), beat[0]!.id]]);
    const groups = o.conferred && { conferred: new Map(o.conferred.map((g) => [g.key, g.tone])), capped: new Set<string>(), held: new Set<string>() };
    const mod = { allowance: ALLOWANCE, beat: beat.map((b) => b.id), ruleDaysMost: settings.modBots.ruleDaysMost, expiryLeastHours: settings.moveExpiryLeastHours, threadBoards, ...(groups ? { groups } : {}) };
    const boss = { bank: ALLOWANCE, threadBoards, expiryLeastHours: settings.moveExpiryLeastHours, moveExpiryMostDays: settings.moveExpiryMostDays, structuralHoldHours: settings.structuralHoldHours };
    const said = { daysMost: settings.staffRequests.daysMost, structuralHoldHours: settings.structuralHoldHours, expiryLeastHours: settings.moveExpiryLeastHours, ...(persona.announcing === undefined ? {} : { announcing: persona.announcing }) };
    const words = office === 'member' ? null
      : office === 'mod'
        ? rulingWords({ ...said, office, allowance: ALLOWANCE, beat, expiryMostHours: settings.modBots.ruleDaysMost * 24, ...(o.conferred ? { conferred: o.conferred } : {}) })
        : rulingWords({ ...said, office, bank: ALLOWANCE, boards: everyBoard, expiryMostHours: settings.moveExpiryMostDays * 24, nameStyleBrief: system.nameStyleBrief, boardNameMaxLength: settings.boardNameMaxLength });
    const input: ChatterInput = {
      premise: words ? STAFF_TURN_PREMISE : TURN_PREMISE,
      persona, callerKey: persona.key, office, offices: system.offices, realWorld: system.realWorld,
      pronouns: pronounsOr(persona.pronouns, instanceSet),
      career: { led: [], offices: [] }, memory: null, notes: [], diary: [], looseEnds: [],
      takesACard: persona.takesACard,
      see: { now, seen: (card, p) => cards.get(card ?? '')?.seen?.(p) ?? null, cardName: (key) => cards.get(key)?.name, cutAt: settings.digestExcerptChars },
      title: s.title, read, record: null, points: null, now,
      trigger: 'answered',
      offeredCards: [], startThread: false,
      limits: { readMost: settings.pool.readMost, postMaxLength: settings.postMaxLength, titleMaxLength: settings.titleMaxLength },
      names: (who) => names.get(who) ?? 'a character',
      ...(persona.length ? { length: persona.length } : {}),
      ...(words ? { ruling: words } : {}),
      ...(persona.ignores ? { ignores: persona.ignores } : {}),
    };
    return {
      key: `${persona.key}-${s.key}`, staff: persona.key, persona: persona.name, label: s.label, request: s.request === true, why: s.why, title: s.title, posts, answers: answering.length, input,
      ruling: office === 'member' ? null : { facts: { answering, posts: read.posts, boards: office === 'mod' ? beat : everyBoard.map((b) => ({ id: b.id, name: b.slug })), thread: id(9100), office, ...(office === 'mod' ? { mod } : { boss }) }, ...(o.conferred ? { conferred: o.conferred } : {}) },
    };
  };

  return Object.entries(summonses)
    .flatMap(([staff, list]) => list.map((s) => [system.roster.find((p) => p.key === staff)!, s] as const))
    .map(([persona, s], n) => build(persona, s, n));
}
