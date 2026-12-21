/**
 * The builder's own tests for the snapshot (docs/plans/2026-12-21-effects-deck-plan.md, Task 6): a Mod Bot author's
 * staff profile, a caster who wrote nothing, and the command around `snapshot` (its host line, its silence about the
 * key, its sign-in by code, its file). The acceptance pack's tests are beside this file and are not edited here.
 */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createFake, type Fake } from '../../engine/ui/data/fake.ts';
import type { KayfaApi } from '../../engine/ui/data/api.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { run, snapshot } from './snapshot.ts';

const HOUR = 3_600_000;

function world() {
  const fake: Fake = createFake({ instance });
  const now = fake.clock.now();
  const a = fake.seed.account('author-a', { seasoned: true });
  const reader = fake.seed.account('reader', { seasoned: true });
  const klass = instance.classes[0]!.key;
  const one = fake.seed.character(a, 'Alpha One', klass, { at: now - 50 * HOUR });
  const bot = fake.seed.staff('rulebot', 'Rule Bot', 'mod', { at: now - 60 * HOUR, debuted: true });
  fake.seed.staffProfile('rulebot', { mood: 'stern', signature: 'Rules are rules.' });
  const { thread } = fake.seed.thread('general', one, 'a thread', 'The first post.', { at: now - 20 * HOUR });
  fake.seed.staffPost(bot, thread, 'A word from the staff.', { at: now - 19 * HOUR });
  return { fake, thread, reader, one, bot };
}

test('a Mod Bot author is kept as a profile and its staff profile, keyed by its staff key', async () => {
  const { fake, thread, reader, one, bot } = world();
  fake.signInAs(reader);
  const got = await snapshot(fake, { threads: [thread], effectCards: [] });
  const t = got.threads[0]!;
  assert.deepEqual(Object.keys(t.profiles).sort(), [one, bot].sort());
  assert.deepEqual(Object.keys(t.staff), ['rulebot']);
  assert.deepEqual(t.staff.rulebot, await fake.staffProfile('rulebot'));
  assert.equal((t.staff.rulebot as { mood: string }).mood, 'stern');
});

test('a character on the page who wrote no post there (a caster) is not read as an author', async () => {
  const { fake, thread, reader, one, bot } = world();
  fake.signInAs(reader);
  const page = await fake.threadPage(thread, { page: 1 }, null, []);
  /* A staff caster who wrote nothing, and an Act of theirs on the page that is not a post. */
  const fakeCaster = { ...page!.people[0]!, character: { ...page!.people[0]!.character, id: 'caster-only', staff: 'ghost' } };
  const castAct = { ...page!.acts[0]!, id: 'cast-act', kind: 'card' as const, character: 'caster-only' };
  const reads: string[] = [];
  const api = new Proxy(fake, {
    get(target, prop, receiver) {
      const v = Reflect.get(target, prop, receiver);
      if (prop === 'threadPage') return async (...args: unknown[]) => {
        const p = await (v as (...a: unknown[]) => Promise<typeof page>).apply(target, args);
        return p && { ...p, people: [...p.people, fakeCaster], acts: [...p.acts, castAct] };
      };
      if (prop === 'profilePage') return (c: string) => { reads.push(c); return (v as (c: string) => unknown).call(target, c); };
      return typeof v === 'function' ? v.bind(target) : v;
    },
  }) as KayfaApi;
  const got = await snapshot(api, { threads: [thread], effectCards: [] });
  assert.deepEqual(reads.sort(), [one, bot].sort());
  assert.deepEqual(Object.keys(got.threads[0]!.profiles).sort(), [one, bot].sort());
  assert.deepEqual(Object.keys(got.threads[0]!.staff), ['rulebot'], 'a staff caster who wrote nothing has no staff profile read');
});

test('the command signs in by the mailed code, prints the host and never the key, and writes the snapshot', async () => {
  const { fake, thread } = world();
  const dir = mkdtempSync(join(tmpdir(), 'snapshot-'));
  try {
    const out = join(dir, 'world.json');
    const said: string[] = [];
    const made: { url: string; key: string }[] = [];
    const calls: unknown[][] = [];
    const reader = fake.seed.account('reader2@example.test', { seasoned: true });
    const api = new Proxy(fake, {
      get(target, prop, receiver) {
        const v = Reflect.get(target, prop, receiver);
        if (prop === 'requestCode') return async (...args: unknown[]) => { calls.push(['requestCode', ...args]); return { ok: true, value: { message: 'sent' } }; };
        if (prop === 'verifyCode') return async (...args: unknown[]) => { calls.push(['verifyCode', ...args]); target.signInAs(reader); return { ok: true, value: { account: true } }; };
        return typeof v === 'function' ? v.bind(target) : v;
      },
    }) as KayfaApi;
    const KEY = 'sb_publishable_SECRET-LOOKING-VALUE';
    await run(['--url', 'https://abc123.supabase.co', '--key', KEY, '--email', 'reader2@example.test', '--threads', `${thread}`, '--out', out], {
      makeApi: (url, key) => { made.push({ url, key }); return api; },
      askCode: async () => ' 123456 \n',
      say: (line) => said.push(line),
      effectCards: [],
    });
    assert.deepEqual(made, [{ url: 'https://abc123.supabase.co', key: KEY }]);
    assert.deepEqual(calls, [['requestCode', 'reader2@example.test', null, null], ['verifyCode', 'reader2@example.test', '123456']]);
    assert.ok(said.some((l) => l.includes('abc123.supabase.co')), 'the host is printed');
    assert.ok(said.findIndex((l) => l.includes('abc123.supabase.co')) === 0, 'the host is printed before anything is read');
    assert.ok(!said.join('\n').includes(KEY), 'the key is never printed');
    const written = JSON.parse(readFileSync(out, 'utf8'));
    assert.equal(written.format, 'kayfabb-deck-snapshot/1');
    assert.equal(written.threads[0].id, thread);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the command stops on a refused code and on a missing argument, and writes nothing', async () => {
  const { fake } = world();
  const dir = mkdtempSync(join(tmpdir(), 'snapshot-'));
  try {
    const out = join(dir, 'world.json');
    const api = new Proxy(fake, {
      get(target, prop, receiver) {
        const v = Reflect.get(target, prop, receiver);
        if (prop === 'requestCode') return async () => ({ ok: true, value: { message: 'sent' } });
        if (prop === 'verifyCode') return async () => ({ ok: false, error: 'that code is not right', field: 'code' });
        return typeof v === 'function' ? v.bind(target) : v;
      },
    }) as KayfaApi;
    const deps = { makeApi: () => api, askCode: async () => '000000', say: () => {}, effectCards: [] };
    await assert.rejects(
      run(['--url', 'https://abc.supabase.co', '--key', 'k', '--email', 'r@example.test', '--threads', 't', '--out', out], deps),
      /that code is not right/,
    );
    await assert.rejects(run(['--url', 'https://abc.supabase.co', '--key', 'k', '--email', 'r@example.test', '--out', out], deps), /--threads/);
    await assert.rejects(run(['--url', 'not a url', '--key', 'k', '--email', 'r@example.test', '--threads', 't', '--out', out], deps), /--url is not a URL/);
    assert.throws(() => readFileSync(out), /ENOENT/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
