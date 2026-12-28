// One press happens once, Task 2 (docs/plans/2026-12-24-one-press-plan.md): the act function takes the id. The two connections are the act
// function's own (`actDbs`) over a hand-made fetch that writes down each call and answers it as PostgREST would, so a refusal and a lost
// answer arrive as they do at the edge.
//
// Not decided by the Spec, so not asserted: whether the text kick runs where request_answer or settle_request gives the answer; what a
// request_answer that fails with a 5xx is answered with.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { REFUSAL_HINT, SAFE_TO_REPEAT, actDbs, handleAction } from './core.ts';

const U = (n: number) => `${String(n).repeat(8)}-${String(n).repeat(4)}-4${String(n).repeat(3)}-8${String(n).repeat(3)}-${String(n).repeat(12)}`;
const id = U(1), thread = U(2), character = U(3), account = U(4), press = U(5), other = U(6);

// Only what these actions' decisions read.
const instance = {
  cards: [{ key: 'writer', writes: {}, validateState: (state: unknown) => ({ ok: true, value: state }) }], gear: [], reactions: [{ key: 'up' }], classes: [{ key: 'alpha' }],
  settings: { economy: {}, postMaxLength: 1000, titleMaxLength: 100, pollOptionsMax: 10 },
} as never;

interface Call { readonly who: 'player' | 'service'; readonly fn: string; readonly args: Record<string, unknown> }
/** What one call answers: a value, `refuse` (PostgREST's error, a refusal in a SQL function's own words unless said otherwise), or `lost` (no answer comes back). */
type Said = { readonly refuse: string; readonly hint?: string; readonly code?: string; readonly status?: number } | { readonly lost: true; readonly times?: number } | { readonly value: unknown };
const value = (v: unknown): Said => ({ value: v });
const answered = { id, kind: 'post', thread };

async function run(body: unknown, says: Record<string, Said> = {}) {
  const calls: Call[] = [];
  const lost = new Map<string, number>();
  const fetch = (async (url: string, init: { headers: Record<string, string>; body: string }) => {
    const fn = String(url).split('/rpc/')[1]!;
    const args = JSON.parse(init.body) as Record<string, unknown>;
    calls.push({ who: init.headers.apikey === 'service-key' ? 'service' : 'player', fn, args });
    // The write answers what the function it names would, unless a case says otherwise.
    const inner = fn === 'act_once' || fn === 'act_once_for' ? says[args.call as string] : undefined;
    const said = says[fn] ?? (fn === 'whoami' ? value(account) : fn === 'surface_groups_on' || fn === 'request_answer' ? value(null)
      : fn === 'act_once' || fn === 'act_once_for' ? value({ answer: inner && 'value' in inner ? inner.value : answered, again: false })
        : value(answered));
    if ('lost' in said) {
      const n = (lost.get(fn) ?? 0) + 1;
      lost.set(fn, n);
      if (n <= (said.times ?? Infinity)) throw new TypeError('socket hang up');
      return new Response(JSON.stringify({ answer: answered, again: true }), { status: 200 });
    }
    if ('refuse' in said) return new Response(JSON.stringify({ code: said.code ?? 'P0001', message: said.refuse, hint: said.hint ?? REFUSAL_HINT }), { status: said.status ?? 400 });
    return new Response(JSON.stringify(said.value), { status: 200 });
  }) as unknown as typeof globalThis.fetch;
  const dbs = actDbs({ url: 'http://db.test', key: 'service-key', publishable: 'public-key', session: 'a-session', fetch, sleep: async () => {} });
  const sent: unknown[] = [];
  const wrote: string[] = [];
  let later: (() => Promise<void>) | undefined;
  const out = await handleAction({
    dbs, instance, body,
    send: async (messages) => { sent.push(...messages); },
    after: (work) => { later = work; },
    write: async (post) => { wrote.push(post); },
  });
  await later?.();
  return { status: out.status, body: out.body, broadcasts: out.broadcasts ?? [], calls, sent, wrote };
}

