/**
 * End to end: a Mod's punishment beside a filing, a report and a patrol (#2912), across the runs' own cores (supabase/functions/staff/{core,report,patrol}.ts) and the tick, against the real migrations on the
 * scratch database, with the real model adapters over a fake `fetch`.
 *
 * The fake model knows nothing the prompt does not say: the character's name, the group's key and the board are each read out of the text it was sent (`shownIn`), and the test asserts that text holds no character's
 * id. What is asserted is what a player sees: the move that lands is on the character who was named, and on nobody else.
 *
 * The scene (invented words): one persona is the Mod of one board, with an allowance of 3. Ann's post is under a visit that is over, and its filing puts Ann in a group. Bo reports Cy's post, and the report puts Bo, the
 * reporter, in one. A patrol finds Dee's post, beside one by a character whose name begins with Dee's, and puts Dee in one.
 *
 * Stepped over, as 0017 and 0037 step over theirs: the Mod's order and office, the patrol's row, the visit's end time and the reporter's wallet. Run by tools/test-sql.mjs, on a clone of its own.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { firstMessageOf } from './meeting-fake.ts';
import { psqlDb, sql, scratchSeed, openSeasonAhead } from './psql-db.ts';
import { runFilings } from '../../functions/staff/core.ts';
import { runPatrols } from '../../functions/staff/patrol.ts';
import { runReport } from '../../functions/staff/report.ts';
import { instance } from '../../functions/_shared/instance.ts';
import { models } from '../../functions/_shared/models/index.ts';
import { ledgerWriter } from '../../functions/_shared/models/ledger.ts';

const tiers = { strong: 'claude-opus-5-5', steady: 'claude-sonnet-5-5', light: 'claude-haiku-5-5' };
const MOD = 'quality-control';
const BOARD = 'Punish Board';
const rows = (query: string) => JSON.parse(sql(`select coalesce(jsonb_agg(to_jsonb(x)), '[]') from (${query}) x`)) as Record<string, any>[];

/** What a prompt shows, by its pattern; one it does not show fails the test there. */
const shownIn = (text: string, pattern: RegExp): string => {
  const m = pattern.exec(text);
  assert.ok(m, `the prompt shows ${pattern}: ${text}`);
  return m[1]!;
};

