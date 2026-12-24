/**
 * Acceptance tests for Task 11 of The Pound: the staff run over the files that have closed, against a fake database
 * and a fake model. Written from the Spec before the code.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runAdoptions } from './adoption.ts';
import { instance } from '../_shared/instance.ts';
import { DatabaseError, type Db } from '../_shared/rpc.ts';
import { AnswerRejected } from '../_shared/models/index.ts';
import type { ChatRequest, Models } from '../../../engine/system/model.ts';

const SLOT = '2026-12-21T10:00:00.000Z';
const LINES = { placed: 'Stamped and placed.', nobody: 'Returned to the shelf.' };
const JUDGE = instance.system.firstBoss;
const uuid = (kind: string, n: number) => `${kind.repeat(8)}-${kind.repeat(4)}-4${kind.repeat(3)}-8${kind.repeat(3)}-${String(n).padStart(12, '0')}`;
const file = (n: number) => ({ file: uuid('f', n), character: uuid('c', n), act: uuid('a', n), closes_at: '2026-12-20T10:00:00.000Z' });
const letters = (n: number) => [
  { letter: uuid('1', n), body: `I kept a plant alive for ${n} whole winters.` },
  { letter: uuid('2', n), body: 'I own a very small hat and it needs a head.' },
];

interface World {
  enabled?: boolean;
  files?: number;
  today?: number;
  perDay?: number;
  stale?: number;
  noLetters?: number[];
  /** What `adoption_names` answers. */
  names?: string[];
  /** What `close_file` answers for a file, by its number; absent: closed. */
  closes?: Record<number, unknown>;
  /** A call that throws a database error for one file, by its number. */
  breaks?: { fn: 'file_letters' | 'close_file' | 'adoption_character' | 'adoption_names' | 'record_staff_call'; file: number };
}

function setup(w: World = {}, answer: (n: number) => unknown = () => ({ placement: '2', line: 'Stamped. Off you go.' })) {
  const pound = { letterPrice: 50, fileHours: 24, staleHours: 48, lettersMost: 8, rulingsPerDay: w.perDay ?? 20 };
  const enabled = w.enabled ?? true;
  const tuned = {
    ...instance,
    system: { ...instance.system, adoptionLines: LINES } as typeof instance.system,
    settings: { ...instance.settings, systemEnabled: enabled, pound } as typeof instance.settings,
  };
  const files = Array.from({ length: w.files ?? 1 }, (_, i) => file(i + 1));
  let stale = w.stale ?? 0;
  const calls: { fn: string; args: Record<string, unknown> }[] = [];
  const chats: ChatRequest[] = [];
  const numberOf = (args: Record<string, unknown>): number => 1 + files.findIndex((f) => f.file === args['of_file'] || f.character === args['of_character'] || f.act === args['cause_act']);
  const db: Db = {
    async rpc<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      calls.push({ fn, args });
      if (w.breaks && w.breaks.fn === fn && numberOf(args) === w.breaks.file) throw new DatabaseError(`${fn}: the connection dropped`, '08006', 500);
      switch (fn) {
        case 'instance_settings': return { economy: instance.settings.economy, systemEnabled: enabled, pound } as T;
        case 'refund_stale_files': { const closed = Math.min(Number(args['most']), stale); stale -= closed; return closed as T; }
        case 'files_due': return files.slice(0, Number(args['most'])) as T;
        case 'adoption_calls_today': return (w.today ?? 0) as T;
        case 'adoption_judge': return JUDGE as T;
        case 'file_letters': return ((w.noLetters ?? []).includes(numberOf(args)) ? [] : letters(numberOf(args))) as T;
        case 'adoption_character':
          return { name: `Stray ${numberOf(args)}`, pronouns: { subject: 'they', object: 'them', determiner: 'their', possessive: 'theirs', reflexive: 'themself', plural: true }, tagline: 'Found outside.', signature: 'Hello.', standing: 3, revealed: [], posts: ['Is anyone there?'] } as T;
        case 'adoption_names': return (w.names ?? []) as T;
        case 'record_staff_call': return { recorded: true } as T;
        case 'close_file': return (w.closes?.[numberOf(args)] ?? { closed: true, act: null, thread: null, reclaim: null }) as T;
        default: throw new Error(`a call the run may not make: ${fn}`);
      }
    },
  };
  const models: Models = {
    async chat(r) {
      chats.push(r);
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
    run: (where: 'dev' | 'deployed' | undefined = 'dev') => runAdoptions(db, models, tuned, SLOT, where),
    of: (fn: string) => calls.filter((c) => c.fn === fn).map((c) => c.args),
  };
}
type Outcome = Awaited<ReturnType<typeof runAdoptions>>;
function ran(out: Outcome, status: 'ok' | 'off' = 'ok') {
  assert.equal(out.status, status);
  return out as Exclude<Outcome, { status: 'dark' }>;
}
const of = (out: ReturnType<typeof ran>, f: { file: string }) => {
  const found = out.files.find((x) => x.file === f.file);
  assert.ok(found, `the run reports the file ${f.file}`);
  return found;
};

