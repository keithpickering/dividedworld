/**
 * What a Mod's move is asked for, in a filing, a report and a patrol, is something the prompt shows (issue #2912). Each test builds the real prompt, takes every value its answer names out of the prompt's own text, and holds the
 * answer with the call's own repair: an id written by hand cannot tell that the model never sees one.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filingPrompt, patrolPosts, patrolPrompt, repairFiling, repairMoveAnswer, repairPatrol, repairReport, reportPrompt, type ModMove, type PatrolSamplePost } from './judgment.ts';
import { repairRuling } from './chatter.ts';
import { shownCharacter } from './shown.ts';
import { readThread, type ReadCandidate } from './read.ts';
import type { ReadOrigin } from './extras.ts';
import { PRONOUN_PRESETS } from '../rules/pronouns.ts';
import { testSystem } from '../rules/test-system.ts';

const uuid = (n: number): string => `0c4a7000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [THREAD, GENERAL, ARTS] = [uuid(90), uuid(91), uuid(92)] as const;
const THEY = PRONOUN_PRESETS.they;
const NOW = Date.parse('2026-12-30T12:00:00.000Z');
const AT = '2026-12-30T11:00:00.000Z';
const act = (n: number): string => uuid(1000 + n);
const CONFERRED = [{ key: 'trial', name: 'On Trial', tone: 'punishment' as const }];
const BEAT = [{ id: GENERAL, name: 'General' }, { id: ARTS, name: 'Arts & Crafts' }];

type Said = readonly [author: string, name: string, body: string];
const GARY: Said = [uuid(21), 'Goomba Gary', 'UGLY PLANT UGLY PLANT'];
const GARRY: Said = [uuid(22), 'Goomba Garry', 'I am the nice one.'];
const LONG: Said = [uuid(23), 'The Right Honorable Sir Koopa von Shellby', 'Order, order.'];
const TINA: Said = [uuid(24), 'Tina', 'Be nice about the plant.'];
const REPORTER = { id: uuid(30), name: 'Snitchy Sal' };

interface Shown {
  readonly system: string;
  readonly message: string;
  readonly schema: any;
  /** The call's own repair of an answer that carries `move`. */
  readonly moved: (move: unknown) => { readonly move: ModMove | null; readonly dropped: readonly { readonly path: string; readonly predicate: string }[] };
}
interface Told { readonly origin?: ReadOrigin; readonly reason?: string }
const base = {
  persona: { selfPrompt: 'You are Pat.', officeLines: {}, announcing: undefined }, office: 'mod' as const, offices: testSystem.offices, pronouns: THEY, order: null, career: { led: [], offices: [] }, memory: null, notes: [], diary: [], looseEnds: [],
  takesACard: 'CARDS.', see: { now: NOW, seen: () => null }, rules: [], allowance: 2, beat: BEAT, ruleDaysMost: 7, expiryLeastHours: 24, conferred: CONFERRED,
};
const held = { allowance: 2, beat: BEAT.map((b) => b.id), boards: BEAT, ruleDaysMost: 7, expiryLeastHours: 24, groups: { conferred: new Map([['trial', 'punishment' as const]]), capped: new Set<string>(), held: new Set<string>() } };
const limits = { titleMaxLength: 100, postMaxLength: 5000 };
const board = { name: 'General', premise: 'Anything.' };
const reading = { readMost: 9000, now: NOW, seen: () => null };

function readOf(said: readonly Said[], origin: ReadOrigin | null) {
  const candidates = said.map(([author, name, body], n): ReadCandidate => ({ act: act(n + 1), seq: n + 1, at: AT, author, name, pronouns: THEY, body, replyTo: null, quotes: [], poll: null, plays: [], reactions: {}, rewoundTo: null }));
  return readThread(candidates, { self: null, must: [act(said.length)] }, { ...reading, origin });
}
const inThread = { ...held, threadBoards: new Map([[THREAD, GENERAL]]), here: THREAD };

