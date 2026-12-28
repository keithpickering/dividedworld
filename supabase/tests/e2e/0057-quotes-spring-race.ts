/**
 * End to end: writers that quote several backed posts at once (supabase/migrations/0698_quotes_spring.sql; docs/plans/2026-12-28-staff-quotes-plan.md, Task 3). Two connections to the scratch database, each holding a transaction of
 * its own, with a third where one is needed to hold a row until both are waiting. No two of them deadlock, and a quote springs only the backs it saw before it waited: two posts quoting the same two posts in opposite orders, a new thread against a post, a quote racing a take-back of one of
 * three backs, a back set while a quote waits, and a start (or a spin) on a board that the tick then closes, while the tick holds a row the start waits for. Rows are committed under keys of their own and left. Run by tools/test-sql.mjs.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sql, session } from './psql-db.ts';

type Session = ReturnType<typeof session>;
const tag = Date.now().toString(36);
let made = 0;

const blocked = (mark: string) => Number(sql(`select count(*) from pg_stat_activity where datname = current_database() and wait_event_type = 'Lock' and query like '%${mark}%' and pid <> pg_backend_pid()`));
async function until(what: string, ok: () => boolean) {
  for (let i = 0; i < 200 && !ok(); i++) await new Promise((r) => setTimeout(r, 25));
  assert.ok(ok(), what);
}
function open(): Session {
  const s = session();
  s.send(`set deadlock_timeout = '100ms'; set lock_timeout = '10s';`);
  return s;
}

/** A card of its own for each back, so that one card's stack on a post never keeps another back from springing. */
function newCard() {
  const card = `q57${tag}${++made}`;
  sql(`insert into card_kinds (key, name, alignment, rarity, play, reaches, lasts) values ('${card}', 'Q57 ${card}', 'salty', 'common', 'cast', '{post}', null)`);
  return card;
}
/** psql's errors come on their own pipe, which can lag the echo that `done` waits for. */
const errorsIn = () => new Promise((r) => setTimeout(r, 200));

function player(label: string) {
  const name = `q57-${tag}-${label}-${++made}`;
  const account = sql(`select tests.account('${name}')`);
  return { account, character: sql(`select tests.character('${account}', '${name}')`) };
}
/** A post by a player of its own, with no back on it yet. */
function posted(thread: string) {
  const setter = player('set');
  const post = sql(`select tests.post('${setter.character}', '${thread}', 'Trapped ${made}.')`);
  return { ...setter, post };
}
/** Sets a back on a post of `posted`, by its author, and answers the back. */
function back(on: ReturnType<typeof posted>) {
  const card = newCard();
  sql(`insert into card_ledger (account, card, kind, price) values ('${on.account}', '${card}', 'bought', 0)`);
  return sql(`select set_card('${on.account}', '${card}', '${on.character}', '${on.post}', '{}', 0) ->> 'id'`);
}
/** A post by a player of its own, with a back on it. */
function trapped(thread: string) {
  const on = posted(thread);
  return { ...on, set: back(on) };
}
const words = (...posts: string[]) => posts.map((p) => sql(`select format('[quote=%s]%s[/quote]', id, payload ->> 'body') from acts where id = '${p}'`)).join('');
const springs = (set: string) => Number(sql(`select count(*) from acts where kind = 'spring' and payload ->> 'set' = '${set}'`));
const written = (character: string) => Number(sql(`select count(*) from acts where character = '${character}' and kind in ('post', 'spin')`));
const as = (account: string, stmt: string) => `begin; select tests.become('${account}'); ${stmt};`;
const thread = (title: string) => sql(`select tests.thread('Q57 ${tag} ${title}')`);

/** Holds both backs, sends the two statements and sees each wait, then lets go. */
async function crossed(backs: string[], first: { account: string; stmt: string }, second: { account: string; stmt: string }) {
  const r = open(), a = open(), b = open();
  try {
    r.send(`begin; select 1 from face_down where play in (${backs.map((x) => `'${x}'`).join(', ')}) for update;`);
    await r.done();
    a.send(as(first.account, first.stmt));
    await until(`the first waits; err ${a.err}`, () => blocked('q57-a') === 1);
    b.send(as(second.account, second.stmt));
    await until(`the second waits; err ${b.err}`, () => blocked('q57-b') === 1);
    r.send('commit;');
    a.send('commit;');
    b.send('commit;');
    await a.done(20_000);
    await b.done(20_000);
    await errorsIn();
    assert.doesNotMatch(a.err + b.err, /ERROR/, `neither fails: ${a.err} / ${b.err}`);
  } finally {
    r.close(); a.close(); b.close();
  }
}

