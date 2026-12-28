// Holding and scoring the trial (docs/plans/2026-12-28-staff-meeting-plan.md, Task 7). The models are fakes and the directories temporary; nothing here can make a call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { callKey } from '../../engine/rehearsal/cassette.ts';
import type { ChatRequest, Models, Tier } from '../../engine/system/model.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { situations } from '../../instances/divided-world/rehearsal/situations.ts';
import { AnswerLost, AnswerRejected, models as realModels } from '../../supabase/functions/_shared/models/index.ts';
import { main, parseArgs } from './meetings.ts';
import { rehearsalModels } from './models.ts';
import { agreedOf, CALL_TIMEOUT_MS, runTrial, writtenIn, scoreTrial, spentBefore, type TrialInput, type TrialReport } from './trial-run.ts';
import { stubModels } from './trial-stub.ts';
import { SETUPS, writePicks, type Pick } from './trial.ts';

globalThis.fetch = (async () => { throw new Error('no test reaches the network'); }) as typeof fetch;

const TIERS = instance.settings.modelTiers;
const two = situations.slice(0, 2);
const about = Object.fromEntries(two.map((s) => [s.key, `About ${s.key}.`]));
type Asked = ChatRequest & { readonly trial: { setup: string; situation: string; repeat: number } };

interface Hooks {
  before?: (r: Asked, record: Parameters<typeof stubModels>[1]) => Promise<void> | void;
  options?: (o: Parameters<typeof stubModels>[2]) => void;
}
/** The stand-in with a hook before each call, and the requests it was asked. */
function fake(hooks: Hooks = {}) {
  const asked: Asked[] = [];
  const live = ((env, record, options) => {
    hooks.options?.(options);
    const inner = stubModels(env, record, options);
    return { ...inner, chat: async (r: ChatRequest) => { asked.push(r as Asked); await hooks.before?.(r as Asked, record); return inner.chat(r); } } as Models;
  }) as typeof stubModels;
  return { live, asked };
}

function dirs() {
  const root = mkdtempSync(join(tmpdir(), 'trial-'));
  return { root, dir: join(root, 'cassette'), out: join(root, 'out'), end: () => rmSync(root, { recursive: true, force: true }) };
}
let clock = Date.parse('2027-01-01T00:00:00Z');
const input = (d: ReturnType<typeof dirs>, over: Partial<TrialInput> = {}): TrialInput & { lines: string[] } => {
  const lines: string[] = [];
  return { mode: 'record', capDollars: 40, dir: d.dir, out: d.out, pretend: true, live: stubModels, situations: two, about, repeats: 1, log: (l) => lines.push(l), now: () => clock++, sleep: async () => {}, lines, ...over };
};
const results = (r: TrialReport) => JSON.parse(readFileSync(join(r.dir, 'results.json'), 'utf8'));
const isTalk = (r: Asked): boolean => 'body' in (r.schema['properties'] as object);
const isSettled = (r: Asked): boolean => 'agreed' in (r.schema['properties'] as object);
const paid = (dir: string): number => readFileSync(join(dir, 'spend.jsonl'), 'utf8').split('\n').filter(Boolean).reduce((n, l) => n + JSON.parse(l).microdollars, 0);

test('each setup decides on its own tier, the talk stays light, and the adapter is given long enough for a long answer', async () => {
  const d = dirs();
  let timeout: number | undefined;
  const f = fake({ options: (o) => { timeout = o.timeoutMs; } });
  const report = await runTrial(input(d, { live: f.live }));
  assert.deepEqual([report.code, report.held, report.lost, report.planned], [0, 16, 0, 16]);
  assert.equal(timeout, CALL_TIMEOUT_MS);
  assert.ok(CALL_TIMEOUT_MS >= 5 * 60_000);
  for (const setup of SETUPS) {
    const mine = f.asked.filter((r) => r.trial.setup === setup.key);
    const talk = mine.filter(isTalk);
    assert.equal(talk.length > 0, setup.talk, setup.key);
    assert.ok([...talk, ...mine.filter(isSettled)].every((r) => r.tier === 'light'), setup.key);
    assert.deepEqual([...new Set(mine.filter((r) => !isTalk(r) && !isSettled(r)).map((r) => r.tier))], [setup.decides as Tier], setup.key);
    const meetings = new Set(mine.map((r) => `${r.trial.situation} ${r.trial.repeat}`)).size;
    assert.equal(mine.filter(isSettled).length, setup.talk ? meetings : 0, setup.key);
  }
  d.end();
});