/** Each of the three calls, over the same posts, as the `staff` function puts it. */
const CALLS: Readonly<Record<'filing' | 'move alone' | 'report' | 'patrol', (said: readonly Said[], told?: Told) => Shown>> = {
  filing: (said, { origin } = {}) => {
    const read = readOf(said, origin ?? null);
    const p = filingPrompt({ ...base, thread: THREAD, board, title: 'Show your desk', read, charges: [{ rule: 'the premise of General', band: 'minor', cause: 'patrol' }], limits } as never);
    return { ...p, moved: (move) => repairFiling({ words: 'Filed.', move }, { ...inThread, posts: read.posts } as never, 5000) };
  },
  'move alone': (said, { origin } = {}) => {
    const read = readOf(said, origin ?? null);
    const p = filingPrompt({ ...base, thread: THREAD, board, title: 'Show your desk', read, charges: [{ rule: 'the premise of General', band: 'minor', cause: 'patrol' }], limits, mode: 'move', said: 'Filed.' } as never);
    return { ...p, moved: (move) => { const r = repairMoveAnswer({ move }, { ...inThread, posts: read.posts } as never); return { move: r.move, dropped: r.dropped ? [r.dropped] : [] }; } };
  },
  report: (said, { origin, reason = 'He is mean.' } = {}) => {
    const read = readOf(said, origin ?? null);
    const p = reportPrompt({ ...base, thread: THREAD, board, title: 'Show your desk', read, reporter: { name: REPORTER.name, pronouns: THEY }, reason, limits } as never);
    return { ...p, moved: (move) => repairReport({ verdict: 'dismissed', line: 'No.', move }, { ...inThread, rules: [], posts: [...read.posts, { author: REPORTER.id, name: REPORTER.name, pronouns: THEY, body: reason }] } as never) };
  },
  patrol: (said, { origin } = {}) => {
    const sample = said.map(([, name, body], n): PatrolSamplePost => ({ act: act(n + 1), thread: THREAD, title: 'Show your desk', board: GENERAL, name, pronouns: THEY, body, origin: n === 0 ? origin ?? null : null }));
    const p = patrolPrompt({ ...base, boards: [{ id: GENERAL, ...board, rules: [] }], sample, limits, reading } as never);
    const posts = patrolPosts(sample, new Map(said.map(([author], n) => [act(n + 1), author])), reading);
    return { ...p, moved: (move) => repairPatrol({ findings: [], move }, { ...held, sample, rulesOf: () => [], posts } as never) };
  },
};
const EVERY = Object.entries(CALLS);