const names = (calls: readonly Call[]) => calls.map((c) => `${c.who}:${c.fn}`);
const shape = (r: { status: number; body: unknown }) => ({ status: r.status, body: r.body });

const post = { action: 'post', thread, character, body: 'Hello.' };
const buy = { action: 'buyCard', slot: id, price: 100 };

const PLAYER: readonly Record<string, unknown>[] = [
  { action: 'startThread', board: 'general', character, title: 'T', body: 'B' },
  post,
  { action: 'edit', post: id, character, body: 'B' },
  { action: 'spin', origin: id, character, title: 'T', body: 'B' },
  { action: 'apologize', move: id, character, title: 'T', body: 'B' },
  { action: 'react', act: id, character, kind: 'up' },
  { action: 'castBallot', poll: id, character, picks: [0] },
  { action: 'closePoll', poll: id, character },
  { action: 'closePollAsAdmin', poll: id },
  { action: 'turn', character, class: 'alpha', loudness: 'silent' },
  { action: 'announceTurn', character, thread },
  { action: 'withdrawTurn', character },
  { action: 'unmask', character, thread },
  { action: 'giveUp', character },
  { action: 'reclaim', character },
  { action: 'writeLetter', character, class: 'alpha', text: 'Please.' },
  { action: 'createCharacter', name: 'Ada', class: 'alpha' },
  { action: 'reverseCard', play: id },
];
const SERVICE: readonly Record<string, unknown>[] = [
  buy,
  { action: 'buyPack', slot: id, price: 100 },
  { action: 'donate', character, drive: id, amount: 100 },
  { action: 'withdrawOffer', offer: id },
  { action: 'takeBack', character, set: id },
  { action: 'openGift', box: id },
];

/** The press's write beside today's calls: the same reads, then one claim naming today's function and arguments, and today's answer. */
async function writtenOnce(body: Record<string, unknown>, asService: boolean, says: Record<string, Said> = {}) {
  const today = await run(body, says);
  assert.equal(today.status, 200, String(body.action));
  const now = await run({ ...body, request: press }, says);
  const write = today.calls.at(-1)!;
  const claim = now.calls.at(-1)!;
  assert.deepEqual(names(now.calls), [...names(today.calls.slice(0, -1)), asService ? 'service:act_once_for' : 'player:act_once'], String(body.action));
  assert.deepEqual(now.calls.slice(0, -1), today.calls.slice(0, -1), String(body.action));
  const { digest, ...rest } = claim.args;
  assert.ok(typeof digest === 'string' && digest.length > 0, `${body.action}: a digest`);
  assert.deepEqual(rest, { ...(asService ? { who: account } : {}), request: press, call: write.fn, args: write.args }, String(body.action));
  assert.deepEqual(shape(now), shape(today), String(body.action));
  assert.deepEqual(now.broadcasts, today.broadcasts, String(body.action));
  assert.deepEqual(now.sent, today.sent, String(body.action));
  assert.deepEqual(now.wrote, today.wrote, String(body.action));
  return now;
}

test('a player\'s action with a request is written by one act_once, with today\'s status, body and broadcasts', async () => {
  for (const body of PLAYER) await writtenOnce(body, false);
});

test('an action written as the service is written by one act_once_for, for the caller', async () => {
  for (const body of SERVICE) await writtenOnce(body, true);
});

test('a post written once sends its broadcasts by the inner function\'s name and answer', async () => {
  const now = await writtenOnce(post, false);
  assert.ok(now.sent.length > 0, 'a post is sent live');
});

test('an edit written once still kicks the card texts its post waits for', async () => {
  const now = await writtenOnce({ action: 'edit', post: id, character, body: 'New words.' }, false);
  assert.deepEqual(now.wrote, [id]);
});