test('the run\'s identity changes a call\'s key and never reaches the provider', async () => {
  const d = dirs();
  const request = { duty: 'meeting' as const, tier: 'light' as const, system: 's', messages: [{ role: 'user' as const, content: 'c' }], schema: { type: 'object', properties: {}, additionalProperties: false }, maxTokens: 9 };
  const hash = (t: string) => createHash('sha256').update(t).digest('hex');
  const key = (repeat: number) => callKey('chat', { ...request, trial: { setup: 'opus', situation: 'x', repeat } } as ChatRequest, TIERS.light, hash);
  assert.notEqual(key(0), key(1));
  assert.notEqual(key(0), callKey('chat', request, TIERS.light, hash));
  let body = '';
  const factory = rehearsalModels({ mode: 'record', dir: d.dir, cap: { dollars: 1 }, live: realModels, transport: (async (_u: unknown, init: RequestInit) => {
    body = String(init.body);
    return new Response(JSON.stringify({ model: TIERS.light, stop_reason: 'end_turn', content: [{ type: 'text', text: '{}' }], usage: { input_tokens: 1, output_tokens: 1, service_tier: 'standard' } }), { status: 200 });
  }) as typeof fetch });
  await factory(() => 'k', async () => {}, { tiers: TIERS, oldVoice: { window: 100, count: () => 1 } }).chat({ ...request, trial: { setup: 'opus', situation: 'x', repeat: 2 } } as ChatRequest);
  assert.ok(body.includes('max_tokens'));
  assert.ok(!body.includes('trial') && !body.includes('situation'), body);
  d.end();
});

test('a meeting far slower than the game\'s deadline keeps its talk, its decision and its closing post, and its time is counted', async () => {
  const d = dirs();
  const f = fake({ before: () => { clock += 100_000; } });
  const report = await runTrial(input(d, { live: f.live }));
  const run = results(report).runs.find((r: { setup: string }) => r.setup === 'haiku-talk');
  assert.ok(run.talk.turns.length >= 2);
  assert.ok(run.shown.closing);
  assert.equal(run.status, 'ok');
  assert.ok(run.talkMs > 130_000 && run.restMs > 130_000, `${run.talkMs} ${run.restMs}`);
  d.end();
});

const target = (r: Asked): boolean => r.trial.setup === 'sonnet' && r.trial.situation === two[0]!.key && r.trial.repeat === 0;

test('a call lost to transport holds the run again, and after three tries the run is not held until the command is run again', async () => {
  const d = dirs();
  let fails = 2;
  const once = fake({ before: (r) => { if (target(r) && fails-- > 0) throw new Error('fetch failed'); } });
  const first = await runTrial(input(d, { live: once.live }));
  assert.deepEqual([first.code, first.held, first.lost], [0, 16, 0]);
  d.end();

  const e = dirs();
  const down = fake({ before: (r) => { if (target(r)) throw new Error('fetch failed'); } });
  const waits: number[] = [];
  const i = input(e, { live: down.live, sleep: async (ms) => { waits.push(ms); } });
  const report = await runTrial(i);
  assert.deepEqual([report.code, report.held, report.lost], [1, 15, 1]);
  assert.equal(down.asked.filter(target).length, 3, 'three tries, one call each: the rest of a lost run is refused at once');
  assert.equal(waits.length, 2, 'a wait between tries, and none after the last');
  assert.ok(waits[0]! + waits[1]! >= 60_000, 'longer than a rate limit by the minute');
  assert.ok(!existsSync(join(report.dir, 'judge.html')));
  assert.equal(results(report).runs.length, 15);
  assert.ok(i.lines.some((l) => /again/.test(l)), i.lines.join('\n'));
  const again = fake();
  const resumed = await runTrial(input(e, { live: again.live }));
  assert.deepEqual([resumed.code, resumed.held], [0, 16]);
  assert.ok(again.asked.every(target), 'only the lost run is paid for');
  assert.ok(existsSync(join(resumed.dir, 'judge.html')) && existsSync(join(resumed.dir, 'key.json')));
  e.end();
});

