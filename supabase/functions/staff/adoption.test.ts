/**
 * The builder's tests of the adoption run (The Pound, Task 11), for what the acceptance tests leave out: whose voice the judge speaks in, what is written on a call's record and when, and which failures stop
 * the run. The database and the model are fakes; no model is called.
 */
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { CHATTER_TOKENS } from '../../../engine/system/chatter.ts';
import { FILES_PER_RUN, STALE_PER_RUN, runAdoptions, runAdoptionsAfterFilings } from './adoption.ts';
import { instance } from '../_shared/instance.ts';
import { RUN_BUDGET_MS } from './core.ts';
import { DatabaseError, TransportError, type Db } from '../_shared/rpc.ts';
import { ProviderRefusal, TransportFailure } from '../_shared/models/transport.ts';
import { AnswerLost, AnswerRejected, CALL_ROOM_MS, LedgerWriteFailed, MAX_RETRIES, models as realModels, NotSent } from '../_shared/models/index.ts';
import { assertNeverAmplify } from '../_shared/test-never-amplify.ts';
import type { ModelCallRow } from '../_shared/models/ledger.ts';
import { neverAmplify, personaPrompt } from '../../../engine/system/prompt.ts';
import type { ChatRequest, Models } from '../../../engine/system/model.ts';
import { toldOf, withPictures } from '../_shared/pictured-test-kit.ts';

mock.method(console, 'warn', () => {});
mock.method(console, 'error', () => {});

const SLOT = '2026-12-21T10:00:00.000Z';
const AGENCY = instance.system.agency!;
const BOSS = instance.system.roster.find((p) => p.key === instance.system.firstBoss)!;
const uuid = (kind: string, n: number) => `${kind.repeat(8)}-${kind.repeat(4)}-4${kind.repeat(3)}-8${kind.repeat(3)}-${String(n).padStart(12, '0')}`;
const file = (n: number) => ({ file: uuid('f', n), character: uuid('c', n), act: uuid('a', n), closes_at: '2026-12-20T10:00:00.000Z' });
const LETTERS = [
  { letter: uuid('1', 1), body: 'Zebras would be safe with me forever.' },
  { letter: uuid('2', 1), body: 'I own a very small hat and it needs a head.' },
  { letter: uuid('3', 1), body: 'Marmalade sandwiches every morning, I promise.' },
];

interface World {
  enabled?: boolean;
  files?: number;
  /** The stale files the database holds. */
  stale?: number;
  /** How many stale files are refunded before the database fails. */
  staleBreaksAfter?: number;
  today?: number;
  perDay?: number;
  judge?: string | null;
  boss?: string | null;
  /** A file with no letters to read. */
  unlettered?: string;
  /** What a call of this name throws, for the first file it is made for (or at all, where it names none). */
  fails?: Record<string, Error>;
  /** What stands between the database and the run. */
  wrap?: (db: Db) => Db;
}

