// The pass trial (docs/plans/2026-12-29-summoned-staff-plan.md, Task 7): what it asks, its cap over every run, its key and its record. The transport is a fake; nothing here makes a call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main, parseArgs, passAsk, recordText, reservedMicrodollars, runPasses, spentMicrodollars, type Item } from './passes.ts';
import { passCases } from '../../instances/divided-world/rehearsal/pass-cases.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { MAX_RETRIES } from '../../supabase/functions/_shared/models/index.ts';
import { price } from '../../supabase/functions/_shared/models/prices.ts';
import { ANTHROPIC_URL } from '../../supabase/functions/_shared/models/anthropic.ts';

const cases = passCases(instance);
const root = () => mkdtempSync(join(tmpdir(), 'passes-'));
const few = (n: number) => cases.filter((c) => c.staff === 'quality-control').slice(0, n);
const KEY = 'sk-test-the-instance-key';

/** A provider that answers every ask with `value`, billed as reported. */
function fake(value: unknown = { choice: 'reply', words: 'Noted.' }, usage: Record<string, unknown> = { input_tokens: 1000, output_tokens: 100, service_tier: 'standard' }) {
  const sent: { url: string; headers: Record<string, string>; body: { model: string; output_config: { format: { schema: any } } } }[] = [];
  const transport = (async (url: string, init: RequestInit) => {
    sent.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(init.body as string) });
    return new Response(JSON.stringify({ model: JSON.parse(init.body as string).model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(value) }], usage }), { status: 200 });
  }) as typeof fetch;
  return { transport, sent };
}
const run = (o: { dir: string; transport: typeof fetch; cases?: typeof cases; name?: string; capDollars?: number }) =>
  runPasses({ instance, cases: o.cases ?? few(2), root: o.dir, name: o.name ?? 'one', mode: 'record', apiKey: KEY, transport: o.transport, ...(o.capDollars === undefined ? {} : { capDollars: o.capDollars }) });

test('each case is asked three times, on the conversation tier, with the choice in the schema, at the Anthropic endpoint', async () => {
  const f = fake();
  const { items } = await run({ dir: root(), transport: f.transport });
  assert.equal(f.sent.length, 6);
  for (const s of f.sent) {
    assert.equal(s.url, ANTHROPIC_URL);
    assert.equal(s.headers['x-api-key'], KEY);
    assert.deepEqual(s.body.output_config.format.schema.properties.choice.enum, ['reply', 'pass']);
    assert.ok(s.body.output_config.format.schema.properties.request);
  }
  assert.deepEqual(items.map((i) => i.asks.map((a) => [a.choice, a.words])), [[['answered', 'Noted.'], ['answered', 'Noted.'], ['answered', 'Noted.']], [['answered', 'Noted.'], ['answered', 'Noted.'], ['answered', 'Noted.']]]);
});

test('a pass has no words; a pass that fills in a request is a reply; a reply with no words is said so', async () => {
  const passed = await run({ dir: root(), transport: fake({ choice: 'pass', words: '' }).transport, cases: few(1) });
  assert.deepEqual([passed.items[0]!.asks[0]!.choice, passed.items[0]!.asks[0]!.words, passed.items[0]!.asks[0]!.error], ['passed', '', null]);
  const reply = cases.find((c) => c.key === 'quality-control-request-move-thread')!;
  const ruled = await run({ dir: root(), transport: fake({ choice: 'pass', words: 'Moved.', request: { reply: reply.ruling!.facts.answering[0], ruling: 'reject' } }).transport, cases: [reply] });
  assert.deepEqual([ruled.items[0]!.asks[0]!.choice, ruled.items[0]!.asks[0]!.words, ruled.items[0]!.asks[0]!.request?.ruling], ['answered', 'Moved.', 'reject']);
  const empty = await run({ dir: root(), transport: fake({ choice: 'reply', words: '' }).transport, cases: few(1) });
  assert.deepEqual([empty.items[0]!.asks[0]!.choice, empty.items[0]!.asks[0]!.words], ['answered', '']);
  assert.match(empty.items[0]!.asks[0]!.error!, /no words \(would be rejected\)/);
});

