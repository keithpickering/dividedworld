// Holding and scoring the second trial (docs/plans/2026-12-29-talk-before-opus-plan.md, Task 1): the stand-in through the real runner. Nothing here can make a call.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ChatRequest, Models } from '../../engine/system/model.ts';
import { instance } from '../../instances/divided-world/index.ts';
import { situations } from '../../instances/divided-world/rehearsal/situations.ts';
import { TransportFailure } from '../../supabase/functions/_shared/models/transport.ts';
import { main, parseArgs } from './meetings.ts';
import { CALL_HOLD_MICRODOLLARS, runTrial, scoreTrial, type TrialInput, type TrialReport } from './trial-run.ts';
import { stubModels } from './trial-stub.ts';
import { SETUPS, writePicks, type Pick } from './trial.ts';

globalThis.fetch = (async () => { throw new Error('no test reaches the network'); }) as typeof fetch;

type Asked = ChatRequest & { readonly trial: { name?: string; setup: string; situation: string; repeat: number } };

/** The stand-in with a hook before each call, and the requests it was asked. */
function fake(before: (r: Asked) => Promise<void> | void = () => {}) {
  const asked: Asked[] = [];
  const live = ((env, record, options) => {
    const inner = stubModels(env, record, options);
    return { ...inner, chat: async (r: ChatRequest) => { asked.push(r as Asked); await before(r as Asked); return inner.chat(r); } } as Models;
  }) as typeof stubModels;
  return { live, asked };
}
/** Every call costs as much as is held back for it, so a cap that let one too many start would be passed. */
const dear = ((env, record, options) => {
  const inner = stubModels(env, record, options);
  return { ...inner, chat: async (r: ChatRequest) => {
    await new Promise((done) => setImmediate(done));
    return stubModels(env, (row) => record({ ...row, costMicrodollars: CALL_HOLD_MICRODOLLARS }), options).chat(r);
  } } as Models;
}) as typeof stubModels;

