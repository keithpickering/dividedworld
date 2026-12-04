/**
 * The telephone test (docs/plans/2026-12-04-staff-recap-plan.md, Task 8; design sections 0 and 2): the incident that began the staff recap, run through three days of the real code. Day 1: a player's one-line reply, another
 * player plays a tail-writing card on it (words the reply's author never wrote), and a staff persona spins a thread off it and asks a question there. Days 2 and 3: nobody answers, and the persona carries the loose end.
 *
 * What is real: `runRecaps` for each day's recap (its record, its prompt, its repair), and on day 3 the chatter's own reads (`personaReads`) and prompt (`chatterPrompt`). What is a fake: the database and the model. The database's
 * diary and loose-end reads are modeled on 0473_staff_recap.sql's `staff_diary`, `staff_loose_ends`, `staff_day_last` and `apply_recap`, over rows `apply_recap` writes: an item's Act is read from the board as it is now
 * (a post's words from the Act, a card Act's play from the play row, never from the item's line), and a loose end's `carried` counts the written days that name it. The SQL itself is tested in supabase/tests/0473-staff-recap.sql;
 * what this holds is that the TypeScript on either side of it keeps the words with the one who wrote them. The cards are the test system's (`testTailCard`); no instance's.
 *
 * The Boss's word (docs/plans/2026-12-04-boss-word-plan.md, Task 5): the same fixture, with `runMeeting` running each day (floor of three days), carries three more facts, over a fourth day. Day 1's meeting is the first and writes the persona
 * its word; days 2 and 3 have no cause, so no meeting is held (a `none` row, no meeting call), and the word is shown on day 3 in the persona's chatter prompt as two days old under the Boss's name; the persona's day-2 recap answers it
 * `ignored`; day 4's meeting is held on the floor and shows that answer beside the persona, and asks the Boss for no stance or memory of it. The fake database keeps the meetings, the points and the answers the way 0477's and 0478's
 * SQL read them (`staff_points_latest`, `boss_dealings`, `staff_word_answers`, `meeting_cause_facts`), so what each run reads is what the runs before it left.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runMeeting } from './core.ts';
import { bossName } from '../chatter/core.ts';
import { limitsOf, personaReads } from '../chatter/core.ts';
import { instance as realInstance } from '../_shared/instance.ts';
import { seeOf } from '../_shared/diary-reads.ts';
import { placeholderWorld } from '../../../instances/divided-world/system/fixtures/index.ts';
import { testTailCard } from '../../../engine/rules/test-system.ts';
import { chatterPrompt, POOL_PREMISE } from '../../../engine/system/chatter.ts';
import { DIGEST_PARTS } from '../../../engine/system/digest.ts';
import { phaseAt } from '../../../engine/system/phases.ts';
import { ENGINE_DEFAULT_PRONOUNS, pronounsOr, taggedName } from '../../../engine/rules/pronouns.ts';
import type { Db } from '../_shared/rpc.ts';
import type { ChatRequest, ModelResult, Models } from '../../../engine/system/model.ts';
import type { Instance } from '../../../engine/rules/types.ts';
import type { DayRecord } from '../../../engine/system/recap.ts';

const base: Instance = placeholderWorld(realInstance);
/** The instance with the test system's tail card on its shelf: what `seeOf` reads a play's sentence from. */
const world: Instance = { ...base, cards: [...base.cards, testTailCard as unknown as Instance['cards'][number]] };
const H = 3_600_000;
const DAY = 24 * H;
const S1 = Date.parse('2026-11-02T09:23:00.000Z');
/** Four daily slots: the telephone's three days, and the fourth the floor of three days brings a meeting on. */
const SLOTS = [S1, S1 + DAY, S1 + 2 * DAY, S1 + 3 * DAY];
const SEASON = { startsAt: S1 - 30 * DAY, endsAt: S1 + 60 * DAY };
const PERSONA = world.system.firstStaff[0]!;
const iso = (ms: number): string => new Date(ms).toISOString();

const ANN = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1'; // the reply's author
const BOB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2'; // the card's player
const STAFF = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3'; // the persona's character
const REPLY = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const PLAY = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const SPIN = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';
const ASK = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4';
const NOTE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5';
const T1 = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
const T2 = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2';

