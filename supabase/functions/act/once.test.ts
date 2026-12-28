// The builder's tests of One press happens once, Task 2 (docs/plans/2026-12-24-one-press-plan.md): every write path goes through the claim, and a
// press sent again is never told a refusal or a "nothing was sent" that the first copy could belie.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REFUSAL_HINT, SAFE_TO_REPEAT, actDbs, handleAction, runAction } from './core.ts';
import { BARRED_HINT, DatabaseError, TransportError, UnreadableAnswer, type Db } from '../_shared/rpc.ts';
import { instance } from '../_shared/instance.ts';
import { LOST_ANSWER } from '../../../engine/ui/data/api.ts';

const id = '11111111-1111-4111-8111-111111111111';
const target = '22222222-2222-4222-8222-222222222222';
const account = '33333333-3333-4333-8333-333333333333';
const thread = '44444444-4444-4444-8444-444444444444';
const press = 'abcdefab-cdef-4abc-8def-abcdefabcdef';

const dab = { strokes: [{ width: 0.012, aspect: 1, points: [[0.505, 0.505]] }] };
const strokes = (i: unknown) => ({ ok: true as const, value: { strokes: (i as { strokes: never[] }).strokes, payload: { strokes: (i as { strokes: unknown[] }).strokes } } });
const cuts = () => ({ ok: true as const, value: { cuts: [], payload: { cuts: [] } } });
const base = instance.cards.find((c) => c.key === 'whoops')!;
const wall = { ...base, key: 'wall', name: 'Wall', stack: 1, screenReads: [{ key: 'wall.limit', whole: true, min: 1, max: 100 }], surface: { limitKey: 'wall.limit', mostLive: 7, coats: { line: 20, most: 40 }, validateDraw: strokes, validateWash: cuts } };
const walled = { ...instance, cards: [...instance.cards, wall], settings: { ...instance.settings, cardSettings: { ...instance.settings.cardSettings, 'wall.limit': 40 } } };

const reach = { reach: 'post', act: target, kind: 'post', length: 10, body: 'x'.repeat(10), effects: [] };
const reads: Record<string, unknown> = {
  whoami: account, card_target_reach: reach, card_of_play: 'wall', surface_acts: { covered: 0, acts: [], older: 0 },
  instance_settings: { economy: instance.settings.economy, cardSettings: { ...instance.settings.cardSettings, 'wall.limit': 40 } },
};
const made = { id: 'a', thread, covered: 1 };

/** What a function answers: a value, or an error it throws. The claim answers as the function it names would. */
type Says = Record<string, unknown>;
async function run(body: unknown, says: Says = {}) {
  const calls: { who: string; fn: string; args: Record<string, unknown> }[] = [];
  const answer = (fn: string): unknown => {
    const said = fn in says ? says[fn] : fn in reads ? reads[fn] : fn === 'request_answer' ? null : made;
    if (said instanceof Error) throw said;
    return said;
  };
  const make = (who: string): Db => ({ rpc: async <T>(fn: string, args: Record<string, unknown>) => {
    calls.push({ who, fn, args: JSON.parse(JSON.stringify(args)) as Record<string, unknown> });
    if ((fn === 'act_once' || fn === 'act_once_for') && !(fn in says)) return { answer: answer(args.call as string), again: false } as T;
    return answer(fn) as T;
  } });
  const sent: unknown[] = [];
  let later: (() => Promise<void>) | undefined;
  const out = await handleAction({ dbs: { player: make('player'), service: make('service') }, instance: walled, body, send: async (m) => { sent.push(...m); }, after: (w) => { later = w; } });
  await later?.();
  return { out, calls, sent, names: calls.map((c) => `${c.who}:${c.fn}`) };
}

