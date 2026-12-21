/**
 * Acceptance, Task 6: the snapshot, the deployed board as a reader sees it (docs/plans/2026-12-21-effects-deck-plan.md).
 * Reads a fake that has a thread of two pages and three authors, as a reader who holds no character.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createFake, type Fake } from '../../engine/ui/data/fake.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { snapshot } from './snapshot.ts';

const HOUR = 3_600_000;
const PER_PAGE = instance.settings.postsPerPage;
const CARDS = ['whoops', 'autocorrect'];

/** A thread of PER_PAGE + 5 posts by three characters of two players, and a reader with no character. */
function world() {
  const fake: Fake = createFake({ instance });
  const now = fake.clock.now();
  const a = fake.seed.account('author-a', { seasoned: true });
  const b = fake.seed.account('author-b', { seasoned: true });
  const reader = fake.seed.account('reader', { seasoned: true });
  const klass = instance.classes[0]!.key;
  const one = fake.seed.character(a, 'Alpha One', klass, { at: now - 50 * HOUR });
  const two = fake.seed.character(a, 'Alpha Two', klass, { at: now - 49 * HOUR });
  const three = fake.seed.character(b, 'Beta Three', klass, { at: now - 48 * HOUR });
  const authors = [one, two, three];
  const t0 = now - 20 * HOUR;
  const { thread } = fake.seed.thread('general', one, 'a thread of two pages', 'The first post.', { at: t0 });
  for (let i = 1; i < PER_PAGE + 5; i++) fake.seed.post(thread, authors[i % 3]!, `Post number ${i + 1}.`, { at: t0 + i * 600_000 });
  return { fake, thread, reader, authors, holder: a };
}

test('it first calls myCharacters; one that holds a character is refused in the words given, and no other read is made', async () => {
  const { fake, thread, holder } = world();
  fake.signInAs(holder);
  const calls: string[] = [];
  const spy = new Proxy(fake, {
    get(target, prop, receiver) {
      const v = Reflect.get(target, prop, receiver);
      if (typeof v !== 'function' || typeof prop !== 'string') return v;
      return (...args: unknown[]) => { calls.push(prop); return v.apply(target, args); };
    },
  });
  await assert.rejects(
    snapshot(spy, { threads: [thread], effectCards: CARDS }),
    (e: unknown) => e instanceof Error && e.message === 'this account holds a character; sign in as a reader who holds none',
  );
  assert.deepEqual(calls, ['myCharacters']);
});

test('a thread id for which api.thread answers null rejects with an Error naming that id', async () => {
  const { fake, reader } = world();
  fake.signInAs(reader);
  await assert.rejects(
    snapshot(fake, { threads: ['no-such-thread-id'], effectCards: CARDS }),
    (e: unknown) => e instanceof Error && e.message.includes('no-such-thread-id'),
  );
});

test('on a fake with a two-page thread and three authors, the result\'s thread, pages and profiles equal the fake\'s own answers', async () => {
  const { fake, thread, reader, authors } = world();
  fake.signInAs(reader);
  const got = await snapshot(fake, { threads: [thread], effectCards: CARDS });
  assert.equal(got.format, 'kayfabb-deck-snapshot/1');
  assert.equal(typeof got.at, 'string');
  assert.ok(!Number.isNaN(Date.parse(got.at)), 'at parses as a time');
  assert.equal(new Date(Date.parse(got.at)).toISOString(), got.at, 'at is ISO 8601 and round-trips');
  assert.equal(got.threads.length, 1);
  const t = got.threads[0]!;
  assert.equal(t.id, thread);
  const summary = await fake.thread(thread);
  assert.deepEqual(t.thread, summary);
  const last = Math.ceil(summary!.lastSeq / PER_PAGE);
  assert.equal(last, 2, 'the seeded thread has two pages');
  assert.equal(t.pages.length, 2);
  for (let p = 1; p <= last; p++) assert.deepEqual(t.pages[p - 1], await fake.threadPage(thread, { page: p }, null, CARDS), `page ${p}`);
  assert.deepEqual(Object.keys(t.profiles).sort(), [...authors].sort());
  for (const c of authors) assert.deepEqual(t.profiles[c], await fake.profilePage(c), `profile ${c}`);
  assert.deepEqual(t.staff, {}, 'no Mod Bot wrote on these pages');
});
