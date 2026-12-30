/**
 * What a staff turn's ruling is asked for is something its prompt shows (issue #2910). Each test builds the prompt with `chatterPrompt`, takes every value its answer names out of the prompt's own text, and holds the answer with
 * `repairRuling`: a test that writes an id by hand cannot tell that the model never sees one.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answeringNumbers, chatterPrompt, chatterSchema, repairRuling, rulingWords, STAFF_TURN_PREMISE, type ChatterInput, type RulingFacts } from './chatter.ts';
import { readThread, type ReadCandidate } from './read.ts';

const uuid = (n: number): string => `0c4a7000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [SELF, THREAD, GENERAL, ARTS] = [uuid(10), uuid(90), uuid(91), uuid(92)] as const;
const THEY = { subject: 'they', object: 'them', determiner: 'their', possessive: 'theirs', reflexive: 'themself', plural: true };
const HE = { subject: 'he', object: 'him', determiner: 'his', possessive: 'his', reflexive: 'himself', plural: false };
const GROUPS = [{ key: 'trial', name: 'On Trial', tone: 'punishment' as const }];
const NOW = Date.parse('2026-12-30T12:00:00.000Z');
const act = (n: number): string => uuid(1000 + n);

type Said = readonly [author: string, name: string, body: string];
const GARY: Said = [uuid(21), 'Goomba Gary', 'I will double post all day.'];
const LOU: Said = [uuid(22), 'Lakitu Lou', 'Please move this to Arts & Crafts.'];
const TINA: Said = [uuid(23), 'Tina', 'Put Gary somewhere he cannot post.'];

/** A turn as `oneTurn` (supabase/functions/summons/core.ts) puts it to the model: `answers` of the last posts are the ones it answers. */
function turn(office: 'mod' | 'boss', said: readonly Said[], answers = 1): { readonly system: string; readonly message: string; readonly facts: RulingFacts } {
  const candidates = said.map(([author, name, body], n): ReadCandidate => ({
    act: act(n + 1), seq: n + 1, at: '2026-12-30T12:00:00.000Z', author, name, pronouns: HE, body, replyTo: null, quotes: [], poll: null, plays: [], reactions: {}, rewoundTo: null,
  }));
  const read = readThread(candidates, { self: SELF, must: candidates.slice(-answers).map((c) => c.act) }, { readMost: 9000, now: NOW, seen: () => null, origin: null });
  const threadBoards = new Map([[THREAD, GENERAL]]);
  const boards = office === 'mod' ? [{ id: GENERAL, name: 'General' }, { id: ARTS, name: 'Arts & Crafts' }] : [{ id: GENERAL, name: 'general' }, { id: ARTS, name: 'arts-crafts' }];
  const common = { answering: read.answered, posts: read.posts, boards, thread: THREAD };
  const facts: RulingFacts = office === 'mod'
    ? { ...common, office, mod: { allowance: 2, beat: [GENERAL, ARTS], ruleDaysMost: 7, expiryLeastHours: 24, threadBoards, groups: { conferred: new Map(GROUPS.map((g) => [g.key, g.tone])), capped: new Set(), held: new Set() } } }
    : { ...common, office, boss: { bank: 2, threadBoards, expiryLeastHours: 24, moveExpiryMostDays: 7, structuralHoldHours: 24 } };
  const ruling = rulingWords({
    office, daysMost: 3, structuralHoldHours: 24, expiryLeastHours: 24, expiryMostHours: 168,
    ...(office === 'mod' ? { allowance: 2, beat: boards, conferred: GROUPS } : { bank: 2, boards: boards.map((b) => ({ id: b.id, slug: b.name })), nameStyleBrief: 'Puns.', boardNameMaxLength: 40 }),
  });
  const frame = { premise: 'OFFICE.', answerRules: 'RULES.' };
  const { system, message } = chatterPrompt({
    premise: STAFF_TURN_PREMISE, persona: { selfPrompt: 'You are Pat.', officeLines: {} }, office, offices: { boss: frame, mod: frame, member: frame }, pronouns: THEY,
    career: { led: [], offices: [] }, memory: null, notes: [], diary: [], looseEnds: [], takesACard: 'CARDS.', see: { now: NOW, seen: () => null }, title: 'A thread', read,
    record: null, points: null, now: NOW, trigger: 'answered', offeredCards: [], startThread: false, limits: { readMost: 9000, postMaxLength: 5000, titleMaxLength: 100 }, ruling,
  } as unknown as ChatterInput);
  return { system, message, facts };
}