const offer = { action: 'postOffer', give: [{ item: 'card', card: 'whoops', n: 1 }], want: [{ exact: { item: 'card', card: 'whoops' }, n: 2 }] };
const play = { action: 'playCard', card: 'whoops', character: id, target, config: { color: 'red' }, message: '' };
const PRESSES: readonly Record<string, unknown>[] = [
  play,
  { action: 'playCard', card: 'wall', character: id, target, config: { color: 'red' }, message: '', first: dab },
  { action: 'setCard', card: 'whoops', character: id, target, config: { color: 'red' } },
  { action: 'draw', character: id, play: target, input: dab },
  { action: 'wash', character: id, play: target, input: { cuts: [] } },
  offer,
  { action: 'takeOffer', offer: id, picks: [[{ item: 'card', card: 'whoops', n: 1 }]] },
];

test('a play, a set card, a draw, a wash and an offer each make today\'s calls, the last one as the claim', async () => {
  for (const body of PRESSES) {
    const today = await run(body);
    assert.equal(today.out.status, 200, `${body.action}: ${JSON.stringify(today.out.body)}`);
    const now = await run({ ...body, request: press });
    const write = today.calls.at(-1)!;
    assert.deepEqual(now.calls.slice(0, -1), today.calls.slice(0, -1), String(body.action));
    const claim = now.calls.at(-1)!;
    const { digest, ...rest } = claim.args;
    assert.equal(`${claim.who}:${claim.fn}`, 'service:act_once_for', String(body.action));
    assert.match(String(digest), /^[0-9a-f]{64}$/);
    assert.deepEqual(rest, { who: account, request: press, call: write.fn, args: write.args }, String(body.action));
    assert.deepEqual(now.out, today.out, String(body.action));
    assert.deepEqual(now.sent, today.sent, String(body.action));
  }
});

test('a press sent again and then refused after its reads is settled: landed answers, nothing refuses', async () => {
  for (const body of PRESSES) {
    const refusing: Says = body.action === 'draw' || body.action === 'wash' ? { card_of_play: 'whoops' }
      : body.action === 'playCard' || body.action === 'setCard' ? { card_target_reach: null }
        : { act_once_for: new DatabaseError('act_once_for: gone', 'P0001', 400, 'gone', REFUSAL_HINT) };
    const today = await run(body, body.action === 'postOffer' ? { post_offer: new DatabaseError('x: gone', 'P0001', 400, 'gone', REFUSAL_HINT) }
      : body.action === 'takeOffer' ? { take_offer: new DatabaseError('x: gone', 'P0001', 400, 'gone', REFUSAL_HINT) } : refusing);
    assert.equal(today.out.status, 400, String(body.action));
    const again = { ...body, request: press, again: true };
    const landed = await run(again, { ...refusing, settle_request: { did: 'landed', answer: made } });
    assert.deepEqual(landed.out, { status: 200, body: made, landed: true }, String(body.action));
    assert.equal(landed.names[0], 'player:request_answer');
    assert.equal(landed.names.at(-1), 'player:settle_request');
    assert.deepEqual(landed.sent, []);
    const nothing = await run(again, { ...refusing, settle_request: { did: 'nothing' } });
    assert.deepEqual(nothing.out, today.out, String(body.action));
  }
});

test('settle_request failing never lets the refusal stand: the answer is the lost one, or sign in where the session is gone', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  t.mock.method(console, 'warn', () => {});
  const again = { ...play, request: press, again: true };
  for (const failure of [new TransportError('lost'), new TransportError('busy', 'never'), new DatabaseError('x', 'XX000', 500), new DatabaseError('x: no', '28000', 403, 'no', REFUSAL_HINT)]) {
    logged.mock.resetCalls();
    const r = await run(again, { card_target_reach: null, settle_request: failure });
    assert.deepEqual(logged.mock.calls[0]!.arguments, ['act failed', 'settle_request', failure]);
    assert.deepEqual(r.out, { status: 503, body: { error: LOST_ANSWER } }, failure.message);
  }
  const signedOut = await run(again, { card_target_reach: null, settle_request: new DatabaseError('x', 'PGRST301', 401) });
  assert.deepEqual(signedOut.out, { status: 401, body: { error: 'sign in to act' }, nobodyNamed: true });
});

