// The index a persona browses, its answer, and the odds of keeping a reply.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { browseSchema, INDEX_MOST, indexLines, keepsReply, OPENS_MOST, repairBrowse, type IndexInput, type IndexThread } from './browse.ts';
import { DUTY_SPECS } from './duties.ts';
import { schemaProblems } from './schema.ts';

const now = Date.parse('2026-11-04T17:37:00.000Z');
const thread = (n: number, o: Partial<IndexThread> = {}): IndexThread => ({
  thread: `thread-${n}`, title: `Title ${n}`, board: 'General Discussion', starter: 'Ann', posts: 88, fresh: 41, lastBy: 'Bo', lastAt: now - 3_600_000, reactions: 73, marks: [], reactOnly: false, ...o,
});
const THREADS = [
  thread(1, { title: 'Alpha stands alone', board: 'The Fan Corner', fresh: 14, reactions: 52, marks: ['you started it', 'someone quoted you'] }),
  thread(2, { title: 'Bravo first half\nBravo second half', fresh: 16, reactions: 57 }),
  thread(3, { title: 'Charlie', fresh: 18, reactions: 59 }),
];
const REASON = 'Ann named you in Alpha stands alone.';
const MAY_START = 'Bravo could be spun into a thread of your own.';
const index = (o: Partial<IndexInput> = {}): IndexInput => ({ threads: THREADS, post: { reason: REASON, mayStart: MAY_START }, reacts: true, now, ...o });
const lineOf = (text: string, n: number) => text.split('\n').filter((l) => new RegExp(`^${n}(?!\\d)`).test(l));

test('the bounds: three threads opened, thirty listed', () => {
  assert.equal(OPENS_MOST, 3);
  assert.equal(INDEX_MOST, 30);
});

test('each thread is one numbered line with its title, board, marks and counts', () => {
  const text = indexLines(index());
  const holds = [
    ['Alpha stands alone', 'The Fan Corner', 'you started it', 'someone quoted you', '14', '52'],
    ['Bravo first half', 'Bravo second half', 'General Discussion', '16', '57'],
    ['Charlie', 'General Discussion', '18', '59'],
  ];
  const at = holds.map((parts, n) => {
    const line = lineOf(text, n + 1);
    assert.equal(line.length, 1, `one line starts with ${n + 1}: ${text}`);
    for (const part of parts) assert.ok(line[0]!.includes(part), `${n + 1}: ${part}`);
    return text.split('\n').indexOf(line[0]!);
  });
  assert.deepEqual(at, [...at].sort((a, b) => a - b), 'in the order given');
});

test('with a post to spend it gives the reason and what may be started, and says where the persona cannot post', () => {
  const plain = indexLines(index());
  assert.ok(plain.includes(REASON));
  assert.ok(plain.includes(MAY_START));
  assert.ok(!indexLines(index({ post: { reason: REASON, mayStart: null } })).includes(MAY_START));
  const closed = indexLines(index({ threads: [THREADS[0]!, THREADS[1]!, { ...THREADS[2]!, reactOnly: true }] }));
  assert.notEqual(closed, plain);
  for (const n of [1, 2]) assert.deepEqual(lineOf(closed, n), lineOf(plain, n), 'nothing said of the others');
});

test('with no post to spend it says so, and says nothing of where the persona cannot post', () => {
  const text = indexLines(index({ post: null }));
  assert.ok(!text.includes(REASON));
  assert.match(text.split('\n').filter((l) => !/^\d/.test(l)).join('\n'), /post/i);
  assert.equal(indexLines(index({ post: null, threads: THREADS.map((t) => ({ ...t, reactOnly: true })) })), text);
});

