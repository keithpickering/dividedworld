// `landReactions`: the minute's run lands the staff reactions that are due. A fake database, a fake clock and wait, and a list of what was published.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { landReactions } from './reactions.ts';
import { DatabaseError } from '../_shared/rpc.ts';
import { instance } from '../../../instances/divided-world/index.ts';

const SLOT = '2026-11-04T17:37:00.000Z';
const START = Date.parse(SLOT);
const iso = (secondsAfter: number) => new Date(START + secondsAfter * 1000).toISOString();
type Landed = { act: string; thread: string | null; tally: Record<string, number> | null } | null | Error;

function world(due: { id: number; at: string }[], answers: Record<number, Landed>) {
  let now = START;
  const log: { what: string; args?: any; at: number }[] = [];
  const note = (what: string, args?: unknown) => { log.push({ what, args, at: now }); };
  const db: Parameters<typeof landReactions>[0] = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      note(fn, args);
      switch (fn) {
        case 'staff_reactions_soon': return due as T;
        case 'land_staff_reaction': {
          const out = answers[Number(args.due)];
          if (out instanceof Error) throw out;
          return (out ?? null) as T;
        }
        case 'act_window_counts': return { counts: { excitedPositive: 1, excitedNegative: 0, calmPositive: 0, boredNegative: 0 }, cardOn: null } as T;
        case 'fire_hint': return false as T;
        default: throw new Error(`the fake database has no ${fn} (it knows staff_reactions_soon, land_staff_reaction, act_window_counts, fire_hint)`);
      }
    },
  };
  const published: { topic: string; event: string; payload: unknown }[] = [];
  const options: Parameters<typeof landReactions>[3] = {
    clock: () => now,
    wait: async (ms: number) => { note('wait', ms); now += ms; },
    publish: (messages) => { for (const m of messages) { published.push(m); note('publish', m); } },
  };
  return {
    run: () => landReactions(db, instance, SLOT, options),
    log, published,
    of: (what: string) => log.filter((l) => l.what === what),
  };
}
const answer = (n: number): Landed => ({ act: `act-${n}`, thread: `thread-${n}`, tally: { fire: n } });
const tallyOf = (n: number) => ({ topic: `thread:thread-${n}`, event: 'tally', payload: { act: `act-${n}`, tally: { fire: n } } });

test('it asks once for what is due within 60 seconds of the slot, and with nothing due calls nothing else', async () => {
  const w = world([], {});
  assert.deepEqual(await w.run(), { landed: 0, dropped: 0 });
  assert.deepEqual(w.log.map((l) => l.what), ['staff_reactions_soon']);
  assert.equal(Date.parse(w.log[0]!.args.until), START + 60_000);
  assert.deepEqual(w.published, []);
});

test('each is landed no sooner than its time, one already due with no wait', async () => {
  const w = world([{ id: 1, at: iso(-30) }, { id: 2, at: iso(20) }, { id: 3, at: iso(45) }], { 1: answer(1), 2: answer(2), 3: answer(3) });
  assert.deepEqual(await w.run(), { landed: 3, dropped: 0 });
  assert.equal(w.of('staff_reactions_soon').length, 1);
  const lands = w.of('land_staff_reaction');
  assert.deepEqual(lands.map((l) => l.args), [{ due: 1 }, { due: 2 }, { due: 3 }]);
  assert.equal(lands[0]!.at, START);
  assert.ok(w.log.findIndex((l) => l.what === 'wait' && l.args > 0) === -1 || w.log.findIndex((l) => l.what === 'wait' && l.args > 0) > w.log.findIndex((l) => l.what === 'land_staff_reaction'), 'no wait before the one already due');
  assert.ok(lands[1]!.at >= START + 20_000);
  assert.ok(lands[2]!.at >= START + 45_000);
});

test('a landed one publishes its tally on its thread, and then reads that Act\'s window counts', async () => {
  const w = world([{ id: 1, at: iso(-5) }], { 1: answer(1) });
  await w.run();
  assert.deepEqual(w.published.filter((m) => m.event === 'tally'), [tallyOf(1)]);
  const counts = w.of('act_window_counts');
  assert.equal(counts.length, 1);
  assert.equal(counts[0]!.args.about, 'act-1');
  assert.ok(w.log.findIndex((l) => l.what === 'publish') < w.log.findIndex((l) => l.what === 'act_window_counts'));
});

test('one answered null is dropped: nothing is published and no counts are read', async () => {
  const w = world([{ id: 1, at: iso(-5) }], { 1: null });
  assert.deepEqual(await w.run(), { landed: 0, dropped: 1 });
  assert.deepEqual(w.published, []);
  assert.equal(w.of('act_window_counts').length, 0);
});

test('one with no tally or no thread publishes nothing and counts as landed', async () => {
  const w = world([{ id: 1, at: iso(-5) }, { id: 2, at: iso(-4) }], { 1: { act: 'act-1', thread: 'thread-1', tally: null }, 2: { act: 'act-2', thread: null, tally: { fire: 1 } } });
  assert.deepEqual(await w.run(), { landed: 2, dropped: 0 });
  assert.deepEqual(w.published, []);
});

test('one that throws does not stop the ones after it', async () => {
  const w = world([{ id: 1, at: iso(-5) }, { id: 2, at: iso(-4) }], { 1: new DatabaseError('land_staff_reaction: no', '22023', 400), 2: answer(2) });
  const out = await w.run();
  assert.deepEqual(out, { landed: 1, dropped: 0 });
  assert.deepEqual(w.of('land_staff_reaction').map((l) => l.args.due), [1, 2]);
  assert.deepEqual(w.published.filter((m) => m.event === 'tally'), [tallyOf(2)]);
});
