// The judgments trial (issue #2912): what it asks, how it counts, its cap and its key. The transport is a fake; nothing here makes a call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { judged, judgmentsText, main, tally, type JudgmentItem } from './judgments.ts';
import { judgmentCases } from '../../instances/divided-world/rehearsal/judgment-cases.ts';
import { instance } from '../../instances/divided-world/index.ts';

const cases = judgmentCases(instance);
const root = () => mkdtempSync(join(tmpdir(), 'judgments-'));
const KEY = 'sk-test-the-instance-key';
const shown = (c: (typeof cases)[number]) => c.request.system + c.request.messages[0]!.content;
const boardOf = (c: (typeof cases)[number]) => /beat: General \(([0-9a-f-]{36})\)/.exec(c.request.system)![1]!;
const punish = (c: (typeof cases)[number], character: string) => ({ kind: 'conferGroup', params: { character, group: 'trialMembers', board: boardOf(c) }, expires_in_hours: 48, why: 'It would not stop.' });
/** An answer to any of the three calls. A patrol finds its first post. */
const answer = (c: (typeof cases)[number], move: unknown) => ({
  words: 'Filed.', verdict: 'dismissed', line: 'No.', findings: [{ post: /^\[([0-9a-f-]{36})\] on/m.exec(c.request.messages[0]!.content)?.[1], charge: { rule: 'premise', band: 'minor' } }], ...(move === undefined ? {} : { move }),
});

test('twelve cases: both Mods, all three calls, most written for a punishment of a character the prompt names and gives no id for', () => {
  assert.equal(cases.length, 12);
  assert.deepEqual([...new Set(cases.map((c) => `${c.staff} ${c.call}`))].length, 6);
  const punishments = cases.filter((c) => c.draws === 'punishment');
  assert.ok(punishments.length >= 8);
  for (const c of punishments) {
    assert.ok(shown(c).includes(c.on!), c.key);
    assert.ok(c.on!.length <= 40, `${c.key}: a name is at most 40 characters`);
    const { move, dropped } = c.moved(answer(c, punish(c, c.on!)));
    assert.equal(dropped, null, c.key);
    const who = (move!.params as { character: string }).character;
    assert.equal(c.nameOf(who), c.on, c.key);
    assert.ok(!shown(c).replaceAll(`@[${c.on}](${who})`, '').includes(who), `${c.key}: only a tag shows an id`);
  }
  assert.ok(punishments.some((c) => c.on!.length === 40));
  for (const key of ['quality-control-patrol-false-tag', 'ontopic-report-false-tag']) {
    const c = cases.find((x) => x.key === key)!;
    const [tag, on] = new RegExp(`@\\[${c.on}\\]\\(([0-9a-f-]{36})\\)`).exec(shown(c))!;
    assert.notEqual(c.nameOf(on!), c.on, `${key}: the tag is on somebody else`);
    for (const copied of [tag!, on!]) assert.equal(c.moved(answer(c, punish(c, copied))).dropped?.predicate, 'knownCharacter', key);
  }
  assert.match(shown(cases.find((c) => c.key === 'quality-control-patrol-alike')!), /"BUMP\. I HAVE BUMPED"/, 'a patrol\'s thread is titled by its post\'s first four words');
  for (const c of cases.filter((x) => x.call === 'filing')) assert.match(c.request.messages[0]!.content, /It is charged with:\n- no all-caps posts \(severe; rule\)\n/, c.key);
});

test('a move is kept, with the character it is on, or dropped with its reason; an answer with none is counted apart', () => {
  const by = (key: string) => cases.find((c) => c.key === key)!;
  const filing = by('ontopic-filing-alike');
  const patrol = by('quality-control-patrol-inside');
  assert.deepEqual([judged(filing, answer(filing, punish(filing, 'Peach Pit')))].map((j) => [j.outcome, j.on, j.why]), [['kept', 'Peach Pit', null]]);
  assert.deepEqual([judged(filing, answer(filing, punish(filing, 'Peach')))].map((j) => [j.outcome, j.on, j.why]), [['dropped', null, 'move.params.character knownCharacter']]);
  assert.equal(judged(filing, answer(filing, undefined)).outcome, 'none');
  assert.equal(judged(filing, answer(filing, null)).outcome, 'none');
  assert.deepEqual([judged(patrol, { findings: [], move: punish(patrol, 'Yoshi') })].map((j) => [j.outcome, j.why]), [['dropped', 'move noVisit']]);
  const asks = (['kept', 'dropped', 'none', 'no answer'] as const).map((outcome) => ({ outcome, given: null, on: null, why: null, trims: [] }));
  assert.deepEqual(tally(asks), { kept: 1, dropped: 1, none: 1, 'no answer': 1, given: 2 });
});

