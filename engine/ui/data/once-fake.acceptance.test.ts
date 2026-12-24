/**
 * Acceptance (docs/plans/2026-12-24-one-press-plan.md, Task 3): the fake loses the answer of any press of the once set, hands back the id
 * that asks after it, and settles it. It runs under node, on the engine's test instance with a card and a slot to buy it from.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { createFake, type Fake } from './fake.ts';
import type { Answer, Refusal, Unanswered } from './api.ts';
import { testInstance } from '../../rules/test-instance.ts';

function world() {
  const card = { ...testInstance.cards[0]!, key: 'a', name: 'A' };
  const instance = { ...testInstance, cards: [card, ...testInstance.cards.slice(1)], machine: [{ item: { card: 'a' }, availability: 'onSale' as const, price: 100 }] };
  const fake = createFake({ instance });
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const mine = fake.seed.character(me, 'Pipewrench', 'a');
  const theirs = fake.seed.character(other, 'Gloomba', 'a');
  const { thread, act: first } = fake.seed.thread('general', theirs, 'a thread', 'the first post');
  fake.seed.cards(me, { a: 2 });
  fake.seed.wallet(me, 500);
  fake.signInAs(me);
  return { fake, me, mine, thread, first };
}
type World = ReturnType<typeof world>;

const lost = (a: Answer<unknown>): Refusal & { readonly unanswered: Unanswered } => {
  assert.equal(a.ok, false, 'the answer is lost');
  const r = a as Refusal;
  assert.equal(r.uncertain, true);
  assert.ok(r.unanswered, 'the refusal carries the press to ask after');
  assert.equal(typeof r.unanswered.request, 'string');
  assert.notEqual(r.unanswered.request, '');
  assert.equal(typeof r.unanswered.at, 'number');
  return r as Refusal & { readonly unanswered: Unanswered };
};
const general = async (fake: Fake) => (await fake.boards()).find((b) => b.slug === 'general')!.id;
const threadCount = async (fake: Fake) => (await fake.threads(await general(fake), { offset: 0, limit: 50 })).total;
const posts = async (w: World) => (await w.fake.thread(w.thread))!.lastSeq;

interface Kind {
  readonly action: string;
  readonly press: (w: World) => Promise<Answer<unknown>>;
  /** How much of the press is on the board: it goes up by one when the press lands. */
  readonly count: (w: World) => Promise<number>;
  readonly value: (w: World, value: unknown) => Promise<void>;
}

const kinds: readonly Kind[] = [
  {
    action: 'post', press: (w) => w.fake.post(w.thread, w.mine, 'a reply', null), count: posts,
    value: async (w, value) => {
      const act = value as { id: string; payload: { body: string } };
      assert.equal(act.payload.body, 'a reply');
      assert.deepEqual(await w.fake.act(act.id), value);
    },
  },
  {
    action: 'playCard', press: (w) => w.fake.playCard('a', w.mine, w.first, {}, ''), count: async (w) => (await w.fake.postPlays([w.first])).plays.length,
    value: async (w, value) => assert.equal((value as { id: string }).id, (await w.fake.postPlays([w.first])).plays[0]!.id),
  },
  {
    action: 'buyCard', press: async (w) => w.fake.buyCard((await w.fake.machine())[0]!), count: async (w) => (await w.fake.myCards()).find((c) => c.card === 'a')!.held,
    value: async (_w, value) => {
      const bought = value as { card: string; balance: number; held: number };
      assert.deepEqual([bought.card, bought.balance, bought.held], ['a', 400, 3]);
    },
  },
  {
    action: 'startThread', press: (w) => w.fake.startThread('general', w.mine, 'another thread', 'its first post'), count: (w) => threadCount(w.fake),
    value: async (w, value) => {
      const made = value as { thread: { id: string; title: string }; act: { id: string } };
      assert.equal(made.thread.title, 'another thread');
      assert.ok(await w.fake.thread(made.thread.id));
    },
  },
];

describe('a lost answer, for any action of the once set', () => {
  for (const kind of kinds) {
    test(`${kind.action} that landed: the refusal carries the press, and settle says landed with its value`, async () => {
      const w = world();
      const before = await kind.count(w);
      w.fake.seed.loseNextAnswer(true);
      const press = lost(await kind.press(w)).unanswered;
      assert.equal(press.action, kind.action);
      const answer = await w.fake.settle(press);
      assert.ok(answer.ok, 'the press is settled');
      assert.equal(answer.value.did, 'landed');
      await kind.value(w, (answer.value as { value: unknown }).value);
      assert.equal(await kind.count(w), before + 1, 'settling writes nothing');
    });

    test(`${kind.action} that did not land: settle says nothing, and nothing is written`, async () => {
      const w = world();
      const before = await kind.count(w);
      w.fake.seed.loseNextAnswer(false);
      const press = lost(await kind.press(w)).unanswered;
      assert.deepEqual(await w.fake.settle(press), { ok: true, value: { did: 'nothing' } });
      assert.equal(await kind.count(w), before);
    });
  }

  test('a reaction loses its answer and settles too', async () => {
    const w = world();
    w.fake.seed.loseNextAnswer(true);
    const press = lost(await w.fake.react(w.first, w.mine, 'fire')).unanswered;
    assert.equal(press.action, 'react');
    const answer = await w.fake.settle(press);
    assert.ok(answer.ok);
    assert.equal(answer.value.did, 'landed');
  });

  test('the at of the press is Date.now() when it was made', async () => {
    const w = world();
    const real = Date.now;
    Date.now = () => 1_800_000_000_000;
    try {
      w.fake.seed.loseNextAnswer(false);
      assert.equal(lost(await w.fake.post(w.thread, w.mine, 'a reply', null)).unanswered.at, 1_800_000_000_000);
    } finally {
      Date.now = real;
    }
  });

  test('only the next press is lost, and two presses have ids of their own', async () => {
    const w = world();
    w.fake.seed.loseNextAnswer(false);
    const one = lost(await w.fake.post(w.thread, w.mine, 'one', null)).unanswered;
    assert.equal((await w.fake.post(w.thread, w.mine, 'two', null)).ok, true);
    w.fake.seed.loseNextAnswer(false);
    const three = lost(await w.fake.post(w.thread, w.mine, 'three', null)).unanswered;
    assert.notEqual(one.request, three.request);
  });

  test('a settle while offline is refused as not sent, and settles once back online', async () => {
    const w = world();
    w.fake.seed.loseNextAnswer(true);
    const press = lost(await w.fake.post(w.thread, w.mine, 'a reply', null)).unanswered;
    w.fake.seed.offline(true);
    const away = await w.fake.settle(press);
    assert.equal(away.ok, false);
    assert.equal((away as Refusal).notSent, true);
    w.fake.seed.offline(false);
    const answer = await w.fake.settle(press);
    assert.ok(answer.ok);
    assert.equal(answer.value.did, 'landed');
  });
});