function setup(w: World = {}, answer: (n: number) => unknown = () => ({ placement: '2', line: 'Stamped.' })) {
  const pound = { ...instance.settings.pound, rulingsPerDay: w.perDay ?? 20 };
  const enabled = w.enabled ?? true;
  const tuned = { ...instance, settings: { ...instance.settings, systemEnabled: enabled, pound } as typeof instance.settings };
  const files = Array.from({ length: w.files ?? 1 }, (_, i) => file(i + 1));
  let stale = w.stale ?? 0;
  let refunds = 0;
  const calls: { fn: string; args: Record<string, any> }[] = [];
  const chats: ChatRequest[] = [];
  const db: Db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      if (fn !== 'instance_settings') calls.push({ fn, args });
      const firsts = [files[0]?.file, files[0]?.character, files[0]?.act];
      const of = args['of_file'] ?? args['of_character'] ?? args['cause_act'];
      if (w.fails?.[fn] && (of === undefined || firsts.includes(of as string))) throw w.fails[fn]!;
      switch (fn) {
        case 'instance_settings': return { economy: instance.settings.economy, systemEnabled: enabled, pound } as T;
        case 'refund_stale_files': {
          if (refunds === w.staleBreaksAfter) throw new DatabaseError('refund_stale_files: deadlock detected', '40P01', 500);
          const closed = Math.min(Number(args['most']), stale);
          stale -= closed; refunds += closed;
          return closed as T;
        }
        case 'files_due': return files.slice(0, Number(args['most'])) as T;
        case 'adoption_calls_today': return (w.today ?? 0) as T;
        case 'adoption_judge': return (w.judge === undefined ? AGENCY.key : w.judge) as T;
        case 'current_boss': return (w.boss === undefined ? BOSS.key : w.boss) as T;
        case 'file_letters': return (args['of_file'] === w.unlettered ? [] : LETTERS) as T;
        case 'adoption_character': return { name: 'Stray', pronouns: { subject: 'they', object: 'them', determiner: 'their', possessive: 'theirs', reflexive: 'themself', plural: true }, tagline: '', signature: '', standing: 1234, revealed: [], posts: ['A post.'] } as T;
        case 'adoption_names': return [] as T;
        case 'record_staff_call': return { recorded: true } as T;
        case 'close_file': return { closed: true } as T;
        default: throw new Error(`a call the run may not make: ${fn}`);
      }
    },
  };
  const models: Models = {
    async chat(r) {
      chats.push(r);
      calls.push({ fn: 'chat', args: {} });
      const out = answer(chats.length);
      if (out instanceof Error) throw out;
      return { value: out, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 };
    },
    async complete() { throw new Error('structure only'); },
  };
  return {
    calls,
    chats,
    files,
    run: (asked: Models = models) => runAdoptions(w.wrap?.(db) ?? db, asked, tuned, SLOT),
    /** The run on a clock of the test's, begun at 0. */
    timed: (clock: () => number) => runAdoptions(db, models, tuned, SLOT, clock, 0),
    after: () => runAdoptionsAfterFilings(db, models, tuned, SLOT),
    fns: () => calls.map((c) => c.fn),
    of: (fn: string) => calls.filter((c) => c.fn === fn).map((c) => c.args),
  };
}
const filesOf = (out: Awaited<ReturnType<typeof runAdoptions>>) => {
  return out.files;
};
const brief = (out: Awaited<ReturnType<typeof runAdoptions>>) => filesOf(out).map((f) => [f.verdict, f.calls]);

test('the agency speaks in its own prompt with no office premise, and a Boss with its office\'s premise', async () => {
  const agency = setup();
  await agency.run();
  assert.ok(agency.chats[0]!.system.startsWith(AGENCY.selfPrompt));
  assert.ok(!agency.chats[0]!.system.includes(instance.system.offices.boss.premise));
  assert.equal(agency.chats[0]!.staff, AGENCY.key);
  assert.equal(agency.chats[0]!.maxTokens, CHATTER_TOKENS);

  const boss = setup({ judge: BOSS.key });
  await boss.run();
  assert.ok(boss.chats[0]!.system.startsWith(personaPrompt(instance.system, BOSS, 'boss')));
  assert.equal(boss.chats[0]!.staff, BOSS.key);
  assert.equal(boss.of('close_file')[0]!['by_staff'], BOSS.key);
});

test('an agency the instance no longer supplies hands its files to the Boss', async () => {
  const d = setup({ judge: 'an-agency-gone' });
  assert.deepEqual(brief(await d.run()), [['placed', 1]]);
  assert.ok(d.chats[0]!.system.startsWith(personaPrompt(instance.system, BOSS, 'boss')));
  assert.equal(d.chats[0]!.staff, BOSS.key);
  assert.equal(d.of('record_staff_call')[0]!['staff'], BOSS.key);
  assert.equal(d.of('close_file')[0]!['by_staff'], BOSS.key);
});

test('a file with no letter to read closes failed with no call counted, after one that was judged', async () => {
  const d = setup({ files: 2, unlettered: file(2).file });
  assert.deepEqual(brief(await d.run()), [['placed', 1], ['failed', 0]]);
  assert.equal(d.chats.length, 1);
});

test('a judge with no prompt, or no judge, leaves the file waiting with no call and no close', async () => {
  for (const [judge, boss] of [[null, null], ['nobody-we-know', null], ['nobody-we-know', 'nor-this-one']] as const) {
    const d = setup({ judge, boss, files: 2 });
    const out = await d.run();
    assert.deepEqual(brief(out), [['waits', 0], ['waits', 0]], String(judge));
    assert.ok(filesOf(out)[0]!.why, 'why');
    assert.equal(d.chats.length, 0);
    assert.deepEqual(d.fns().filter((f) => ['close_file', 'record_staff_call', 'adoption_character', 'adoption_names'].includes(f)), []);
  }
});

