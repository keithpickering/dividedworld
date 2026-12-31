/**
 * End to end: what a player who asks for their thread to be moved reads, before and after the first Boss's arc lets it move threads (issue #2919), across the meeting's core (supabase/functions/meet/core.ts), the SQL that
 * holds a kind back (`held_back_kinds`, `boss_move_queue`) and the tick, against the real migrations on the scratch database, with the real model adapters over a fake `fetch`.
 *
 * Before the beat the meeting is offered no `moveThread`. Two requests wait: the Boss refuses one, and its own words are the reply; it grants the other all the same, and the reply is its stock refusal, never its yes. Nothing
 * is queued and nothing is spent. Once the beat unlocks, a third request is offered the kind, its grant is queued, its own words are the reply, and the thread moves when the move lands. A request unlocks nothing.
 *
 * Every value the fake answers is read out of the prompt it was sent. Stepped over: the season's Boss, its bank, the turn that passed each request on (`rule_request` is called as the turn calls it) and the beat's unlock (its
 * event is written, as the arc's pass writes it). Reads only the scratch database tools/test-sql.mjs made, and leaves what it sets there.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstMessageOf, isRecap, partAnswer, partOf } from './meeting-fake.ts';
import { openSeasonAhead, psqlDb, scratchSeed, sql } from './psql-db.ts';
import { runMeeting } from '../../functions/meet/core.ts';
import { instance } from '../../functions/_shared/instance.ts';
import { models } from '../../functions/_shared/models/index.ts';
import { ledgerWriter } from '../../functions/_shared/models/ledger.ts';
import { stockLinesOf } from '../../../engine/system/stock.ts';
import type { Instance } from '../../../engine/rules/types.ts';

const tiers = instance.settings.modelTiers;
const BOSS = instance.system.firstBoss;
const persona = instance.system.roster.find((p) => p.key === BOSS)!;
const MOD = 'quality-control';
const UNTIL = persona.holdsBack!.find((h) => h.kind === 'moveThread')!.until;
const quiet: Instance = { ...instance, system: { ...instance.system, feeds: [] } };
const rows = (query: string) => JSON.parse(sql(`select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (${query}) x`)) as Record<string, any>[];

test('a request to move a thread is never told yes and then refused: the Boss is not offered the kind until its beat, and then the thread moves', async (t) => {
  const db = psqlDb();
  await db.rpc('seed_instance', { payload: scratchSeed(instance) });
  sql(`update settings set value = 'true' where key = 'systemEnabled'`);
  sql(`update seasons set boss = '${BOSS}' where ends_at is null`);
  t.after(openSeasonAhead());
  sql(`update characters set debuted_at = coalesce(debuted_at, now() - interval '30 days') where staff in ('${BOSS}', '${MOD}')`);
  if (sql(`select office from staff_office_now where staff = '${MOD}'`) !== 'mod') sql(`insert into staff_offices (staff, office, cause) values ('${MOD}', 'mod', 'seed')`);
  sql(`insert into move_bank (staff, balance, as_of) values ('${BOSS}', 5, now()) on conflict (staff) do update set balance = 5, as_of = now()`);

  const tag = Date.now().toString(36);
  const board = (n: string) => sql(`insert into boards (slug, name, description) values ('held-${n}-${tag}', 'Held ${n} ${tag}', 'A board of its own for this file.') returning id`);
  const [from, to] = [board('from'), board('to')] as [string, string];
  /** A player asks in a thread of their own, and the Mod's turn passes it to the meeting. */
  const ask = (n: string) => {
    const account = sql(`with u as (insert into auth.users (email) values ('e2e-held-${n}-${tag}@test.invalid') returning id) insert into accounts (id) select id from u returning id`);
    const asker = sql(`with c as (insert into characters (owner, name, created_at, debuted_at) values ('${account}', 'Held ${n} ${tag}', now() - interval '2 days', now() - interval '2 days') returning id),
      h as (insert into class_history (character, class_key, started_at) select id, 'face', now() - interval '2 days' from c returning 1) select id from c`);
    const thread = sql(`insert into threads (board, title) values ('${from}', 'Held thread ${n} ${tag}') returning id`);
    const says = (body: string, target: string | null) => (JSON.parse(sql(`select write_staff_act('${MOD}', 'post', '${thread}', ${target ? `'${target}'` : 'null'}, '${JSON.stringify({ body })}')`)) as { id: string }).id;
    const opening = says('The Mod opens it.', null);
    const request = sql(`insert into acts (character, kind, thread, target_act_id, payload) values ('${asker}', 'post', '${thread}', '${opening}', '{"body": "Please move this thread."}') returning id`);
    const passed = JSON.parse(sql(`select rule_request('${MOD}', '${request}', '${says('I will pass that on.', request)}', 'confer', null)`)) as { request: number; ruling: string };
    assert.equal(passed.ruling, 'confer');
    return { n, thread, request, id: passed.request };
  };

  let rulings: (message: string, move: any) => unknown[] = () => [];
  let wrong: unknown;
  const fake = (async (url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    const said = (value: unknown) => new Response(JSON.stringify({ model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(value) }], usage: { input_tokens: 3000, output_tokens: 100, service_tier: 'standard' } }), { status: 200 });
    if (!String(url).includes('anthropic')) return new Response(JSON.stringify({ choices: [{ text: ' ok.' }], usage: { prompt_tokens: 100, completion_tokens: 4 } }), { status: 200 });
    const part = isRecap(body) ? null : partOf(body);
    if (!part) return said({});
    let requests: unknown[] = [];
    // A meeting goes on past a part that fails, so what the prompt does not show is kept and thrown after it.
    if (part === 'staff') try { requests = rulings(firstMessageOf(body), body.output_config.format.schema.properties.requests.items.properties.move.properties); } catch (e) { wrong = e; }
    return said(partAnswer({ moves: [], requests }, part));
  }) as unknown as typeof fetch;
  const real = models((name) => ({ ANTHROPIC_API_KEY: 'test-key', SYSTEM_COMPLETIONS_URL: 'https://completions.test' } as Record<string, string>)[name], ledgerWriter(db), { tiers, oldVoice: { window: 1024, count: (x: string) => x.length }, fetch: fake });
  const shown = (message: string, pattern: RegExp): string => {
    const m = pattern.exec(message);
    assert.ok(m, `the prompt shows ${pattern}: ${message}`);
    return m[1]!;
  };
  const YES = 'Approved. Your thread is on its way.';
  const NO = 'No. I read it twice, and it is still no.';
  const granted = (message: string, move: any, n: string) => ({
    id: Number(shown(message, new RegExp(`^Request (\\d+) in "Held thread ${n} ${tag}"`, 'm'))), ruling: 'fulfill', line: YES,
    move: { kind: 'moveThread', params: { ...Object.fromEntries(Object.keys(move.params.properties).map((k) => [k, ''])), board: shown(message, new RegExp(`^- Held to ${tag}: ([0-9a-f-]{36})$`, 'm')) }, expires_in_hours: 0, why: 'They asked.' },
  });
  /** Holds a meeting `minutes` from now, so that each has a slot of its own. */
  const meet = async (minutes: number) => {
    const met = await runMeeting(db, real, quiet, sql(`select to_char(date_trunc('minute', now() at time zone 'UTC') + interval '${minutes} minutes', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')`), Date.now, fake);
    if (wrong !== undefined) throw wrong;
    assert.equal(met.status, 'ok', JSON.stringify(met));
  };
  const replies = (r: { thread: string; request: string }) => rows(`select a.payload ->> 'body' as body from acts a join characters c on c.id = a.character where a.thread = '${r.thread}' and a.target_act_id = '${r.request}' and c.staff = '${BOSS}'`).map((x) => x['body'] as string);
  const queued = (r: { request: string }) => rows(`select kind, params from queued_moves where cause_act = '${r.request}'`);
  const place = (r: { thread: string }) => db.rpc<string>('thread_place', { in_thread: r.thread });

  // ---- Before the beat. ----
  const [refused, slipped] = [ask('refused'), ask('slipped')];
  rulings = (message, move) => {
    assert.deepEqual(move.kind.enum, ['renameBoard'], 'the one kind it may grant now');
    return [{ id: Number(shown(message, new RegExp(`^Request (\\d+) in "Held thread refused ${tag}"`, 'm'))), ruling: 'reject', line: NO }, granted(message, move, 'slipped')];
  };
  await meet(1);
  assert.deepEqual(replies(refused), [NO], 'the Boss\'s own no is what the player reads');
  const stock = stockLinesOf(instance.system, BOSS, 'requestRefused').map((l) => l.replaceAll('{asker}', `Held slipped ${tag}`).replaceAll('{boss}', persona.name));
  assert.ok(replies(slipped).length === 1 && stock.includes(replies(slipped)[0]!), `one stock refusal, and no yes: ${JSON.stringify(replies(slipped))}`);
  assert.deepEqual([queued(refused), queued(slipped)], [[], []]);
  assert.deepEqual(rows(`select ruling, reason from staff_request_rulings where request in (${refused.id}, ${slipped.id})`), [{ ruling: 'reject', reason: null }, { ruling: 'reject', reason: null }], 'the meeting refused each itself, and the database was asked for no move it would turn down');
  assert.ok(sql(`select array_to_string(held_back_kinds('${BOSS}', (select id from seasons where ends_at is null)), ',')`).includes('moveThread'), 'a request unlocks nothing');

  // ---- The beat unlocks. ----
  sql(`insert into arc_beat_events (season, staff, beat, event) values ((select id from seasons where ends_at is null), '${BOSS}', '${UNTIL}', 'unlocked')`);
  const moved = ask('moved');
  rulings = (message, move) => {
    assert.deepEqual([...(move.kind.enum ?? [])].sort(), ['moveThread', 'renameBoard'], 'the beat unlocked thread moves alone');
    return [granted(message, move, 'moved')];
  };
  await meet(2);
  assert.deepEqual(replies(moved), [YES]);
  assert.deepEqual(queued(moved), [{ kind: 'moveThread', params: { thread: moved.thread, board: to } }]);
  assert.equal(await place(moved), from, 'the thread moves when the move lands, not before');
  sql(`select system_tick()`);
  assert.equal(await place(moved), to);
  assert.deepEqual([await place(refused), await place(slipped)], [from, from]);
});