test('deployed, the run is dark and calls nothing; by default it runs where the runtime is', async () => {
  const d = setup();
  assert.deepEqual(await d.run('deployed'), { status: 'dark' });
  assert.equal(d.calls.length, 0);
  assert.equal(d.chats.length, 0);
  const t = setup();
  ran(await t.run(undefined));
  assert.equal(t.of('close_file').length, 1, 'tests are dev');
});

test('a due file is judged by one light call, recorded against its Act, and closed with the choice', async () => {
  const d = setup({ stale: 3 });
  const out = ran(await d.run());
  const f = d.files[0]!;
  assert.equal(d.calls.filter((c) => c.fn !== 'instance_settings')[0]!.fn, 'refund_stale_files', 'stale files first');
  assert.equal(out.refunded, 3);
  assert.deepEqual(d.of('file_letters'), [{ of_file: f.file }]);
  assert.deepEqual(d.of('adoption_character'), [{ of_character: f.character }]);
  assert.equal(d.chats.length, 1);
  assert.equal(d.chats[0]!.duty as string, 'adoption');
  assert.equal(d.chats[0]!.tier, 'light');
  const record = d.of('record_staff_call');
  assert.equal(record.length, 1);
  assert.deepEqual({ cause_act: record[0]!['cause_act'], duty: record[0]!['duty'], staff: record[0]!['staff'] }, { cause_act: f.act, duty: 'adoption', staff: JUDGE });
  assert.equal(typeof record[0]!['record'], 'object');
  assert.deepEqual(d.of('close_file'), [{ of_file: f.file, verdict: 'placed', chosen: letters(1)[1]!.letter, line: 'Stamped. Off you go.', by_staff: JUDGE }]);
  assert.deepEqual({ verdict: of(out, f).verdict, calls: of(out, f).calls }, { verdict: 'placed', calls: 1 });
  const sent = JSON.stringify([d.chats[0]!.system, d.chats[0]!.messages, d.chats[0]!.schema]);
  for (const l of letters(1)) {
    assert.ok(sent.includes(l.body), 'the letter is read');
    assert.ok(!sent.includes(l.letter), 'and its id is not sent');
  }
  assert.ok(sent.includes('Stray 1'), 'the character is named');
});

test('nobody chosen closes the file with no letter', async () => {
  const d = setup({}, () => ({ placement: 'nobody', line: 'Not today.' }));
  const out = ran(await d.run());
  assert.deepEqual(d.of('close_file'), [{ of_file: d.files[0]!.file, verdict: 'nobody', chosen: null, line: 'Not today.', by_staff: JUDGE }]);
  assert.equal(of(out, d.files[0]!).verdict, 'nobody');
});

test('with The System off, stale files are refunded and every due file is closed off, with no model', async () => {
  const d = setup({ enabled: false, files: 2, stale: 1 });
  const out = ran(await d.run(), 'off');
  assert.equal(d.calls.filter((c) => c.fn !== 'instance_settings')[0]!.fn, 'refund_stale_files');
  assert.equal(out.refunded, 1);
  assert.equal(d.chats.length, 0);
  assert.deepEqual(d.of('close_file'), d.files.map((f) => ({ of_file: f.file, verdict: 'off', chosen: null, line: null, by_staff: null })));
  for (const f of d.files) assert.deepEqual({ verdict: of(out, f).verdict, calls: of(out, f).calls }, { verdict: 'off', calls: 0 });
});

