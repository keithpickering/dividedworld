// The token caps trial (issue #2917): what it asks, how it counts an answer cut off, its cap and its key. The transport is a fake; nothing here makes a call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { capsText, main, spread, type CapItem, type Metered } from './caps.ts';
import { CAP_CALLS, capCases } from '../../instances/divided-world/rehearsal/cap-cases.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { CHATTER_TOKENS } from '../../engine/system/chatter.ts';

const cases = capCases(instance);
const root = () => mkdtempSync(join(tmpdir(), 'caps-'));
const KEY = 'sk-test-the-instance-key';
const env = { ANTHROPIC_API_KEY: 'sk-another', DIVIDED_ANTHROPIC_KEY: KEY };

/** Answers every call whole, but an apology, which is cut off at its cap with 40 tokens of it said. */
function fake() {
  const sent: { headers: Record<string, string>; body: any }[] = [];
  const transport = (async (_: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    sent.push({ headers: init.headers as Record<string, string>, body });
    const cut = 'ruling' in body.output_config.format.schema.properties;
    const text = cut ? '{"verdict": "acc' : JSON.stringify({ commentary: 'Fresh meat.', line: `No, ${KEY}.`, words: 'Filed.', verdict: 'dismissed', findings: [], placement: 'nobody', question: 'Why?', choices: ['A', 'B'], answer: 'A' });
    const output = cut ? body.max_tokens : 100;
    return new Response(JSON.stringify({ model: body.model, stop_reason: cut ? 'max_tokens' : 'end_turn', content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }], usage: { input_tokens: 1000, output_tokens: output, output_tokens_details: { thinking_tokens: output - 40 }, service_tier: 'standard' } }), { status: 200 });
  }) as typeof fetch;
  return { transport, sent };
}

test('every structured staff call on the light tier is asked, each at CHATTER_TOKENS', () => {
  assert.equal(cases.length, 24);
  assert.deepEqual([...new Set(cases.map((c) => c.call))].sort(), [...CAP_CALLS].sort());
  for (const c of cases) {
    assert.equal(c.request.maxTokens, CHATTER_TOKENS, c.key);
    assert.equal(c.request.tier, 'light', c.key);
    assert.ok(c.was < CHATTER_TOKENS, c.key);
  }
  assert.equal(new Set(cases.map((c) => c.request.system + c.request.messages[0]!.content)).size, cases.length, 'no two are asked the same, so a reply is counted for its own case');
});