const REPLY_WORDS = 'Only once.';
const TAIL = 'A lighthouse keeper climbed the stairs one last time.';
const BOSS_WORD = 'Keep the lighthouse story alive.';
const WORD_REASON = 'The story is not mine to keep alive.';
const ASK_WORDS = 'So who is the lighthouse keeper in this story?';
const NAMES: Record<string, string> = { [ANN]: 'Ann', [BOB]: 'Bob', [STAFF]: 'The Clerk' };
const COUNTS = { excitedPositive: 0, excitedNegative: 0, calmPositive: 0, boredNegative: 0 };

/** Who plays the tail card: another player (the incident), or the persona itself (whose own card Act the record does name). */
type Player = 'another player' | 'the persona';

interface BoardAct { kind: string; character: string; thread: string; title: string; seq: number; at: number; body: string | null; target: string | null }
const T0 = S1 - 13 * H;
/** The board: the reply and the play on it (Day 1, the evening before the first meeting), and the persona's spin. */
const boardOf = (who: Player): Record<string, BoardAct> => ({
  [REPLY]: { kind: 'post', character: ANN, thread: T1, title: 'Zombies', seq: 2, at: T0, body: REPLY_WORDS, target: null },
  [PLAY]: { kind: 'card', character: who === 'the persona' ? STAFF : BOB, thread: T1, title: 'Zombies', seq: 3, at: T0 + 10 * 60_000, body: null, target: REPLY },
  [SPIN]: { kind: 'spin', character: STAFF, thread: T2, title: 'A story', seq: 1, at: T0 + 30 * 60_000, body: ASK_WORDS, target: REPLY },
  [ASK]: { kind: 'post', character: STAFF, thread: T1, title: 'Zombies', seq: 4, at: T0 + 20 * 60_000, body: 'Only once? Tell me more.', target: REPLY },
  // Day 3: the persona posts in the same thread again, so the thread is one of day 3's and the reply (with the day-1 play on it) is among the posts shown.
  [NOTE]: { kind: 'post', character: STAFF, thread: T1, title: 'Zombies', seq: 5, at: SLOTS[2]! - 2 * H, body: 'Still wondering.', target: null },
});
/** The play row beside the card Act: its words are the card's own (`card_texts`), never the post's. */
const playRowOf = (who: Player) => ({ play: PLAY, card: testTailCard.key, at: iso(T0 + 10 * 60_000), by: who === 'the persona' ? NAMES[STAFF]! : 'Bob', config: {}, state: null, text: TAIL, covered: null });

/** What `staff_day_record` answers for each meeting's window: the persona's own Acts and the posts it was shown, with their plays. Day 1 is the busy one; on later days nobody answers and the persona only leaves a note. */
const recordOf = (who: Player, meeting: number): DayRecord => {
  const board = boardOf(who);
  const playRow = playRowOf(who);
  const act = (id: string) => ({ act: id, kind: board[id]!.kind, thread: board[id]!.thread, title: board[id]!.title, seq: board[id]!.seq, at: iso(board[id]!.at), text: board[id]!.body, reactions: {}, plays: [], answers: [] });
  const zombies = { thread: T1, title: 'Zombies', board: 'General', posts: 3, shown: [{ act: REPLY, character: ANN, name: 'Ann', seq: 2, at: iso(board[REPLY]!.at), text: REPLY_WORDS, plays: [playRow], reactions: {} }] };
  const crowd = { counts: COUNTS, top: [] };
  // A card the persona played is its own Act of the record ("a card you played"); another player's play is only a line under the post it landed on.
  if (meeting === 1) return { acts: [ASK, ...(who === 'the persona' ? [PLAY] : []), SPIN].map(act), threads: [zombies], crowd, wrote: who === 'the persona' ? 3 : 2, notes: 1, answered: 0 };
  // Day 3: nobody answered, but the persona posted again in the thread where the reply and its play still stand, so that thread's shown posts hold the day-1 play (as `staff_day_record` shows a thread it acted in).
  if (meeting === 3) return { acts: [NOTE].map(act), threads: [zombies], crowd, wrote: 1, notes: 1, answered: 0 };
  return { acts: [], threads: [], crowd, wrote: 0, notes: 1, answered: 0 };
};