test('an answer the repair refused is the model\'s own: the run is held, not tried again, and a replay gives the same refusal', async () => {
  const d = dirs();
  const moves = (r: Asked): boolean => target(r) && 'moves' in (r.schema['properties'] as object);
  const f = fake({ before: async (r, record) => {
    if (!moves(r)) return;
    await record({ duty: r.duty, staff: null, provider: 'stub', model: 'm', serviceTier: null, inputTokens: null, outputTokens: null, cacheReadTokens: null, cacheWrite5mTokens: null, cacheWrite1hTokens: null, gpuSeconds: null, costMicrodollars: 5, outcome: 'rejected', predicate: 'isList', trims: [], retries: 0, meeting: null, play: null });
    throw new AnswerRejected('not a list', 'isList');
  } });
  const report = await runTrial(input(d, { live: f.live }));
  assert.equal(report.held, 16);
  assert.equal(f.asked.filter(moves).length, 1);
  const none = fake();
  const replay = await runTrial(input(d, { live: none.live }));
  assert.equal(none.asked.length, 0, 'all replayed');
  assert.deepEqual(results(replay).runs, results(report).runs, 'the same words, cost and time');
  assert.equal(results(replay).seed, results(report).seed);
  assert.equal(readFileSync(join(replay.dir, 'judge.html'), 'utf8'), readFileSync(join(report.dir, 'judge.html'), 'utf8'));
  d.end();
});

test('the cap is never passed by calls in flight, stops the trial, holds across resumes and counts a paid answer that was lost', async () => {
  const d = dirs();
  // Every call costs as much as is held back for it, so a cap that let one too many start would be passed.
  const dear = ((env, record, options) => {
    const inner = stubModels(env, record, options);
    return { ...inner, chat: async (r: ChatRequest) => {
      await new Promise((done) => setImmediate(done));
      return stubModels(env, (row) => record({ ...row, costMicrodollars: 500_000 }), options).chat(r);
    } } as Models;
  }) as typeof stubModels;
  const i = input(d, { live: dear, capDollars: 3 });
  const report = await runTrial(i);
  assert.equal(report.code, 1);
  assert.equal(report.stopped, true);
  assert.ok(paid(d.dir) <= 3_000_000, String(paid(d.dir)));
  assert.ok(paid(d.dir) >= 2_000_000, String(paid(d.dir)));
  assert.ok(report.held < 16);
  assert.ok(i.lines.some((l) => /Stopped at the cap/.test(l)) && i.lines.some((l) => /pretend/.test(l)));
  const none = fake();
  await runTrial(input(d, { live: none.live, capDollars: 3 }));
  assert.equal(none.asked.length, 0, 'the same cap asks nothing more');
  const resumed = await runTrial(input(d));
  assert.deepEqual([resumed.code, resumed.held], [0, 16]);
  d.end();

  const e = dirs();
  const lossy = fake({ before: async (r, record) => {
    if (!target(r)) return;
    await record({ duty: r.duty, staff: null, provider: 'stub', model: 'm', serviceTier: null, inputTokens: null, outputTokens: null, cacheReadTokens: null, cacheWrite5mTokens: null, cacheWrite1hTokens: null, gpuSeconds: null, costMicrodollars: 7_000_000, outcome: 'rejected', predicate: 'answerArrived', trims: [], retries: 0, meeting: null, play: null });
    throw new AnswerLost();
  } });
  const lost = await runTrial(input(e, { live: lossy.live }));
  assert.equal(lost.lost, 1);
  const cassette = readdirSync(e.dir).filter((f) => f.endsWith('.json') && f !== 'seed.json').reduce((n, f) => n + JSON.parse(readFileSync(join(e.dir, f), 'utf8')).row.costMicrodollars, 0);
  assert.equal(spentBefore(e.dir), cassette + 21_000_000, 'three lost answers, in no cassette file');
  e.end();
});