test('the call is recorded before the close, and the record holds nothing of the letters', async () => {
  for (const [answer, more] of [
    [{ placement: '2', line: 'x'.repeat(400) }, { verdict: 'placed', dropped: [] }],
    [{ placement: '9', line: 'x' }, { why: 'the answer was dropped: placement oneOf(nobody, a letter\'s number)', dropped: [{ path: 'placement', predicate: 'oneOf(nobody, a letter\'s number)' }] }],
  ] as const) {
    const d = setup({}, () => answer);
    await d.run();
    assert.ok(d.fns().indexOf('record_staff_call') < d.fns().indexOf('close_file'), 'recorded first');
    const { record } = d.of('record_staff_call')[0]!;
    const { trims, ...rest } = record;
    assert.deepEqual(rest, { ...more, calls: 1 });
    assert.equal(trims.length > 0, 'verdict' in more, 'the long line\'s trim is on the record');
    const written = JSON.stringify(record);
    for (const l of LETTERS) assert.ok(!written.includes(l.letter) && !written.includes(l.body), 'no letter');
    assert.ok(!/\b3\b|1\.\./.test(written.replace(/"(before|after)":\d+/g, '')), 'no count of letters');
  }
});

test('a failed or rejected call is on record and closes the file failed, saying which', async () => {
  for (const [thrown, why] of [[new Error('no answer'), 'the call failed: no answer'], [new AnswerRejected('HTTP 400 "my secret letter"', 'refusal'), 'the answer was rejected: refusal'],
    [new ProviderRefusal('HTTP 401 "my secret letter"', 401), 'the call failed: the provider refused it (401)']] as const) {
    const d = setup({}, () => thrown);
    const out = await d.run();
    assert.deepEqual(d.of('record_staff_call')[0]!['record'], { why, trims: [], dropped: [], calls: 1 });
    assert.deepEqual(filesOf(out)[0], { file: d.files[0]!.file, verdict: 'failed', calls: 1, why });
  }
});

test('a provider that could not be reached, timed out or was overloaded leaves the file waiting, on record and not closed (#2592)', async () => {
  for (const [thrown, why] of [[new TransportFailure('no answer (connection reset)'), 'the call failed: no answer (connection reset)'], [new TransportFailure('no answer within 60000 ms'), 'the call failed: no answer within 60000 ms'],
    [new TransportFailure('HTTP 429', 429), 'the call failed: HTTP 429'], [new TransportFailure('HTTP 529', 529), 'the call failed: HTTP 529'],
    [new AnswerLost(), 'the call failed: the answer broke off']] as const) {
    const d = setup({}, () => thrown);
    const out = await d.run();
    assert.deepEqual(filesOf(out), [{ file: d.files[0]!.file, verdict: 'waits', calls: 1, why }]);
    assert.deepEqual(d.of('close_file'), [], why);
    assert.deepEqual(d.of('record_staff_call').map((r) => r['record']), [{ why, trims: [], dropped: [], calls: 1 }]);
  }
});

test('a run that finds the provider down asks nothing more of it, and still closes a file with no letter to read', async () => {
  for (const down of [new TransportFailure('HTTP 503', 503), new AnswerLost()]) {
    const d = setup({ files: 4, unlettered: file(4).file }, (n) => (n === 2 ? down : { placement: '2', line: 'Stamped.' }));
    const out = await d.run();
    assert.deepEqual(brief(out), [['placed', 1], ['waits', 1], ['waits', 0], ['failed', 0]]);
    assert.match(filesOf(out)[2]!.why!, /provider/);
    assert.equal(d.chats.length, 2);
    assert.deepEqual(d.of('close_file').map((c) => [c['of_file'], c['verdict']]), [[d.files[0]!.file, 'placed'], [d.files[3]!.file, 'failed']]);
  }
});

test('a call nobody answered leaves the run\'s allowance as it was, and one whose answer broke off spends it (#2592)', async () => {
  for (const [down, why, last] of [[new TransportFailure('HTTP 503', 503), /provider was down/, 'failed'], [new AnswerLost(), /rulingsPerDay/, 'waits']] as const) {
    const d = setup({ files: 3, perDay: 5, today: 4, unlettered: file(3).file }, () => down);
    const out = filesOf(await d.run());
    assert.match(out[1]!.why!, why);
    assert.equal(out[2]!.verdict, last);
  }
});

