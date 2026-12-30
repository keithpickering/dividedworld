// The trial of a meeting's rulings on requests (issue #2919): what it asks, how it counts, its cap and its key. The transport is a fake; nothing here makes a call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ANSWER_TOKENS, askedOf, main, requestsText, ruled, tally, type MeetingItem } from './requests.ts';
import { spentMicrodollars } from './passes.ts';
import { requestCases } from '../../instances/divided-world/rehearsal/request-cases.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { partAsk } from '../../engine/system/meeting.ts';

const cases = await askedOf(requestCases, instance);
const root = () => mkdtempSync(join(tmpdir(), 'requests-'));
const KEY = 'sk-test-the-instance-key';
const BLANK = { thread: '', board: '', into: '', name: '', premise: '' };
const grant = (id: number, params: object, kind = 'moveThread') => ({ id, ruling: 'fulfill', line: 'Granted.', move: { kind, params: { ...BLANK, ...params }, expires_in_hours: 0, why: 'They asked.' } });

function fake(answer: (body: any) => Response | unknown) {
  const sent: { headers: Record<string, string>; body: any }[] = [];
  const transport = (async (_: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    sent.push({ headers: init.headers as Record<string, string>, body });
    const given = answer(body);
    if (given instanceof Response) return given;
    return new Response(JSON.stringify({ model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ requests: given }) }], usage: { input_tokens: 1000, output_tokens: 100, service_tier: 'standard' } }), { status: 200 });
  }) as typeof fetch;
  return { transport, sent };
}
const idsIn = (body: any): number[] => [...body.messages[0].content.matchAll(/^Request (\d+) in "/gm)].map((m) => Number(m[1]));

test('each meeting is asked its staff part as the meeting asks it, on the strong tier, with five requests shown whole, two of them to move their own thread', () => {
  assert.equal(new Set(cases.map((c) => c.case.boss)).size, 3);
  assert.ok(cases.every((c) => c.case.boss !== instance.system.firstBoss));
  for (const { case: c, request } of cases) {
    assert.deepEqual([request.tier, request.maxTokens, request.staff, request.messages.map((m) => m.role).join()], ['strong', ANSWER_TOKENS, c.boss, 'user,assistant,user,assistant,user'], c.key);
    assert.equal(request.messages.at(-1)!.content, partAsk('staff', { successor: false, bundle: true }));
    assert.equal(request.messages[1]!.content, '{"moves":[]}');
    assert.deepEqual(idsIn(request), Object.keys(c.why).map(Number), c.key);
    assert.deepEqual([Object.values(c.why).filter((w) => w.startsWith('Move this thread')).length, Object.values(c.why).filter((w) => w.startsWith('Worth refusing')).length], [2, 1], c.key);
    for (const r of (c.situation.digest['requests'] as { list: { body: string; thread: string }[] }).list) {
      assert.ok(request.messages[0]!.content.includes(`> ${r.body}`));
      assert.ok(!request.messages[0]!.content.includes(r.thread), 'a request\'s thread is shown by no id');
    }
  }
});

test('each written request waits from a time that can be read until a later one', () => {
  for (const c of requestCases) for (const r of (c.situation.digest['requests'] as { list: { id: number; at: string; lapsesAt: string }[] }).list) assert.ok(Date.parse(r.at) < Date.parse(r.lapsesAt), `${c.key} ${r.id}: ${r.at} to ${r.lapsesAt}`);
});

test('a grant is kept, or turned into a refusal with its reason; a refusal of the Boss\'s, a ruling dropped and a request left out are each counted apart', async () => {
  const c = requestCases[0]!;
  const [move, create, rename, help, last] = Object.keys(c.why).map(Number) as [number, number, number, number, number];
  const read = await ruled(c, { requests: [grant(move, { board: 'Arts & Crafts' }), grant(create, { board: 'Nowhere' }), { id: rename, ruling: 'maybe', line: '' }, { id: help, ruling: 'reject', line: 'No.' }] }, instance);
  assert.deepEqual(read.map((r) => [r.id, r.outcome, r.kind, r.why]), [
    [move, 'kept', 'moveThread', null], [create, 'refused', 'moveThread', 'move.params.board atLeast(36)'], [rename, 'dropped', null, 'ruling oneOf(fulfill, reject)'], [help, 'rejected', null, null], [last, 'none', null, null],
  ]);
  assert.deepEqual(tally(read), { kept: 1, refused: 1, rejected: 1, dropped: 1, none: 1, 'no answer': 0, grants: 2 });
  assert.deepEqual((await ruled(c, { requests: 'none' }, instance)).map((r) => r.outcome), Array(5).fill('none'));
  assert.equal((await ruled(c, { requests: [{ id: move, ruling: 'fulfill', line: 'Yes.' }] }, instance))[0]!.why, 'move required');
});

test('a run asks each meeting once with the instance\'s key alone, holds it again with the answer, and keeps the key out of its result', async () => {
  const dir = root();
  const f = fake((body) => idsIn(body).map((id) => ({ ...grant(id, { board: 'General' }), line: `Granted ${KEY}` })));
  const lines: string[] = [];
  const log = (l: string) => { lines.push(l); };
  assert.equal(await main(['--run', 'one'], { env: { ANTHROPIC_API_KEY: 'sk-another' }, root: dir, log, transport: f.transport }), 2);
  assert.equal(f.sent.length, 0);
  assert.equal(await main(['--run', 'one'], { env: { ANTHROPIC_API_KEY: 'sk-another', DIVIDED_ANTHROPIC_KEY: KEY }, root: dir, log, transport: f.transport }), 0);
  assert.equal(f.sent.length, 3);
  assert.ok(f.sent.every((s) => s.headers['x-api-key'] === KEY && s.body.max_tokens === ANSWER_TOKENS));
  const text = readFileSync(join(dir, 'one', 'result.json'), 'utf8');
  assert.ok(!text.includes(KEY) && !lines.join('\n').includes(KEY));
  const items = JSON.parse(text) as MeetingItem[];
  // A thread already on General is not moved there.
  const on = (id: number) => requestCases.flatMap((c) => (c.situation.digest['requests'] as { list: { id: number; boardName: string }[] }).list).find((r) => r.id === id)!.boardName;
  for (const r of items.flatMap((i) => i.rulings)) assert.deepEqual([r.outcome, r.why], on(r.id) === 'General' ? ['refused', 'move.params.board notAlreadyThere'] : ['kept', null], `${r.id}`);
  const record = requestsText([{ name: 'one', items }]);
  const lost = items.flatMap((i) => i.rulings).filter((r) => r.outcome === 'refused').length;
  assert.ok(lost > 0 && record.includes(`| All | 15 | 15 | ${15 - lost} | ${lost} | 0 | 0 | 0 | 0 |`), record.slice(0, 900));
  assert.match(record, /- ontopic-five, request 41: refused, move\.params\.board notAlreadyThere\./);
  assert.ok(!/claude-/.test(record));
});

test('each call is sent once and no more, and no call is made past $0.30', async () => {
  const dir = root();
  const busy = fake(() => new Response('{"error":{"type":"overloaded_error"}}', { status: 529 }));
  assert.equal(await main(['--run', 'busy'], { env: { DIVIDED_ANTHROPIC_KEY: KEY }, root: dir, log: () => {}, transport: busy.transport }), 1);
  assert.equal(busy.sent.length, 3, 'one send for each meeting, though the adapter would retry');
  assert.equal(spentMicrodollars(dir), 0);
  assert.ok(readFileSync(join(dir, 'busy', 'result.json'), 'utf8').includes('answered 529'), 'the record says why there is no answer');
  appendFileSync(join(dir, 'spend.jsonl'), `${JSON.stringify({ microdollars: 200_000 })}\n`);
  const f = fake(() => []);
  const lines: string[] = [];
  assert.equal(await main(['--run', 'two'], { env: { DIVIDED_ANTHROPIC_KEY: KEY }, root: dir, log: (l) => { lines.push(l); }, transport: f.transport }), 1);
  assert.equal(f.sent.length, 0);
  assert.ok(lines.at(-1)!.startsWith('Not asked, for the cap: ontopic-five, coolguy-five, quality-control-five'), lines.join('\n'));
  assert.deepEqual(readdirSync(join(dir, 'two')), ['result.json']);
});

test('an unknown flag prints the usage and asks nothing; --stub says what one call holds', async () => {
  const lines: string[] = [];
  const log = (l: string) => { lines.push(l); };
  assert.equal(await main(['--live'], { root: root(), log }), 2);
  assert.match(lines[0]!, /^Usage: npm run requests/);
  assert.equal(await main(['--stub'], { root: root(), log }), 0);
  const held = Number(/one call is \$(0\.\d+)/.exec(lines[1]!)![1]);
  assert.ok(held > 0.1 && held < 0.2, lines[1]);
});