test('the schema asks for the numbers to open, and for `start` only where a thread may be started', () => {
  const s = browseSchema(index()) as any;
  assert.equal(s.properties.open.type, 'array');
  assert.equal(s.properties.open.items.type, 'integer');
  assert.ok(s.required.includes('open'));
  assert.equal(s.properties.start.type, 'boolean');
  assert.ok(!JSON.stringify(s).includes('maxItems'));
  for (const post of [null, { reason: REASON, mayStart: null }]) {
    const without = browseSchema(index({ post })) as any;
    assert.deepEqual(Object.keys(without.properties), ['open']);
  }
});

test('the schema, with thirty threads and a thread to start, has no problem for the provider', () => {
  const threads = Array.from({ length: 30 }, (_, n) => thread(n + 1));
  assert.deepEqual(schemaProblems(browseSchema(index({ threads }))), []);
});

test('the numbers become thread ids in the order given, and a bad one is dropped with a trim', () => {
  const four = index({ threads: [...THREADS, thread(4)] });
  const ok = (raw: unknown, i = four) => {
    const out = repairBrowse(raw, i);
    assert.ok(out.ok, JSON.stringify(raw));
    return out;
  };
  assert.deepEqual(ok({ open: [2, 1] }).open, ['thread-2', 'thread-1']);
  assert.deepEqual(ok({ open: [] }).open, []);
  assert.deepEqual(ok({ open: ['2'] }).open, ['thread-2']);
  for (const [raw, open] of [[[9, 2], ['thread-2']], [[0, 2], ['thread-2']], [[2, 2], ['thread-2']], [[4, 3, 2, 1], ['thread-4', 'thread-3', 'thread-2']]] as const) {
    const out = ok({ open: raw });
    assert.deepEqual(out.open, open);
    assert.ok(out.trims.length >= 1, `a trim for ${JSON.stringify(raw)}`);
  }
});

test('an answer with no `open` list is not ok and says why', () => {
  for (const raw of [{}, null, 'open', { open: 2 }, { start: true }]) {
    const out = repairBrowse(raw, index());
    assert.ok(!out.ok, JSON.stringify(raw));
    assert.ok(out.why.length > 0, JSON.stringify(raw));
  }
});

test('`start` is true only where it was offered and answered true', () => {
  const start = (raw: unknown, i = index()) => { const out = repairBrowse(raw, i); assert.ok(out.ok); return out.start; };
  assert.equal(start({ open: [], start: true }), true);
  assert.equal(start({ open: [], start: false }), false);
  assert.equal(start({ open: [] }), false);
  assert.equal(start({ open: [], start: true }, index({ post: null })), false);
  assert.equal(start({ open: [], start: true }, index({ post: { reason: REASON, mayStart: null } })), false);
});

test('a reply is always kept at depth 0 or keep 1, never at keep 0 deeper, and the same each time', () => {
  for (let n = 0; n < 50; n++) {
    const day = `day-${n}`;
    assert.equal(keepsReply(0, 0, day, 'fangame', 't1'), true);
    assert.equal(keepsReply(0, 0.5, day, 'fangame', 't1'), true);
    assert.equal(keepsReply(5, 1, day, 'fangame', 't1'), true);
    assert.equal(keepsReply(1, 0, day, 'fangame', 't1'), false);
    assert.equal(keepsReply(4, 0, day, 'fangame', 't1'), false);
    assert.equal(keepsReply(1, 0.5, day, 'fangame', 't1'), keepsReply(1, 0.5, day, 'fangame', 't1'));
  }
});

test('over 2,000 days at depth 1 and keep 0.5, about half are kept', () => {
  let kept = 0;
  for (let n = 0; n < 2000; n++) {
    const day = new Date(Date.parse('2026-01-01T00:00:00Z') + n * 86_400_000).toISOString().slice(0, 10);
    if (keepsReply(1, 0.5, day, 'fangame', 't1')) kept += 1;
  }
  assert.ok(kept >= 900 && kept <= 1100, String(kept));
});

test('browsing is a chat duty on the light tier', () => {
  assert.deepEqual((DUTY_SPECS as Readonly<Record<string, unknown>>).browse, { mode: 'chat', tier: 'light' });
});