test('the next run asks again about a file an outage left, and rules on it', async () => {
  const d = setup({ files: 2 }, (n) => (n === 1 ? new TransportFailure('HTTP 503', 503) : { placement: '2', line: 'Stamped.' }));
  assert.deepEqual(brief(await d.run()), [['waits', 1], ['waits', 0]]);
  assert.deepEqual(brief(await d.run()), [['placed', 1], ['placed', 1]], 'what one run found is not carried to the next');
});

test('through the real model layer, an outage costs one call\'s retries and one ledger row, however many files are due', async () => {
  const rows: ModelCallRow[] = [];
  let fetches = 0;
  const down = realModels(() => 'a-key', async (row) => { rows.push(row); }, {
    tiers: instance.settings.modelTiers, oldVoice: { window: 1000, count: (t) => t.length }, sleep: async () => {}, fetch: async () => { fetches++; return new Response('{}', { status: 503 }); },
  });
  const d = setup({ files: 5 });
  assert.deepEqual(brief(await d.run(down)), [['waits', 1], ['waits', 0], ['waits', 0], ['waits', 0], ['waits', 0]]);
  assert.equal(fetches, 1 + MAX_RETRIES);
  assert.deepEqual(rows.map((r) => [r.duty, r.outcome, r.retries]), [['adoption', 'failed', MAX_RETRIES]]);
});

test('the standing reaches the judge as hundredths of an Aura', async () => {
  const d = setup();
  await d.run();
  assert.match(d.chats[0]!.messages[0]!.content, /Standing this season: 12\.34 Aura\./);
});

test('a refund that fails in the database counts nothing and the run goes on; a transport failure there stops it', async () => {
  const d = setup({ fails: { refund_stale_files: new DatabaseError('refund_stale_files: busy', '55P03', 500) } });
  const out = await d.run();
  assert.equal(out.status, 'ok');
  assert.equal((out as { refunded: number }).refunded, 0);
  assert.equal(d.of('close_file').length, 1);
  await assert.rejects(setup({ fails: { refund_stale_files: new TransportError('no answer') } }).run(), TransportError);
  assert.deepEqual(setup().fns(), []);
});

test('stale files are refunded one a call, until none is left or the run has done its most', async () => {
  const few = setup({ stale: 3, files: 0 });
  assert.equal((await few.run() as { refunded: number }).refunded, 3);
  assert.deepEqual(few.of('refund_stale_files'), Array(4).fill({ most: 1 }), 'the fourth finds none');
  const many = setup({ stale: 1000 });
  assert.equal((await many.run() as { refunded: number }).refunded, STALE_PER_RUN);
  assert.equal(many.of('refund_stale_files').length, 50);
  assert.equal(many.of('close_file').length, 1, 'and the rulings follow');
});

test('a database error among the refunds ends them, keeps their count, and the run goes on', async () => {
  const d = setup({ stale: 9, staleBreaksAfter: 2 });
  assert.equal((await d.run() as { refunded: number }).refunded, 2);
  assert.equal(d.of('refund_stale_files').length, 3);
  assert.equal(d.of('close_file').length, 1);
});

test('a transport or ledger failure stops the run', async () => {
  for (const fn of ['file_letters', 'record_staff_call', 'close_file']) await assert.rejects(setup({ fails: { [fn]: new TransportError('no answer') } }).run(), TransportError, fn);
  const d = setup({ files: 2 }, () => new LedgerWriteFailed('no ledger'));
  await assert.rejects(d.run(), LedgerWriteFailed);
  assert.equal(d.chats.length, 1);
  assert.deepEqual(d.of('close_file'), [], 'nothing is closed for a call the ledger lost');
});

test('the character and the names are read before the call, so a failed read costs no call', async () => {
  for (const fn of ['adoption_character', 'adoption_names']) {
    const d = setup({ fails: { [fn]: new DatabaseError(`${fn}: busy`, '55P03', 500) } });
    assert.deepEqual(brief(await d.run()), [['waits', 0]], fn);
    assert.equal(d.chats.length, 0, fn);
  }
});