test('the day\'s allowance counts calls already made and calls this run makes', async () => {
  const d = setup({ files: 3, perDay: 5, today: 4 });
  const out = ran(await d.run());
  assert.equal(d.chats.length, 1, 'one call is left in the day');
  assert.deepEqual(d.of('close_file').map((a) => a['of_file']), [d.files[0]!.file]);
  for (const f of d.files.slice(1)) assert.deepEqual({ verdict: of(out, f).verdict, calls: of(out, f).calls }, { verdict: 'waits', calls: 0 });

  for (const spent of [{ perDay: 5, today: 5 }, { perDay: 0, today: 0 }]) {
    const full = setup({ files: 1, ...spent });
    const none = ran(await full.run());
    assert.equal(full.chats.length, 0, JSON.stringify(spent));
    assert.equal(full.of('close_file').length, 0, 'the file is left as it is');
    assert.equal(of(none, full.files[0]!).verdict, 'waits');
  }
});

test('a file with no letter to read is closed failed, with no model call', async () => {
  const d = setup({ files: 2, noLetters: [1] });
  const out = ran(await d.run());
  assert.equal(d.chats.length, 1, 'only the file with letters');
  const first = d.of('close_file').find((a) => a['of_file'] === d.files[0]!.file)!;
  assert.deepEqual(first, { of_file: d.files[0]!.file, verdict: 'failed', chosen: null, line: null, by_staff: null });
  assert.deepEqual({ verdict: of(out, d.files[0]!).verdict, calls: of(out, d.files[0]!).calls }, { verdict: 'failed', calls: 0 });
  assert.equal(of(out, d.files[1]!).verdict, 'placed');
});

test('a dropped answer or a refused call closes the file failed, and says which', async () => {
  const whys: string[] = [];
  for (const [name, bad] of [['a dropped answer', { placement: '9', line: 'x' }], ['a rejected answer', new AnswerRejected('not JSON', 'isJson')], ['a refused call', new Error('the provider refused the call')]] as const) {
    const d = setup({ files: 2 }, (n) => (n === 1 ? bad : { placement: '1', line: 'Fine.' }));
    const out = ran(await d.run());
    const closed = d.of('close_file').find((a) => a['of_file'] === d.files[0]!.file)!;
    assert.deepEqual(closed, { of_file: d.files[0]!.file, verdict: 'failed', chosen: null, line: null, by_staff: null }, name);
    const first = of(out, d.files[0]!);
    assert.equal(first.verdict, 'failed', name);
    assert.ok(typeof first.why === 'string' && first.why !== '', `${name}: why`);
    whys.push(first.why);
    assert.equal(of(out, d.files[1]!).verdict, 'placed', `${name}: the next file goes on`);
    if (name === 'a dropped answer') assert.equal(d.of('record_staff_call').length, 2, 'a billed call is on record, dropped or not');
  }
  assert.notEqual(whys[0], whys[2], 'a dropped answer and a failed call read differently');
});

test('a close the database turns down leaves the file waiting, and says why', async () => {
  for (const why of ['seat', 'ruled']) {
    const d = setup({ files: 2, closes: { 1: { closed: false, why } } });
    const out = ran(await d.run());
    const first = of(out, d.files[0]!);
    assert.deepEqual({ verdict: first.verdict, why: first.why }, { verdict: 'waits', why }, why);
    assert.equal(of(out, d.files[1]!).verdict, 'placed', why);
    assert.equal(d.of('close_file').filter((a) => a['of_file'] === d.files[0]!.file).length, 1, `${why}: not tried again in this run`);
  }
});

test('a line naming someone a letter names is closed with the instance\'s stock line', async () => {
  /* The second letter holds the word "hat". */
  for (const [placement, stock] of [['2', LINES.placed], ['nobody', LINES.nobody]] as const) {
    const d = setup({ names: ['Zed', 'Hat'] }, () => ({ placement, line: 'Hat will be pleased.' }));
    ran(await d.run());
    assert.deepEqual(d.of('adoption_names'), [{ of_file: d.files[0]!.file }]);
    assert.equal(d.of('close_file')[0]!['line'], stock, placement);
  }
  const other = setup({ names: ['Zed'] }, () => ({ placement: '2', line: 'Zed will be pleased.' }));
  ran(await other.run());
  assert.equal(other.of('close_file')[0]!['line'], 'Zed will be pleased.', 'a name no letter holds');
});

test('a database error on one file leaves it waiting and the rest go on', async () => {
  for (const fn of ['file_letters', 'adoption_character', 'adoption_names', 'close_file'] as const) {
    const d = setup({ files: 2, breaks: { fn, file: 1 } });
    const out = ran(await d.run());
    assert.equal(of(out, d.files[0]!).verdict, 'waits', fn);
    assert.equal(of(out, d.files[1]!).verdict, 'placed', fn);
  }
});
