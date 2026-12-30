/**
 * What a meeting is asked for when it rules on a request is something its prompt shows (issue #2919). Each test holds a written meeting with the real `runMeeting` over a stand-in database, takes every value its answer names out of
 * the prompt's own text, leaves every param it is not told to fill blank, and reads what `apply_meeting` was given: a test that writes an id by hand cannot tell that the model never sees one.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Situation } from '../../../engine/rehearsal/situation.ts';
import type { DigestRequest } from '../../../engine/system/digest.ts';
import type { ChatRequest, Models } from '../../../engine/system/model.ts';
import { instance } from '../../../instances/divided-world/index.ts';
import { boardFacts, situations } from '../../../instances/divided-world/rehearsal/situations.ts';
import { playMeeting } from '../../../tools/rehearse/situation.ts';
import { partOf } from '../../tests/e2e/meeting-fake.ts';

const PILE = situations.find((s) => s.key === 'request-pile')!;
type Rows<T> = { readonly list: readonly T[] };
type Board = { readonly id: string; readonly name: string };
const requests = (PILE.digest['requests'] as Rows<DigestRequest>).list;
const boards = (PILE.digest['boards'] as Rows<Board>).list;
const idOf = (name: string): string => boards.find((b) => b.name === name)!.id;
/** The saved meeting with some of its digest's lists replaced. */
const having = (digest: Record<string, readonly unknown[]>): Situation => ({
  ...PILE, digest: { ...PILE.digest, ...Object.fromEntries(Object.entries(digest).map(([key, list]) => [key, { ...(PILE.digest[key] as object), list }])) },
});