test('request_answer failing with no refusal writes nothing, and answers the lost words without sent', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  for (const failure of [new TransportError('lost'), new TransportError('busy', 'never'), new DatabaseError('x', 'PGRST202', 404), new UnreadableAnswer('x', '', 200)]) {
    for (const body of [play, offer]) {
      logged.mock.resetCalls();
      const r = await run({ ...body, request: press, again: true }, { request_answer: failure });
      assert.deepEqual(r.out, { status: 503, body: { error: LOST_ANSWER } }, failure.message);
      assert.deepEqual(r.names, ['player:request_answer'], failure.message);
      assert.deepEqual(logged.mock.calls[0]!.arguments, ['act failed', 'request_answer', failure]);
    }
  }
});

test('request_answer\'s own refusals are answered as a refusal is today, and settle nothing', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const cases: [DatabaseError, unknown][] = [
    [new DatabaseError('x: called off', 'P0001', 400, 'called off', REFUSAL_HINT), { status: 400, body: { error: 'called off', code: 'P0001' } }],
    [new DatabaseError('x: no account', '28000', 403, 'no account', REFUSAL_HINT), { status: 403, body: { error: 'no account', code: '28000' }, nobodyNamed: true }],
    [new DatabaseError('x: barred', 'P0001', 403, 'barred', BARRED_HINT), { status: 403, body: { error: 'barred', hint: BARRED_HINT } }],
    [new DatabaseError('x', 'PGRST301', 401), { status: 401, body: { error: 'sign in to act' }, nobodyNamed: true }],
  ];
  for (const [refusal, expected] of cases) {
    const r = await run({ ...play, request: press, again: true }, { request_answer: refusal });
    assert.deepEqual(r.out, expected, refusal.message);
    assert.deepEqual(r.names, ['player:request_answer']);
  }
});

test('a refusal settles whatever its hint; a 401, a 5xx and a refusal for no account never do', async (t) => {
  t.mock.method(console, 'error', () => {});
  t.mock.method(console, 'warn', () => {});
  const refusal = (code: string, status: number, hint: string) => new DatabaseError('x: no', code, status, 'no', hint);
  const cases: [string, DatabaseError | TransportError, boolean][] = [
    ['refusal', refusal('P0001', 400, REFUSAL_HINT), true],
    ['barred', refusal('P0001', 403, BARRED_HINT), true],
    ['no account', refusal('28000', 403, REFUSAL_HINT), false],
    ['a 401 with a hint', refusal('P0001', 401, REFUSAL_HINT), false],
    ['no session', refusal('PGRST301', 401, ''), false],
    ['a database error', refusal('23505', 409, ''), false],
    ['a lost answer', new TransportError('lost'), false],
  ];
  for (const [what, failure, settles] of cases) {
    const r = await run({ ...play, request: press, again: true }, { act_once_for: failure, settle_request: { did: 'landed', answer: made } });
    assert.equal(r.names.includes('player:settle_request'), settles, what);
    assert.equal(r.out.status === 200, settles, what);
  }
});

test('a refusal raised with a 500 is answered 400, so it settles like any refusal', async () => {
  const r = await run(play, { play_card: new DatabaseError('x: no', 'P0001', 500, 'no', REFUSAL_HINT) });
  assert.deepEqual(r.out, { status: 400, body: { error: 'no', code: 'P0001' } });
});

test('only again === true asks first or settles', async () => {
  for (const again of [false, 'true', 1, null]) {
    const r = await run({ ...play, request: press, again }, { card_target_reach: null });
    assert.equal(r.out.status, 400);
    assert.equal(r.names.some((n) => /request_answer|settle_request/.test(n)), false, String(again));
  }
});

test('a request that is no UUID names nobody; capitals are the same id', async () => {
  for (const request of ['x', 5, [press], `0${press}`]) {
    const r = await run({ ...play, request });
    assert.deepEqual(r.out, { status: 400, body: { field: 'request', error: 'is not an id' }, nobodyNamed: true }, JSON.stringify(request));
    assert.deepEqual(r.calls, []);
  }
  const upper = await run({ ...play, request: press.toUpperCase() });
  assert.equal(upper.calls.at(-1)!.args.request, press.toUpperCase());
});