test('each case is asked as its own Mod, with what the board would tell the model', () => {
  const said = (key: string) => { const { request } = cases.find((c) => c.key === key)!; return { by: request.staff, system: request.system, message: request.messages[0]!.content }; };
  for (const [key, staff] of [['quiz-all-caps', 'quality-control'], ['quiz-off-topic', 'ontopic'], ['owed-lapsed', 'quality-control'], ['owed-arrival', 'ontopic'], ['roster-busy', 'quality-control']] as const) {
    const mod = instance.system.roster.find((p) => p.key === staff)!;
    assert.equal(said(key).by, staff, key);
    assert.ok(said(key).system.includes(mod.selfPrompt), key);
    if (key.startsWith('quiz')) assert.ok(mod.weakness.kind === 'quiz' && said(key).message.includes(mod.weakness.quizBrief!), key);
  }
  assert.match(said('roster-busy').message, /Peach Pit: will Turn from Face into Heel/);
  assert.match(said('quality-control-filing-long').message, /\(severe; rule\)/);
  assert.match(said('quality-control-filing-long-move-alone').message, /The line you filed: "I came, I read it/);
  assert.ok(cases.every((c) => !c.judgment || !('on' in c.judgment) || c.judgment.on !== undefined), 'a case names whom it was written for, or nobody');
});

test('a run asks each case three times with the instance\'s key alone, and counts each reply as the provider did', async () => {
  const dir = root();
  const f = fake();
  const lines: string[] = [];
  assert.equal(await main(['--run', 'one'], { env: { ANTHROPIC_API_KEY: 'sk-another' }, root: dir, log: () => {}, transport: f.transport }), 2);
  assert.equal(f.sent.length, 0);
  assert.equal(await main(['--run', 'one'], { env, root: dir, log: (l) => { lines.push(l); }, transport: f.transport }), 1);
  assert.equal(f.sent.length, 72);
  assert.ok(f.sent.every((s) => s.headers['x-api-key'] === KEY && s.body.max_tokens === CHATTER_TOKENS));
  assert.match(lines.join('\n'), /^66 of 72 answers came whole\./);
  const text = readFileSync(join(dir, 'one', 'result.json'), 'utf8');
  assert.ok(!text.includes(KEY));
  const meter = readFileSync(join(dir, 'one', 'meter.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l) as Metered);
  assert.equal(meter.length, 72);
  assert.deepEqual([...new Set(meter.filter((m) => m.cut).map((m) => m.call))], ['apology']);
  const record = capsText([{ name: 'one', items: JSON.parse(text) as CapItem[], meter }]);
  assert.match(record, new RegExp(`\\| apology \\| ${CHATTER_TOKENS} \\| 6 \\| 6 \\| none \\| ${CHATTER_TOKENS - 40}, ${CHATTER_TOKENS - 40}, ${CHATTER_TOKENS - 40} \\| ${CHATTER_TOKENS} \\|`));
  assert.match(record, new RegExp(`\\| All \\| ${CHATTER_TOKENS} \\| 72 \\| 6 \\| 100, 100, 100 \\| 60, 60, ${CHATTER_TOKENS - 40} \\|`));
  assert.match(record, new RegExp(`\\| apology-meant \\| ${CHATTER_TOKENS} \\| ${CHATTER_TOKENS} \\| ${CHATTER_TOKENS - 40} \\| 16 \\|`));
  assert.match(record, /0 kept, 0 dropped, 36 answers with no move, 0 with no answer\./);
  assert.match(record, /1\. \(commentary: 11 characters\) `/);
  assert.ok(!/claude-/.test(record) && !/0c4a7000-/.test(record));
});

test('--was asks at the caps before the change, and a run started again pays for nothing twice', async () => {
  const dir = root();
  const f = fake();
  const o = { env, root: dir, log: () => {}, transport: f.transport };
  await main(['--was', '--run', 'before'], o);
  assert.deepEqual([...new Set(f.sent.map((s) => s.body.max_tokens))].sort((a, b) => a - b), [400, 600, 1000, 1500]);
  await main(['--was', '--run', 'before'], o);
  assert.equal(f.sent.length, 72);
  assert.equal(readFileSync(join(dir, 'before', 'meter.jsonl'), 'utf8').trim().split('\n').length, 72);
  assert.equal(await main(['--record', 'before', '--out', join(dir, 'answers.md')], o), 0);
  assert.match(readFileSync(join(dir, 'answers.md'), 'utf8'), /\| filing \| 1000 \| 6 \| 0 \|/);
});

test('what was spent here counts, and no call is made past $0.30', async () => {
  const dir = root();
  appendFileSync(join(dir, 'spend.jsonl'), `${JSON.stringify({ microdollars: 299_000 })}\n`);
  const f = fake();
  const lines: string[] = [];
  assert.equal(await main(['--run', 'one'], { env, root: dir, log: (l) => { lines.push(l); }, transport: f.transport }), 1);
  assert.equal(f.sent.length, 0);
  assert.match(lines.join('\n'), /Not asked in full, for the cap: quality-control-filing-long/);
});

test('a reply that cannot be counted is not asked for again', async () => {
  const f = fake();
  const unpriced = (async (url: string, init: RequestInit) => {
    const body = await (await f.transport(url, init)).json() as { usage: object };
    return new Response(JSON.stringify({ ...body, usage: { ...body.usage, service_tier: 'unheard-of' } }), { status: 200 });
  }) as typeof fetch;
  await main(['--run', 'one'], { env, root: root(), log: () => {}, transport: unpriced });
  const sent = f.sent.map((s): string => s.body.system + s.body.messages[0].content);
  assert.equal(Math.max(...sent.map((one) => sent.filter((s) => s === one).length)), 3, 'a case is sent once for each of its three asks');
});

test('the least, the median and the most', () => {
  assert.equal(spread([5, 1, 9]), '1, 5, 9');
  assert.equal(spread([4, 1, 3, 2]), '1, 2, 4');
  assert.equal(spread([]), 'none');
});

test('anything but a run, a record with its file, or a stub is refused', async () => {
  for (const argv of [[], ['--was'], ['--run'], ['--run', '../up'], ['--run', 'a,b'], ['--run', 'one', '--fresh'], ['--record', 'one'], ['--was', '--record', 'one', '--out', 'x'], ['--stub', 'x'], ['--record', 'one', '--out', 'x', 'y']]) {
    const dir = root();
    assert.equal(await main(argv, { env, root: dir, log: () => {} }), 2, argv.join(' '));
    assert.deepEqual(readdirSync(dir), []);
  }
});