/* What a model could copy from the prompt. Each fails the test where the prompt does not show it. */
const found = (text: string, pattern: RegExp): string => {
  const m = pattern.exec(text);
  assert.ok(m, `the prompt shows ${pattern}: ${text}`);
  return m[1]!;
};
const answered = (t: { readonly message: string }): string[] => [...t.message.matchAll(/\[post #(\d+)\][^\n]*\(answering\)/g)].map((m) => m[1]!);
/** The line above a post's words, up to its number: the name and pronouns as the thread shows them. */
const headOf = (t: { readonly message: string }, name: string): string => found(t.message, new RegExp(`^(${name} \\([^)]*\\)) \\[post #`, 'm'));
const boardOf = (t: { readonly system: string }, called: string): string => found(t.system, new RegExp(`${called} \\(([0-9a-f-]{36})\\)`));
const moveTo = (board: string) => ({ kind: 'moveThread', params: { board }, expires_in_hours: 0, why: 'It belongs there.' });
const punish = (t: { readonly system: string }, character: unknown) => ({
  kind: 'conferGroup', params: { character, group: found(t.system, /named by its key: (\w+) \(/), board: boardOf(t, 'General') }, expires_in_hours: 48, why: 'He asked for it.',
});

test('a request granted by its post\'s number is kept, in either office, whichever way the number is written', () => {
  for (const [office, arts] of [['mod', 'Arts & Crafts'], ['boss', 'arts-crafts']] as const) {
    const t = turn(office, [GARY, LOU]);
    const [number] = answered(t);
    assert.equal(number, '2');
    for (const reply of [number, `#${number}`, `post #${number}`, `Post ${number}`, `[post #${number}]`, ` ${number} `, Number(number)]) {
      const r = repairRuling({ reply, ruling: 'fulfill', move: moveTo(boardOf(t, arts)) }, t.facts);
      assert.deepEqual([r.request?.reply, r.request?.ruling, r.request?.move?.params, r.dropped, r.trims], [act(2), 'fulfill', { thread: THREAD, board: ARTS }, null, []], `${office} ${JSON.stringify(reply)}`);
    }
  }
});

test('the ruling words ask for the number of a post marked (answering), and for no id of a post or a character', () => {
  for (const office of ['mod', 'boss'] as const) {
    const t = turn(office, [GARY, LOU]);
    assert.ok(t.system.includes('only a post marked (answering)), with "reply" (that post\'s own number, as in [post #12])'), t.system);
    assert.ok(!/"reply" \(its id\)|character \(the id/.test(t.system), office);
    if (office === 'mod') assert.match(t.system, /character \(the name of one who wrote a post you are shown, as it stands above the post; one who is only tagged cannot be named\)/);
    assert.ok(!t.system.includes(act(2)) && !t.message.includes(act(2)), 'no post\'s id is in the prompt');
  }
});

test('where a turn answers two posts the number picks one of them, and a number of neither, or none, drops the ruling', () => {
  const t = turn('mod', [GARY, LOU, TINA], 2);
  const numbers = answered(t);
  assert.deepEqual(numbers, ['2', '3']);
  numbers.forEach((n) => {
    const r = repairRuling({ reply: `#${n}`, ruling: 'reject' }, t.facts);
    assert.deepEqual([r.request, r.trims], [{ reply: act(Number(n)), ruling: 'reject' }, []]);
  });
  // Gary's post is shown and not answered; the others name no post, or more than one.
  for (const reply of [found(t.message, /Goomba Gary[^\n]*\[post #(\d+)\]/), '9', '2 and 3', '-2', '2.0', '', 2.5, null, undefined, {}]) {
    const r = repairRuling({ reply, ruling: 'reject' }, t.facts);
    assert.deepEqual([r.request, r.dropped], [null, { path: 'request.reply', predicate: 'answering' }], JSON.stringify(reply));
  }
});

test('the Act\'s id is still taken', () => {
  const t = turn('mod', [GARY, LOU, TINA], 2);
  assert.deepEqual(repairRuling({ reply: act(3).toUpperCase(), ruling: 'confer' }, t.facts).request, { reply: act(3), ruling: 'confer' });
});

test('where a turn answers one post, a ruling with no number or a wrong one is on that post, and a trim says so', () => {
  const t = turn('mod', [GARY, LOU]);
  for (const [reply, before] of [[undefined, 0], [null, 0], ['', 0], ['1', 1], ['#9', 1], ['Lakitu Lou', 1], [act(1), 1], [{}, 1]] as const) {
    const r = repairRuling({ reply, ruling: 'reject' }, t.facts);
    assert.deepEqual([r.request, r.trims, r.dropped], [{ reply: act(2), ruling: 'reject' }, [{ path: 'request.reply', predicate: 'onlyOneAnswered', before, after: 1 }], null], JSON.stringify(reply));
  }
});

test('a Mod\'s group move names its character as the thread shows them, and the ruling carries that character\'s id', () => {
  const t = turn('mod', [GARY, LOU, TINA]);
  const head = headOf(t, 'Goomba Gary');
  assert.equal(head, 'Goomba Gary (he/him)');
  const name = found(head, /^(.*) \(/);
  for (const character of [name, head, `@${name}`, name.toUpperCase(), ` ${name.replace(' ', '  ')} `]) {
    const r = repairRuling({ reply: answered(t)[0], ruling: 'fulfill', move: punish(t, character) }, t.facts);
    assert.deepEqual([r.request?.ruling, r.request?.move?.params, r.dropped], ['fulfill', { character: GARY[0], group: 'trial', board: GENERAL }, null], JSON.stringify(character));
    assert.ok(!r.trims.some((x) => x.path === 'request.move.params.character'), 'a name is what was asked for');
  }
});

test('a character only tagged in the thread is nobody\'s name: a tag\'s name is what its writer typed, and may be somebody else\'s (#2923)', () => {
  const kurt = uuid(24);
  for (const typed of ['Koopa Kurt', 'Goomba Gary']) {
    const t = turn('mod', [LOU, [TINA[0], TINA[1], `Put @[${typed}](${kurt}) on trial.`]]);
    const tag = found(t.message, /(@\[[^\]]+\]\([0-9a-f-]{36}\))/);
    for (const character of [typed, `@${typed}`, tag, found(tag, /\((.*)\)/)]) {
      const r = repairRuling({ reply: answered(t)[0], ruling: 'fulfill', move: punish(t, character) }, t.facts);
      assert.deepEqual([r.request, r.dropped], [{ reply: act(2), ruling: 'confer' }, { path: 'request.move.params.character', predicate: 'knownCharacter' }], character);
    }
  }
});

test('a false tag on a character who posted here renames nobody (#2923)', () => {
  const t = turn('mod', [LOU, [TINA[0], TINA[1], `Put @[Goomba Gary](${LOU[0]}) on trial.`]]);
  const named = (character: string) => repairRuling({ reply: '2', ruling: 'fulfill', move: punish(t, character) }, t.facts);
  const tag = found(t.message, /(@\[Goomba Gary\]\([0-9a-f-]{36}\))/);
  for (const character of ['Goomba Gary', tag, `${tag} (he/him)`, LOU[0]]) assert.deepEqual([named(character).request?.ruling, named(character).dropped?.predicate], ['confer', 'knownCharacter'], character);
  assert.equal(named('Lakitu Lou').request?.move?.params['character'], LOU[0]);
});

test('a name nobody in the thread has passes the request on, and one a tag borrowed is still its owner\'s; an id is nobody\'s name, since only a tag shows one', () => {
  const t = turn('mod', [GARY, [TINA[0], TINA[1], `Put @[goomba gary](${uuid(25)}) on trial.`]]);
  for (const character of [uuid(25), GARY[0], GARY[0].toUpperCase(), 'Bowser', '', undefined, 7]) {
    const r = repairRuling({ reply: answered(t)[0], ruling: 'fulfill', move: punish(t, character) }, t.facts);
    assert.deepEqual([r.request, r.dropped], [{ reply: act(2), ruling: 'confer' }, { path: 'request.move.params.character', predicate: 'knownCharacter' }], JSON.stringify(character));
    assert.ok(r.trims.some((x) => x.predicate === 'fulfillToConfer') && r.trims.some((x) => x.predicate === 'knownCharacter'));
  }
  assert.equal(repairRuling({ reply: '2', ruling: 'fulfill', move: punish(t, 'Goomba Gary') }, t.facts).request?.move?.params['character'], GARY[0]);
});

test('a tag names its character only where it is all that is given: with other words around it, nobody can tell who is meant', () => {
  const t = turn('mod', [GARY, LOU]);
  const tag = `@[Lakitu Lou](${LOU[0]})`;
  const named = (character: string) => repairRuling({ reply: '2', ruling: 'fulfill', move: punish(t, character) }, t.facts).request;
  for (const character of [tag, ` ${tag} `, `${tag} (he/him)`, `@[Lakitu Lou](${LOU[0].toUpperCase()})`]) assert.equal(named(character)?.move?.params['character'], LOU[0], character);
  // One the model put together itself, which no post holds, is held to the name as well.
  assert.deepEqual(named(`@[Goomba Gary](${LOU[0]})`), { reply: act(2), ruling: 'confer' });
  for (const character of [`not ${tag}, Goomba Gary`, `${tag}, not Goomba Gary`, `${tag} @[Goomba Gary](${GARY[0]})`]) assert.deepEqual(named(character), { reply: act(2), ruling: 'confer' }, character);
});

/* ---- what the first paid run found (docs/research/2026-12-30-staff-rulings) ---- */

test('the schema lets a ruling name only the numbers of the posts the turn answers', () => {
  const t = turn('mod', [GARY, LOU, TINA], 2);
  for (const office of ['mod', 'boss'] as const) {
    const schema = chatterSchema({ askedTitle: false, offered: [], ruling: { office, answering: answeringNumbers(t.facts) } }) as any;
    assert.deepEqual(schema.properties.request.properties.reply, { type: 'string', enum: answered(t) }, office);
  }
  // A caller that shows no posts offers no number, and any text is taken for the repair to read.
  assert.deepEqual(answeringNumbers({ answering: [act(2)] }), []);
  assert.deepEqual((chatterSchema({ askedTitle: false, offered: [], ruling: { office: 'mod', answering: [] } }) as any).properties.request.properties.reply, { type: 'string' });
});

test('a board given by the name or the address the prompt lists it by, or with its id beside it, is that board; any other name is passed on', () => {
  for (const [office, name] of [['mod', 'Arts & Crafts'], ['boss', 'arts-crafts']] as const) {
    const t = turn(office, [GARY, LOU]);
    const listed = found(t.system, new RegExp(`(${name} \\([0-9a-f-]{36}\\))`));
    for (const board of [name, name.toUpperCase(), ` ${name} `, listed, boardOf(t, name)]) {
      const r = repairRuling({ reply: '2', ruling: 'fulfill', move: moveTo(board) }, t.facts);
      assert.deepEqual([r.request?.ruling, r.request?.move?.params], ['fulfill', { thread: THREAD, board: ARTS }], `${office} ${board}`);
    }
    for (const board of ['Movies & TV', '']) assert.equal(repairRuling({ reply: '2', ruling: 'fulfill', move: moveTo(board) }, t.facts).request?.ruling, 'confer', board);
  }
  const t = turn('boss', [GARY, LOU]);
  const merge = { kind: 'mergeBoard', params: { board: 'general', into: 'arts-crafts' }, expires_in_hours: 0, why: 'One is enough.' };
  assert.deepEqual(repairRuling({ reply: '2', ruling: 'fulfill', move: merge }, t.facts).request?.move?.params, { board: GENERAL, into: ARTS });
  const create = { kind: 'createBoard', params: { name: 'Soup', premise: 'For soup.', description: 'Soup.', fallback: 'general', board: '' }, expires_in_hours: 0, why: 'They asked.' };
  assert.equal(repairRuling({ reply: '2', ruling: 'fulfill', move: create }, t.facts).request?.move?.params['fallback'], GENERAL);
  // Two boards of one name: nobody can tell which.
  const twins = { ...t.facts, boards: [{ id: GENERAL, name: 'Twin' }, { id: ARTS, name: 'twin' }] };
  assert.equal(repairRuling({ reply: '2', ruling: 'fulfill', move: moveTo('Twin') }, twins).request?.ruling, 'confer');
});

/* ---- what the second paid run found: every punishment a Mod granted came with no board ---- */

test('a Mod\'s move cannot leave out its board, which every move of a Mod\'s needs; the Boss may, since a new board has none', () => {
  const t = turn('mod', [GARY, LOU]);
  assert.match(t.message + t.system, /A conferGroup move .* and board \(one of your beat\)/);
  // The answer the second run gave four times: right in everything but the board, and passed up for it.
  const { board: _, ...boardless } = (punish(t, 'Lakitu Lou') as any).params;
  assert.equal(repairRuling({ reply: '2', ruling: 'fulfill', move: { ...(punish(t, 'Lakitu Lou') as any), params: boardless } }, t.facts).request?.ruling, 'confer');
  const params = (office: 'mod' | 'boss', conferred: typeof GROUPS | [] = GROUPS) => (chatterSchema({ askedTitle: false, offered: [], ruling: { office, conferred } }) as any).properties.request.properties.move.properties.params;
  assert.deepEqual(params('mod').required, ['board']);
  assert.deepEqual(params('mod', []).required, ['board']);
  assert.equal(params('boss').required, undefined);
});

test('two characters shown under one name are nobody', () => {
  const t = turn('mod', [GARY, [uuid(26), 'Goomba Gary', 'That was not me.'], LOU]);
  assert.equal(repairRuling({ reply: '3', ruling: 'fulfill', move: punish(t, 'Goomba Gary') }, t.facts).request?.ruling, 'confer');
});

test('a ruling\'s name that begins with "@" is that character\'s, and "@" before a name is taken off only where nobody shown has the name as given (#2924)', () => {
  const DEE: Said = [uuid(31), 'Dee', 'I am Dee.'];
  const AT_DEE: Said = [uuid(32), '@Dee', 'I am not Dee.'];
  const nameIn = (t: { readonly message: string }, name: string): string => found(headOf(t, name), /^(.*) \(/);
  const landsOn = (t: ReturnType<typeof turn>, character: string) => { const r = repairRuling({ reply: answered(t)[0], ruling: 'fulfill', move: punish(t, character) }, t.facts); return r.request?.move?.params['character'] ?? r.dropped?.predicate; };
  const both = turn('mod', [DEE, AT_DEE, LOU]);
  for (const [id, called] of [DEE, AT_DEE]) for (const character of [headOf(both, called), nameIn(both, called)]) assert.equal(landsOn(both, character), id, `both post, ${character}`);
  const atAlone = turn('mod', [AT_DEE, LOU]);
  assert.equal(landsOn(atAlone, nameIn(atAlone, '@Dee')), AT_DEE[0]);
  assert.equal(landsOn(atAlone, nameIn(atAlone, '@Dee').slice(1)), 'knownCharacter');
  const alone = turn('mod', [DEE, LOU]);
  assert.equal(landsOn(alone, `@${nameIn(alone, 'Dee')}`), DEE[0]);
  const twins = turn('mod', [AT_DEE, [uuid(33), '@Dee', 'Nor am I.'], DEE, LOU]);
  assert.equal(landsOn(twins, nameIn(twins, '@Dee')), 'knownCharacter', 'the "@" is not taken off to find one Dee');
});