test('giving a character up, taking it back and writing a letter each go to the claim as the player\'s own call', async () => {
  for (const [body, call] of [
    [{ action: 'giveUp', character: id }, 'give_up'],
    [{ action: 'reclaim', character: id }, 'reclaim'],
    [{ action: 'writeLetter', character: id, class: 'heel', text: 'Mine.' }, 'write_letter'],
  ] as const) {
    const r = await run({ ...body, request: press });
    assert.equal(r.out.status, 200, `${call}: ${JSON.stringify(r.out.body)}`);
    assert.deepEqual(r.names, ['player:act_once'], call);
    assert.equal(r.calls[0]!.args.call, call);
    assert.equal(r.calls[0]!.args.request, press);
  }
});

test('the digest tells apart every value, a key named __proto__ and nested ones included, and ignores key order', async () => {
  const digest = async (json: string) => (await run(JSON.parse(json))).calls.at(-1)!.args.digest;
  const post = (more: string) => `{"action":"post","thread":"${id}","character":"${id}","body":"x","request":"${press}"${more}}`;
  const all = await Promise.all(['', ',"__proto__":1', ',"__proto__":2', ',"n":{"__proto__":{"a":1}}', ',"n":{"__proto__":{"a":2}}', ',"n":{}', ',"n":[]', ',"n":null', ',"n":"null"', ',"n":[1,[2]]', ',"n":[[1],2]', ',"n":1', ',"n":"1"']
    .map((more) => digest(post(more))));
  assert.equal(new Set(all).size, all.length);
  assert.equal(await digest(post(',"n":{"b":[{"d":1,"c":2}],"a":1,"2":0,"10":0}')), await digest(post(',"n":{"10":0,"a":1,"2":0,"b":[{"c":2,"d":1}]}')));
});

test('settle is the player\'s own call; a lost one says so, and no session is asked to sign in', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const body = { action: 'settle', request: press };
  const r = await run(body, { settle_request: { did: 'nothing' } });
  assert.deepEqual(r.out, { status: 200, body: { did: 'nothing' }, broadcasts: [] });
  assert.deepEqual(r.calls, [{ who: 'player', fn: 'settle_request', args: { request: press } }]);
  assert.deepEqual((await run(body, { settle_request: new TransportError('lost') })).out, { status: 503, body: { error: LOST_ANSWER } });
  assert.equal((await run(body, { settle_request: new DatabaseError('x', 'PGRST301', 401) })).out.status, 401);
});

test('the claim and the two looks are safe to send again', () => {
  for (const fn of ['act_once', 'act_once_for', 'request_answer', 'settle_request']) assert.equal(SAFE_TO_REPEAT(fn), true, fn);
});

test('runAction alone claims as handleAction does', async () => {
  const calls: string[] = [];
  const db: Db = { rpc: async <T>(fn: string) => { calls.push(fn); return { answer: made, again: false } as T; } };
  const out = await runAction({ player: db, service: db }, walled, { action: 'post', thread: id, character: id, body: 'x', request: press });
  assert.deepEqual([out.body, calls], [made, ['act_once']]);
});

test('with again, a reaction that had landed checks no hint: the first copy\'s own answer was followed by it', async () => {
  const react = { action: 'react', act: target, character: id, kind: instance.reactions[0]!.key };
  const landed = { act: target, thread };
  const looked = await run({ ...react, request: press, again: true }, { request_answer: { answer: landed } });
  assert.deepEqual([looked.out.status, looked.out.body, looked.names], [200, landed, ['player:request_answer']]);
  const refusal = new DatabaseError('not now', 'P0001', 400, 'not now', REFUSAL_HINT);
  const settled = await run({ ...react, request: press, again: true }, { act_once: refusal, settle_request: { did: 'landed', answer: landed } });
  assert.deepEqual([settled.out.status, settled.out.body, settled.names], [200, landed, ['player:request_answer', 'player:act_once', 'player:settle_request']]);
  const fresh = await run({ ...react, request: press, again: true }, { react: landed });
  assert.ok(fresh.names.includes('service:act_window_counts'), 'a reaction written now is still checked');
});