interface Row { staff: string; meeting: number; slot: string; until: string; at: string; outcome: string; stance?: string; about?: string | null; reason?: string; entry?: any; loose?: any[] }

/** A database that remembers the three days: the rows `apply_recap` writes are what `staff_diary`, `staff_loose_ends` and `staff_memory_latest` read back, as 0473's SQL reads them. */
function fakeDb(who: Player) {
  const board = boardOf(who);
  const playRow = playRowOf(who);
  const rows: Row[] = [];
  const memories: { meeting: number; body: any }[] = [];
  const applied: Record<string, any>[] = [];
  const calls: { fn: string; args: Record<string, any> }[] = [];
  const chars = world.settings.digestExcerptChars;
  const shown = (id: string | null | undefined) => {
    const a = id ? board[id] : undefined;
    if (!a) return null;
    return {
      kind: a.kind, character: a.character, name: NAMES[a.character]!, staff: a.character === STAFF, thread: a.thread, title: a.title, seq: a.seq, at: iso(a.at),
      text: a.body === null ? null : a.body.slice(0, chars),
      ...(a.kind === 'card' ? { play: [playRow].find((p) => p.play === id) ?? null } : {}),
    };
  };
  const written = (at: string) => rows.filter((r) => r.outcome === 'written' && r.slot < at).sort((x, y) => x.slot.localeCompare(y.slot));
  const answersTo = (act: string, before: string) => Object.entries(board).filter(([, a]) => a.kind === 'post' && a.target === act && a.character !== board[act]!.character && iso(a.at) < before);
  const db: Db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      switch (fn) {
        case 'staff_day_done': return rows.some((r) => r.meeting === args.meeting && r.staff === args.of_staff) as T;
        case 'staff_day_last': {
          const r = rows.filter((x) => x.outcome !== 'failed').sort((a, b) => b.slot.localeCompare(a.slot))[0];
          return (r ? { until: r.until, at: r.at } : null) as T;
        }
        case 'staff_day_record': return recordOf(who, SLOTS.findIndex((s) => iso(s) === args.until) + 1) as T;
        case 'site_activity': return { posts: 10, medianDay: 10 } as T;
        case 'staff_days_recent': return [] as T;
        case 'staff_memory_latest': return (memories.at(-1)?.body ?? null) as T;
        case 'staff_notes_recent': return [] as T;
        case 'staff_career': return { led: [], offices: [] } as T;
        case 'character_faces': return Object.fromEntries((args.ids as string[]).map((id) => [id, { name: NAMES[id] ?? 'someone', pronouns: null }])) as T;
        case 'public_characters': return (args.ids as string[]).filter((id) => id === ANN || id === BOB) as T;
        // 0473's staff_diary: the last `days` written days before `at`, oldest first, each item's Act as the board shows it now.
        case 'staff_diary': {
          const days = written(String(args.at)).slice(-Number(args.days));
          return days.map((d) => ({ slot: d.slot, stance: d.stance, about: shown(d.about), reason: d.reason, feeling: d.entry.feeling, items: d.entry.items.map((i: { line: string; act: string }) => ({ line: i.line, act: shown(i.act) })) })) as T;
        }
        // 0473's staff_loose_ends: the newest written day's ends the board still shows, `carried` the written days naming each, `newest` the newest reply before `at`.
        case 'staff_loose_ends': {
          const at = String(args.at);
          const mine = written(at);
          const now = mine.at(-1)?.loose ?? [];
          const span = Number(args.days) * DAY;
          return now.flatMap((e: { act: string; line: string }) => {
            const raised = board[e.act]?.at;
            if (raised === undefined) return [];
            const ans = answersTo(e.act, at);
            const newest = ans.sort((x, y) => y[1].at - x[1].at)[0];
            const activity = newest ? newest[1].at : raised;
            if (Date.parse(at) - activity >= span) return [];
            return [{ act: e.act, line: e.line, raisedAt: iso(raised), carried: mine.filter((d) => d.loose?.some((l) => l.act === e.act)).length,
              newest: newest ? { name: NAMES[newest[1].character], at: iso(newest[1].at) } : null, lastDay: Date.parse(at) + DAY - activity >= span }];
          }) as T;
        }
        // The word and the cause (the boss word plan, Task 4): no word stands and no ok meeting is on the books, so every run holds its meeting (Task 5 gives these facts).
        case 'boss_dealings': return null as T;
        case 'staff_word_answers': return {} as T;
        case 'meeting_cause_facts': return { lastOk: null, waiting: 0, defied: [] } as T;
        case 'apply_recap': {
          const day = args.day as Record<string, any>;
          const meeting = Number(args.meeting);
          if (rows.some((r) => r.staff === args.of_staff && r.meeting === meeting)) return false as T;
          rows.push({ staff: String(args.of_staff), meeting, slot: iso(SLOTS[meeting - 1]!), until: day.until, at: iso(SLOTS[meeting - 1]!), outcome: day.outcome, stance: day.stance, about: day.about ?? null, reason: day.reason, entry: day.entry, loose: day.loose });
          if (day.outcome === 'written' && args.memory) memories.push({ meeting, body: args.memory });
          applied.push(args);
          return true as T;
        }
        default: throw new Error(`the fake database has no ${fn}`);
      }
    },
  };
  return { db, rows, applied, calls };
}