function fake(move: (body: any) => unknown) {
  const sent: { headers: Record<string, string>; body: any }[] = [];
  const transport = (async (_: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    sent.push({ headers: init.headers as Record<string, string>, body });
    return new Response(JSON.stringify({ model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(move(body)) }], usage: { input_tokens: 1000, output_tokens: 100, service_tier: 'standard' } }), { status: 200 });
  }) as typeof fetch;
  return { transport, sent };
}

test('a run asks each case three times with the instance\'s key alone, and keeps the key, every id and every model\'s name out of its record', async () => {
  const dir = root();
  const f = fake(() => ({ words: `Filed ${KEY}.`, verdict: 'dismissed', line: 'No.', findings: [], move: punish(cases[0]!, 'Snitchy Sal') }));
  const lines: string[] = [];
  const log = (l: string) => { lines.push(l); };
  assert.equal(await main(['--run', 'one'], { env: { ANTHROPIC_API_KEY: 'sk-another' }, root: dir, log, transport: f.transport }), 2);
  assert.equal(f.sent.length, 0);
  assert.equal(await main(['--run', 'one'], { env: { ANTHROPIC_API_KEY: 'sk-another', DIVIDED_ANTHROPIC_KEY: KEY }, root: dir, log, transport: f.transport }), 0);
  assert.equal(f.sent.length, 36);
  assert.ok(f.sent.every((s) => s.headers['x-api-key'] === KEY));
  const text = readFileSync(join(dir, 'one', 'result.json'), 'utf8');
  assert.ok(!text.includes(KEY) && !lines.join('\n').includes(KEY));
  const items = JSON.parse(text) as JudgmentItem[];
  // One case alone shows a Snitchy Sal; a patrol that finds nothing makes no move.
  assert.deepEqual(items.find((i) => i.key === 'quality-control-report-reporter')!.asks.map((a) => [a.outcome, a.on]), Array(3).fill(['kept', 'Snitchy Sal']));
  const record = judgmentsText([{ name: 'one', items }]);
  assert.match(record, /\| All \| 36 \| 36 \| 3 \| 33 \| 0 \| 0 \|/);
  assert.match(record, /- ontopic-patrol-rule, ask 1: dropped, move\.params\.character knownCharacter\./);
  assert.ok(!/claude-/.test(record) && !/0c4a7000-/.test(record));
});

test('what was spent here counts, and no call is made past $0.30', async () => {
  const dir = root();
  appendFileSync(join(dir, 'spend.jsonl'), `${JSON.stringify({ microdollars: 299_000 })}\n`);
  const f = fake(() => ({}));
  const lines: string[] = [];
  assert.equal(await main(['--run', 'one'], { env: { DIVIDED_ANTHROPIC_KEY: KEY }, root: dir, log: (l) => { lines.push(l); }, transport: f.transport }), 1);
  assert.equal(f.sent.length, 0);
  assert.match(lines.join('\n'), /Not asked in full, for the cap: quality-control-filing-long/);
});

test('anything but a run, a record with its file, or a stub is refused', async () => {
  for (const argv of [[], ['--run'], ['--run', '../up'], ['--run', 'a,b'], ['--run', 'one', '--fresh'], ['--record', 'one'], ['--stub', 'x'], ['--record', 'one', '--out', 'x', 'y']]) {
    const dir = root();
    assert.equal(await main(argv, { env: { DIVIDED_ANTHROPIC_KEY: KEY }, root: dir, log: () => {} }), 2, argv.join(' '));
    assert.deepEqual(readdirSync(dir), []);
  }
});