test('a landed press whose answer was null is still landed, and a claim with no answer at all is a lost one', async () => {
  const landed = await run({ ...play, request: press, again: true }, { request_answer: { answer: null } });
  assert.deepEqual([landed.out.status, landed.out.body, landed.names], [200, null, ['player:request_answer']]);
  const empty = await run({ ...play, request: press }, { act_once_for: null });
  assert.deepEqual([empty.out.status, empty.out.body], [503, { error: LOST_ANSWER }]);
});

/**
 * A press through the act function's own connections (actDbs), whose answers PostgREST or the gateway gives in turn: `tries` is what each try of
 * `fn` is answered, a status with PostgREST's error or `timeout`. The other calls answer as an open board would.
 */
type Try = 'timeout' | { readonly status: number; readonly code?: string; readonly message?: string; readonly hint?: string } | { readonly status: 200; readonly value: unknown };
async function tried(body: Record<string, unknown>, tries: Readonly<Record<string, readonly Try[]>>) {
  const calls: string[] = [];
  const answers: Record<string, unknown> = { whoami: account, request_answer: null, act_once: { answer: made, again: false }, act_once_for: { answer: made, again: false }, open_account: made };
  const fetch = (async (url: string) => {
    const fn = String(url).split('/rpc/')[1]!;
    const said = tries[fn]?.[calls.filter((c) => c === fn).length];
    calls.push(fn);
    if (said === 'timeout') throw new DOMException('timed out', 'TimeoutError');
    if (said === undefined || 'value' in said) return new Response(JSON.stringify(said ? said.value : answers[fn] ?? null), { status: 200 });
    return new Response(JSON.stringify({ code: said.code ?? '', message: said.message ?? '', hint: said.hint ?? null }), { status: said.status });
  }) as unknown as typeof globalThis.fetch;
  const dbs = actDbs({ url: 'http://db.test', key: 'service-key', publishable: 'public-key', session: 'a-session', fetch, sleep: async () => {} });
  const sent: unknown[] = [];
  let later: (() => Promise<void>) | undefined;
  const out = await handleAction({ dbs, instance: walled, body, send: async (m) => { sent.push(...m); }, after: (w) => { later = w; } });
  await later?.();
  return { answer: { status: out.status, body: out.body }, calls, sent };
}
const reply = { action: 'post', thread, character: id, body: 'Hello.' };
const purchase = { action: 'buyCard', slot: id, price: 100 };
/** The two ways a press is written: as the player, and as the service for them. */
const WAYS = [[reply, 'act_once', ['act_once', 'act_once']], [purchase, 'act_once_for', ['whoami', 'act_once_for', 'act_once_for']]] as const;
const LOST_503 = { status: 503, body: { error: LOST_ANSWER } };
const cut = { status: 500, code: '57014', message: 'canceling statement due to statement timeout' };
const expired = { status: 401, code: 'PGRST301', message: 'JWT expired' };
const slow = { status: 400, code: 'P0001', message: 'slow down', hint: REFUSAL_HINT };
const barred = { status: 403, code: 'P0001', message: 'you are out', hint: BARRED_HINT };

test('after a try that may have landed, a database error or a refused session is a lost answer, never "nothing was sent"', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  for (const [body, fn, calls] of WAYS) {
    for (const first of [{ status: 502 }, { status: 504 }, 'timeout'] as const) {
      for (const then of [cut, expired, { status: 409, code: '23505', message: 'duplicate key' }]) {
        const r = await tried({ ...body, request: press }, { [fn]: [first, then] });
        assert.deepEqual([r.answer, r.calls], [LOST_503, calls], `${fn}: ${JSON.stringify([first, then])}`);
        assert.deepEqual(logged.mock.calls.at(-1)!.arguments.slice(0, 2), ['act failed', fn === 'act_once' ? 'post' : 'buy_card'], 'it is logged under the write\'s own name');
      }
    }
    // Two tries may be between the lost one and the answer.
    assert.deepEqual((await tried({ ...body, request: press }, { [fn]: [{ status: 502 }, { status: 503 }, cut] })).answer, LOST_503, fn);
  }
});

