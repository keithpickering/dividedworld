// The quoting rehearsal (docs/plans/2026-12-28-staff-quotes-plan.md, Task 6): what it asks, records and does when something fails. The models are fakes; nothing here makes a call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { estimateDollars, exitCode, main, parseArgs, resultText, runQuotes, type Item } from './quotes.ts';
import { quoteCases } from '../../instances/divided-world/rehearsal/quote-cases.ts';
import { instance } from '../../instances/divided-world/index.ts';
import type { ChatRequest, Models } from '../../engine/system/model.ts';

const cases = quoteCases(instance);
const never = () => false;
function fake(o: { words?: (r: ChatRequest) => string; fail?: (r: ChatRequest) => string | undefined } = {}) {
  const calls: ChatRequest[] = [];
  const models: Models = {
    async chat(r) {
      calls.push(r);
      const why = o.fail?.(r);
      if (why !== undefined) throw new Error(why);
      return { value: { words: o.words?.(r) ?? `  A post by ${r.staff}.  ` }, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 };
    },
    async complete() { throw new Error('no completion is asked'); },
  };
  return { models, calls };
}

test('the command takes one mode and one --only, a persona or a case, and says what is wrong with anything else', () => {
  assert.deepEqual(parseArgs([]), { ok: true, mode: 'record', only: null });
  assert.deepEqual(parseArgs(['--stub']), { ok: true, mode: 'stub', only: null });
  assert.deepEqual(parseArgs(['--only', 'ontopic', '--fresh']), { ok: true, mode: 'fresh', only: 'ontopic' });
  for (const [argv, says] of [[['--live'], /Unknown flag --live/], [['--stub', '--offline'], /not several/], [['now'], /Unexpected argument "now"/], [['--only'], /--only needs/], [['--only', 'nobody'], /No persona or case "nobody"/], [['--only', 'ontopic', '--only', 'fangame'], /once/]] as const) {
    const parsed = parseArgs(argv);
    assert.equal(parsed.ok, false, argv.join(' '));
    assert.match(parsed.ok ? '' : parsed.error, says);
    assert.match(parsed.ok ? '' : parsed.error, /Usage: npm run quotes/);
  }
});

test('each case is asked as the game asks a turn, and the raw and the repaired words are both recorded', async () => {
  const m = fake();
  const items = await runQuotes({ instance, cases, models: m.models, capReached: never });
  assert.equal(m.calls.length, 16);
  for (const [i, r] of m.calls.entries()) assert.deepEqual([r.duty, r.tier, r.staff], [cases[i]!.key === 'ontopic-a-visit' ? 'chatter' : 'conversation', 'light', cases[i]!.staff]);
  const [first] = items;
  assert.deepEqual([first!.key, first!.raw, first!.words, first!.error], [cases[0]!.key, `  A post by ${cases[0]!.staff}.  `, `A post by ${cases[0]!.staff}.`, null]);
  assert.deepEqual(first!.posts, cases[0]!.posts);
  assert.equal(exitCode(items), 0);
});

test('a quote marker in the answer becomes a quote of the post it numbers', async () => {
  const one = cases.filter((c) => c.key === 'ontopic-one-long-post');
  const passage = one[0]!.posts[1]!.body.split(/(?<=\.)\s+/)[1]!;
  const m = fake({ words: () => `[quote #2]${passage}[/quote]\nNoted.` });
  const [item] = await runQuotes({ instance, cases: one, models: m.models, capReached: never });
  assert.ok(item!.words!.includes(`[quote=${one[0]!.posts[1]!.act}]`), item!.words!);
  assert.ok(item!.raw!.startsWith('[quote #2]'));
});

test('a case that fails is recorded and the rest are asked; no model id reaches the result', async () => {
  const id = instance.settings.modelTiers.light;
  const m = fake({ fail: (r) => (r.staff === 'quality-control' ? `${id} is overloaded` : undefined) });
  const items = await runQuotes({ instance, cases, models: m.models, capReached: never });
  assert.equal(m.calls.length, 16);
  assert.equal(items.filter((x) => x.error !== null).length, 3);
  assert.equal(items.filter((x) => x.words !== null).length, 13);
  assert.equal(exitCode(items), 1);
  const text = resultText(items, instance);
  assert.ok(text.includes('the light tier is overloaded'));
  for (const model of Object.values(instance.settings.modelTiers)) assert.ok(!text.includes(model), 'a model id');
});

test('once the cap is reached no further call is made, and the rest say so', async () => {
  const m = fake();
  const items = await runQuotes({ instance, cases, models: m.models, capReached: () => m.calls.length >= 4 });
  assert.equal(m.calls.length, 4);
  assert.equal(items.length, 16);
  for (const x of items.slice(4)) assert.match(x.error ?? '', /cost cap/, x.key);
  assert.equal(exitCode(items), 1);
});

test('the estimate prices every prompt and the most each answer may run', () => {
  const all = estimateDollars(cases, instance);
  const one = estimateDollars(cases.slice(0, 1), instance);
  assert.ok(one > 0 && all > one * 10 && all < 2, `${all}`);
});

const ITEM: Item = { key: 'k', staff: 's', persona: 'p', about: 'a', title: 't', posts: [], raw: 'r', words: 'w', trims: [], error: null };

test('a paid mode with no key stops before anything is asked; a free one needs none; the result is written and --only narrows the cases', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'quotes-'));
  try {
    const run = async (argv: string[], env: Record<string, string>) => {
      const asked: string[][] = [];
      const said: string[] = [];
      const code = await main(argv, { env, out: dir, log: (line) => said.push(line), run: async (_mode, _env, picked) => { asked.push(picked.map((c) => c.key)); return { items: [ITEM], liveMicrodollars: 0 }; } });
      return { code, asked, said: said.join('\n') };
    };
    for (const argv of [[], ['--fresh']]) {
      const no = await run(argv, {});
      assert.deepEqual([no.code, no.asked.length], [2, 0], argv.join(' '));
      assert.match(no.said, /ANTHROPIC_API_KEY/);
    }
    for (const [argv, env] of [[['--offline'], {}], [[], { ANTHROPIC_API_KEY: 'placeholder' }]] as const) assert.equal((await run([...argv], env)).asked.length, 1);
    const stub = await run(['--stub', '--only', 'fangame'], {});
    assert.equal(stub.code, 0);
    assert.deepEqual(stub.asked, [['fangame-three-answers', 'fangame-the-group', 'fangame-one-long-post']]);
    assert.match(stub.said, /estimate/i);
    assert.deepEqual((await run(['--stub', '--only', 'ontopic-the-group'], {})).asked, [['ontopic-the-group']]);
    const [stamp] = readdirSync(dir);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, stamp!, 'result.json'), 'utf8')).cases, [ITEM]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
