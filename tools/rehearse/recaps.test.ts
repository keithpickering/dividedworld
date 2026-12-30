// The recaps trial (issue #2920): what it asks, how it counts, its cap and its key. The transport is a fake; nothing here makes a call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { judged, main, recapsText, tally, writtenDays, type RecapItem, type WrittenDay } from './recaps.ts';

const days = await writtenDays();
const root = () => mkdtempSync(join(tmpdir(), 'recaps-'));
const KEY = 'sk-test-the-instance-key';
const by = (key: string): WrittenDay => days.find((d) => d.case.key === key)!;
const promptOf = (d: WrittenDay) => d.request.messages[0]!.content;
const answer = (over: object = {}) => ({ entry: { items: [], feeling: 'Fine.' }, stance: 'shrug', reason: 'So.', profile: { interests: [], favorites: [], mood: 'm', signature: '' }, ...over });

test('four personas\' days, each with a stranger in it, whose id the prompt never shows but in a tag, beside characters it holds', () => {
  assert.equal(new Set(days.map((d) => d.case.staff)).size, 4);
  for (const d of days) {
    assert.equal(d.request.duty, 'recap');
    assert.equal(d.request.tier, 'steady');
    const held = new Set([...d.memory.opinions, ...d.memory.grudges].map((e) => d.nameOf(e.character)));
    const said = [...d.case.answers, ...(d.case.beside ?? []), ...(d.case.cards ?? [])].map(([name]) => name);
    const strangers = said.filter((n) => !held.has(n));
    assert.ok(strangers.length > 0 && held.size > 0, d.case.key);
    for (const n of strangers) assert.ok(promptOf(d).includes(n) && !promptOf(d).includes(d.idOf(n)), `${d.case.key}: ${n}`);
  }
  assert.match(promptOf(by('false-tag')), /@\[Bowser Baker\]/);
  assert.match(promptOf(by('card')), /\[Lakitu Lou tuned this post to static/);
});

test('what an answer gives is counted kept, on whom and whether they are new, or dropped with its reason', async () => {
  const d = by('alike');
  const j = await judged(d, answer({
    changes: { opinions: [{ character: 'Goomba Gary', score: 4, note: 'Read it all.' }, { character: 'Goomba', score: 1, note: 'Who?' }], grudges: [{ character: 'Goomba Garry', note: 'Tore it up.' }], dropOpinions: ['Koopa Kurt', 'Peach'] },
    profile: { interests: [], favorites: ['Nobody', 'Toadette Tess', 'Goomba Gary'], mood: 'm', signature: '' },
  }));
  assert.equal(j.outcome, 'written');
  assert.deepEqual(j.named.map((n) => [n.kind, n.given, n.kept, n.on, n.isNew, n.why]), [
    ['opinion', 'Goomba Gary', true, 'Goomba Gary', true, null],
    ['opinion', 'Goomba', false, null, false, 'publicCharacter'],
    ['grudge', 'Goomba Garry', true, 'Goomba Garry', true, null],
    ['let go', 'Koopa Kurt', false, null, false, 'not held, or past the most changes'],
    ['let go', 'Peach', false, null, false, 'not held, or past the most changes'],
    ['favorite', 'Nobody', false, null, false, 'publicCharacter'],
    ['favorite', 'Toadette Tess', true, 'Toadette Tess', false, null],
    ['favorite', 'Goomba Gary', true, 'Goomba Gary', true, null],
  ]);
  assert.deepEqual(tally(j.named), { given: 8, kept: 4, dropped: 4, keptNew: 3 });
  const twice = await judged(d, answer({
    changes: { grudges: [{ character: 'Peach', note: 'The same.' }, { character: 'Goomba Garry', note: 'The same.' }] }, profile: { interests: [], favorites: ['Goomba Gary', 'Goomba Gary', 'Toadette Tess'], mood: 'm', signature: '' },
  }));
  assert.deepEqual(twice.named.map((n) => n.on), [null, 'Goomba Garry', 'Goomba Gary', 'Goomba Gary', 'Toadette Tess'], 'a repeat or a like note is not taken for another');
  const gone = await judged(d, answer({ changes: { dropOpinions: ['Koopa Kurt'] } }));
  assert.deepEqual(gone.named.map((n) => [n.kept, n.on, n.isNew]), [[true, 'Koopa Kurt', false]]);
  const cast = await judged(by('card'), answer({ changes: { grudges: [{ character: 'Lakitu Lou', note: 'My board!' }] } }));
  assert.deepEqual(cast.named.map((n) => [n.kept, n.on, n.isNew]), [[true, 'Lakitu Lou', true]]);
  assert.equal((await judged(d, { stance: 'shrug' })).outcome.split(',')[0], 'failed');
});

function fake(value: unknown, status = 200) {
  const sent: { headers: Record<string, string>; body: any }[] = [];
  const transport = (async (_: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    sent.push({ headers: init.headers as Record<string, string>, body });
    return new Response(JSON.stringify({ model: body.model, stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(value) }], usage: { input_tokens: 1000, output_tokens: 100, service_tier: 'standard' } }), { status });
  }) as typeof fetch;
  return { transport, sent };
}