test('after a try that may have landed, a refusal is settled before it is said, with or without again', async () => {
  for (const [body, fn, calls] of WAYS) {
    for (const [refusal, said] of [[slow, { status: 400, body: { error: 'slow down', code: 'P0001' } }], [barred, { status: 403, body: { error: 'you are out', hint: BARRED_HINT } }]] as const) {
      for (const again of [false, true]) {
        const say = (settle: Try) => tried({ ...body, request: press, ...(again ? { again } : {}) }, { [fn]: [{ status: 502 }, refusal], settle_request: [settle] });
        const all = [...(again ? ['request_answer'] : []), ...calls, 'settle_request'];
        const nothing = await say({ status: 200, value: { did: 'nothing' } });
        assert.deepEqual([nothing.answer, nothing.calls, nothing.sent], [said, all, []], `${fn}, nothing`);
        for (const failing of [cut, expired]) {
          const failed = await say(failing);
          assert.deepEqual([failed.answer, failed.calls, failed.sent], [LOST_503, all, []], `${fn}, the settling failing`);
        }
      }
    }
    // With no lost try before it, a press sent again is answered from the settling alone: it was looked up by its digest first.
    const looked = await tried({ ...body, request: press, again: true }, { [fn]: [slow], settle_request: [{ status: 200, value: { did: 'landed', answer: made } }] });
    assert.deepEqual([looked.answer, looked.calls.at(-1)], [{ status: 200, body: made }, 'settle_request'], fn);
    // A database that finds no account cannot settle for it, so whether the first try landed stays unknown.
    const nobody = await tried({ ...body, request: press }, { [fn]: [{ status: 502 }, { status: 403, code: '28000', message: 'sign in first', hint: REFUSAL_HINT }] });
    assert.deepEqual([nobody.answer, nobody.calls], [LOST_503, calls], fn);
  }
});

test('after a lost try, an id that landed is asked for with this press\'s own digest, so another press\'s answer is never given as its own', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const other = { id: target, kind: 'post', thread };
  const reused = { status: 400, code: 'P0001', message: 'that request was for something else; press again', hint: REFUSAL_HINT };
  for (const [body, fn, calls] of WAYS) {
    for (const again of [false, true]) {
      const looks: Try[] = again ? [{ status: 200, value: null }] : [];
      const say = (refusal: Try, asked: readonly Try[]) => tried({ ...body, request: press, ...(again ? { again } : {}) },
        { [fn]: [{ status: 502 }, refusal], settle_request: [{ status: 200, value: { did: 'landed', answer: other } }], request_answer: [...looks, ...asked] });
      const all = [...(again ? ['request_answer'] : []), ...calls, 'settle_request', 'request_answer'];
      const mine = await say(slow, [{ status: 200, value: { answer: made } }]);
      assert.deepEqual([mine.answer, mine.calls, mine.sent], [{ status: 200, body: made }, all, []], `${fn}, its own`);
      const theirs = await say(reused, [reused]);
      assert.deepEqual([theirs.answer, theirs.calls, theirs.sent], [{ status: 400, body: { error: reused.message, code: 'P0001' } }, all, []], `${fn}, another's`);
      const nobody = { status: 403, code: '28000', message: 'sign in first', hint: REFUSAL_HINT };
      for (const failing of [cut, expired, nobody, { status: 200, value: null }]) {
        const failed = await say(slow, [failing]);
        assert.deepEqual([failed.answer, failed.calls, failed.sent], [LOST_503, all, []], `${fn}, ${JSON.stringify(failing)}`);
      }
      assert.match(String(logged.mock.calls.at(-1)!.arguments[2]), /an id that had landed is not there/, 'the last of those, an answer of nothing, is logged as what it is');
    }
  }
});