test('a present opened once still sends its Acts and kicks the gift\'s write', async () => {
  const gift = { open: { id: other, thread }, gift: { id, thread, target_act_id: id, payload: { card: 'writer' } } };
  const now = await writtenOnce({ action: 'openGift', box: id }, true, { open_gift: value(gift) });
  assert.equal(now.sent.length, 2);
  assert.deepEqual(now.wrote, [id]);
});

test('a request that is not a UUID is refused on the field request, and nothing is called', async () => {
  for (const request of ['abc', '', 7, `${press}0`]) {
    for (const body of [post, buy]) {
      const r = await run({ ...body, request });
      assert.equal(r.status, 400, JSON.stringify(request));
      assert.equal((r.body as { field?: string }).field, 'request', JSON.stringify(request));
      assert.deepEqual(r.calls, [], JSON.stringify(request));
    }
  }
});

test('[holds] with no request a player\'s action makes exactly today\'s call and answer', async () => {
  const r = await run(post);
  assert.deepEqual(shape(r), { status: 200, body: answered });
  assert.deepEqual(r.calls, [{ who: 'player', fn: 'post', args: { in_thread: thread, through: character, body: 'Hello.', quoting: null } }]);
  assert.deepEqual(r.sent, [{ topic: `thread:${thread}`, event: 'act', payload: answered }]);
});

test('[holds] with no request an action written as the service makes exactly today\'s calls', async () => {
  const r = await run(buy);
  assert.deepEqual(shape(r), { status: 200, body: answered });
  assert.deepEqual(r.calls, [{ who: 'player', fn: 'whoami', args: {} }, { who: 'service', fn: 'buy_card', args: { slot: id, price: 100, who: account } }]);
});

test('[holds] an action outside ONCE makes exactly today\'s calls and answer, whatever its request and again say', async () => {
  const save = { action: 'saveEffect', character, play: id, state: { done: true } };
  const says = { card_of_play: value('writer') };
  for (const body of [{ action: 'createInvite' }, { action: 'reissueInvite', invite: 1 }, { action: 'openAccount' }, save]) {
    const today = await run(body, says);
    assert.equal(today.status, 200, body.action);
    for (const extra of [{ request: press }, { request: press, again: true }, { again: true }, { request: 'abc' }, { request: 7, again: true }, { request: null }]) {
      const r = await run({ ...body, ...extra }, says);
      assert.deepEqual(r.calls, today.calls, `${body.action} ${JSON.stringify(extra)}`);
      assert.deepEqual(shape(r), shape(today), `${body.action} ${JSON.stringify(extra)}`);
    }
  }
});

test('[holds] a request of null is no request', async () => {
  for (const body of [post, buy]) {
    const today = await run(body);
    for (const extra of [{ request: null }, { request: null, again: true }]) {
      const r = await run({ ...body, ...extra });
      assert.deepEqual(r.calls, today.calls, `${body.action} ${JSON.stringify(extra)}`);
      assert.deepEqual(shape(r), shape(today));
      assert.deepEqual(r.sent, today.sent);
    }
  }
});

const digestOf = async (body: Record<string, unknown>): Promise<string> => {
  const r = await run({ request: press, ...body });
  const claim = r.calls.find((c) => c.fn === 'act_once' || c.fn === 'act_once_for');
  assert.ok(claim, `a claim for ${JSON.stringify(body)}: ${names(r.calls).join(', ')}`);
  assert.ok(typeof claim.args.digest === 'string' && claim.args.digest.length > 0, 'a non-empty digest');
  return claim.args.digest;
};
const pronouns = { subject: 'they', object: 'them', determiner: 'their', possessive: 'theirs', reflexive: 'themself', plural: true };
const born = { action: 'createCharacter', name: 'Ada', class: 'alpha', pronouns };
const backwards = (o: Record<string, unknown>): Record<string, unknown> => Object.fromEntries(Object.entries(o).reverse());