/** The model that answers each day's recap the same way: an item naming the play's Act, a loose end naming the spin, and on the first day one opinion of the card's player that rests on the play. */
function fakeModels() {
  const chats: ChatRequest[] = [];
  const models: Models = {
    async chat(r) {
      chats.push(r);
      const value = {
        entry: { items: [{ act: PLAY, line: 'A card ran on past the reply, and I asked about the story it told.' }], feeling: 'Curious.' },
        loose: [{ act: SPIN, line: 'I asked who the keeper is and have had no answer.' }],
        stance: 'shrug', reason: 'Nobody has said a word about it.',
        ...(chats.length === 1 ? { changes: { opinions: [{ character: BOB, score: 1, note: 'Plays cards that run on past a reply.', act: PLAY }] } } : {}),
      };
      return { value, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 } as ModelResult<any>;
    },
    async complete() { throw new Error('a recap asks no completion'); },
  };
  return { models, chats };
}

async function telephone(who: Player): Promise<void> {
  const player = who === 'the persona' ? NAMES[STAFF]! : 'Bob';
  const d = fakeDb(who);
  const m = fakeModels();
  const instanceSet = pronounsOr(world.settings.pronouns, ENGINE_DEFAULT_PRONOUNS);
  const runs: RecapRun[][] = [];
  for (const [i, slot] of SLOTS.entries()) {
    runs.push(await runRecaps(d.db, m.models, world, {
      meeting: i + 1, slotAt: slot, sinceAt: slot - DAY, context: { season: SEASON, boss: world.system.firstBoss }, offices: { [PERSONA]: 'mod' },
      phase: phaseAt(SEASON, slot, world.settings, world.system.roster.find((p) => p.key === world.system.firstBoss)), farewell: false,
    }, []));
  }
  assert.deepEqual(runs.map((r) => r.map((x) => [x.staff, x.outcome])), [[[PERSONA, 'written']], [[PERSONA, 'written']], [[PERSONA, 'written']]], 'a recap written each day, so the loose end is carried through three');
  assert.equal(m.chats.length, 3);

  // Day 1's entry names the play's Act, and the repair kept it: the record shows the play, so the item may name it.
  assert.equal(d.applied[0]!.day.entry.items[0].act, PLAY, 'day 1\'s first item names the play\'s Act');
  assert.deepEqual(d.applied[0]!.day.loose.map((l: { act: string }) => l.act), [SPIN]);

  // Day 3's chatter, after day 3's recap: the persona's own reads, then the prompt as the chatter builds it.
  const now = SLOTS[2]! + 8 * H;
  const reads = await personaReads(d.db, world.settings, PERSONA, now);
  const persona = world.system.roster.find((p) => p.key === PERSONA)!;
  const names = (id: string): string => { const f = reads.faces[id]; return f ? taggedName(f.name, pronounsOr(f.pronouns, instanceSet)) : 'a character'; };
  const frame = chatterPrompt({
    premise: POOL_PREMISE, persona, callerKey: PERSONA, office: 'mod', offices: world.system.offices, pronouns: pronounsOr(persona.pronouns, instanceSet), career: reads.career, memory: reads.memory, notes: reads.notes,
    diary: reads.diary, looseEnds: reads.looseEnds, takesACard: persona.takesACard, see: seeOf(world, now), title: 'A story', read: null, record: null, points: null, now,
    trigger: 'answered', offeredCards: [], startThread: false, limits: limitsOf(world.settings), names,
  });
  const lines = `${frame.system}\n${frame.message}`.split('\n');

  // The diary quotes the card's sentence with the player who played it, under the item that names the play.
  const sentence = lines.findIndex((l) => l.includes(`${player} played Test Tail on this post`));
  assert.ok(sentence > 0, 'the card\'s own sentence, with its player, is in the prompt');
  assert.ok(lines[sentence]!.includes(TAIL) && lines[sentence]!.includes('past the end of the author\'s words'), 'the sentence says the tail is the card\'s');
  assert.ok(lines[sentence - 1]!.startsWith('- A card ran on past the reply'), 'under the item that names the play');
  assert.equal(reads.diary.length, 3);
  assert.equal(reads.diary[0]!.items[0]!.act?.kind, 'card');

  // No line attributes the tail's words to the reply's author: they appear only in the card's sentence, and the reply's author's words are read from the reply only where an item names it (none does).
  for (const l of lines) if (l.includes('lighthouse keeper climbed')) assert.ok(l.includes(`${player} played Test Tail`) && !l.includes('Ann'), `a line that quotes the tail is the card's: ${l}`);
  assert.ok(!lines.some((l) => /Ann's post/.test(l) && l.includes('lighthouse')));

  // The loose end, with its facts.
  const loose = lines.find((l) => l.startsWith(`- [act ${SPIN}]`));
  assert.ok(loose, 'the loose end names the spin');
  assert.match(loose!, /carried 3 days; nobody has answered\./);

  // The memory holds the opinion day 1 set and nothing else, and none of it is the tail's words.
  assert.equal(reads.memory?.opinions.length, 1);
  assert.equal(reads.memory?.opinions[0]!.character, BOB);
  assert.equal(reads.memory?.grudges.length, 0);
  assert.deepEqual(d.applied.map((a) => a.memory !== null), [true, false, false], 'only the first recap set anything');
  assert.ok(!JSON.stringify(reads.memory).includes('lighthouse'));

  // Each recap's own record (day 1's, and day 3's with the day-1 play still shown): the play is the card's sentence with its player, and no line that holds the tail is a post's words or names the reply's author.
  for (const [day, chat] of [['day 1', m.chats[0]!], ['day 3', m.chats[2]!]] as const) {
    const record = `${chat.system}\n${chat.messages[0]!.content}`.split('\n');
    const play = record.filter((l) => l.startsWith(`[act ${PLAY}]`) && l.includes(`${player} played Test Tail on this post`));
    assert.ok(play.length > 0, `${day}'s record holds the play as the card's sentence with its player`);
    for (const l of play) assert.ok(l.includes(TAIL) && l.includes('past the end of the author\'s words'), `${day}: the play's line quotes the tail as the card's: ${l}`);
    const held = record.filter((l) => l.includes('lighthouse keeper climbed'));
    assert.ok(held.length > 0, `${day}'s record holds the tail`);
    for (const l of held) assert.ok(l.includes(`${player} played Test Tail`) && !l.includes('Ann') && !/'s post/.test(l), `${day}: a line that holds the tail reads as the card's, never a post's: ${l}`);
  }
}

test('the telephone, the persona\'s own play: three days on, a later prompt quotes the card\'s sentence with its player under the play, never the tail as the reply author\'s words', () => telephone('the persona'));

// The incident's own cast: Bob plays the tail card on Ann's reply. The play's id is in the record (`post_extras`' plays carry it), printed under the post, so an item can name it and the diary quotes the card's sentence with Bob.
test('the telephone, another player\'s play: the same, with the incident\'s cast', () => telephone('another player'));
