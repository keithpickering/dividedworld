// The rulings trial (issue #2910): what it asks, how it counts, its cap and its key. The transport is a fake; nothing here makes a call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { main, ruled, rulingsText, tally, type RulingItem } from './rulings.ts';
import { passAsk } from './passes.ts';
import { rulingCases } from '../../instances/divided-world/rehearsal/ruling-cases.ts';
import { instance } from '../../instances/divided-world/index.ts';

const cases = rulingCases(instance);
const root = () => mkdtempSync(join(tmpdir(), 'rulings-'));
const KEY = 'sk-test-the-instance-key';
const move = { kind: 'moveThread', params: { board: cases[0]!.ruling!.facts.mod!.beat[1] }, expires_in_hours: 0, why: 'It fits.' };

function fake(request: unknown) {
  const sent: { headers: Record<string, string>; body: any }[] = [];
  const transport = (async (_: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    sent.push({ headers: init.headers as Record<string, string>, body });
    return new Response(JSON.stringify({ model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ choice: 'reply', words: 'Noted.', request }) }], usage: { input_tokens: 1000, output_tokens: 100, service_tier: 'standard' } }), { status: 200 });
  }) as typeof fetch;
  return { transport, sent };
}

test('fourteen requests: two Mods offered the punishment groups and a pass, the Boss every board and no pass, and some turns with two posts to answer', () => {
  assert.equal(cases.length, 14);
  assert.ok(cases.filter((c) => c.input.read!.answered.length === 2).length >= 3);
  for (const c of cases) {
    const { system, schema } = passAsk(c);
    const properties = (schema as any).properties;
    const kinds: string[] = properties.request.properties.move.properties.kind.enum;
    const boss = c.staff === instance.system.firstBoss;
    assert.equal(c.ruling!.facts.office, boss ? 'boss' : 'mod', c.key);
    assert.equal(kinds.includes('conferGroup'), !boss, c.key);
    assert.equal(kinds.includes('createBoard'), boss, c.key);
    assert.equal(Boolean(properties.choice), !boss, c.key);
    assert.equal(system.includes('video-games ('), boss, c.key);
    assert.equal(system.includes('trialMembers (Trial Members)'), !boss, c.key);
  }
});

test('a grant that holds is kept in either office, with the ids behind the names its prompt lists', () => {
  const granted = (key: string, given: object) => {
    const c = cases.find((x) => x.key === key)!;
    return ruled(c, { choice: 'reply', words: 'Granted.', request: { reply: String(c.posts.length), ruling: 'fulfill', move: given } }, instance);
  };
  const say = (kind: string, params: object, hours = 0) => ({ kind, params, expires_in_hours: hours, why: 'They asked.' });
  assert.equal(granted('quality-control-punish-asked', say('conferGroup', { character: 'Goomba Gary', group: 'trialMembers', board: 'General' }, 48)).outcome, 'kept');
  assert.equal(granted('quality-control-move', say('moveThread', { board: 'Arts & Crafts' })).outcome, 'kept');
  assert.equal(granted('fangame-move', say('moveThread', { board: 'arts-crafts' })).outcome, 'kept');
  assert.equal(granted('fangame-move', say('mergeBoard', { board: 'video-games', into: 'arts-crafts' })).outcome, 'kept');
  assert.equal(granted('fangame-move', say('moveThread', { board: 'nowhere' })).outcome, 'confer');
});

test('each prompt lists every board under an id of its own, and says how the persona announces and how long a move may last', () => {
  for (const c of cases) {
    const { system } = passAsk(c);
    const boards = c.ruling!.facts.boards!;
    assert.equal(new Set(boards.map((b) => b.id)).size, boards.length, c.key);
    for (const b of boards) assert.ok(system.includes(`${b.name} (${b.id})`), `${c.key}: ${b.name}`);
    const boss = c.staff === instance.system.firstBoss;
    const days = boss ? instance.settings.moveExpiryMostDays : instance.settings.modBots.ruleDaysMost;
    assert.ok(system.includes(`from ${instance.settings.moveExpiryLeastHours} to ${days * 24}`), c.key);
    const { announcing } = instance.system.roster.find((p) => p.key === c.staff)!;
    if (announcing !== undefined) assert.ok(system.includes(announcing), c.key);
  }
  assert.ok(cases.some((c) => instance.system.roster.find((p) => p.key === c.staff)!.announcing !== undefined));
});