test('two requests that differ only in again, in request or in the order of their keys have the same digest', async () => {
  const base = await digestOf(post);
  assert.equal(await digestOf({ ...post, request: other }), base, 'another request id');
  assert.equal(await digestOf({ ...post, again: true }), base, 'again');
  assert.equal(await digestOf(backwards({ ...post, request: press })), base, 'the order of the keys');
  assert.equal(await digestOf(backwards({ ...born, pronouns: backwards(pronouns) })), await digestOf(born), 'the order of nested keys');
  const asked = await run({ ...post, request: press, again: true });
  assert.equal(asked.calls[0]!.args.digest, base, 'request_answer is asked with the same digest');
});

test('requests that differ in any other value have different digests', async () => {
  const pairs: [string, Record<string, unknown>, Record<string, unknown>][] = [
    ['the words', post, { ...post, body: 'Hello!' }],
    ['the thread', post, { ...post, thread: other }],
    ['the character', post, { ...post, character: other }],
    ['a quoted post', post, { ...post, quote: id }],
    ['the action', { action: 'buyCard', slot: id, price: 100 }, { action: 'buyPack', slot: id, price: 100 }],
    ['a number', buy, { ...buy, price: 101 }],
    ['a list', { action: 'castBallot', poll: id, character, picks: [0] }, { action: 'castBallot', poll: id, character, picks: [1] }],
    ['a nested value', born, { ...born, pronouns: { ...pronouns, plural: false } }],
    ['a field the action does not read, added', post, { ...post, extra: 'x' }],
    ['a field the action does not read, changed', { ...post, extra: 'x' }, { ...post, extra: 'y' }],
    ['the order of a list', { action: 'castBallot', poll: id, character, picks: [0, 1] }, { action: 'castBallot', poll: id, character, picks: [1, 0] }],
  ];
  for (const [what, a, b] of pairs) assert.notEqual(await digestOf(a), await digestOf(b), what);
});

test('with again, a press that already landed is answered from request_answer alone, with no broadcasts', async () => {
  const landed = { id: other, kind: 'post', thread };
  for (const body of [post, { action: 'edit', post: id, character, body: 'B' }, buy]) {
    const r = await run({ ...body, request: press, again: true }, { request_answer: value({ answer: landed }) });
    assert.deepEqual(names(r.calls), ['player:request_answer'], String(body.action));
    const { digest, ...rest } = r.calls[0]!.args;
    assert.ok(typeof digest === 'string' && digest.length > 0);
    assert.deepEqual(rest, { request: press });
    assert.deepEqual(shape(r), { status: 200, body: landed });
    assert.deepEqual([r.broadcasts, r.sent], [[], []]);
  }
});

test('with again, a press that has not landed asks first and then goes on as it would', async () => {
  for (const [body, side] of [[post, 'player:act_once'], [buy, 'service:act_once_for']] as const) {
    const first = await run({ ...body, request: press });
    const r = await run({ ...body, request: press, again: true });
    assert.deepEqual(names(r.calls), ['player:request_answer', ...names(first.calls)]);
    assert.equal(names(r.calls).at(-1), side);
    assert.deepEqual(r.calls.slice(1), first.calls);
    assert.deepEqual(shape(r), shape(first));
    assert.deepEqual(r.broadcasts, first.broadcasts);
  }
});

const empty = { ...post, body: '' };
const landedAnswer = { id: other, kind: 'post', thread };

test('with again, a refusal by the rules settles first, and a press that landed answers its own answer', async () => {
  const r = await run({ ...empty, request: press, again: true }, { settle_request: value({ did: 'landed', answer: landedAnswer }) });
  assert.deepEqual(names(r.calls), ['player:request_answer', 'player:settle_request']);
  assert.deepEqual(r.calls[1]!.args, { request: press });
  assert.deepEqual(shape(r), { status: 200, body: landedAnswer });
  assert.deepEqual([r.broadcasts, r.sent], [[], []]);
});

