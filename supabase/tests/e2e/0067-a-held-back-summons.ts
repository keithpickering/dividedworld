/**
 * End to end: what a player who asks the first Boss, in a thread, for that thread to be moved reads, before and after its arc lets it move threads (issue #2929), across the summons run's core
 * (supabase/functions/summons/core.ts), the SQL that holds a kind back (`held_back_kinds`, which the run calls as the service role, in the season `standings_season` gives), the write of a turn (`write_staff_turn`) and the tick, against the real migrations on the scratch
 * database, with the real model adapters over a fake `fetch`.
 *
 * Before the beat a turn of the Boss's is offered no `moveThread`, by name or by hint. Two players ask: the Boss refuses one in its own words; it grants the other all the same, and nothing is queued or spent, though its words
 * stand as it wrote them and the request passes to its next meeting (0066 has what the player reads there). Once the beat unlocks, a third request is offered the kind, the grant is queued, and the thread moves when the move lands.
 *
 * Every value the fake answers is read out of the prompt it was sent. Stepped over: the season's Boss, its bank, a meeting held before, its pace (`atOnce`), its session, written for the whole day, and the beat's unlock (its event is written, as the
 * arc's pass writes it). Reads only the scratch database tools/test-sql.mjs made, and leaves what it sets there.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstMessageOf, systemOf } from './meeting-fake.ts';
import { atOnce, openSeasonAhead, psqlDb, scratchSeed, sql } from './psql-db.ts';
import { runSummons } from '../../functions/summons/core.ts';
import { instance } from '../../functions/_shared/instance.ts';
import { models } from '../../functions/_shared/models/index.ts';
import { ledgerWriter } from '../../functions/_shared/models/ledger.ts';

const tiers = instance.settings.modelTiers;
const BOSS = instance.system.firstBoss;
const HELD = instance.system.roster.find((p) => p.key === BOSS)!.holdsBack!;
const UNTIL = HELD.find((h) => h.kind === 'moveThread')!.until;
const rows = (query: string) => JSON.parse(sql(`select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (${query}) x`)) as Record<string, any>[];

test('a player who asks the Boss in a thread for a move it may not make yet is told no there, and once its beat unlocks the thread moves', async (t) => {
  const db = psqlDb();
  await db.rpc('seed_instance', { payload: scratchSeed(instance) });
  sql(`update settings set value = 'true' where key = 'systemEnabled'`);
  sql(`update seasons set boss = '${BOSS}' where ends_at is null`);
  t.after(openSeasonAhead());
  sql(`update characters set debuted_at = coalesce(debuted_at, now() - interval '30 days') where staff = '${BOSS}'`);
  sql(`insert into move_bank (staff, balance, as_of) values ('${BOSS}', 5, now()) on conflict (staff) do update set balance = 5, as_of = now()`);
  // A Boss's move is queued under the latest meeting held.
  sql(`insert into meetings (slot, started_at, finished_at, outcome) values (now() - interval '3 hours', now() - interval '3 hours', now() - interval '3 hours', 'ok')`);
  sql(`select write_sessions((now() at time zone 'UTC')::date, '[{"staff": "${BOSS}", "start": 0, "end": 1440}]')`);

  const tag = Date.now().toString(36);
  const board = (n: string) => sql(`insert into boards (slug, name, description) values ('asked-${n}-${tag}', 'Asked ${n} ${tag}', 'A board of its own for this file.') returning id`);
  const [from, to] = [board('from'), board('to')] as [string, string];
  /** A player asks the Boss in a thread it opened. */
  const ask = (n: string) => {
    const account = sql(`with u as (insert into auth.users (email) values ('e2e-asked-${n}-${tag}@test.invalid') returning id) insert into accounts (id) select id from u returning id`);
    const asker = sql(`with c as (insert into characters (owner, name, created_at, debuted_at) values ('${account}', 'Asked ${n} ${tag}', now() - interval '2 days', now() - interval '2 days') returning id),
      h as (insert into class_history (character, class_key, started_at) select id, 'face', now() - interval '2 days' from c returning 1) select id from c`);
    const thread = sql(`insert into threads (board, title) values ('${from}', 'Asked thread ${n} ${tag}') returning id`);
    const opening = (JSON.parse(sql(`select write_staff_act('${BOSS}', 'post', '${thread}', null, '{"body": "The Boss opens it."}')`)) as { id: string }).id;
    const request = sql(`insert into acts (character, kind, thread, target_act_id, payload, created_at) values ('${asker}', 'post', '${thread}', '${opening}', '{"body": "Please move this thread."}', clock_timestamp()) returning id`);
    return { thread, request };
  };

  /** What the fake answers a turn, from the system prompt, the thread it is shown and the request block its schema asks for. */
  let answer: (system: string, message: string, request: any) => { words: string; request: unknown };
  const asked: string[] = [];
  const fake = (async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    asked.push(String(init?.body));
    const value = answer(systemOf(body), firstMessageOf(body), body.output_config.format.schema.properties.request);
    return new Response(JSON.stringify({ model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(value) }], usage: { input_tokens: 1200, output_tokens: 60, service_tier: 'standard' } }), { status: 200 });
  }) as unknown as typeof fetch;
  const real = models((name) => ({ ANTHROPIC_API_KEY: 'test-key' } as Record<string, string>)[name], ledgerWriter(db), { tiers, oldVoice: { window: 1024, count: (x: string) => x.length }, fetch: fake });
  const shown = (text: string, pattern: RegExp): string => {
    const m = pattern.exec(text);
    assert.ok(m, `the prompt shows ${pattern}: ${text}`);
    return m[1]!;
  };
  const number = (message: string) => shown(message, /\[post #(\d+)\][^\n]*\(answering\)/);
  /** The one turn a run takes, in the thread of the only request that waits. */
  const turnOn = async (r: { thread: string; request: string }) => {
    const out = await runSummons(db, real, atOnce(instance), new Date().toISOString());
    assert.ok(out.status === 'ok', JSON.stringify(out));
    assert.deepEqual(out.turns.map((x) => [x.status, x.thread, x.rulingUnoffered]), [['taken', r.thread, undefined]], JSON.stringify(out.turns));
  };
  const replies = (r: { thread: string; request: string }) => rows(`select a.payload ->> 'body' as body from acts a join characters c on c.id = a.character where a.thread = '${r.thread}' and a.target_act_id = '${r.request}' and c.staff = '${BOSS}'`).map((x) => x['body'] as string);
  const ruled = (r: { request: string }) => sql(`select ruling from staff_requests where request_act = '${r.request}'`);
  const queued = (r: { request: string }) => rows(`select kind, params from queued_moves where cause_act = '${r.request}'`);
  const place = (r: { thread: string }) => db.rpc<string>('thread_place', { in_thread: r.thread });
  const balance = () => sql(`select balance from move_bank where staff = '${BOSS}'`);
  const NO = 'No. I read it twice, and it is still no.';
  const YES = 'Approved. Your thread is on its way.';
  const granted = (system: string, message: string) => ({
    words: YES,
    request: { reply: number(message), ruling: 'fulfill', move: { kind: 'moveThread', params: { board: shown(system, new RegExp(`asked-to-${tag} \\(([0-9a-f-]{36})\\)`)) }, expires_in_hours: 0, why: 'They asked.' } },
  });
  /** Holds the prompt and the schema of a turn before the beat to the one kind left, with nothing in either that names a held kind, its beat or the holding. */
  const onlyRename = (system: string, request: any) => {
    assert.deepEqual(request.properties.move.properties.kind.enum, ['renameBoard']);
    const sent = asked.at(-1)!;
    for (const word of [...HELD.map((h) => h.kind), 'held back', 'holds back', 'hold back']) assert.ok(!sent.includes(word), `the turn is told of ${word}: ${sent}`);
    // A beat's key may be a plain word (`split`), so it is looked for only in what is said of a ruling.
    const choices = system.split('\n').filter((l) => /^- (fulfill|reject|confer): /.test(l));
    assert.equal(choices.length, 3, system);
    for (const { until } of HELD) assert.ok(!choices.join('\n').includes(until), `the turn is told of ${until}: ${choices.join('\n')}`);
  };

  // ---- Before the beat. ----
  const refused = ask('refused');
  answer = (system, message, request) => {
    onlyRename(system, request);
    assert.ok(system.includes('A request that would need any other kind of move is refused, and not passed on: say no in your own words, and promise nothing for later.'), system);
    return { words: NO, request: { reply: number(message), ruling: 'reject' } };
  };
  await turnOn(refused);
  assert.deepEqual([replies(refused), ruled(refused), queued(refused)], [[NO], 'reject', []], 'the Boss\'s own no is the whole of it: nothing waits for a meeting');

  const slipped = ask('slipped');
  answer = (system, message, request) => { onlyRename(system, request); return granted(system, message); };
  await turnOn(slipped);
  assert.deepEqual([ruled(slipped), queued(slipped), balance()], ['confer', [], '5'], 'a yes all the same moves nothing and spends nothing: the meeting rules on it');
  assert.ok(sql(`select array_to_string(held_back_kinds('${BOSS}', (select id from seasons where ends_at is null)), ',')`).includes('moveThread'), 'a request unlocks nothing');

  // ---- The beat unlocks. ----
  sql(`insert into arc_beat_events (season, staff, beat, event) values ((select id from seasons where ends_at is null), '${BOSS}', '${UNTIL}', 'unlocked')`);
  const moved = ask('moved');
  answer = (system, message, request) => {
    assert.deepEqual([...request.properties.move.properties.kind.enum].sort(), ['moveThread', 'renameBoard'], 'the beat unlocked thread moves alone');
    return granted(system, message);
  };
  await turnOn(moved);
  assert.deepEqual([replies(moved), ruled(moved)], [[YES], 'fulfill']);
  assert.deepEqual(queued(moved), [{ kind: 'moveThread', params: { thread: moved.thread, board: to } }]);
  assert.equal(await place(moved), from, 'the thread moves when the move lands, not before');
  sql(`select system_tick()`);
  assert.equal(await place(moved), to);
  assert.deepEqual([await place(refused), await place(slipped)], [from, from]);
});