function dirs() {
  const root = mkdtempSync(join(tmpdir(), 'second-trial-'));
  return { root, dir: join(root, 'cassette'), out: join(root, 'out'), end: () => rmSync(root, { recursive: true, force: true }) };
}
let clock = Date.parse('2027-01-01T00:00:00Z');
const input = (d: ReturnType<typeof dirs>, over: Partial<TrialInput> = {}): TrialInput & { lines: string[] } => {
  const lines: string[] = [];
  return { which: 'second', mode: 'record', capDollars: 15, dir: d.dir, out: d.out, pretend: true, live: stubModels, log: (l) => lines.push(l), now: () => clock++, sleep: async () => {}, lines, ...over };
};
const results = (r: TrialReport) => JSON.parse(readFileSync(join(r.dir, 'results.json'), 'utf8'));
const ledger = (dir: string): { microdollars: number; estimated?: boolean }[] => readFileSync(join(dir, 'spend.jsonl'), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
const paid = (dir: string): number => ledger(dir).reduce((n, l) => n + l.microdollars, 0);
const picksOf = (dir: string, pick: Pick): string => writePicks(Object.fromEntries(Object.keys(JSON.parse(readFileSync(join(dir, 'key.json'), 'utf8')).key).map((id) => [id, pick])));

test('the stand-in holds 24, writes 8 pairs that tell nothing, scores, shows 16 whole talks and asks nothing when run again', async () => {
  const d = dirs();
  const f = fake();
  const report = await runTrial(input(d, { live: f.live }));
  assert.deepEqual([report.code, report.planned, report.held, report.lost], [0, 24, 24, 0]);
  assert.ok(f.asked.every((r) => r.trial.name === 'second'), 'its own identity, so the first trial\'s answers are never replayed');
  const held = results(report);
  assert.deepEqual([held.trial, held.repeats], ['second', 2]);

  const judge = readFileSync(join(report.dir, 'judge.html'), 'utf8');
  assert.equal(judge.match(/<article id="pair-/g)?.length, 8);
  for (const word of ['opus', 'haiku', 'sonnet', 'trial', 'pretend', 'seed', '$']) assert.ok(!judge.toLowerCase().includes(word), word);

  const lines: string[] = [];
  assert.equal(scoreTrial(report.dir, picksOf(report.dir, 'tie'), { log: (l) => lines.push(l) }), 0);
  assert.ok(lines.some((l) => /^opus-talk /.test(l)) && !lines.some((l) => /sonnet/.test(l)), lines.join('\n'));
  assert.ok(lines.some((l) => /also enjoyed reading the talks/.test(l)), lines.join('\n'));
  const page = readFileSync(join(report.dir, 'reading.html'), 'utf8');
  assert.equal(page.match(/<article class="talk">/g)?.length, 16);
  for (const words of ['Moves that stand', 'What the talk settled on', 'Closing post']) assert.equal(page.match(new RegExp(`<h4>${words}</h4>`, 'g'))?.length, 16, words);
  for (const words of ['opus-talk held each situation twice (16) and opus once (8)', 'over 16 posts for opus-talk against 8 for opus, so it is not a like-for-like figure', 'owns up to its talk shows which side talked', 'also enjoyed reading the talks']) assert.ok(page.includes(words), words);
  assert.ok(!page.includes('Six talks') && !page.includes('which every setup held') && !page.includes('<script'));
  for (const model of Object.values(instance.settings.modelTiers)) assert.ok(!page.includes(model));

  assert.equal(scoreTrial(report.dir, picksOf(report.dir, 'tie').replaceAll('=tie', '=nothing'), { log: () => {} }), 2);
  const silent = fake();
  const again = await runTrial(input(d, { live: silent.live }));
  assert.deepEqual([again.code, again.held, silent.asked.length], [0, 24, 0]);
  d.end();
});

test('where the talk loses, the page says Opus goes on alone', async () => {
  const d = dirs();
  const report = await runTrial(input(d));
  const key: Record<string, { left: string }> = JSON.parse(readFileSync(join(report.dir, 'key.json'), 'utf8')).key;
  const lines: string[] = [];
  assert.equal(scoreTrial(report.dir, writePicks(Object.fromEntries(Object.entries(key).map(([id, s]) => [id, s.left === 'opus' ? 'left' : 'right']))), { log: (l) => lines.push(l) }), 0);
  assert.ok(lines.some((l) => /Opus goes on alone/.test(l)), lines.join('\n'));
  assert.ok(readFileSync(join(report.dir, 'reading.html'), 'utf8').includes('Opus goes on alone'));
  d.end();
});

test('an interrupted second trial resumes and asks only what is missing', async () => {
  const d = dirs();
  const target = (r: Asked): boolean => r.trial.setup === 'opus-talk' && r.trial.repeat === 1 && r.trial.situation === 'request-pile';
  const first = await runTrial(input(d, { live: fake((r) => { if (target(r)) throw new TransportFailure('fetch failed'); }).live }));
  assert.deepEqual([first.code, first.planned, first.held], [1, 24, 23]);
  const again = fake();
  const resumed = await runTrial(input(d, { live: again.live }));
  assert.deepEqual([resumed.code, resumed.held], [0, 24]);
  assert.ok(again.asked.length > 0 && again.asked.every(target));
  d.end();
});

test('the second trial never passes 15 dollars, again when resumed, and even when it is given 40', async () => {
  for (const capDollars of [15, 40]) {
    const d = dirs();
    const i = input(d, { live: dear, capDollars });
    const report = await runTrial(i);
    assert.deepEqual([report.planned, report.code, report.stopped], [24, 1, true]);
    assert.ok(paid(d.dir) <= 15_000_000 && paid(d.dir) >= 13_000_000, String(paid(d.dir)));
    assert.ok(i.lines.includes('Stopped at the cap. $15 is the trial\'s cap in all.'), i.lines.join('\n'));
    assert.ok(i.lines.some((l) => /\$15/.test(l)) && !i.lines.some((l) => /\$40/.test(l)), i.lines.join('\n'));
    await runTrial(input(d, { live: dear, capDollars }));
    assert.ok(paid(d.dir) <= 15_000_000, String(paid(d.dir)));
    d.end();
  }
});

test('a second process is refused while a second trial runs', async () => {
  const d = dirs();
  let other: Promise<TrialReport> | undefined;
  const theirs = fake();
  const mine = fake(() => { other ??= runTrial(input(d, { live: theirs.live })); other.catch(() => {}); });
  const report = await runTrial(input(d, { live: mine.live }));
  await assert.rejects(other!, /already running/);
  assert.deepEqual([theirs.asked.length, report.planned], [0, 24]);
  d.end();
});

test('calls a killed trial left in flight are counted once, and a garbled count is the most there can be', async () => {
  for (const [left, calls] of [['3', 3], ['', 4], ['three', 4], ['-1', 4]] as const) {
    const d = dirs();
    mkdirSync(d.dir, { recursive: true });
    writeFileSync(join(d.dir, 'in-flight'), left);
    const report = await runTrial(input(d));
    assert.deepEqual(ledger(d.dir).filter((l) => l.estimated).map((l) => l.microdollars), [calls * CALL_HOLD_MICRODOLLARS], left);
    assert.equal(report.spentMicrodollars, paid(d.dir), 'counted in what was spent before');
    assert.equal(readFileSync(join(d.dir, 'in-flight'), 'utf8'), '0');
    await runTrial(input(d));
    assert.equal(ledger(d.dir).filter((l) => l.estimated).length, 1, left);
    d.end();
  }
});

test('the calls in flight are written down before each is let go', async () => {
  const d = dirs();
  const seen: number[] = [];
  await runTrial(input(d, { live: fake(() => { seen.push(Number(readFileSync(join(d.dir, 'in-flight'), 'utf8'))); }).live }));
  assert.ok(seen.length > 0 && seen.every((n) => n >= 1 && n <= 4), String(seen.slice(0, 8)));
  d.end();
});

test('where the count of calls in flight cannot be written, the trial stops with nothing sent', async () => {
  const d = dirs();
  mkdirSync(join(d.dir, 'in-flight'), { recursive: true });
  const f = fake();
  const report = await runTrial(input(d, { live: f.live }));
  assert.deepEqual([report.code, report.halted, f.asked.length], [1, true, 0]);
  d.end();
});

test('a charge whose spend line could not be written stays among the calls in flight, so the next run counts it', async () => {
  const d = dirs();
  const file = join(d.dir, 'spend.jsonl');
  let first = true;
  const f = fake(() => { if (first) { first = false; mkdirSync(file); } });
  const report = await runTrial(input(d, { live: f.live }));
  assert.equal(report.halted, true);
  rmSync(file, { recursive: true });
  const kept = readdirSync(d.dir).filter((n) => /^[0-9a-f]{64}\.json$/.test(n)).reduce((n, name) => n + JSON.parse(readFileSync(join(d.dir, name), 'utf8')).row.costMicrodollars, 0);
  const asked = f.asked.length;
  assert.ok(asked >= 1 && asked <= 4 && kept === 0, `${asked} asked, ${kept} kept`);
  assert.equal(readFileSync(join(d.dir, 'in-flight'), 'utf8'), String(asked));
  await runTrial(input(d));
  assert.equal(ledger(d.dir)[0]!.microdollars, asked * CALL_HOLD_MICRODOLLARS);
  d.end();
});

test('pointed at the first trial\'s directory, the second asks all its own calls, and what was spent there counts against its cap', async () => {
  const d = dirs();
  const alone = dirs();
  const fresh = fake();
  // Two situations each, so both fit under the second's cap in one ledger.
  const some = { situations: situations.slice(0, 2), about: {} };
  await runTrial(input(alone, { ...some, live: fresh.live }));
  await runTrial(input(d, { ...some, which: 'first', capDollars: 40, repeats: 1 }));
  const beside = fake();
  const report = await runTrial(input(d, { ...some, live: beside.live }));
  assert.deepEqual([report.code, beside.asked.length], [0, fresh.asked.length]);
  alone.end();
  d.end();

  const e = dirs();
  await runTrial(input(e, { which: 'first', capDollars: 40, repeats: 1 }));
  writeFileSync(join(e.dir, 'spend.jsonl'), `${readFileSync(join(e.dir, 'spend.jsonl'), 'utf8')}{"microdollars":${14_000_000 - paid(e.dir)}}\n`);
  await runTrial(input(e, { live: dear }));
  assert.ok(paid(e.dir) <= 15_000_000 && paid(e.dir) > 14_000_000, String(paid(e.dir)));
  e.end();
});

test('the command takes trial --second, with a cap of 15 that may only be lowered, in either order', () => {
  assert.deepEqual(parseArgs(['trial', '--second']), { ok: true, command: 'trial', mode: 'record', cap: 15, second: true });
  assert.deepEqual(parseArgs(['trial', '--cap', '5', '--second']), { ok: true, command: 'trial', mode: 'record', cap: 5, second: true });
  assert.deepEqual(parseArgs(['trial', '--second', '--offline']), { ok: true, command: 'trial', mode: 'offline', cap: 15, second: true });
  for (const [argv, says] of [[['trial', '--cap', '20', '--second'], /up to 15:/], [['trial', '--second', '--cap', '16'], /up to 15:/], [['trial', '--second', '--fresh'], /pay twice/], [['check', '--second'], /Unknown flag --second/]] as const) {
    const parsed = parseArgs(argv);
    assert.match(parsed.ok ? '' : parsed.error, says, argv.join(' '));
  }
});

test('trial --second writes under second alone, and records nothing without a key', async () => {
  const d = dirs();
  const lines: string[] = [];
  const log = (l: string) => lines.push(l);
  assert.equal(await main(['trial', '--second'], { env: {}, out: d.root, log }), 2);
  assert.match(lines.join('\n'), /ANTHROPIC_API_KEY/);
  assert.deepEqual(readdirSync(d.root), []);
  assert.equal(await main(['trial', '--second', '--stub'], { env: {}, out: d.root, log }), 0);
  assert.deepEqual(readdirSync(d.root), ['second']);
  assert.ok(existsSync(join(d.root, 'second', 'stub', 'spend.jsonl')) && !existsSync(join(d.root, 'trial')));
  d.end();
});

test('results that name no trial are scored as the first\'s, and an unknown name is refused', async () => {
  const d = dirs();
  const report = await runTrial(input(d, { which: 'first', capDollars: 40, repeats: 1 }));
  const file = join(report.dir, 'results.json');
  const held = results(report);
  assert.ok(!('trial' in held));
  const lines: string[] = [];
  const log = (l: string) => lines.push(l);
  assert.equal(scoreTrial(report.dir, picksOf(report.dir, 'tie'), { log }), 0);
  for (const s of SETUPS.filter((s) => s.key !== 'opus')) assert.ok(lines.some((l) => l.startsWith(`${s.key} `)), s.key);
  for (const trial of ['third', '__proto__']) {
    writeFileSync(file, JSON.stringify({ ...held, trial }));
    lines.length = 0;
    assert.equal(scoreTrial(report.dir, picksOf(report.dir, 'tie'), { log }), 2, trial);
    assert.equal(lines.length, 1);
  }
  d.end();
});