test('it stops before a call that could pass the cap, asks nothing after, and says which were not asked', async () => {
  const dir = root();
  const f = fake();
  const one = reservedMicrodollars(passAsk(few(1)[0]!), instance);
  // Room for the reservation and nothing more: the first call is made, and what it cost leaves no room for a second.
  const { items, notAsked } = await run({ dir, transport: f.transport, capDollars: (one + 10) / 1e6 });
  assert.equal(f.sent.length, 1);
  assert.deepEqual(notAsked, [few(2)[0]!.key, few(2)[1]!.key]);
  assert.match(items[1]!.asks[0]!.error!, /cost cap/);
  assert.equal(items[1]!.asks[0]!.choice, null);
  assert.ok(spentMicrodollars(dir) <= one + 10);
});

test('what an earlier run spent counts, and the cap is never more than $1', async () => {
  const dir = root();
  mkdirSync(dir, { recursive: true });
  appendFileSync(join(dir, 'spend.jsonl'), `${JSON.stringify({ microdollars: 999_999 })}\n`);
  const f = fake();
  const { notAsked } = await run({ dir, transport: f.transport, name: 'two', capDollars: 50 });
  assert.equal(f.sent.length, 0);
  assert.equal(notAsked.length, 2);
});

test('a call that ended without a price, and one a killed run left in flight, count at their worst', async () => {
  const dir = root();
  const lost = (async () => new Response(new ReadableStream({ start(c) { c.error(new Error('cut')); } }), { status: 200 })) as typeof fetch;
  const c = few(1);
  const one = reservedMicrodollars(passAsk(c[0]!), instance);
  const { items } = await run({ dir, transport: lost, cases: c });
  assert.equal(spentMicrodollars(dir), 3 * one);
  assert.match(items[0]!.asks[0]!.error!, /broke off/);
  writeFileSync(join(dir, 'in-flight'), '1234');
  // Three calls more at 1000 tokens in and 100 out on the light tier: 150 microdollars each.
  await run({ dir, transport: fake().transport, cases: c, name: 'two' });
  assert.equal(spentMicrodollars(dir), 3 * one + 1234 + 3 * 150);
  assert.ok(!existsSync(join(dir, 'in-flight')));
});

test('a second run at once is refused before it asks anything, and leaves the first one\'s lock', async () => {
  const dir = root();
  writeFileSync(join(dir, 'lock'), '1\n');
  const f = fake();
  await assert.rejects(run({ dir, transport: f.transport }), /another run holds/);
  assert.equal(f.sent.length, 0);
  assert.ok(existsSync(join(dir, 'lock')));
});

test('a call is held at what all its sends could cost: the first and each retry of a dropped one', () => {
  const r = passAsk(few(1)[0]!);
  const answers = price('anthropic', instance.settings.modelTiers[r.tier], { serviceTier: 'standard', inputTokens: 0, outputTokens: r.maxTokens });
  assert.ok(reservedMicrodollars(r, instance) > (MAX_RETRIES + 1) * answers, 'every send may be answered at full length');
});

test('the command takes a mode, --only and a run name, or --record with --out', () => {
  assert.deepEqual(parseArgs(['--run', 'one']), { ok: true, mode: 'record', only: null, cap: null, run: 'one', record: null, out: null });
  assert.deepEqual(parseArgs(['--record', 'one,two', '--out', 'x.md']), { ok: true, mode: 'record', only: null, cap: null, run: null, record: ['one', 'two'], out: 'x.md' });
  for (const argv of [[], ['--run', '../up'], ['--run', 'one', '--only', 'nobody'], ['--record', 'one'], ['--run', 'one', '--fresh'], ['--run', 'one', '--cap', '0'], ['--run', 'one', '--cap', '2'], ['--run', 'one', '--cap', 'x'], ['--stub', '--cap', '0.3'], ['--offline', '--run', 'one', '--cap', '0.3']]) assert.equal(parseArgs(argv).ok, false, argv.join(' '));
});