test('a filing, a report and a patrol each put the character their prompt names in a punishment group, and the move lands on that character', async (t) => {
  const db = psqlDb();
  await db.rpc('seed_instance', { payload: scratchSeed(instance) });
  sql(`update settings set value = 'true' where key = 'systemEnabled'`);
  t.after(openSeasonAhead());
  sql(`update characters set debuted_at = coalesce(debuted_at, now() - interval '30 days') where staff = '${MOD}'`);
  if (sql(`select office from staff_office_now where staff = '${MOD}'`) !== 'mod') sql(`insert into staff_offices (staff, office, cause) values ('${MOD}', 'mod', 'seed')`);

  // ---- One board, on the Mod's beat, and five characters of five players. ----
  const board = sql(`insert into boards (slug, name, description) values ('punish-board', '${BOARD}', 'A board of its own.') returning id`);
  const meeting = sql(`insert into meetings (slot, started_at, finished_at, outcome) values (now() - interval '1 minute', now(), now(), 'ok') returning id`);
  sql(`insert into staff_orders (meeting, staff, boards, order_line, allowance) values (${meeting}, '${MOD}', array['${board}']::uuid[], 'Punish freely.', 3)`);
  const player = (name: string) => {
    const account = sql(`with u as (insert into auth.users (email) values ('e2e-${name.toLowerCase().replace(/\W/g, '-')}@test.invalid') returning id) insert into accounts (id) select id from u returning id`);
    const id = sql(`with c as (insert into characters (owner, name, created_at, debuted_at) values ('${account}', '${name}', now() - interval '2 days', now() - interval '2 days') returning id),
      h as (insert into class_history (character, class_key, started_at) select id, 'face', now() - interval '2 days' from c returning 1) select id from c`);
    return { id, as: psqlDb(account), account };
  };
  const [ann, bo, cy, dee, deeTwo] = ['Punish Ann', 'Punish Bo', 'Punish Cy', 'Punish Dee', 'Punish Dee The Second'].map(player) as [ReturnType<typeof player>, ReturnType<typeof player>, ReturnType<typeof player>, ReturnType<typeof player>, ReturnType<typeof player>];
  const everyone = [ann, bo, cy, dee, deeTwo];
  const says = async (who: ReturnType<typeof player>, title: string, body: string) => {
    const thread = sql(`insert into threads (board, title) values ('${board}', '${title}') returning id`);
    return (await who.as.rpc<{ id: string }>('post', { in_thread: thread, through: who.id, body })).id;
  };

  // ---- The fake model: a punishment in every answer, each value of it read out of the prompt. ----
  const punish = (system: string, asked: string, who: RegExp) => ({
    kind: 'conferGroup', params: { character: shownIn(asked, who), group: shownIn(system, /punishment group, named by its key: (\w+) \(/), board: shownIn(system, new RegExp(`board \\(one of your beat: .*?(${BOARD}) \\(`)) },
    expires_in_hours: 48, why: 'They would not stop.',
  });
  const answers: Record<string, (system: string, asked: string) => unknown> = {
    'Write the post you file.': (s, a) => ({ words: 'Filed.', move: punish(s, a, /^(Punish Ann[^\n]*?) \[post #\d+\]/m) }),
    'Give your verdict.': (s, a) => ({ verdict: 'dismissed', line: 'No.', move: punish(s, a, /The report, from (Punish Bo[^\n]*?): "/) }),
    'Give your findings.': (s, a) => ({ findings: [{ post: shownIn(a, /\[([0-9a-f-]{36})\][^\n]* by Punish Dee(?: \([^)]*\))?:$/m), charge: { rule: 'premise', band: 'minor' } }], move: punish(s, a, / by (Punish Dee(?: \([^)]*\))?):$/m) }),
  };
  const calls: string[] = [];
  const fake = (async (_url: string, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body));
    const asked = firstMessageOf(body);
    const system: string = typeof body.system === 'string' ? body.system : body.system.map((x: { text: string }) => x.text).join('\n');
    const last = asked.trim().split('\n').pop()!;
    const answer = answers[last];
    assert.ok(answer, `the fake model does not know this call: ${last}`);
    for (const { id } of everyone) assert.ok(!(system + asked).includes(id), 'the prompt shows no character\'s id');
    calls.push(last);
    return new Response(JSON.stringify({ model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(answer(system, asked)) }], usage: { input_tokens: 1500, output_tokens: 80, service_tier: 'standard' } }), { status: 200 });
  }) as unknown as typeof fetch;
  const env = (name: string) => ({ ANTHROPIC_API_KEY: 'test-key' } as Record<string, string>)[name];
  const real = models(env, ledgerWriter(db), { tiers, oldVoice: { window: 1024, count: (x: string) => x.length }, fetch: fake });
  const queued = () => rows(`select kind, params ->> 'character' as who, params ->> 'board' as board, landed_act is not null as landed from queued_moves where staff = '${MOD}' order by id`);
  const waits = (who: { id: string }) => ({ kind: 'conferGroup', who: who.id, board, landed: false });
  /** The Mod's records with a drop in them: a move lost over a name says so here. */
  const dropped = () => sql(`select coalesce(string_agg(record ->> 'dropped', '; '), '') from staff_call_records where staff = '${MOD}'`);

  // ---- The filing: Ann's visit is over, and what files it punishes Ann. ----
  const annPost = await says(ann, 'Punish thread Ann', 'I will not stop.');
  const visit = JSON.parse(sql(`select start_visit('${annPost}', '${MOD}', '{"cause": "patrol", "rule": "Premise", "band": "minor"}')`));
  sql(`update visits_open set ends_at = now() - interval '1 minute' where post = '${annPost}'`);
  const filed = await runFilings(db, real, instance, new Date().toISOString());
  assert.equal(filed.status, 'ok', JSON.stringify([filed, visit]));
  assert.deepEqual(queued(), [waits(ann)], `the filing's move is on Ann: ${JSON.stringify(filed)} ${dropped()}`);

  // ---- The report: Bo reports Cy, and the verdict punishes Bo. ----
  const cyPost = await says(cy, 'Punish thread Cy', 'A perfectly ordinary post about turtles.');
  sql(`insert into wallets (account, balance) values ('${bo.account}', 100) on conflict (account) do update set balance = 100`);
  const reported = await runReport({ player: bo.as, service: db }, async () => real, instance, { through: bo.id, post: cyPost, reason: 'Too reasonable for my taste.' });
  assert.equal(reported.status, 200, JSON.stringify(reported.body));
  assert.deepEqual(queued().slice(1), [waits(bo)], `the report's move is on Bo: ${dropped()}`);
  for (const { id } of everyone) assert.ok(!JSON.stringify(reported.body).includes(id), 'and what the reporter is told names no character');

  // ---- The patrol: Dee and Dee The Second have posted, and it punishes Dee. ----
  await says(dee, 'Punish thread Dee', 'Here is what I think of the rules.');
  await says(deeTwo, 'Punish thread Dee Two', 'I agree with the other one.');
  sql(`insert into patrols (meeting, n, staff, at) values (${meeting}, 1, '${MOD}', now() - interval '1 minute')`);
  const patrolled = await runPatrols(db, real, instance);
  assert.equal(patrolled.status, 'ok');
  assert.deepEqual(queued().slice(2), [waits(dee)], `the patrol's move is on Dee: ${JSON.stringify(patrolled)} ${dropped()}`);
  assert.deepEqual(calls, Object.keys(answers), 'one call each');

  // ---- The tick lands them, and the log a player reads names the three. ----
  sql(`select system_tick()`);
  assert.ok(queued().every((m) => m['landed']), JSON.stringify(queued()));
  assert.deepEqual(rows(`select params ->> 'character' as who from moves_log where staff = '${MOD}' and kind = 'conferGroup'`).map((r) => r['who']).sort(), [ann.id, bo.id, dee.id].sort());
});