test('two posts quoting the same two trapped posts in opposite orders both land, and each back springs once', async () => {
  const t = thread('opposite');
  const one = trapped(t), two = trapped(t), x = player('x'), y = player('y');
  await crossed([one.set, two.set],
    { account: x.account, stmt: `select /* q57-a */ post('${t}', '${x.character}', '${words(one.post, two.post)}')` },
    { account: y.account, stmt: `select /* q57-b */ post('${t}', '${y.character}', '${words(two.post, one.post)}')` });
  assert.equal(written(x.character) + written(y.character), 2, 'both posts landed');
  assert.deepEqual([springs(one.set), springs(two.set)], [1, 1], 'each back sprang once');
});

test('a new thread against a post, quoting the same two trapped posts in opposite orders, both land', async () => {
  const t = thread('start');
  const one = trapped(t), two = trapped(t), x = player('x'), y = player('y');
  await crossed([one.set, two.set],
    { account: x.account, stmt: `select /* q57-a */ start_thread('general', '${x.character}', 'Q57 ${tag}', '${words(one.post, two.post)}')` },
    { account: y.account, stmt: `select /* q57-b */ post('${t}', '${y.character}', '${words(two.post, one.post)}')` });
  assert.equal(written(x.character) + written(y.character), 2, 'the thread and the post landed');
  assert.deepEqual([springs(one.set), springs(two.set)], [1, 1], 'each back sprang once');
});

test('a quote of three racing a take-back of one of them: the back taken back first never springs, and the others do', async () => {
  const t = thread('taken first');
  const backs = [trapped(t), trapped(t), trapped(t)] as const;
  const gone = backs[1], x = player('x');
  const a = open(), b = open();
  try {
    a.send(`begin; select take_back('${gone.account}', '${gone.character}', '${gone.set}');`);
    await a.done();
    assert.doesNotMatch(a.err, /ERROR/, a.err);
    b.send(as(x.account, `select /* q57-t */ post('${t}', '${x.character}', '${words(...backs.map((k) => k.post))}')`));
    await until(`the quote waits for the take-back; err ${b.err}`, () => blocked('q57-t') === 1);
    a.send('commit;');
    b.send('commit;');
    await a.done(20_000);
    await b.done(20_000);
    await errorsIn();
    assert.doesNotMatch(a.err + b.err, /ERROR/, `neither fails: ${a.err} / ${b.err}`);
  } finally {
    a.close(); b.close();
  }
  assert.deepEqual(backs.map((k) => springs(k.set)), [1, 0, 1], 'the two left in place sprang');
});

test('the same race with the quote first: all three spring, and the take-back waits and is refused', async () => {
  const t = thread('quoted first');
  const backs = [trapped(t), trapped(t), trapped(t)] as const;
  const late = backs[1], x = player('x');
  const a = open(), b = open();
  try {
    a.send(as(x.account, `select post('${t}', '${x.character}', '${words(...backs.map((k) => k.post))}')`));
    await a.done();
    b.send(`begin; select /* q57-u */ take_back('${late.account}', '${late.character}', '${late.set}');`);
    await until(`the take-back waits for the quote; err ${b.err}`, () => blocked('q57-u') === 1);
    a.send('commit;');
    b.send('commit;');
    await a.done(20_000);
    await b.done(20_000);
    await errorsIn();
    assert.doesNotMatch(a.err, /ERROR/, a.err);
    assert.match(b.err, /there is no face-down card to take back there/, b.err);
    assert.doesNotMatch(b.err, /deadlock/, b.err);
  } finally {
    a.close(); b.close();
  }
  assert.deepEqual(backs.map((k) => springs(k.set)), [1, 1, 1], 'all three sprang');
});