test('a run asks each day twice with the instance\'s key alone, and keeps the key, every id and every model\'s name out of its record', async () => {
  const dir = root();
  const f = fake(answer({ reason: `So, ${KEY}.`, changes: { grudges: [{ character: 'Wiggler Wes', note: 'Trains.' }] } }));
  const lines: string[] = [];
  const log = (l: string) => { lines.push(l); };
  assert.equal(await main(['--run', 'one'], { env: { ANTHROPIC_API_KEY: 'sk-another' }, root: dir, log, transport: f.transport }), 2);
  assert.equal(f.sent.length, 0);
  assert.equal(await main(['--run', 'one'], { env: { ANTHROPIC_API_KEY: 'sk-another', DIVIDED_ANTHROPIC_KEY: KEY }, root: dir, log, transport: f.transport }), 0);
  assert.equal(f.sent.length, 8);
  assert.ok(f.sent.every((s) => s.headers['x-api-key'] === KEY));
  assert.match(lines.at(-1)!, /^8 given: 2 kept \(0 of somebody new\), 6 dropped\. 8 of 8 recaps written\./);
  const text = readFileSync(join(dir, 'one', 'result.json'), 'utf8');
  assert.ok(!text.includes(KEY) && !lines.join('\n').includes(KEY));
  const record = recapsText([{ name: 'one', items: JSON.parse(text) as RecapItem[] }], days);
  assert.match(record, /\| All \| 8 \| 2 \| 0 \| 6 \|/);
  assert.match(record, /- alike, ask 1: grudge of "Wiggler Wes", publicCharacter\./);
  assert.ok(!/claude-/.test(record) && !/0c4a8000-/.test(record));
});

test('a call is sent once: one the provider could not answer is not sent again', async () => {
  const dir = root();
  const f = fake({}, 529);
  const lines: string[] = [];
  assert.equal(await main(['--run', 'one'], { env: { DIVIDED_ANTHROPIC_KEY: KEY }, root: dir, log: (l) => { lines.push(l); }, transport: f.transport }), 1);
  assert.equal(f.sent.length, 8);
  assert.match(lines.at(-1)!, /0 of 8 recaps written/);
});

test('what was spent here counts, and no call is made past $0.30', async () => {
  const dir = root();
  appendFileSync(join(dir, 'spend.jsonl'), `${JSON.stringify({ microdollars: 299_000 })}\n`);
  const f = fake({});
  const lines: string[] = [];
  assert.equal(await main(['--run', 'one'], { env: { DIVIDED_ANTHROPIC_KEY: KEY }, root: dir, log: (l) => { lines.push(l); }, transport: f.transport }), 1);
  assert.equal(f.sent.length, 0);
  assert.match(lines.join('\n'), /Not asked in full, for the cap: alike, false-tag, card, crowded/);
});

test('anything but a run, a record with its file, or a stub is refused', async () => {
  for (const argv of [[], ['--run'], ['--run', '../up'], ['--run', 'a,b'], ['--run', 'one', '--fresh'], ['--record', 'one'], ['--stub', 'x'], ['--record', 'one', '--out', 'x', 'y']]) {
    const dir = root();
    assert.equal(await main(argv, { env: { DIVIDED_ANTHROPIC_KEY: KEY }, root: dir, log: () => {} }), 2, argv.join(' '));
    assert.deepEqual(readdirSync(dir), []);
  }
});