test('a line cut short in the spend ledger is passed over, and the next line does not run into it', async () => {
  const d = dirs();
  const { appendFileSync, mkdirSync } = await import('node:fs');
  mkdirSync(d.dir, { recursive: true });
  appendFileSync(join(d.dir, 'spend.jsonl'), '{"microdollars":1000}\n{"microdo');
  assert.equal(spentBefore(d.dir), 1000);
  await runTrial(input(d, { capDollars: 0.6, situations: two.slice(0, 1) }));
  const lines = readFileSync(join(d.dir, 'spend.jsonl'), 'utf8').split('\n').filter(Boolean);
  assert.equal(lines.filter((l) => { try { JSON.parse(l); return false; } catch { return true; } }).length, 1, 'only the cut line');
  d.end();
});

test('a talk\'s list is cut to its bounds, and an entry that says nothing is left out', () => {
  assert.deepEqual(agreedOf({ agreed: [{ what: ' a ', done: true }, { what: '', done: false }, { what: 'b' }, ...Array(30).fill({ what: 'x'.repeat(300), done: false })] }).map((a) => a.what.length).slice(0, 2), [1, 200]);
  assert.equal(agreedOf({ agreed: Array(30).fill({ what: 'x', done: true }) }).length, 20);
  assert.deepEqual(agreedOf({ agreed: 'no' }), []);
});

