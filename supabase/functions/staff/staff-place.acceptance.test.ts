// A Mod's move names where it lands, and the visit or the report it comes from is "here" (docs/plans/2026-12-18-move-places-plan.md, Task 5): the move sent to `apply_mod_move` carries `place` when
// the repair kept one and no `place` key otherwise. The database and the models are fakes passed in; nothing in the repository is mocked.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runFilings } from './core.ts';
import { runReport } from './report.ts';
import type { Db } from '../_shared/rpc.ts';
import { instance as dividedWorld } from '../../../instances/divided-world/index.ts';

const MOD = 'ontopic';
const SLOT = '2026-12-18T10:00:00.000Z';
const NOW = Date.parse(SLOT);
const GAMES = '11111111-1111-4111-8111-111111111111';
const THREAD = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
const POST = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const VISIT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const REPORT = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1';
const THROUGH = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
const board = { id: GAMES, name: 'Games', premise: 'Talk about games.' };
const standing = { office: 'mod', allowance: 2, order: 'Keep Games tidy.', beat: [{ id: GAMES, name: 'Games' }] };
const rules = [{ board: GAMES, number: 2, predicate: 'noDoublePost', param: null, band: 'moderate' }, { board: null, number: 1, predicate: 'noAllCaps', param: null, band: 'minor' }];
const pronouns = { subject: 'they', object: 'them', determiner: 'their', possessive: 'theirs', reflexive: 'themself', plural: true };

/** The reads both doors make, answered the same way. */
function read(fn: string, args: Record<string, any>): unknown {
  switch (fn) {
    case 'mod_standing': return { ...standing, beat: [...standing.beat] };
    case 'mod_group_context': return { conferred: [{ key: 'trial', name: 'Trial Members', tone: 'punishment' }], characters: [] };
    case 'rules_in_force': return rules;
    case 'staff_career': return { led: [], offices: [{ office: 'mod', since: '2026-10-01T00:00:00Z', until: null, cause: 'seed' }] };
    case 'staff_memory_latest': case 'staff_day_last': case 'staff_memory_at': return null;
    case 'staff_diary': case 'staff_loose_ends': case 'staff_notes_recent': return [];
    case 'character_faces': return Object.fromEntries(((args['ids'] ?? []) as string[]).map((id) => [id, { name: 'Ann', pronouns }]));
    case 'pool_read': return { title: 'Best Mario game?', self: null, posts: [{ act: POST, seq: 1, at: '2026-12-15T09:00:00.000Z', author: 'bob', name: 'Bob', pronouns, body: 'Odyssey. Odyssey.', replyTo: null, quotes: [] }] };
    case 'record_staff_call': return { recorded: true };
    default: return undefined;
  }
}

function visitDb() {
  const moves: Record<string, any>[] = [];
  const db: Db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      switch (fn) {
        case 'instance_settings': return { economy: dividedWorld.settings.economy, systemEnabled: true, modBots: { ...dividedWorld.settings.modBots } } as T;
        case 'filings_due': return [{ visit: VISIT, post: POST, thread: THREAD, staff: MOD, ends_at: '2026-12-18T09:00:00.000Z', board, charges: [{ rule: 'Rule 2: no double posting', rule_number: 2, board: GAMES, band: 'moderate', cause: 'rule', about_act: POST }] }] as T;
        case 'refund_stale_reports': case 'refund_stale_appeals': return 0 as T;
        case 'filing_calls_today': return 0 as T;
        case 'apply_mod_move': moves.push(args); return { move: 1, queued: true, existing: false } as T;
        case 'file_visit': return { filed: true } as T;
        default: { const r = read(fn, args as Record<string, any>); if (r === undefined) throw new Error(`the fake database has no ${fn}`); return r as T; }
      }
    },
  };
  return { db, moves };
}

function reportDb() {
  const moves: Record<string, any>[] = [];
  const make = (): Db => ({
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      switch (fn) {
        case 'open_report': return { report: REPORT, post: args['post'], thread: THREAD, staff: MOD, price: 25, reason: args['reason'], board, reporter: { id: args['through'], name: 'Ann' } } as T;
        case 'instance_settings': return { economy: dividedWorld.settings.economy, systemEnabled: true } as T;
        case 'close_report': return { closed: true, verdict_act: 'ffffffff-ffff-4fff-8fff-fffffffffff1', verdict: args['verdict'], staff: args['staff'], line: args['line'] ?? 'stock' } as T;
        case 'refund_report': return { refunded: true, amount: 25 } as T;
        case 'apply_mod_move': moves.push(args); return { move: 1, queued: true, existing: false } as T;
        default: { const r = read(fn, args as Record<string, any>); if (r === undefined) throw new Error(`the fake database has no ${fn}`); return r as T; }
      }
    },
  });
  return { dbs: { player: make(), service: make() }, moves };
}

const models = (reply: unknown) => ({
  async chat() { return { value: reply, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 }; },
  async complete(): Promise<never> { throw new Error('a chat voice is asked in structure'); },
}) as any;

const setRule = (over: Record<string, unknown> = {}) => ({ kind: 'setRule', params: { board: GAMES, predicate: 'noAllCaps', param: '', band: 'minor' }, expires_in_hours: 48, why: 'Too much shouting.', ...over });
const visit = async (m: Record<string, unknown>) => { const d = visitDb(); const out = await runFilings(d.db, models({ words: 'Enough.', move: m }), dividedWorld, SLOT, () => NOW); assert.ok(out.status === 'ok'); return d.moves; };
const report = async (m: Record<string, unknown>) => { const d = reportDb(); const out = await runReport(d.dbs, async () => models({ verdict: 'dismissed', line: 'No.', move: m }), dividedWorld, { through: THROUGH, post: POST, reason: 'This one bumps.' }); assert.equal(out.status, 200, JSON.stringify(out.body)); return d.moves; };

test('a visit\'s move that says "here" lands in the visited thread: apply_mod_move carries it as place', async () => {
  const [sent, ...rest] = await visit(setRule({ place: 'here' }));
  assert.equal(rest.length, 0);
  assert.equal(sent!['move'].place, THREAD);
  assert.equal(sent!['move'].kind, 'setRule');
  assert.equal(sent!['cause_act'], VISIT);
});

test('a report\'s move that says "here" lands in the reported post\'s thread: apply_mod_move carries it as place', async () => {
  const [sent, ...rest] = await report(setRule({ place: 'here' }));
  assert.equal(rest.length, 0);
  assert.equal(sent!['move'].place, THREAD);
  assert.equal(sent!['cause_act'], REPORT);
});

for (const [door, go] of [['visit', visit], ['report', report]] as const) {
  test(`[holds] a ${door}'s move that says "staff", nothing, blank or something else carries no place key`, async () => {
    for (const place of ['staff', undefined, '', 'elsewhere']) {
      const [sent] = await go(place === undefined ? setRule() : setRule({ place }));
      assert.ok(sent, String(place));
      assert.equal('place' in sent!['move'], false, String(place));
    }
  });
}