test('with again, a refusal by the rules that settles as nothing is answered as today', async () => {
  const today = await run(empty);
  const r = await run({ ...empty, request: press, again: true }, { settle_request: value({ did: 'nothing' }) });
  assert.deepEqual(names(r.calls), ['player:request_answer', 'player:settle_request']);
  assert.deepEqual(shape(r), shape(today));
});

test('with again, a refusal by the database settles before anything is answered', async () => {
  for (const [body, fn, write] of [[post, 'post', 'act_once'], [buy, 'buy_card', 'act_once_for']] as const) {
    for (const hint of [REFUSAL_HINT, 'kayfabb.barred']) {
      const refuse: Said = { refuse: 'not now', hint };
      const today = await run(body, { [fn]: refuse });
      for (const landed of [true, false]) {
        const r = await run({ ...body, request: press, again: true },
          { [write]: refuse, settle_request: value(landed ? { did: 'landed', answer: landedAnswer } : { did: 'nothing' }) });
        const last = r.calls.slice(-2);
        assert.deepEqual(last.map((c) => c.fn), [write, 'settle_request'], `${fn} ${hint}`);
        assert.equal(last[1]!.who, 'player');
        assert.deepEqual(last[1]!.args, { request: press });
        assert.deepEqual(shape(r), landed ? { status: 200, body: landedAnswer } : shape(today), `${fn} ${hint} ${landed}`);
        // What settle_request answered is sent to nobody, and nothing is called after it (it is the last call above).
        assert.deepEqual([r.broadcasts, r.sent], [[], []], `${fn} ${hint} ${landed}`);
      }
    }
  }
});

test('[holds] without again, a refusal by the rules calls nothing and is answered as today', async () => {
  const today = await run(empty);
  const r = await run({ ...empty, request: press });
  assert.deepEqual(r.calls, []);
  assert.deepEqual(shape(r), shape(today));
});

test('without again, a refusal by the database calls no settle_request and is answered as today', async () => {
  const today = await run(post, { post: { refuse: 'not now' } });
  const r = await run({ ...post, request: press }, { act_once: { refuse: 'not now' } });
  assert.deepEqual(names(r.calls), ['player:act_once']);
  assert.deepEqual(shape(r), shape(today));
});

test('a write that answers again: true still sends today\'s broadcasts', async () => {
  const gift = { open: { id: other, thread }, gift: { id, thread } };
  for (const [body, write, fn, made] of [[post, 'act_once', 'post', answered], [{ action: 'openGift', box: id }, 'act_once_for', 'open_gift', gift]] as const) {
    const says = { [fn]: value(made) };
    const today = await run(body, says);
    assert.ok(today.sent.length > 0, fn);
    for (const extra of [{ request: press }, { request: press, again: true }]) {
      const r = await run({ ...body, ...extra }, { ...says, [write]: value({ answer: made, again: true }) });
      assert.equal(r.calls.at(-1)!.fn, write);
      assert.deepEqual(shape(r), shape(today), fn);
      assert.deepEqual(r.broadcasts, today.broadcasts, fn);
      assert.deepEqual(r.sent, today.sent, fn);
    }
  }
});

test('with again, a refusal by request_answer itself is answered as today, and settles nothing', async () => {
  for (const words of ['that request was for something else; press again', 'that was called off; press again']) {
    for (const [body, fn] of [[post, 'post'], [buy, 'buy_card']] as const) {
      const today = await run(body, { [fn]: { refuse: words } });
      const r = await run({ ...body, request: press, again: true }, { request_answer: { refuse: words } });
      assert.deepEqual(names(r.calls), ['player:request_answer'], `${fn}: ${words}`);
      assert.deepEqual(shape(r), shape(today), `${fn}: ${words}`);
      assert.deepEqual(r.sent, []);
    }
  }
});

// PostgREST's refusal of the session itself: a 401 with no hint.
const unsigned: Said = { refuse: 'JWT expired', code: 'PGRST301', hint: '', status: 401 };