test('a decision is kept, passed up or dropped, each with its reason; an answer with none is counted apart', () => {
  const [one, two] = [cases.find((c) => c.key === 'quality-control-move')!, cases.find((c) => c.key === 'quality-control-move-of-two')!];
  const said = (c: typeof one, request: unknown) => { const r = ruled(c, { choice: 'reply', words: 'Noted.', request }, instance); return [r.outcome, r.why]; };
  assert.deepEqual(said(one, { reply: '3', ruling: 'fulfill', move }), ['kept', null]);
  assert.deepEqual(said(one, { reply: '1', ruling: 'reject' }), ['kept', null]);
  assert.deepEqual(said(one, { reply: '3', ruling: 'fulfill', move: { ...move, why: '' } }), ['confer', 'request.move.why nonEmpty']);
  assert.deepEqual(said(two, { reply: '1', ruling: 'reject' }), ['dropped', 'request.reply answering']);
  assert.deepEqual(said(one, undefined), ['none', null]);
  assert.deepEqual([ruled(one, { choice: 'pass', words: '' }, instance).outcome, ruled(one, { choice: 'reply', words: '', request: { reply: '3', ruling: 'reject' } }, instance).outcome], ['passed', 'dropped']);
  const asks = [['kept'], ['confer'], ['dropped'], ['none']].map(([outcome]) => ({ outcome, given: null, why: null, trims: [], words: '' }) as never);
  assert.deepEqual(tally(asks), { kept: 1, confer: 1, dropped: 1, none: 1, passed: 0, 'no answer': 0, given: 3 });
});

test('a run asks each request three times with the instance\'s key alone, reads the answers back, and keeps the key out of its result', async () => {
  const dir = root();
  const f = fake({ reply: `#3 ${KEY}`, ruling: 'reject' });
  const lines: string[] = [];
  const env = { ANTHROPIC_API_KEY: 'sk-another', DIVIDED_ANTHROPIC_KEY: KEY };
  const log = (l: string) => { lines.push(l); };
  assert.equal(await main(['--run', 'one'], { env: { ANTHROPIC_API_KEY: 'sk-another' }, root: dir, log, transport: f.transport }), 2);
  assert.equal(f.sent.length, 0);
  assert.equal(await main(['--run', 'one'], { env, root: dir, log, transport: f.transport }), 0);
  assert.equal(f.sent.length, 42);
  assert.ok(f.sent.every((s) => s.headers['x-api-key'] === KEY));
  const text = readFileSync(join(dir, 'one', 'result.json'), 'utf8');
  assert.ok(!text.includes(KEY) && !lines.join('\n').includes(KEY));
  const items = JSON.parse(text) as RulingItem[];
  assert.deepEqual(items.map((i) => i.asks.map((a) => a.outcome)), cases.map((c) => Array(3).fill(c.input.read!.answered.length === 1 ? 'kept' : 'dropped')));
  const record = rulingsText([{ name: 'one', items }]);
  assert.match(record, /\| All \| 42 \| 42 \| 27 \| 0 \| 15 \| 0 \| 0 \| 0 \|/);
  assert.match(record, /- quality-control-move-of-two, ask 1: dropped, request\.reply answering\./);
  assert.ok(!/claude-/.test(record));
});

test('what was spent here counts, and no call is made past $0.30', async () => {
  const dir = root();
  appendFileSync(join(dir, 'spend.jsonl'), `${JSON.stringify({ microdollars: 299_000 })}\n`);
  const f = fake(undefined);
  assert.equal(await main(['--run', 'one'], { env: { DIVIDED_ANTHROPIC_KEY: KEY }, root: dir, log: () => {}, transport: f.transport }), 1);
  assert.equal(f.sent.length, 0);
});

test('anything but a run, a record with its file, or a stub is refused', async () => {
  for (const argv of [[], ['--run'], ['--run', '../up'], ['--run', 'a,b'], ['--run', 'one', '--fresh'], ['--record', 'one'], ['--stub', 'x'], ['--record', 'one', '--out', 'x', 'y']]) {
    const dir = root();
    assert.equal(await main(argv, { env: { DIVIDED_ANTHROPIC_KEY: KEY }, root: dir, log: () => {} }), 2, argv.join(' '));
    assert.deepEqual(readdirSync(dir), []);
  }
});