test('a ruling on a player\'s request is shown under its thread\'s title, with what the Boss said', async () => {
  const d = dirs();
  const report = await runTrial(input(d, { situations: situations.filter((s) => s.key === 'request-pile'), about: { 'request-pile': 'A pile.' } }));
  const shown: string[] = results(report).runs.flatMap((r: { shown: { moves: string[] } }) => r.shown.moves);
  const rulings = shown.filter((m) => m.includes("a player's request in"));
  assert.ok(rulings.some((m) => /^The Boss turned down a player's request in "My Steel Chair bit", and said: "[^"]+\."$/.test(m)), rulings[0]);
  d.end();
});

test('no log line of a trial names a setup, and nothing shown holds an id', async () => {
  const d = dirs();
  const i = input(d);
  const report = await runTrial(i);
  for (const l of i.lines) for (const s of SETUPS) assert.ok(!new RegExp(`\\b${s.key}\\b`).test(l.replaceAll(d.root, '')), l);
  const shown = results(report).runs.flatMap((r: { shown: { moves: string[] } }) => r.shown.moves);
  assert.ok(shown.some((m: string) => /Needs \d+ new posts/.test(m)), 'a demand in words');
  for (const m of shown) assert.doesNotMatch(m, /[0-9a-f]{8}-[0-9a-f]{4}-/);
  d.end();
});

test('scoring reads the picks against the key, writes the reading page and refuses a line from another page', async () => {
  const d = dirs();
  const report = await runTrial(input(d));
  const ids = Object.keys(JSON.parse(readFileSync(join(report.dir, 'key.json'), 'utf8')).key);
  const lines: string[] = [];
  const log = (l: string) => lines.push(l);
  assert.equal(scoreTrial(report.dir, 'nothing to read', { log }), 2);
  assert.equal(scoreTrial(report.dir, writePicks({ zzzzz: 'left' }), { log }), 2);
  assert.ok(!existsSync(join(report.dir, 'reading.html')));
  assert.equal(scoreTrial(join(d.root, 'nowhere'), 'a=left', { log }), 2);
  const picks = Object.fromEntries(ids.slice(1).map((id) => [id, 'tie' as Pick]));
  assert.equal(scoreTrial(report.dir, writePicks(picks), { log }), 0);
  assert.ok(lines.some((l) => /1 of \d+ pairs have no pick/.test(l)));
  assert.ok(lines.some((l) => /rule chooses|stays/.test(l)));
  const page = readFileSync(join(report.dir, 'reading.html'), 'utf8');
  assert.ok(page.includes('pretend') && page.includes('haiku-talk-sonnet'));
  for (const model of Object.values(TIERS)) assert.ok(!page.includes(model));
  d.end();
});

test('the command takes trial with a mode and a lower cap, and score with a directory and picks', async () => {
  assert.deepEqual(parseArgs(['trial']), { ok: true, command: 'trial', mode: 'record', cap: 40 });
  assert.deepEqual(parseArgs(['trial', '--stub', '--cap', '5']), { ok: true, command: 'trial', mode: 'stub', cap: 5 });
  assert.deepEqual(parseArgs(['score', 'dir', 'a=left b=tie']), { ok: true, command: 'score', dir: 'dir', picks: 'a=left b=tie' });
  for (const [argv, says] of [[['trial', '--fresh'], /pay twice for what the cassette holds\.\n/], [['trial', '--cap', '41'], /only lower/], [['trial', '--cap'], /only lower/], [['trial', '--stub', '--offline'], /not several/], [['score', 'dir'], /line of picks/], [['check', '--cap', '1'], /Unknown flag --cap/]] as const) {
    const parsed = parseArgs(argv);
    assert.match(parsed.ok ? '' : parsed.error, says, argv.join(' '));
  }
  const lines: string[] = [];
  assert.equal(await main(['trial'], { env: {}, log: (l) => lines.push(l) }), 2);
  assert.match(lines[0]!, /ANTHROPIC_API_KEY/);
});

test('the judging page a trial writes calls each Boss by name and says nothing of the setups, the money or the key', async () => {
  const d = dirs();
  const report = await runTrial(input(d));
  const page = readFileSync(join(report.dir, 'judge.html'), 'utf8');
  const { runs } = results(report);
  for (const boss of new Set<string>(runs.map((r: { boss: string }) => r.boss))) {
    const { name } = instance.system.roster.find((p) => p.key === boss)!;
    assert.ok(page.includes(`The Boss: ${name}<`), name);
    assert.ok(!page.includes(`The Boss: ${boss}<`), boss);
  }
  for (const word of [...SETUPS.map((s) => s.key), 'haiku', 'key.json', 'seed', 'pretend', 'trial']) assert.ok(!page.toLowerCase().includes(word), word);
  assert.doesNotMatch(page, /\$\d/);
  d.end();
});

test('offline writes the pages again from what was paid for, asks nothing, and says so where something is missing', async () => {
  const d = dirs();
  const report = await runTrial(input(d));
  const silent = fake();
  const again = await runTrial(input(d, { mode: 'offline', live: silent.live }));
  assert.deepEqual([again.code, again.held, silent.asked.length], [0, 16, 0]);
  assert.equal(readFileSync(join(again.dir, 'judge.html'), 'utf8'), readFileSync(join(report.dir, 'judge.html'), 'utf8'));
  const gone = readdirSync(d.dir).find((f) => /^[0-9a-f]{64}\.json$/.test(f))!;
  rmSync(join(d.dir, gone));
  const short = await runTrial(input(d, { mode: 'offline', live: silent.live }));
  assert.equal(short.code, 1);
  assert.equal(silent.asked.length, 0);
  assert.ok(!existsSync(join(short.dir, 'judge.html')));
  d.end();
});

test('the words looked through for leaks are all the meeting wrote: a board it named, an order and a pitch, and not its record or its closing post, which is counted apart', () => {
  const payload = {
    moves: [{ kind: 'createBoard', params: { name: 'Aperture Annex', premise: 'Tests.' }, why: 'Because.', line: null }],
    bundles: [{ name: 'A bundle', parts: [{ kind: 'setRule', params: { value: 'cake' }, why: 'Part.' }] }], orders: [{ mod: 'm', order: 'Keep it.' }], points: [{ staff: 's', line: 'Say it.' }],
    requests: [{ id: 1, line: 'No.' }], pitch: { subject: 'Valves.', source_kind: 'feed', source_text: 'A headline nobody here wrote', source_url: 'somewhere else' }, minutes: 'Closing.', record: { notes: ['noted'] },
  };
  const words = writtenIn(payload);
  for (const w of ['Aperture Annex', 'Tests.', 'Because.', 'A bundle', 'cake', 'Part.', 'Keep it.', 'Say it.', 'No.', 'Valves.']) assert.ok(words.includes(w), w);
  for (const w of ['Closing.', 'noted', 'feed', 'A headline nobody here wrote', 'somewhere else']) assert.ok(!words.includes(w), w);
  assert.deepEqual(writtenIn({}), []);
});