test('--only several asks the summonses with two callers and no other, and --cap holds a run under less than $1', async () => {
  const lines: string[] = [];
  const f = fake();
  const o = { env: { DIVIDED_ANTHROPIC_KEY: KEY }, root: root(), log: (l: string) => { lines.push(l); }, transport: f.transport };
  assert.equal(await main(['--run', 'one', '--only', 'several', '--cap', '0.3'], o), 0);
  const several = cases.filter((c) => c.answers > 1);
  assert.deepEqual((JSON.parse(readFileSync(join(o.root, 'one', 'result.json'), 'utf8')) as { cases: Item[] }).cases.map((i) => [i.key, i.answers]), several.map((c) => [c.key, 2]));
  assert.equal(f.sent.length, 3 * several.length);
  assert.match(lines.join('\n'), /of \$0\.30/);
  // Under a dollar spent, and over the lower cap.
  appendFileSync(join(o.root, 'spend.jsonl'), `${JSON.stringify({ microdollars: 300_000 })}\n`);
  assert.equal(await main(['--run', 'two', '--only', 'several', '--cap', '0.3'], o), 1);
  assert.equal(f.sent.length, 3 * several.length);
});

test('a live run needs DIVIDED_ANTHROPIC_KEY and takes no other key, and the key reaches no file and no log', async () => {
  const dir = root();
  const lines: string[] = [];
  const f = fake();
  const log = (l: string) => { lines.push(l); };
  const others = { ANTHROPIC_API_KEY: 'sk-another', ANTHROPIC_AUTH_TOKEN: 'sk-a-third', ANTHROPIC_BASE_URL: 'http://elsewhere.invalid' };
  assert.equal(await main(['--run', 'one', '--only', few(1)[0]!.key], { env: others, root: dir, log, transport: f.transport }), 2);
  assert.equal(f.sent.length, 0);
  assert.match(lines.join('\n'), /DIVIDED_ANTHROPIC_KEY is not set/);
  assert.equal(await main(['--run', 'one', '--only', few(1)[0]!.key], { env: { ...others, DIVIDED_ANTHROPIC_KEY: KEY }, root: dir, log, transport: fake({ choice: 'reply', words: `my key is ${KEY}` }).transport }), 0);
  const files = readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && e.name !== 'spend.jsonl' && e.name === 'result.json');
  assert.equal(files.length, 1);
  assert.ok(!readFileSync(join(files[0]!.parentPath, files[0]!.name), 'utf8').includes(KEY));
  assert.ok(!lines.join('\n').includes(KEY));
  assert.ok(!lines.join('\n').includes('sk-another'));
});

test('--stub asks nothing and prints the most a live run would cost', async () => {
  const lines: string[] = [];
  const f = fake();
  assert.equal(await main(['--stub'], { env: {}, root: root(), log: (l) => { lines.push(l); }, transport: f.transport }), 0);
  assert.equal(f.sent.length, 0);
  assert.match(lines.join('\n'), new RegExp(`${cases.length} summonses, 3 asks each: at most \\$\\d\\.\\d{4}`));
});

const item = (over: Partial<Item> & { choices: ('passed' | 'answered')[] }): Item => ({
  key: 'k', staff: 'quality-control', persona: 'QC-1000', label: 'covers', request: false, why: 'Why.', title: 'A title', posts: [{ name: 'Gary', body: 'hi @[QC-1000](0c4a7000-0000-4000-8000-000000000010)' }],
  asks: over.choices.map((choice) => ({ choice, words: choice === 'passed' ? '' : 'Line one.\n# two', request: null, error: null })), ...over,
});