test('a back set while a quote waits for a setter row does not spring on that write, and springs on a later quote', async () => {
  const t = thread('set while waiting');
  const one = trapped(t), two = posted(t), x = player('x'), y = player('y');
  let late = '';
  const h = open(), a = open();
  try {
    h.send(`begin; select 1 from characters where id = '${one.character}' for no key update;`);
    await h.done();
    a.send(as(x.account, `select /* q57-w */ post('${t}', '${x.character}', '${words(one.post, two.post)}')`));
    await until(`the quote waits for the setter's row; err ${a.err}`, () => blocked('q57-w') === 1);
    late = back(two);
    assert.equal(blocked('q57-w'), 1, 'the quote still waits once the back is set');
    h.send('commit;');
    a.send('commit;');
    await h.done(20_000);
    await a.done(20_000);
    await errorsIn();
    assert.doesNotMatch(h.err + a.err, /ERROR/, `neither fails: ${h.err} / ${a.err}`);
  } finally {
    h.close(); a.close();
  }
  assert.equal(written(x.character), 1, 'the post is written');
  assert.deepEqual([springs(one.set), springs(late)], [1, 0], 'the back seen before the wait sprang, and the one set during it stays set');
  sql(as(y.account, `select post('${t}', '${y.character}', '${words(two.post)}'); commit`));
  assert.equal(springs(late), 1, 'a later quote springs it');
});

for (const how of ['start', 'spin'] as const) {
  test(`a ${how} that waits for a staff setter's row holds no board key, so the tick that holds the row can close the board`, async () => {
    const key = `q57-${tag}-${how}`, board = `q57-${tag}-${how}`;
    sql(`insert into characters (name, staff, staff_kind, debuted_at) values ('Q57 Bot ${tag} ${how}', '${key}', 'persona', now());
         insert into boards (slug, name, description) values ('${board}', 'Q57 ${tag} ${how}', 'A board for the race.');`);
    const boardId = sql(`select id from boards where slug = '${board}'`);
    const t = thread(how);
    const post = sql(`select write_staff_act('${key}', 'post', '${t}', null, '{"body": "Quote the bot."}') ->> 'id'`);
    const card = newCard();
    const set = sql(`begin; select set_config('kayfabb.staff_writer', 'on', true) \\g /dev/null
      select place_set((select id from characters where staff = '${key}'), '${card}', '${post}', '{}', null, 0) ->> 'id'; commit;`);
    const x = player(how);
    const origin = sql(`select tests.post('${x.character}', '${t}', 'An origin.')`);
    const stmt = how === 'start'
      ? `select /* q57-k */ start_thread('${board}', '${x.character}', 'Q57 ${tag}', '${words(post)}')`
      : `select /* q57-k */ spin('${origin}', '${x.character}', 'Q57 ${tag}', '${words(post)}', board_slug => '${board}')`;
    const tick = open(), s = open();
    try {
      tick.send(`begin; select write_staff_act('${key}', 'post', '${t}', null, '{"body": "The tick speaks."}');`);
      await tick.done();
      s.send(as(x.account, stmt));
      await until(`the ${how} waits for the staff setter's row; err ${s.err}`, () => blocked('q57-k') === 1);
      tick.send(`select lock_board_closing('${boardId}');`);
      await tick.done(20_000);
      tick.send('commit;');
      s.send('commit;');
      await tick.done(20_000);
      await s.done(20_000);
      await errorsIn();
      assert.doesNotMatch(tick.err, /ERROR/, `the tick fails: ${tick.err} / ${how} ${s.err}`);
      // The start wakes as the tick commits, and may still find the board's key held (it is tried, never waited for): then it is refused in those words, and writes and springs nothing.
      const refused = /this board is being merged or closed right now/.test(s.err);
      if (!refused) assert.doesNotMatch(s.err, /ERROR/, `the ${how} fails: ${s.err}`);
      assert.equal(sql(`select count(*) from threads where board = '${boardId}'`), refused ? '0' : '1', 'the thread');
      assert.equal(springs(set), refused ? 0 : 1, 'the spring');
    } finally {
      tick.close(); s.close();
    }
  });
}