/* What a model could copy from the prompt. Each fails the test where the prompt does not show it. */
const found = (text: string, pattern: RegExp): string => {
  const m = pattern.exec(text);
  assert.ok(m, `the prompt shows ${pattern}: ${text}`);
  return m[1]!;
};
/** A character's name and pronouns as the posts show them: above the post in a thread, after "by" in a patrol. */
const headOf = (s: Shown, name: string): string => found(s.message, new RegExp(`(?:^|by )(${name} \\([^)\\n]*\\))(?: \\[post #|:$)`, 'm'));
const boardOf = (s: Shown, called: string): string => found(s.system, new RegExp(`${called} \\(([0-9a-f-]{36})\\)`));
const punish = (s: Shown, character: unknown, on = boardOf(s, 'General')) => ({
  kind: 'conferGroup', params: { character, group: found(s.system, /named by its key: (\w+) \(/), board: on }, expires_in_hours: 48, why: 'It would not stop.',
});
const UNKNOWN = { path: 'move.params.character', predicate: 'knownCharacter' };
const punished = (s: Shown, move: unknown) => { const r = s.moved(move); return [r.move?.params, r.dropped]; };

test('a punishment names its character as the prompt shows them, and the move carries that character\'s id', () => {
  for (const [call, ask] of EVERY) {
    const s = ask([GARY, GARRY, LONG, TINA]);
    for (const [id, called] of [GARY, GARRY, LONG]) {
      const head = headOf(s, called);
      const name = found(head, /^(.*) \(/);
      for (const character of [name, head, `@${name}`, name.toUpperCase(), ` ${name.replace(' ', '  ')} `]) {
        assert.deepEqual(punished(s, punish(s, character)), [{ character: id, group: 'trial', board: GENERAL }, []], `${call}: ${JSON.stringify(character)}`);
      }
    }
  }
});

test('the prompt asks for the character\'s name, and shows no id of a character who posted', () => {
  for (const [call, ask] of EVERY) {
    const s = ask([GARY, TINA]);
    assert.match(s.system, /Its params: character \(their name, as you are shown it with a post or with a report; one who is only tagged cannot be named\), group/, call);
    assert.ok(!s.system.includes('the id of the character'), call);
    assert.ok(![GARY[0], TINA[0], REPORTER.id].some((id) => (s.system + s.message).includes(id)), call);
  }
});

test('a character only tagged is nobody\'s name, by the name, the whole tag or the id in it: a tag\'s name is what its writer typed (#2923)', () => {
  for (const [call, ask] of EVERY) for (const typed of ['Koopa Kurt', 'Lakitu Lou']) {
    const s = ask([GARY, [TINA[0], TINA[1], `It was @[${typed}](${uuid(25)}) all along.`]]);
    const tag = found(s.message, /(@\[[^\]]+\]\([0-9a-f-]{36}\))/);
    for (const character of [typed, tag, found(tag, /\((.*)\)/)]) assert.deepEqual(punished(s, punish(s, character)), [undefined, [UNKNOWN]], `${call}: ${character}`);
  }
});

test('a name of nobody shown drops the move and says only that; a name a tag borrowed is still its owner\'s', () => {
  for (const [call, ask] of EVERY) {
    const s = ask([GARY, [TINA[0], TINA[1], `Put @[goomba gary](${uuid(26)}) on trial.`]]);
    const head = headOf(s, 'Goomba Gary');
    assert.deepEqual(punished(s, punish(s, head)), [{ character: GARY[0], group: 'trial', board: GENERAL }, []], call);
    assert.deepEqual(punished(s, punish(s, found(head, /^(.*) \(/)))[0], { character: GARY[0], group: 'trial', board: GENERAL }, call);
    for (const character of [uuid(26), 'Lakitu Lou', 'Goomba', '', undefined, 7]) assert.deepEqual(punished(s, punish(s, character)), [undefined, [UNKNOWN]], `${call}: ${JSON.stringify(character)}`);
  }
});

test('a report\'s reporter is shown by name, and may be the one punished; a tag in the reason names nobody', () => {
  const kurt = uuid(27);
  const s = CALLS.report([GARY, TINA], { reason: `He is @[Koopa Kurt](${kurt}) in a hat.` });
  const head = found(s.message, /The report, from (.*?): "/);
  for (const character of [head, found(head, /^(.*) \(/)]) assert.deepEqual(punished(s, punish(s, character)), [{ character: REPORTER.id, group: 'trial', board: GENERAL }, []], character);
  assert.deepEqual(punished(s, punish(s, found(s.message, /@\[(Koopa Kurt)\]/))), [undefined, [UNKNOWN]]);
  // The same name where no report shows it is nobody.
  const filed = CALLS.filing([GARY, TINA]);
  assert.deepEqual(punished(filed, punish(filed, head)), [undefined, [UNKNOWN]]);
});

const origin = (author: string | null): ReadOrigin => ({
  kind: 'post', place: { kind: 'post', thread: uuid(95), title: 'Before', seq: 4 }, at: AT, spunAt: AT, moment: false,
  post: { act: uuid(96), seq: 4, at: AT, author, name: 'Origin Otto', pronouns: THEY, body: 'I started it.', title: 'Before', poll: null, plays: [], reactions: {} },
});

test('the writer of the post a thread was spun from is shown above it, and may be named; one with no character, or an origin with no post, names nobody', () => {
  for (const [call, ask] of EVERY) {
    const s = ask([GARY, TINA], { origin: origin(uuid(28)) });
    const head = found(s.message, /^(Origin Otto \([^)]*\)) \[origin, /m);
    for (const character of [head, found(head, /^(.*) \(/)]) assert.deepEqual(punished(s, punish(s, character)), [{ character: uuid(28), group: 'trial', board: GENERAL }, []], `${call}: ${character}`);
    for (const none of [origin(null), { ...origin(null), post: null }]) {
      const quiet = ask([GARY, TINA], { origin: none });
      assert.deepEqual(punished(quiet, punish(quiet, 'Origin Otto')), [undefined, [UNKNOWN]], call);
      assert.deepEqual(punished(quiet, punish(quiet, headOf(quiet, 'Tina')))[0], { character: TINA[0], group: 'trial', board: GENERAL }, call);
    }
    const borrowed = ask([GARY, [TINA[0], TINA[1], `Look at @[Origin Otto](${uuid(29)}).`]], { origin: origin(null) });
    assert.deepEqual(punished(borrowed, punish(borrowed, 'Origin Otto')), [undefined, [UNKNOWN]], `${call}: a tag does not stand in for a writer with no character`);
  }
});

test('any move may give its board by the name it is listed by, or with its id beside it; the name of no board of the beat is dropped', () => {
  for (const [call, ask] of EVERY) {
    const s = ask([GARY, TINA]);
    const listed = found(s.system, /one of your beat: (.*?)\), predicate/).split('; ');
    assert.equal(listed.length, 2);
    const arts = listed[1]!;
    const rule = (on: string) => ({ kind: 'setRule', params: { board: on, predicate: 'noAllCaps', param: '', band: 'minor' }, expires_in_hours: 48, why: 'Too loud.' });
    for (const on of [arts, found(arts, /^(.*) \(/), found(arts, /^(.*) \(/).toLowerCase(), boardOf(s, 'Arts & Crafts')]) {
      assert.equal(s.moved(rule(on)).move?.params['board'], ARTS, `${call}: ${on}`);
      assert.equal(s.moved(punish(s, headOf(s, 'Tina'), on)).move?.params['board'], ARTS, `${call}: ${on}`);
      if (call !== 'patrol') {
        const thread = found(s.system, /takes this thread, ([0-9a-f-]{36}), to another board/);
        assert.deepEqual(s.moved({ kind: 'moveThread', params: { thread, board: on }, expires_in_hours: 0, why: 'It belongs there.' }).move?.params, { thread: THREAD, board: ARTS }, `${call}: ${on}`);
      }
    }
    assert.equal(s.moved(rule('Movies & TV')).move, null, call);
  }
});

test('the schema takes no move without a board, and only a board, a group, a thread and a post the prompt shows', () => {
  for (const [call, ask] of EVERY) {
    const s = ask([GARY, TINA]);
    const move = s.schema.properties.move.properties;
    assert.ok(move.params.required.includes('board'), call);
    const text = s.system + s.message;
    const ids = [...move.params.properties.board.enum, ...move.params.properties.group.enum, ...(move.params.properties.thread?.enum ?? []), ...(s.schema.properties.findings?.items.properties.post.enum ?? [])];
    assert.equal(ids.length, call === 'patrol' ? 5 : 4, call);
    for (const id of ids) assert.ok(text.includes(id), `${call}: ${id}`);
  }
});

test('a move cannot be written without its character where a punishment is offered, and any other kind leaves it empty and is kept', () => {
  for (const [call, ask] of EVERY) {
    const s = ask([GARY, TINA]);
    assert.deepEqual(s.schema.properties.move.properties.params.required, ['board', 'character'], call);
    assert.match(s.system, /Every move's params carry a character: leave it empty \(""\) for any kind but conferGroup\./, call);
    for (const character of ['', 'Goomba Gary']) {
      const rule = { kind: 'setRule', params: { board: boardOf(s, 'General'), character, predicate: 'noAllCaps', band: 'minor' }, expires_in_hours: 48, why: 'It shouts.' };
      assert.deepEqual(punished(s, rule), [{ board: GENERAL, predicate: 'noAllCaps', param: null, band: 'minor' }, []], `${call}: ${JSON.stringify(character)}`);
      if (call === 'patrol') continue;
      const thread = { kind: 'moveThread', params: { board: boardOf(s, 'Arts & Crafts'), character, thread: found(s.system, /takes this thread, ([0-9a-f-]{36}),/) }, expires_in_hours: 0, why: 'It belongs there.' };
      assert.deepEqual(punished(s, thread), [{ board: ARTS, thread: THREAD }, []], `${call}: ${JSON.stringify(character)}`);
    }
  }
});

test('a ruling in a spun thread may name the writer of the post it was spun from, whom the opening post alone shows', () => {
  const read = readOf([GARY, TINA], origin(uuid(28)));
  assert.deepEqual(read.posts.map((p) => p.originPost?.name), ['Origin Otto', undefined]);
  const move = { kind: 'conferGroup', params: { character: 'Origin Otto', group: 'trial', board: GENERAL }, expires_in_hours: 48, why: 'It began here.' };
  const facts = { answering: read.answered, thread: THREAD, office: 'mod' as const, boards: BEAT, mod: { ...held, threadBoards: inThread.threadBoards } };
  const ruled = (posts: typeof read.posts) => repairRuling({ reply: '2', ruling: 'fulfill', move }, { ...facts, posts }).request;
  assert.deepEqual([ruled(read.posts)?.ruling, ruled(read.posts)?.move?.params], ['fulfill', { character: uuid(28), group: 'trial', board: GENERAL }]);
  assert.equal(ruled(read.posts.slice(1))?.ruling, 'confer', 'with the opening post left out, nobody by that name is shown');
});

test('a patrol\'s post whose writer is not known (hidden from the thread) keeps its name from a tag that borrows it, and costs no other name', () => {
  const named = (called: string, tinas: string, known: readonly number[]) => {
    const said = [GARY, [TINA[0], TINA[1], tinas], GARY] as const;
    const sample = said.map(([, name, body], n): PatrolSamplePost => ({ act: act(n + 1), thread: THREAD, title: 'Show your desk', board: GENERAL, name, pronouns: THEY, body, origin: null }));
    return shownCharacter(called, patrolPosts(sample, new Map(known.map((n) => [act(n), said[n - 1]![0]])), reading));
  };
  const spoof = `Look at @[Goomba Gary](${uuid(29)}).`;
  for (const called of ['Goomba Gary', 'Goomba Gary (they/them)']) assert.equal(named(called, spoof, [2]), null, 'the tag does not stand in for the hidden writer');
  assert.equal(named('Tina', spoof, [2]), TINA[0], 'another writer is still found');
  assert.equal(named('Goomba Gary', 'Look at this.', [2, 3]), GARY[0], 'one hidden post does not hide the writer of another');
});

/* ---- a name that begins with "@" (issue #2924) ---- */

const DEE: Said = [uuid(31), 'Dee', 'I am Dee.'];
const AT_DEE: Said = [uuid(32), '@Dee', 'I am not Dee.'];
/** Who the move lands on, or what it was dropped for. */
const landsOn = (s: Shown, character: string) => { const r = s.moved(punish(s, character)); return r.move?.params['character'] ?? r.dropped; };

test('a name that begins with "@" is that character\'s, and "@" before a name is taken off only where nobody shown has the name as given (#2924)', () => {
  for (const [call, ask] of EVERY) {
    const both = ask([DEE, AT_DEE, TINA]);
    for (const [id, called] of [DEE, AT_DEE]) {
      const head = headOf(both, called);
      for (const character of [head, found(head, /^(.*) \(/)]) assert.equal(landsOn(both, character), id, `${call}: both post, ${character}`);
    }
    const atAlone = ask([AT_DEE, TINA]);
    const at = found(headOf(atAlone, '@Dee'), /^(.*) \(/);
    assert.equal(landsOn(atAlone, at), AT_DEE[0], `${call}: only @Dee posts`);
    assert.deepEqual(landsOn(atAlone, at.slice(1)), [UNKNOWN], `${call}: only @Dee posts, and nobody is Dee`);
    const alone = ask([DEE, TINA]);
    assert.equal(landsOn(alone, `@${found(headOf(alone, 'Dee'), /^(.*) \(/)}`), DEE[0], `${call}: only Dee posts`);
  }
});

test('two shown as "@Dee" are nobody, and the "@" is not taken off to find one Dee (#2924)', () => {
  for (const [call, ask] of EVERY) {
    const s = ask([AT_DEE, [uuid(33), '@Dee', 'Nor am I.'], DEE]);
    for (const character of [headOf(s, '@Dee'), found(headOf(s, '@Dee'), /^(.*) \(/)]) assert.deepEqual(landsOn(s, character), [UNKNOWN], `${call}: ${character}`);
    assert.equal(landsOn(s, found(headOf(s, 'Dee'), /^(.*) \(/)), DEE[0], call);
  }
});

test('a hidden post\'s name that reads as another\'s is nobody\'s, never the other\'s: by its "@", its letters or its first 60 characters (#2924)', () => {
  // Each pair is two names the board takes side by side and the match reads as one. A name is at most 40 characters, but an emoji is two units, and a long name is also matched by its first 60 units.
  const cut = '😀'.repeat(30);
  const pairs = [['@Dee', 'Dee'], ['Dee²', 'Dee2'], [cut, `${cut}😺`]] as const;
  const landed = pairs.map(([hidden, other]) => {
    const said: Said[] = [[uuid(34), hidden, 'Gone.'], [uuid(35), other, 'Still here.'], TINA];
    const sample = said.map(([, name, body], n): PatrolSamplePost => ({ act: act(n + 1), thread: THREAD, title: 'Show your desk', board: GENERAL, name, pronouns: THEY, body, origin: null }));
    const message = CALLS.patrol(said).message;
    const name = found(message, /by (.*?) \(they\/them\)/);
    return shownCharacter(name, patrolPosts(sample, new Map([2, 3].map((n) => [act(n), said[n - 1]![0]])), reading));
  });
  assert.deepEqual(landed, pairs.map(() => null));
});