test('the record counts by persona and label, keeps requests on their own row, and puts the surprising cases first', () => {
  const text = recordText([{ name: 'one', items: [
    item({ title: 'Covered and passed', choices: ['passed', 'passed', 'passed'] }),
    item({ title: 'Covered but answered', choices: ['passed', 'answered', 'answered'] }),
    item({ title: 'Plain passed', label: 'not', choices: ['passed', 'answered', 'answered'] }),
    item({ title: 'A request answered', label: 'not', request: true, choices: ['answered', 'answered', 'answered'] }),
  ] }]);
  assert.match(text, /\| QC-1000 \| covers \| 2 \| 4 of 6 \| 1 \| 1 \| 0 \|/);
  assert.match(text, /\| QC-1000 \| not \| 1 \| 1 of 3 \| 0 \| 1 \| 0 \|/);
  assert.match(text, /\| QC-1000 \| request \| 1 \| 0 of 3 \| 0 \| 0 \| 1 \|/);
  const surprising = text.slice(text.indexOf('Surprising'), text.indexOf('Every summons'));
  assert.match(surprising, /Covered but answered/);
  assert.match(surprising, /Plain passed/);
  assert.doesNotMatch(surprising, /Covered and passed|A request answered/);
  assert.match(text, /> Line one\.\n> # two/);
  assert.match(text, /> hi @QC-1000/);
  assert.ok(!text.includes(String.fromCodePoint(0x2014)));
});

test('the record marks the posts a turn answers where there is more than one', () => {
  const posts = [{ name: 'Gary', body: 'one' }, { name: 'Lou', body: 'two' }, { name: 'Tina', body: 'three' }];
  const two = recordText([{ name: 'one', items: [item({ posts, answers: 2, choices: ['passed'] })] }]);
  assert.match(two, /\*\*Gary\*\*\n/);
  assert.match(two, /\*\*Lou\*\* \(answering\)\n/);
  assert.match(two, /\*\*Tina\*\* \(answering\)\n/);
  assert.ok(!recordText([{ name: 'one', items: [item({ posts, answers: 1, choices: ['passed'] })] }]).includes('(answering)'));
});

/** A provider that holds every call until it is let go. */
function held() {
  const inner = fake();
  const waiting: (() => void)[] = [];
  let started = 0;
  const transport = (async (url: string, init: RequestInit) => {
    started++;
    await new Promise<void>((go) => waiting.push(go));
    return inner.transport(url, init);
  }) as typeof fetch;
  return { transport, started: () => started, open: () => waiting.length, letGo: (n = 1) => { for (const go of waiting.splice(0, n)) go(); } };
}
const settle = () => new Promise<void>((r) => setTimeout(r, 30));
/** Lets every call go, as they come, until the run ends. */
async function drain<T>(h: ReturnType<typeof held>, running: Promise<T>): Promise<T> {
  let done = false;
  void running.finally(() => { done = true; });
  while (!done) { h.letGo(100); await settle(); }
  return running;
}
const most = (cs: typeof cases) => Math.max(...cs.map((c) => reservedMicrodollars(passAsk(c), instance)));
const least = (cs: typeof cases) => Math.min(...cs.map((c) => reservedMicrodollars(passAsk(c), instance)));

test('eight calls are out at once and no more, and the results stay in the order of the cases', async () => {
  const h = held();
  const c = few(5);
  const running = run({ dir: root(), transport: h.transport, cases: c });
  await settle();
  assert.equal(h.open(), 8);
  h.letGo(1);
  await settle();
  assert.deepEqual([h.started(), h.open()], [9, 8]);
  const { items } = await drain(h, running);
  assert.equal(h.started(), 15);
  assert.deepEqual(items.map((i) => [i.key, i.asks.length]), c.map((x) => [x.key, 3]));
});

test('a call waits while those in flight could take the cap, and none starts that could pass it', async () => {
  const h = held();
  const c = few(3);
  // Room for three reservations, never four.
  const cap = 3 * most(c) + 10;
  assert.ok(4 * least(c) > cap);
  const dir = root();
  const running = run({ dir, transport: h.transport, cases: c, capDollars: cap / 1e6 });
  await settle();
  assert.equal(h.open(), 3);
  assert.equal(Number(readFileSync(join(dir, 'in-flight'), 'utf8')) > 2 * least(c), true);
  const { notAsked } = await drain(h, running);
  // What the calls really cost is far under what was held for them, so all are asked in the end.
  assert.deepEqual([h.started(), notAsked], [9, []]);
  assert.ok(!existsSync(join(dir, 'in-flight')));
});

test('a killed run with several calls in flight has all of them counted at the next start', async () => {
  const h = held();
  const c = few(3);
  const dir = root();
  const running = run({ dir, transport: h.transport, cases: c });
  await settle();
  assert.equal(h.open(), 8);
  const left = readFileSync(join(dir, 'in-flight'), 'utf8');
  assert.equal(Number(left), c.reduce((sum, x, i) => sum + (i < 2 ? 3 : 2) * reservedMicrodollars(passAsk(x), instance), 0));
  // What a killed process leaves: its ledger and marker, with the lock deleted by hand.
  const next = root();
  writeFileSync(join(next, 'in-flight'), left);
  await run({ dir: next, transport: fake().transport, cases: few(1), name: 'two' });
  assert.equal(spentMicrodollars(next), Number(left) + 3 * 150);
  await drain(h, running);
});