test('with again, a request with no session is answered as today, and settles nothing', async () => {
  const today = await run(post, { post: unsigned });
  assert.equal(today.status, 401);
  for (const [body, write] of [[post, 'act_once'], [buy, 'act_once_for']] as const) {
    const atOnce = await run({ ...body, request: press, again: true }, { request_answer: unsigned });
    assert.deepEqual(names(atOnce.calls), ['player:request_answer'], write);
    assert.deepEqual(shape(atOnce), shape(today), write);
    // The session ends between the two calls.
    const later = await run({ ...body, request: press, again: true }, write === 'act_once' ? { act_once: unsigned } : { whoami: unsigned });
    assert.equal(later.calls[0]!.fn, 'request_answer', write);
    assert.equal(later.calls.some((c) => c.fn === 'settle_request'), false, write);
    assert.deepEqual(shape(later), shape(today), write);
  }
});

test('with again, a failure of the write that is no refusal is answered as today, and settles nothing', async () => {
  const failures: [string, Said][] = [['a lost answer', { lost: true }], ['a database error', { refuse: 'duplicate key', code: '23505', hint: '', status: 409 }]];
  for (const [what, failure] of failures) {
    for (const [body, fn, write] of [[post, 'post', 'act_once'], [buy, 'buy_card', 'act_once_for']] as const) {
      const today = await run(body, { [fn]: failure });
      assert.ok(today.status >= 500, `${fn}, ${what}: ${today.status}`);
      const r = await run({ ...body, request: press, again: true }, { [write]: failure });
      assert.equal(r.calls[0]!.fn, 'request_answer', `${fn}, ${what}`);
      assert.equal(r.calls.at(-1)!.fn, write, `${fn}, ${what}`);
      assert.equal(r.calls.some((c) => c.fn === 'settle_request'), false, `${fn}, ${what}`);
      assert.deepEqual(shape(r), shape(today), `${fn}, ${what}`);
    }
  }
});

test('with again, a failure of request_answer that is no refusal settles nothing', async () => {
  for (const body of [post, buy]) {
    const r = await run({ ...body, request: press, again: true }, { request_answer: { lost: true } });
    assert.equal(r.calls[0]!.fn, 'request_answer', body.action);
    assert.equal(r.calls.some((c) => c.fn === 'settle_request'), false, body.action);
  }
});

test('settle calls settle_request as the player and answers what it says, with no broadcasts', async () => {
  for (const said of [{ did: 'landed', answer: landedAnswer }, { did: 'nothing' }]) {
    const r = await run({ action: 'settle', request: press }, { settle_request: value(said) });
    assert.deepEqual(r.calls, [{ who: 'player', fn: 'settle_request', args: { request: press } }]);
    assert.deepEqual(shape(r), { status: 200, body: said });
    assert.deepEqual([r.broadcasts, r.sent], [[], []]);
  }
});

test('a write with a request whose answer is lost is still the 503 of today', async () => {
  for (const [body, fn, write] of [[post, 'post', 'act_once'], [buy, 'buy_card', 'act_once_for']] as const) {
    const today = await run(body, { [fn]: { lost: true } });
    assert.equal(today.status, 503);
    const r = await run({ ...body, request: press }, { [write]: { lost: true } });
    assert.equal(r.calls.at(-1)!.fn, write);
    assert.deepEqual(shape(r), shape(today));
  }
});

test('act_once and act_once_for are safe to send again', async () => {
  assert.equal(SAFE_TO_REPEAT('act_once'), true);
  assert.equal(SAFE_TO_REPEAT('act_once_for'), true);
  for (const [body, write] of [[post, 'act_once'], [buy, 'act_once_for']] as const) {
    const r = await run({ ...body, request: press }, { [write]: { lost: true, times: 1 } });
    const sends = r.calls.filter((c) => c.fn === write);
    assert.equal(sends.length, 2, `${write} is sent again after a lost answer`);
    assert.deepEqual(sends[1], sends[0]);
    assert.deepEqual(shape(r), { status: 200, body: answered });
  }
});