test('the question asked after a lost try carries the claim\'s own digest', async () => {
  const slowed = Object.assign(new DatabaseError('x: slow down', 'P0001', 400, 'slow down', REFUSAL_HINT), { mayHaveRunBefore: true });
  const r = await run({ ...play, request: press }, { act_once_for: slowed, settle_request: { did: 'landed', answer: null }, request_answer: { answer: made } });
  const digest = r.calls.find((c) => c.fn === 'act_once_for')!.args.digest;
  assert.deepEqual(r.calls.at(-1), { who: 'player', fn: 'request_answer', args: { request: press, digest } });
  assert.deepEqual(r.out, { status: 200, body: made, landed: true });
});

test('a session refused after a lost try is logged by its code alone, never in the gateway\'s words', async (t) => {
  const logged = t.mock.method(console, 'error', () => {});
  const echo = { status: 401, message: 'you sent Bearer a-session' };
  const settled = { status: 200, value: { did: 'landed', answer: made } };
  for (const [body, fn] of WAYS) {
    const name = fn === 'act_once' ? 'post' : 'buy_card';
    for (const [what, tries] of [[name, { [fn]: [{ status: 502 }, echo] }], ['settle_request', { [fn]: [{ status: 502 }, slow], settle_request: [echo] }],
      ['request_answer', { [fn]: [{ status: 502 }, slow], settle_request: [settled], request_answer: [echo] }]] as const) {
      logged.mock.resetCalls();
      const r = await tried({ ...body, request: press }, tries);
      assert.deepEqual(r.answer, LOST_503, what);
      assert.deepEqual(logged.mock.calls.map((c) => c.arguments), [['act failed', what, 'the session was refused: no code, so the gateway refused the request']]);
    }
  }
  logged.mock.resetCalls();
  await tried({ ...reply, request: press }, { act_once: [{ status: 502 }, expired] });
  assert.deepEqual(logged.mock.calls[0]!.arguments, ['act failed', 'post', 'the session was refused: PGRST301']);
});

test('that a refusal waited to be settled is never part of the answer', async () => {
  const slowed = Object.assign(new DatabaseError('x: slow down', 'P0001', 400, 'slow down', REFUSAL_HINT), { mayHaveRunBefore: true });
  const db: Db = { rpc: async <T>(fn: string) => { if (fn === 'settle_request') return { did: 'nothing' } as T; throw slowed; } };
  const out = await runAction({ player: db, service: db }, walled, { action: 'post', thread: id, character: id, body: 'x', request: press });
  assert.deepEqual(out, { status: 400, body: { error: 'slow down', code: 'P0001' } });
});

test('with no try that may have landed before it, an error is answered as it was: nothing was sent, and nothing is settled', async () => {
  const broke = { status: 500, body: { error: 'something went wrong. Try again', sent: false } };
  for (const [body, fn, calls] of WAYS) {
    // A 503 never reached a database that ran it.
    assert.deepEqual(await tried({ ...body, request: press }, { [fn]: [{ status: 503 }, cut] }), { answer: broke, calls, sent: [] }, fn);
    const refused = await tried({ ...body, request: press }, { [fn]: [{ status: 503 }, slow] });
    assert.deepEqual([refused.answer, refused.calls], [{ status: 400, body: { error: 'slow down', code: 'P0001' } }, calls], fn);
  }
  // A read before the write is what failed: no write was sent.
  const read = await tried({ ...purchase, request: press }, { whoami: [{ status: 502 }, cut] });
  assert.deepEqual([read.answer, read.calls], [broke, ['whoami', 'whoami']]);
  // An action with no id is not changed, the one that is safe to repeat without one included.
  const open = await tried({ action: 'openAccount' }, { open_account: [{ status: 502 }, expired] });
  assert.deepEqual([open.answer, open.calls], [{ status: 401, body: { error: 'sign in to act' } }, ['open_account', 'open_account']]);
  assert.deepEqual((await tried({ action: 'openAccount' }, { open_account: [{ status: 502 }, cut] })).answer, broke);
});
