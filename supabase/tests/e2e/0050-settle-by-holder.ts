/**
 * End to end: a mask that went to the Pound and was adopted, settled and estimated by the jobs' own cores (supabase/functions/settle/core.ts, supabase/functions/estimate/core.ts) with Divided World's classes against the real
 * migrations (docs/plans/2026-12-21-the-pound-plan.md, Task 6). What only this proves: that the engine takes what settlement_input and estimate_input send for such a mask, that each player is paid for their own time and no one
 * for the time between, and that apply_settlement takes what the engine makes of it. Each function's own answers are 0524-settle-by-holder.sql's.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openSeasonAhead, psqlDb, sql, scratchSeed, atOne } from './psql-db.ts';
import { runSettlement } from '../../functions/settle/core.ts';
import { runEstimate } from '../../functions/estimate/core.ts';
import { instance } from '../../functions/_shared/instance.ts';
import { settle } from '../../../engine/rules/settle.ts';
import type { SettlementInput } from '../../../engine/rules/types.ts';

test('an adopted mask pays its next player from the adoption on, its first player nothing after, and no one for its time in the Pound', async () => {
  const db = psqlDb();
  await db.rpc('seed_instance', { payload: scratchSeed(atOne(instance)) });
  const putBack = openSeasonAhead();
  try {
    const start = sql(`select to_jsonb(coalesce(max(ends_at), (select min(starts_at) from seasons)))#>>'{}' from settlements`);
    const at = (hours: number) => new Date(Date.parse(start) + hours * 3_600_000).toISOString();
    const who = JSON.parse(sql(`
      with u as (insert into auth.users (email) select 'sbh-' || x || '@test.invalid' from unnest(array['first', 'next', 'early', 'away', 'late', 'later']) x returning id, email),
      a as (insert into accounts (id) select id from u returning id)
      select json_object_agg(substr(split_part(email, '@', 1), 5), id) from u`)) as Record<string, string>;
    const mask = JSON.parse(sql(`
      with c as (insert into characters (owner, name, created_at, debuted_at) values
        ('${who.first}', 'Sbh Heel', '${at(-48)}', '${at(-48)}'), ('${who.first}', 'Sbh Own', '${at(-48)}', '${at(-48)}'), ('${who.next}', 'Sbh Next', '${at(-48)}', '${at(-48)}'),
        ('${who.early}', 'Sbh Early', '${at(-48)}', '${at(-48)}'), ('${who.away}', 'Sbh Away', '${at(-48)}', '${at(-48)}'), ('${who.late}', 'Sbh Late', '${at(-48)}', '${at(-48)}'), ('${who.later}', 'Sbh Later', '${at(-48)}', '${at(-48)}')
        returning id, name),
      h as (insert into class_history (character, class_key, started_at) select id, case name when 'Sbh Heel' then 'heel' else 'face' end, '${at(-48)}' from c returning 1)
      select json_object_agg(substr(name, 5), id) from c`)) as Record<string, string>;
    const post = sql(`with t as (insert into threads (board, title) select id, 'Sbh' from boards where slug = 'general' returning id)
      insert into acts (character, kind, thread, payload, created_at) select '${mask.Heel}', 'post', t.id, '{"body": "Pineapple belongs on pizza."}', '${at(1)}' from t returning id`);
    const react = (name: string, hours: number, act = post, slot = 1) => sql(`insert into reactions (act, reactor_character, reactor_account, kind, slot, created_at)
      values ('${act}', '${mask[name]}', '${who[name === 'Own' ? 'first' : name.toLowerCase()]}', 'tomato', ${slot}, '${at(hours)}')`);
    const balance = (name: string) => Number(sql(`select coalesce((select balance from wallets where account = '${who[name]}'), 0)`));
    const lines = () => JSON.parse(sql(`select coalesce(json_agg(json_build_object('account', account, 'reason', reason, 'amount', amount) order by settlement, reason), '[]') from ledger where character = '${mask.Heel}'`)) as { account: string; reason: string; amount: number }[];

    // The first day: the first player's mask, and one player's heat.
    react('Early', 2);
    assert.equal((await runSettlement(db, instance, at(24))).status, 'applied');
    assert.deepEqual(lines(), [{ account: who.first, reason: 'heel.drewHeat', amount: 20 }], 'one vote of heat, to who held the mask');

    // The second: it waits from hour 26 to hour 30, when it is adopted. A reaction while it waits, and one after.
    const cause = sql(`insert into acts (character, kind, thread, payload, created_at) select '${mask.Late}', 'post', thread, '{"body": "Cause"}', '${at(0.5)}' from acts where id = '${post}' returning id`);
    sql(`insert into pound_stays (character, owner, class_key, act, at) values ('${mask.Heel}', '${who.first}', 'heel', '${cause}', '${at(26)}')`);
    react('Away', 28);
    sql(`insert into pound_leaves (stay, how, act, at) select id, 'adoption', '${cause}', '${at(30)}' from pound_stays where character = '${mask.Heel}'`);
    sql(`select move_mask('${mask.Heel}', '${who.next}', '${cause}', '${at(30)}')`);
    react('Late', 32);
    // The first player reacts to what the next one writes with it.
    const newer = sql(`insert into acts (character, kind, thread, payload, created_at) select '${mask.Heel}', 'post', thread, '{"body": "So do olives."}', '${at(33)}' from acts where id = '${post}' returning id`);
    react('Own', 34, newer);

    const input = await db.rpc<SettlementInput>('settlement_input', { window_start: at(24), window_end: at(48) });
    const heel = input.characters.find((c) => c.id === mask.Heel)!;
    assert.deepEqual([heel.player, heel.before, heel.away], [who.next, [{ player: who.first, until: Date.parse(at(30)) }], [{ from: Date.parse(at(26)), to: Date.parse(at(30)) }]]);
    const without = settle({ ...input, reactions: input.reactions.filter((r) => r.player !== who.away) }, instance);
    const paid = (entries: ReturnType<typeof settle>['entries']) => entries.filter((e) => e.character === mask.Heel);
    assert.deepEqual(paid(settle(input, instance).entries), paid(without.entries), 'the reaction while it waited changes nothing it is paid');
    assert.ok(paid(without.entries).length > 0);

    // What each player is told before the day is settled: the next, of the mask; the first, nothing of it. Each is an answer, not a failure.
    const told = async (name: string) => {
      const answer = await runEstimate({ player: psqlDb(who[name]), service: await atTime(at(47)) }, instance);
      assert.equal(answer.status, 200, JSON.stringify(answer));
      return answer.body as { entries: { character: string; amount: number }[] };
    };
    const nextTold = await told('next');
    const firstTold = await told('first');
    assert.equal(nextTold.entries.filter((e) => e.character === mask.Heel).reduce((n, e) => n + e.amount, 0), 40, JSON.stringify(nextTold));
    assert.deepEqual(firstTold.entries.filter((e) => e.character === mask.Heel), [], JSON.stringify(firstTold));

    const before = { first: balance('first'), next: balance('next') };
    const second = await runSettlement(db, instance, at(48));
    assert.equal(second.status, 'applied', JSON.stringify(second));
    assert.deepEqual(lines().slice(1), [{ account: who.next, reason: 'heel.drewHeat', amount: 40 }], 'the heat after the adoption on the old post, and on the new one, to the next player');
    assert.equal(balance('next') - before.next, 40);
    assert.equal(balance('first') - before.first, 4, 'the first player has crowd pay for the one reaction to another player\'s post, and nothing of the mask');

    // The third day is settled as any other: the mask that moved stops nothing.
    react('Later', 50);
    assert.equal((await runSettlement(db, instance, at(72))).status, 'applied');
    assert.deepEqual(lines().slice(2), [{ account: who.next, reason: 'heel.drewHeat', amount: 20 }]);
  } finally {
    putBack();
  }

  /** The service's connection, with estimate_input asked at a time of this test's own: the days here are not today. */
  async function atTime(until: string) {
    return { rpc: <T>(fn: string, args: Record<string, unknown>) => db.rpc<T>(fn, fn === 'estimate_input' ? { ...args, until } : args) };
  }
});
