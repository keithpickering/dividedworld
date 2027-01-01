// Acceptance for Task 5 of docs/plans/2027-01-01-picture-descriptions-plan.md: one call to picture_words for a read's bodies.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Db } from '../rpc.ts';
import { picturesOf } from './words.ts';

const a = 'https://x.example/a.png';
const b = 'https://x.example/b.png';
const known = (address: string) => ({ address, description: `About ${address}`, motion: 'It moves.', words: 'HI' });
const pick = (w: { description: string; motion: string; words: string } | null) => (w === null ? null : { description: w.description, motion: w.motion, words: w.words });

function fakeDb(described: readonly string[]) {
  const calls: { fn: string; addresses: string[] }[] = [];
  const db: Db = {
    rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      const addresses = args.addresses as string[];
      calls.push({ fn, addresses });
      return Promise.resolve(addresses.filter((x) => described.includes(x)).map(known) as T);
    },
  };
  return { db, calls };
}

test('5 one call asks for each https address once, and answers what is known of each', async () => {
  const { db, calls } = fakeDb([a]);
  const wordsFor = await picturesOf(db, [`[img]${a}[/img] [img]http://x.example/plain.png[/img]`, `[quote=Ann][img]${a}[/img][/quote] [img=mine]${b}[/img] https://x.example/link.png`]);
  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.fn, 'picture_words');
  assert.deepEqual([...(calls[0]?.addresses ?? [])].sort(), [a, b]);
  assert.deepEqual(pick(wordsFor(a)), { description: `About ${a}`, motion: 'It moves.', words: 'HI' });
  assert.equal(wordsFor(b), null);
});

test('5 more than 200 addresses are asked for in calls of 200, and none means no call', async () => {
  const all = Array.from({ length: 450 }, (_, i) => `https://x.example/${i}.png`);
  const { db, calls } = fakeDb(all);
  const none = await picturesOf(db, ['no pictures', '[img]http://x.example/plain.png[/img]']);
  assert.equal(calls.length, 0);
  assert.equal(none(a), null);
  const wordsFor = await picturesOf(db, all.map((x) => `[img]${x}[/img]`));
  assert.equal(calls.length, 3);
  assert.ok(calls.every((c) => c.addresses.length <= 200));
  assert.deepEqual(calls.flatMap((c) => c.addresses).sort(), [...all].sort());
  for (const x of [all[0]!, all[250]!, all[449]!]) assert.equal(wordsFor(x)?.description, `About ${x}`);
});

test('5 a database that refuses gives nothing for any address, and the read goes on', async (t) => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'warn', () => {});
  t.mock.method(console, 'error', () => {});
  let calls = 0;
  const db: Db = { rpc: () => { calls += 1; return Promise.reject(new Error('refused')); } };
  const wordsFor = await picturesOf(db, [`[img]${a}[/img] [img]${b}[/img]`]);
  assert.equal(calls, 1);
  assert.equal(wordsFor(a), null);
  assert.equal(wordsFor(b), null);
});
