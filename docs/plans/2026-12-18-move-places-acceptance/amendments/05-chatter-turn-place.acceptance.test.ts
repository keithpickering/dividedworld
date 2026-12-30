// A staff turn's ruling names where its move lands, and the turn's thread is "here" (docs/plans/2026-12-18-move-places-plan.md, Task 5): the ruling `write_staff_turn` is handed carries `place` inside its
// `move` when the repair kept one and no `place` key otherwise, for the Boss's office and the Mod's. The database and the models are fakes passed in; nothing in the repository is mocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runSummons } from '../summons/core.ts';
import { DatabaseError, type Db } from '../_shared/rpc.ts';
import { instance as dividedWorld } from '../../../instances/divided-world/index.ts';

const SLOT = '2026-11-04T17:37:00.000Z';
const DAY = '2026-11-04';
const BOSS = dividedWorld.system.firstBoss;
const MOD = 'ontopic';
const GENERAL = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const T1 = '33333333-3333-4333-8333-333333333331';
const R1 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const at = (hhmm: string) => `${DAY}T${hhmm}:00.000Z`;
const min = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const noPronouns = null;

function fakeDb(staff: string) {
  const calls: { fn: string; args: Record<string, any> }[] = [];
  const answered = new Set<string>();
  let n = 0;
  const db: Db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      switch (fn) {
        case 'instance_settings': return { economy: dividedWorld.settings.economy, systemEnabled: true, pool: { ...dividedWorld.settings.pool, sessions: { ...dividedWorld.settings.pool.sessions, perDay: 0 } } } as T;
        case 'claim_pool_round': return 'round-0001' as T;
        case 'claim_pool_run': return 'run-0001' as T;
        case 'pool_day_started': return true as T;
        case 'sessions_day': return [{ staff, session: 1, startsAt: at('17:15'), endsAt: at('18:15') }] as T;
        case 'sessions_awake': return [{ staff, session: 1, spent: 0, spentByThread: {}, startsAt: at('17:15'), endsAt: at('18:15') }] as T;
        case 'kept_picks': case 'pool_orphans': case 'open_pitches': return [] as T;
        case 'pitch_boards': return [{ slug: 'general', name: 'General Discussion' }] as T;
        case 'turn_chars_since': return 0 as T;
        case 'pool_week': return { spent: 0, threads: 0, today: [] } as T;
        case 'pool_signals': return { named: [], quoted: [], legacy: [], reversals: [], handovers: [], hot: [], tallies: [] } as T;
        case 'pool_waiting': return (answered.has(R1) ? [] : [{ staff, thread: T1, heat: 0, replies: [{ act: R1, author: 'char-1', at: at('16:00') }] }]) as T;
        case 'pool_context':
          return { season: { startsAt: Date.parse('2026-10-01T00:00:00Z'), endsAt: Date.parse('2026-12-30T00:00:00Z') }, boss: BOSS, predecessor: null, offices: { [BOSS]: 'boss', [MOD]: 'mod', 'quality-control': 'member' }, characters: {}, boards: { [GENERAL]: 'general' } } as T;
        case 'pool_record': return { moves: [], rules: [], order: null } as T;
        case 'staff_points_latest': case 'staff_memory_latest': case 'staff_day_last': case 'staff_memory_at': return null as T;
        case 'staff_diary': case 'staff_loose_ends': return [] as T;
        case 'staff_notes_recent': return ['An earlier thought.'] as T;
        case 'staff_career': return { led: [], offices: [] } as T;
        case 'character_faces': return {} as T;
        case 'on_system_board': return [] as T;
        case 'thread_place': return GENERAL as T;
        case 'mod_standing': return { office: 'mod', allowance: 2, order: null, beat: [{ id: GENERAL, name: 'General' }, { id: OTHER, name: 'Other' }] } as T;
        case 'mod_group_context': return { conferred: [], characters: [] } as T;
        case 'bank_now': return 3 as T;
        case 'standings_season': return 1 as T;
        case 'held_back_kinds': return [] as T;
        case 'record_turn_attempt': return 1 as T;
        case 'record_staff_call': return { recorded: true } as T;
        case 'write_staff_note': return 1 as T;
        case 'pool_thread': return { title: 'Thread', posts: [] } as T;
        case 'pool_read': {
          const she = { subject: 'she', object: 'her', determiner: 'her', possessive: 'hers', reflexive: 'herself', plural: false };
          return { title: 'A thread', self: `self-${staff}`, posts: [
            { act: 'opener', seq: 1, at: at('09:00'), author: 'ann', name: 'Ann', pronouns: she, body: 'Hello there.', replyTo: null, quotes: [] },
            { act: `own-${T1}`, seq: 2, at: at('10:00'), author: `self-${staff}`, name: staff, pronouns: noPronouns, body: 'My earlier words.', replyTo: null, quotes: [] },
            { act: R1, seq: 3, at: at('16:00'), author: 'char-1', name: 'Player char-1', pronouns: noPronouns, body: 'Please move this thread.', replyTo: `own-${T1}`, quotes: [] },
          ] } as T;
        }
        case 'write_staff_turn': {
          for (const a of args['answers'] as string[]) answered.add(a);
          return { turn: 1, post: { id: `turn-post-${++n}` } } as T;
        }
        default: throw new DatabaseError(`the fake database has no ${fn}`, '42883', 500);
      }
    },
  };
  return { db, calls, ofTurn: () => calls.filter((c) => c.fn === 'write_staff_turn').map((c) => c.args) };
}

const models = (reply: unknown) => ({
  async chat() { return { value: reply, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 }; },
  async complete(): Promise<never> { throw new Error('a chat voice is asked in structure'); },
}) as any;
const moveThread = (over: Record<string, unknown> = {}) => ({ kind: 'moveThread', params: { thread: T1, board: OTHER }, expires_in_hours: 0, why: 'They asked, and it fits.', ...over });

/** One turn by the office's persona that answers R1 with a fulfill carrying `move`; the ruling `write_staff_turn` was handed. */
async function turn(office: 'boss' | 'mod', move: Record<string, unknown>): Promise<Record<string, any>> {
  const staff = office === 'boss' ? BOSS : MOD;
  const d = fakeDb(staff);
  const out = await runSummons(d.db, models({ words: 'Decided.', request: { reply: R1, ruling: 'fulfill', move } }), dividedWorld, SLOT, () => Date.parse(SLOT));
  assert.ok(out.status === 'ok', JSON.stringify(out));
  const [wrote, ...rest] = d.ofTurn();
  assert.equal(rest.length, 0);
  assert.ok(wrote && wrote['in_ruling'], `the turn was handed a ruling: ${JSON.stringify(wrote)}`);
  return wrote['in_ruling'];
}

for (const office of ['mod', 'boss'] as const) {
  test(`a ${office}'s turn whose move says "here" hands write_staff_turn the turn's thread as the move's place`, async () => {
    const ruling = await turn(office, moveThread({ place: 'here' }));
    assert.equal(ruling['ruling'], 'fulfill');
    assert.equal(ruling['move'].kind, 'moveThread');
    assert.equal(ruling['move'].place, T1);
  });

  test(`a ${office}'s turn whose move says "staff", nothing, blank or something else hands no place key`, async () => {
    for (const place of ['staff', undefined, '', 'elsewhere']) {
      const ruling = await turn(office, place === undefined ? moveThread() : moveThread({ place }));
      assert.equal(ruling['ruling'], 'fulfill', String(place));
      assert.equal('place' in ruling['move'], false, String(place));
    }
  });
}