test('a record that fails leaves the file waiting with its call counted, and the rest go on within the day', async () => {
  const d = setup({ files: 3, perDay: 2, fails: { record_staff_call: new DatabaseError('record_staff_call: busy', '55P03', 500) } });
  const out = await d.run();
  assert.deepEqual(brief(out), [['waits', 1], ['placed', 1], ['waits', 0]]);
  assert.equal(filesOf(out)[0]!.why, 'record_staff_call: busy');
  assert.equal(d.of('close_file').length, 1);
});

test('the files after the run\'s time is spent wait, with nothing of them read and no call', async () => {
  let now = RUN_BUDGET_MS - CALL_ROOM_MS;
  const d = setup({ files: 3 }, () => { now++; return { placement: '2', line: 'Stamped.' }; });
  const out = await d.timed(() => now);
  assert.deepEqual(brief(out), [['placed', 1], ['waits', 0], ['waits', 0]]);
  assert.match(filesOf(out)[1]!.why!, /time was spent/);
  assert.equal(d.chats.length, 1);
  assert.deepEqual(d.of('file_letters'), [{ of_file: d.files[0]!.file }]);

  const off = setup({ files: 2, enabled: false });
  assert.deepEqual(brief(await off.timed(() => RUN_BUDGET_MS + 1)), [['off', 0], ['off', 0]], 'a file closed off asks no model, so it is closed all the same');
});

test('over the allowance nothing of a file is read', async () => {
  const d = setup({ perDay: 4, today: 4 });
  await d.run();
  assert.deepEqual(d.fns(), ['refund_stale_files', 'files_due', 'adoption_calls_today', 'adoption_judge']);
});

test('The System off reads no letters and no count', async () => {
  const d = setup({ enabled: false });
  await d.run();
  assert.deepEqual(d.fns(), ['refund_stale_files', 'files_due', 'close_file']);
});

test('no due file reads nothing more; a run asks for FILES_PER_RUN', async () => {
  const d = setup({ files: 0 });
  assert.deepEqual(await d.run(), { status: 'ok', refunded: 0, files: [] });
  assert.deepEqual(d.fns(), ['refund_stale_files', 'files_due']);
  assert.equal(FILES_PER_RUN, 10);
  assert.deepEqual(d.of('files_due'), [{ most: 10 }]);
  assert.deepEqual(d.of('refund_stale_files'), [{ most: 1 }]);
});

test('a slot that is not a time is refused', async () => {
  const d = setup();
  await assert.rejects(runAdoptions({ rpc: async () => { throw new Error('read'); } }, {} as Models, instance, 'soon'), /slot is not a time/);
  assert.equal(d.calls.length, 0);
});

test('after the filings, a failure is answered failed, unless it stops the run', async () => {
  assert.deepEqual(await setup({ fails: { files_due: new DatabaseError('files_due: busy', '55P03', 500) } }).after(), { status: 'failed' });
  await assert.rejects(setup({ fails: { files_due: new TransportError('no answer') } }).after(), TransportError);
  assert.equal((await setup().after()).status, 'ok');
});

test('a call the model layer did not send leaves the file waiting, with no call counted or recorded (#2602)', async () => {
  const d = setup({ files: 2 }, () => new NotSent());
  const out = await d.run();
  assert.deepEqual(filesOf(out).map((f) => [f.verdict, f.calls, f.why]), [['waits', 0, 'the run\'s time was spent'], ['waits', 0, 'the run\'s time was spent']]);
  assert.deepEqual([...d.of('record_staff_call'), ...d.of('close_file')], []);
});

test('never-amplify, an adoption judged by a roster persona: the persona asked is told the never-amplify list', async () => {
  const d = setup({ judge: BOSS.key });
  await d.run();
  assertNeverAmplify(d.chats);
});

test('never-amplify, an adoption judged by the agency: it is told the never-amplify list, after its own words (#2792)', async () => {
  const d = setup();
  await d.run();
  assertNeverAmplify(d.chats);
  assert.ok(d.chats[0]!.system.startsWith([AGENCY.selfPrompt, ...neverAmplify(instance.system.realWorld)].join('\n\n') + '\n\n'));
});

test('the waiting character\'s posts tell descriptions', async () => {
  const m = setup({ wrap: withPictures });
  await m.run();
  const said = JSON.stringify(m.chats);
  assert.ok(said.includes(toldOf('adoption_character')), said);
});