/* What a model could copy from the prompt. Each fails the test where the prompt does not show it. */
const escaped = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const found = (text: string, pattern: RegExp): string => {
  const m = pattern.exec(text);
  assert.ok(m, `the prompt shows ${pattern}: ${text}`);
  return m[1]!;
};
interface Shown {
  readonly system: string;
  /** The first message: the digest and the ids. */
  readonly message: string;
  /** The names of the params a request's move is asked for. */
  readonly asked: readonly string[];
  /** The kinds of move the schema lets a request be granted. */
  readonly kinds: readonly string[];
}
/** The number of the request whose post says `words`. */
const numberOf = (p: Shown, words: string): number => Number(found(p.message, new RegExp(`^Request (\\d+) in "[^\\n]*\\n(?:> [^\\n]*\\n)*?> [^\\n]*${escaped(words)}`, 'm')));
const titleOf = (p: Shown, id: number): string => found(p.message, new RegExp(`^Request ${id} in "([^\\n]*?)" on `, 'm'));
/** The name of the board a request's thread is on, as the request says it. */
const onOf = (p: Shown, id: number): string => found(p.message, new RegExp(`^Request ${id} in "[^\\n]*?" on ([^\\n]*?): `, 'm'));
const listed = (p: Shown): string => found(p.message, /# Ids you may use\n\n## Boards\n([\s\S]*?)\n\n/);
const boardOf = (p: Shown, name: string): string => found(listed(p), new RegExp(`^- ${escaped(name)}: ([0-9a-f-]{36})$`, 'm'));
/** A move as the schema asks for it: every param it has, blank where none is given. */
const moveOf = (p: Shown, kind: string, params: Record<string, string>, hours = 0) => ({ kind, params: Object.fromEntries(p.asked.map((k) => [k, params[k] ?? ''])), expires_in_hours: hours, why: 'They asked.' });
const grant = (id: number, move: unknown) => ({ id, ruling: 'fulfill', line: 'Granted, on the record.', move });

/** Holds the meeting with `rulings` as its staff turn's answer to the requests, and answers with what the database is handed for each and every trim. */
async function rule(rulings: (p: Shown) => readonly unknown[], situation: Situation = PILE, heldBack: readonly string[] = [], boss = situation.boss): Promise<{ readonly sent: readonly any[]; readonly trims: readonly string[] }> {
  // A meeting takes an error from its model for a failed part and goes on, so one from a test's own reading of the prompt is kept and thrown after it.
  let asked = 0;
  let wrong: unknown;
  const chat = async (r: ChatRequest) => {
    const staff = partOf(r as never) === 'staff';
    let value: unknown = {};
    if (staff) {
      asked++;
      const { ruling, move } = (r.schema as any).properties.requests.items.properties;
      assert.deepEqual(ruling.enum, move ? ['fulfill', 'reject'] : ['reject']);
      try { value = { requests: rulings({ system: r.system, message: r.messages[0]!.content, asked: Object.keys(move?.properties.params.properties ?? {}), kinds: move?.properties.kind.enum ?? [] }) }; } catch (e) { wrong = e; }
    }
    return { value, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 };
  };
  const held = await playMeeting({ situation, facts: boardFacts, instance, boss, heldBack, models: { chat, complete: async () => { throw new Error('no completions here'); } } as Models });
  if (wrong !== undefined) throw wrong;
  assert.equal(asked, 1, 'the meeting asked for its rulings once');
  assert.equal(held.status, 'ok', held.error ?? '');
  return { sent: held.payload!['requests'] ?? [], trims: held.payload!['record'].trims.filter((t: any) => t.path.startsWith('requests')).map((t: any) => `${t.path} ${t.predicate}`) };
}
const LOAM = 'move the whole gopher thread into Plumber Post Palace';
const loam = requests.find((r) => r.body.includes(LOAM))!;
const gopher = requests.find((r) => r.body.includes('requesting a move in the other direction'))!;

test('a granted move is the request\'s own thread, to the board as the prompt lists it, by its id, its name or both; the answer leaves the thread blank', async () => {
  for (const called of [(p: Shown) => boardOf(p, 'Plumber Post Palace'), (p: Shown) => found(listed(p), /^- (Plumber Post Palace): /m), (p: Shown) => found(listed(p), /^- (Plumber Post Palace: .*)$/m)]) {
    const { sent, trims } = await rule((p) => [grant(numberOf(p, LOAM), moveOf(p, 'moveThread', { board: called(p) }))]);
    assert.deepEqual([sent, trims], [[{
      id: loam.id, ruling: 'fulfill', line: 'Granted, on the record.',
      move: { kind: 'moveThread', params: { thread: loam.thread, board: idOf('Plumber Post Palace') }, expires_in_hours: 0, why: 'They asked.', line: null },
    }], []]);
  }
});

test('the prompt asks for no thread of a request\'s move, and says whose thread moves and where a board\'s id is', async () => {
  await rule((p) => {
    const words = found(p.system, /^(- fulfill: grant it with one move in "move".*)$/m);
    assert.ok(!/thread's id|\(thread,/.test(words), words);
    assert.ok(words.includes('moveThread (board, the board it goes to); renameBoard (board, name, premise); createBoard (name, premise); mergeBoard (board, into)'), words);
    assert.ok(words.includes('Each board is named by its id, from the boards under "Ids you may use"; thread is always blank.'), words);
    assert.ok(words.includes('A moveThread moves the thread of the request it answers, and no other: if another thread is meant, reject, and say to ask in that thread.'), words);
    return [];
  });
});

test('a rename and a merge take their boards by name too, and each kind a request may carry is kept', async () => {
  const { sent, trims } = await rule((p) => {
    const rename = numberOf(p, 'Please rename the Pointless Post Palace');
    const [merge, create] = [numberOf(p, 'requesting a move in the other direction'), numberOf(p, 'the Steel Chair bit')];
    return [
      grant(rename, moveOf(p, 'renameBoard', { board: onOf(p, rename), name: 'Silly Sock Sanctuary', premise: 'Socks.' }, 48)),
      grant(merge, moveOf(p, 'mergeBoard', { board: found(listed(p), /^- (Pointless Post Palace): /m), into: found(listed(p), /^- (General): /m) })),
      grant(create, moveOf(p, 'createBoard', { name: 'Chatty Chair Club', premise: 'Chairs.' })),
    ];
  });
  const palace = idOf('Pointless Post Palace');
  assert.deepEqual(sent.map((r) => [r.ruling, r.move?.kind, r.move?.params.board, r.move?.params.into, r.move?.params.name]), [
    ['fulfill', 'renameBoard', palace, undefined, 'Silly Sock Sanctuary'],
    ['fulfill', 'mergeBoard', palace, idOf('General'), undefined],
    ['fulfill', 'createBoard', undefined, undefined, 'Chatty Chair Club'],
  ]);
  assert.deepEqual(trims, []);
});

/** What becomes of a grant of Professor Loam's move whose answer names a thread all the same, though it is told to leave it blank. */
const naming = async (thread: (p: Shown) => string, situation?: Situation) => {
  const { sent, trims } = await rule((p) => {
    const move = moveOf(p, 'moveThread', { board: boardOf(p, 'Plumber Post Palace') });
    return [grant(numberOf(p, LOAM), { ...move, params: { ...move.params, thread: thread(p) } })];
  }, situation);
  return [sent[0].ruling, sent[0].move?.params.thread ?? null, trims];
};
const SET = 'requests[0].move.params.thread setByCode';
const REFUSED = ['reject', null, ['requests[0].move.params.thread ownRequestThread', 'requests[0].ruling fulfillToReject', 'requests[0].line grantLineNotPosted']];

test('an answer that names the request\'s own thread all the same, or no thread the meeting was shown, moves the request\'s own', async () => {
  for (const own of ['', '  ', loam.thread, ` ${loam.thread.toUpperCase()} `]) assert.deepEqual(await naming(() => own), ['fulfill', loam.thread, []], JSON.stringify(own));
  assert.deepEqual(await naming((p) => titleOf(p, loam.id)), ['fulfill', loam.thread, [SET]]);
  assert.deepEqual(await naming((p) => titleOf(p, loam.id).toUpperCase()), ['fulfill', loam.thread, [SET]]);
  for (const own of [(p: Shown) => `"${titleOf(p, loam.id)}"`, (p: Shown) => `${titleOf(p, loam.id)}: ${loam.thread}`]) assert.deepEqual(await naming(own), ['fulfill', loam.thread, [SET]]);
  for (const number of [(p: Shown) => `${numberOf(p, LOAM)}`, (p: Shown) => found(p.message, new RegExp(`^(Request ${loam.id}) in`, 'm')), (p: Shown) => `#${numberOf(p, LOAM)}`]) assert.deepEqual(await naming(number), ['fulfill', loam.thread, [SET]]);
  for (const nothing of ['this thread', 'n/a', '99', '0c4a7000-0000-4000-8000-000000000001']) assert.deepEqual(await naming(() => nothing), ['fulfill', loam.thread, [SET]], nothing);
});

test('an answer that names another thread the meeting was shown, by its id, its title or its request\'s number, is refused: a grant for one thread never moves another', async () => {
  assert.deepEqual(await naming((p) => titleOf(p, gopher.id)), REFUSED);
  assert.deepEqual(await naming(() => gopher.thread.toUpperCase()), REFUSED);
  // As the request's line writes it, in quotes and after its number, and as an id is written beside a name.
  assert.deepEqual(await naming((p) => found(p.message, new RegExp(`^Request ${gopher.id} in ("[^\\n]*?") on `, 'm'))), REFUSED);
  assert.deepEqual(await naming((p) => found(p.message, new RegExp(`^(Request ${gopher.id} in "[^\\n]*?") on `, 'm'))), REFUSED);
  assert.deepEqual(await naming((p) => `${titleOf(p, gopher.id)}: ${gopher.thread}`), REFUSED);
  assert.deepEqual(await naming((p) => `${titleOf(p, gopher.id)} (${gopher.thread})`), REFUSED);
  for (const said of [(t: string) => `${t}.`, (t: string) => `"${t}" on General`, (t: string) => `the thread: **${t}**`, (t: string) => `\u2018${t}\u2019`]) assert.deepEqual(await naming((p) => said(titleOf(p, gopher.id))), REFUSED, said('it'));
  assert.deepEqual(await naming((p) => `the thread of request ${numberOf(p, 'requesting a move in the other direction')}`), REFUSED);
  for (const number of [`${gopher.id}`, `request ${gopher.id}`, `#${gopher.id}`]) assert.deepEqual(await naming(() => number), REFUSED, number);
  // A thread listed by its id that no request is in.
  const asked = new Set(requests.map((r) => r.thread));
  const hot = (PILE.digest['threads'] as Rows<{ thread: string }>).list;
  const other = '0c4a7000-0000-4000-8000-0000000000aa';
  assert.ok(!asked.has(other));
  const situation = having({ threads: [{ ...hot[0]!, thread: other, title: 'A thread nobody asked about' }, ...hot.slice(1)] });
  for (const as of [/^- A thread nobody asked about: ([0-9a-f-]{36})$/m, /^- (A thread nobody asked about): /m, /^- (A thread nobody asked about: .*)$/m]) assert.deepEqual(await naming((p) => found(p.message, as), situation), REFUSED, String(as));
});

test('a title too long for the list of ids is known as the list cuts it, whose request it is', async () => {
  const long = (what: string) => `${what} ${'and so on '.repeat(9)}until the end`;
  const cut = (what: string) => (p: Shown) => found(p.message, new RegExp(`^- (${what} and so on [^\\n]*): `, 'm'));
  const renamed = new Map([[loam.id, long('Mine')], [gopher.id, long('Yours')]]);
  const situation = having({
    requests: requests.map((r) => ({ ...r, title: renamed.get(r.id) ?? r.title })),
    threads: [loam, gopher].map((r) => ({ ...(PILE.digest['threads'] as Rows<object>).list[0]!, thread: r.thread, title: renamed.get(r.id)! })),
  });
  assert.deepEqual(await naming(cut('Mine'), situation), ['fulfill', loam.thread, [SET]]);
  assert.deepEqual(await naming(cut('Yours'), situation), REFUSED);
});

test('a title inside a longer one is not the longer one, and a short title is only read where it is the whole answer', async () => {
  const titles = (mine: string, theirs: string) => having({ requests: requests.map((r) => (r === loam ? { ...r, title: mine } : r === gopher ? { ...r, title: theirs } : r)), threads: [] });
  assert.deepEqual(await naming((p) => titleOf(p, gopher.id), titles('The gopher thread', 'The gopher thread, part two')), REFUSED);
  assert.deepEqual(await naming((p) => titleOf(p, loam.id), titles('The gopher thread', 'The gopher thread, part two')), ['fulfill', loam.thread, [SET]]);
  assert.deepEqual(await naming(() => 'the thread it was asked in', titles('The gopher thread', 'Asked')), ['fulfill', loam.thread, [SET]]);
  assert.deepEqual(await naming((p) => `"${titleOf(p, gopher.id)}"`, titles('The gopher thread', 'Asked')), REFUSED);
  for (const theirs of ['Why me?', '¿Qué?']) assert.deepEqual(await naming((p) => `"${titleOf(p, gopher.id)}"`, titles('The gopher thread', theirs)), REFUSED, theirs);
  // Titles apart only by their marks: the answer that is one of them, mark for mark, is that one.
  assert.deepEqual(await naming(() => 'Why me?', titles('Why me!', 'Why me?')), REFUSED);
  assert.deepEqual(await naming(() => 'Why me', titles('Why me', 'Why me?')), ['fulfill', loam.thread, [SET]]);
  assert.deepEqual(await naming(() => '\u0915\u0940', titles('The gopher thread', '\u0915\u093e')), ['fulfill', loam.thread, [SET]], 'a vowel sign is part of its word');
});

test('two requests in threads of one title each move their own', async () => {
  const twins = having({ requests: requests.map((r) => (r === gopher ? { ...r, title: loam.title } : r)) });
  assert.deepEqual(await naming((p) => titleOf(p, loam.id), twins), ['fulfill', loam.thread, [SET]]);
});

/** Fifty boards that come before every other by name, which is as many as a meeting lists. */
const crowd = Array.from({ length: 50 }, (_, i) => ({ ...boards[0]!, id: `0c4a7000-0000-4000-8000-0000000001${String(i).padStart(2, '0')}`, name: `Aardvark Annex ${String(i).padStart(2, '0')}` }));

test('past the fifty boards a meeting lists, a request\'s own board can still be named as the request shows it, and another board cannot', async () => {
  const crowded = having({ boards: [...crowd, ...boards] });
  // A board on neither the list nor any request.
  const unasked = boards.find((b) => !requests.some((r) => r.board === b.id))!;
  const { sent, trims } = await rule((p) => {
    assert.equal(listed(p).split('\n').length, 50);
    assert.ok(!listed(p).includes('Pointless Post Palace') && !listed(p).includes('Plumber Post Palace'));
    const rename = numberOf(p, 'Please rename the Pointless Post Palace');
    return [
      grant(rename, moveOf(p, 'renameBoard', { board: onOf(p, rename), name: 'Silly Sock Sanctuary', premise: 'Socks.' }, 48)),
      grant(numberOf(p, 'the Steel Chair bit'), moveOf(p, 'moveThread', { board: boardOf(p, 'Aardvark Annex 07') })),
      grant(numberOf(p, LOAM), moveOf(p, 'moveThread', { board: unasked.name })),
    ];
  }, crowded);
  assert.deepEqual(sent.map((r) => [r.ruling, r.move?.params.board ?? null]), [['fulfill', idOf('Pointless Post Palace')], ['fulfill', crowd[7]!.id], ['reject', null]]);
  assert.ok(trims.some((t) => t.startsWith('requests[2].move.params.board ')), JSON.stringify(trims));
});

test('a name two boards share, one of them past the list, names neither', async () => {
  const palace = idOf('Pointless Post Palace');
  const { sent } = await rule((p) => {
    const rename = numberOf(p, 'Please rename the Pointless Post Palace');
    return [grant(rename, moveOf(p, 'renameBoard', { board: onOf(p, rename), name: 'Silly Sock Sanctuary', premise: 'Socks.' }, 48))];
  }, having({ boards: [...crowd.slice(1), { ...crowd[0]!, name: 'Aardvark Annex 99' }, ...boards], requests: requests.map((r) => (r.board === palace ? { ...r, boardName: 'Aardvark Annex 99' } : r)) }));
  assert.equal(sent[0].ruling, 'reject');
});

/* The kinds a Boss's arc holds back until a beat (`holdsBack`). The first Boss holds three of the four a request may carry. */
const FIRST = instance.system.roster.find((p) => p.key === instance.system.firstBoss)!;
const HELD = FIRST.holdsBack!.map((h) => h.kind);
/** The words on requests: from their heading to the next blank line. */
const wordsOf = (p: Shown): string => found(p.system, /^(Requests\. [\s\S]*?)(?:\n\n|$(?![\s\S]))/m);

test('a kind the Boss holds back is in neither the words nor the schema of what a request may be granted, and nothing says that one is held or until when', async () => {
  assert.deepEqual([...HELD].sort(), ['createBoard', 'mergeBoard', 'moveThread']);
  await rule((p) => {
    assert.deepEqual(p.kinds, ['renameBoard']);
    const words = wordsOf(p);
    for (const kind of HELD) assert.ok(!words.includes(kind), `${kind}: ${words}`);
    assert.ok(words.includes('of a kind a request may carry: renameBoard. '), words);
    assert.ok(words.includes('written blank where its kind does not use one: renameBoard (board, name, premise). Each board is named by its id'), words);
    assert.ok(words.includes('A renameBoard waits '), words);
    assert.match(words, /Its expires_in_hours is from \d+ to \d+ hours\. Its why is one line/);
    assert.ok(words.includes('- reject: refuse it. Give no move. A request that would need any other kind of move is refused: say no in your own words, and promise nothing for later.'), words);
    assert.ok(!/if another thread is meant/.test(words), words);
    assert.ok(!/hold(s|ing)? back|held back|not yet|\bbeat\b|unlock/i.test(words), words);
    for (const { until } of FIRST.holdsBack!) assert.ok(!words.includes(until), until);
    return [];
  }, PILE, HELD, FIRST.key);
});

test('once its beat unlocks the kind the words, the schema and the repair all take it, and the kinds still held stay out', async () => {
  const still = HELD.filter((k) => k !== 'moveThread');
  const { sent, trims } = await rule((p) => {
    assert.deepEqual([...p.kinds].sort(), ['moveThread', 'renameBoard']);
    const words = wordsOf(p);
    assert.ok(words.includes('moveThread (board, the board it goes to); renameBoard (board, name, premise). Each'), words);
    assert.ok(words.includes('A moveThread moves the thread of the request it answers') && !still.some((k) => words.includes(k)), words);
    return [grant(numberOf(p, LOAM), moveOf(p, 'moveThread', { board: boardOf(p, 'Plumber Post Palace') }))];
  }, PILE, still, FIRST.key);
  assert.deepEqual([sent[0].ruling, sent[0].move.params, trims], ['fulfill', { thread: loam.thread, board: idOf('Plumber Post Palace') }, []]);
});

test('a grant of a held kind all the same is a refusal that says why, with the Boss\'s yes left out of it; the Boss\'s own no is posted as written', async () => {
  const { sent, trims } = await rule((p) => [
    grant(numberOf(p, LOAM), moveOf(p, 'moveThread', { board: boardOf(p, 'Plumber Post Palace') })),
    { id: numberOf(p, 'the Steel Chair bit'), ruling: 'reject', line: 'No. The chairs stay where they are.' },
  ], PILE, HELD, FIRST.key);
  assert.deepEqual(sent.map((r) => [r.ruling, r.move ?? null, r.line]), [['reject', null, null], ['reject', null, 'No. The chairs stay where they are.']]);
  assert.deepEqual(trims, ['requests[0].move.kind heldBack', 'requests[0].ruling fulfillToReject', 'requests[0].line grantLineNotPosted']);
});

test('a Boss that holds back every kind a request may carry is asked only for refusals', async () => {
  const { sent } = await rule((p) => {
    assert.deepEqual([p.kinds, p.asked], [[], []]);
    const words = wordsOf(p);
    assert.ok(!words.includes('fulfill') && !words.includes('move (') && words.includes('- reject: refuse it. Say no in your own words, and promise nothing for later.'), words);
    return [{ id: numberOf(p, LOAM), ruling: 'reject', line: 'No.' }];
  }, PILE, [...HELD, 'renameBoard'], FIRST.key);
  assert.deepEqual(sent.map((r) => [r.ruling, r.line]), [['reject', 'No.']]);
});

test('a Boss that holds nothing back is told of no other kind', async () => {
  await rule((p) => {
    assert.deepEqual([...p.kinds].sort(), ['createBoard', 'mergeBoard', 'moveThread', 'renameBoard']);
    assert.ok(wordsOf(p).includes('- reject: refuse it. Give no move.\n'), wordsOf(p));
    return [];
  });
});
