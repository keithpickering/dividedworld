import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { systemSettings, testSystem } from '../rules/test-system.ts';
import type { Beat } from '../rules/types.ts';
import { ADOPTION_LINE_MOST, repairAdoption } from './adoption.ts';
import { BAN_LINE_MOST, repairBanLine } from './banlist.ts';
import { ANNOUNCE_MOST, PITCH_MOST, RECAP_MOST, shownBeats } from './beats.ts';
import { cutAtSentence, repairChatter, repairPitch, type RepairFacts } from './chatter.ts';
import { repairConcession } from './concession.ts';
import { REPORT_LINE_MOST, repairAppeal, repairFiling, repairModMove, repairReport, type ModMoveContext } from './judgment.ts';
import { BUNDLE_NAME_MOST, MINUTES_MOST, WHY_MOST, repairAnswer, type RepairContext } from './meeting.ts';
import { noteMost } from './memory.ts';
import { OWED_LINE_MOST, repairOwedLine } from './owed.ts';
import { phaseAt } from './phases.ts';
import { LANDING_LINE_MOST } from './prompt.ts';
import { placeQuotes } from './quotes.ts';
import { rosterCommentary } from './roster.ts';
import { repairLandingLine } from './stock.ts';
import type { Trim } from './validate.ts';

/*
 * What a staff member writes past its bound ends on a whole word, unless that would lose most of the text (#2856, #2859). Each place is cut through the repair its caller runs, never
 * through the helper alone, and every place is held to the same cases.
 */

const H = 3_600_000;
const NOW = Date.parse('2026-11-01T12:00:00Z');
const BOARD = '11111111-1111-4111-8111-111111111111';
const THREAD = '33333333-3333-4333-8333-333333333333';
const POST = 500;
const TITLE = 40;

const settings = { ...systemSettings, reactionCap: 3, titleMaxLength: TITLE };
const BEAT: Beat = {
  key: 'split',
  unlock: [{ kind: 'phase', phase: 'reign' }],
  brief: 'You have had an idea.',
  bundle: { name: 'The Split', parts: [{ role: 'minus', kind: 'createBoard', params: { name: 'World -1', premise: 'Everything else.', description: 'Not fangames.' } }] },
  announce: { titleHint: 'a proud name', defaultTitle: 'A Big Decision', defaultBody: 'It is done.', defaultPitch: 'Everything is changing.', push: 'Talk it up.' },
};
const meeting = (extra: Record<string, unknown>, farewellMost = POST) => {
  const c: RepairContext = {
    settings,
    system: testSystem,
    boss: testSystem.firstBoss,
    phase: phaseAt({ startsAt: NOW - 30 * 24 * H, endsAt: NOW + 60 * 24 * H }, NOW, settings),
    bank: 5,
    now: NOW,
    boards: new Set([BOARD]),
    threads: new Set([THREAD]),
    isPublic: () => true,
    successorAllowed: false,
    successors: new Set(),
    mods: new Set(),
    rules: [],
    groups: { conferred: new Map(), capped: new Set(), held: new Set() },
    beats: shownBeats({ arc: [BEAT], miniArcs: [] }, { beats: [{ key: 'split', mini: false, due: false }], heldBack: [] }),
    requests: { shown: new Map([[7, { thread: THREAD, board: BOARD }]]), postMaxLength: POST },
    farewell: { postMaxLength: farewellMost },
  };
  const r = repairAnswer({
    memory: { hobby: { name: 'pro wrestling', since: '2026-11-01', from: 'Ann' }, opinions: [], grudges: [], wheelhouse: [], realWorld: [], marks: [] },
    profile: { interests: [], favorites: [], mood: 'smug', signature: 'It is decided.' },
    moves: [],
    ...extra,
  }, c);
  assert.ok(r.ok, JSON.stringify(r));
  return r;
};

const move: ModMoveContext = { allowance: 2, beat: [BOARD], ruleDaysMost: 7, expiryLeastHours: 24 };
const setRule = { kind: 'setRule', params: { board: BOARD, predicate: 'bannedWord', param: 'frobnicate', band: 'minor' }, expires_in_hours: 48 };
const chatter = (extra: Record<string, unknown>, facts: Partial<RepairFacts> = {}) => {
  const r = repairChatter({ words: 'Hello.', ...extra }, { postMaxLength: POST, titleMaxLength: TITLE, askedTitle: false, offered: [], ...facts });
  assert.ok(r.ok, JSON.stringify(r));
  return r;
};
const pitch = (extra: Record<string, unknown>) => {
  const r = repairPitch({ decision: 'write', title: 'A title', words: 'Hello.', ...extra }, { titleMaxLength: TITLE, postMaxLength: POST });
  assert.ok(r.ok && r.answer.decision === 'write', JSON.stringify(r));
  return { answer: r.answer, trims: r.trims };
};

interface Cut { readonly text: string | null | undefined; readonly trims: readonly Trim[] }
interface Place {
  readonly name: string;
  readonly most: number;
  readonly path: string;
  readonly cut: (text: string) => Cut;
  /** Whether a sentence end is used first. */
  readonly sentence: boolean;
}

const announced = (field: 'title' | 'body' | 'pitch') => (text: string): Cut => {
  const r = meeting({ beats: [{ beat: 'split', why: 'Because.', announce: { title: 'T', body: 'B', pitch: 'P', [field]: text } }] });
  return { text: r.announcements[0]?.[field], trims: r.trims };
};
const PLACES: readonly Place[] = [
  { name: "the Boss's farewell", most: POST, path: 'farewell', sentence: true, cut: (farewell) => { const r = meeting({ farewell }); return { text: r.farewell, trims: r.trims }; } },
  { name: 'the closing post', most: MINUTES_MOST, path: 'minutes', sentence: true, cut: (minutes) => { const r = meeting({ minutes }); return { text: r.minutes, trims: r.trims }; } },
  { name: 'the recap', most: RECAP_MOST, path: 'recap', sentence: true, cut: (recap) => { const r = meeting({ recap }); return { text: r.recap, trims: r.trims }; } },
  { name: "a request's line", most: POST, path: 'requests[0].line', sentence: true, cut: (line) => { const r = meeting({ requests: [{ id: 7, ruling: 'reject', line }] }); return { text: r.requests[0]?.line, trims: r.trims }; } },
  { name: "a beat's why", most: WHY_MOST, path: 'beats[0].why', sentence: false, cut: (why) => { const r = meeting({ beats: [{ beat: 'split', why }] }); return { text: r.bundles[0]?.parts[0]?.why, trims: r.trims }; } },
  { name: "a bundle part's why", most: WHY_MOST, path: 'bundle.parts[0].why', sentence: false, cut: (why) => { const r = meeting({ bundle: { name: 'Story', parts: [{ role: 'a', kind: 'createBoard', params: { name: 'Pirate Puns Palace', premise: 'Puns.', description: 'Arr.' }, why }] } }); return { text: r.bundles[0]?.parts[0]?.why, trims: r.trims }; } },
  { name: "a bundle's name", most: BUNDLE_NAME_MOST, path: 'bundle.name', sentence: false, cut: (name) => { const r = meeting({ bundle: { name, parts: [{ role: 'a', kind: 'createBoard', params: { name: 'Pirate Puns Palace', premise: 'Puns.', description: 'Arr.' }, why: 'Because.' }] } }); return { text: r.bundles[0]?.name, trims: r.trims }; } },
  { name: "an announcement's title", most: TITLE, path: 'beats[0].announce.title', sentence: true, cut: announced('title') },
  { name: "an announcement's body", most: ANNOUNCE_MOST, path: 'beats[0].announce.body', sentence: true, cut: announced('body') },
  { name: "an announcement's pitch", most: PITCH_MOST, path: 'beats[0].announce.pitch', sentence: true, cut: announced('pitch') },
  { name: "a move's why", most: WHY_MOST, path: 'move.why', sentence: false, cut: (why) => { const r = repairModMove({ ...setRule, why }, move); return { text: r.move?.why, trims: r.trims }; } },
  { name: "a filing's line", most: POST, path: 'words', sentence: true, cut: (words) => { const r = repairFiling({ words }, move, POST); return { text: r.line, trims: r.trims }; } },
  { name: "a report's line", most: REPORT_LINE_MOST, path: 'line', sentence: true, cut: (line) => { const r = repairReport({ verdict: 'dismissed', line }, { ...move, rules: [] }); return { text: r.line, trims: r.trims }; } },
  { name: "an appeal's line", most: POST, path: 'line', sentence: true, cut: (line) => { const r = repairAppeal({ verdict: 'upheld', line }, POST); return { text: r.line, trims: r.trims }; } },
  { name: 'a concession', most: POST, path: 'concession', sentence: true, cut: (raw) => { const r = repairConcession(raw, POST); assert.ok(r.ok); return { text: r.body, trims: r.trims }; } },
  { name: 'a ban line', most: BAN_LINE_MOST, path: 'line', sentence: true, cut: (raw) => { const r = repairBanLine(raw); return { text: r.line, trims: r.trims }; } },
  { name: 'an owed line', most: OWED_LINE_MOST, path: 'line', sentence: true, cut: (raw) => { const r = repairOwedLine(raw); return { text: r.line, trims: r.trims }; } },
  { name: 'a landing line', most: LANDING_LINE_MOST, path: 'line', sentence: true, cut: (raw) => { const r = repairLandingLine(raw, 'moveLanded'); return { text: r.line, trims: r.trims }; } },
  { name: "the agency's line", most: ADOPTION_LINE_MOST, path: 'line', sentence: true, cut: (line) => { const r = repairAdoption({ placement: 'nobody', line }, { letters: [] }, []); return { text: r.line, trims: r.trims }; } },
  { name: "a chatter post's words", most: POST, path: 'words', sentence: true, cut: (words) => { const r = chatter({ words }); return { text: r.answer.words, trims: r.trims }; } },
  { name: "a chatter thread's title", most: TITLE, path: 'title', sentence: false, cut: (title) => { const r = chatter({ title }, { askedTitle: true }); return { text: r.answer.title, trims: r.trims }; } },
  { name: "a chatter post's note", most: noteMost, path: 'note', sentence: true, cut: (note) => { const r = chatter({ note }); return { text: r.answer.note, trims: r.trims }; } },
  { name: "a pitched thread's words", most: POST, path: 'words', sentence: true, cut: (words) => { const r = pitch({ words }); return { text: r.answer.words, trims: r.trims }; } },
  { name: "a pitched thread's note", most: noteMost, path: 'note', sentence: true, cut: (note) => { const r = pitch({ note }); return { text: r.answer.note, trims: r.trims }; } },
];

/** Whole words, `length` characters in all, the last of them ending there. */
const words = (length: number): string => 'word '.repeat(length).slice(0, length - 1).trimEnd().padEnd(length, 'x');

for (const place of PLACES) {
  const { most } = place;
  /** The text as the place keeps it: a start of what was given, inside the bound, with its one cut recorded at its true lengths. */
  const cut = (text: string): string => {
    assert.ok(text.length > most, `${text.length}`);
    const r = place.cut(text);
    assert.ok(typeof r.text === 'string' && r.text !== '' && r.text.length <= most && text.startsWith(r.text), JSON.stringify(r.text));
    assert.deepEqual(r.trims.filter((t) => t.path === place.path), [{ path: place.path, predicate: `maxLength(${most})`, before: text.length, after: r.text.length }]);
    return r.text;
  };

  describe(`${place.name}, past its ${most} characters`, () => {
    test('ends on the last whole word that fits', () => {
      assert.equal(cut(`${words(most - 5)} ${'x'.repeat(20)}`), words(most - 5));
    });
    test('keeps a word that ends exactly at the bound', () => {
      assert.equal(cut(`${words(most)} more`), words(most));
    });
    test('leaves no comma or dash hanging where the words after it went', () => {
      assert.equal(cut(`${words(most - 8)}, - ${'x'.repeat(20)}`), words(most - 8));
    });
    test('is cut at the bound where it has no space', () => {
      assert.equal(cut('x'.repeat(most + 50)), 'x'.repeat(most));
    });
    test('is cut at the bound where its last space would lose more than half of it, and at the space where it keeps half', () => {
      const early = `Look: ${'x'.repeat(most + 50)}`;
      assert.equal(cut(early), early.slice(0, most));
      const short = `${'a'.repeat(most / 2 - 1)} ${'b'.repeat(most)}`;
      assert.equal(cut(short), short.slice(0, most));
      assert.equal(cut(`${'a'.repeat(most / 2)} ${'b'.repeat(most)}`), 'a'.repeat(most / 2));
    });
    test('never keeps half an emoji', () => {
      assert.equal(cut(`${'x'.repeat(most - 1)}\u{1F600}${'x'.repeat(50)}`), 'x'.repeat(most - 1));
    });
    if (place.sentence) {
      test('still ends at a sentence first, where one keeps a fifth of the room', () => {
        const said = `${words(most / 2 - 1)}.`;
        assert.equal(cut(`${said} ${words(most)}`), said);
        const fifth = `${'a'.repeat(most / 5 - 1)}.`;
        assert.equal(cut(`${fifth} ${words(most)}`), fifth);
        const less = `${'a'.repeat(most / 5 - 2)}.`;
        assert.ok(cut(`${less} ${words(most)}`).length > most / 2);
      });
    }
  });
}

test("the farewell ends at a line's end where no sentence keeps more, as the closing post does", () => {
  const lines = `${words(200)}\n${words(200)}`;
  const r = meeting({ farewell: `${lines}\n${words(200)}` });
  assert.equal(r.farewell, lines);
  assert.deepEqual(r.trims.filter((t) => t.path === 'farewell'), [{ path: 'farewell', predicate: `maxLength(${POST})`, before: 602, after: 401 }]);
});

test("a reason that opens with a run of spaces keeps its words, never the spaces alone", () => {
  const why = `${' '.repeat(WHY_MOST - 50)}${'x'.repeat(100)}`;
  for (const place of PLACES.filter((p) => p.most === WHY_MOST && p.path.endsWith('why'))) assert.equal(place.cut(why).text, 'x'.repeat(100), place.name);
});

test('a farewell under a short post limit is its own words, with no sentence or line to end at', () => {
  assert.equal(meeting({ farewell: 'x'.repeat(80) }, 60).farewell, 'x'.repeat(60));
});

test('the first and the last of the characters that take two units are never halved', () => {
  for (const wide of ['\u{10000}', '\u{10FFFF}']) assert.equal(cutAtSentence(`${'x'.repeat(99)}${wide}`, 100), 'x'.repeat(99));
});

test('any space ends a word, one that does not break a line and a full-width one among them', () => {
  for (const space of ['\n', '\t', '\u00a0', '\u3000']) assert.equal(cutAtSentence(`${'a'.repeat(60)}${space}${'b'.repeat(60)}`, 100), 'a'.repeat(60), JSON.stringify(space));
});

test('a cut inside a token falls before it, with a space there or none', () => {
  for (const before of [`${'x'.repeat(BAN_LINE_MOST - 5)} `, 'x'.repeat(BAN_LINE_MOST - 4)]) assert.equal(repairBanLine(`${before}{banned} is out`).line, before.trimEnd());
  for (const before of [`${'x'.repeat(POST - 3)} `, 'x'.repeat(POST - 2)]) {
    const r = repairConcession(`${before}{who} is right`, POST);
    assert.ok(r.ok);
    assert.equal(r.body, before.trimEnd());
    assert.equal(r.trims[0]?.after, r.body.length);
  }
});

test('a cut is never longer than its bound, however small, so a post is always cut to fit', () => {
  const text = `\u{1F600}\u{1F600} \u{1F600}, one two`;
  for (let most = 0; most < text.length; most++) {
    const cut = cutAtSentence(text, most);
    assert.ok(cut.length <= most && text.startsWith(cut) && !/[\ud800-\udbff]$/.test(cut), `${most}: ${JSON.stringify(cut)}`);
    const placed = placeQuotes(text, { posts: [], wordsMost: 100, postMaxLength: most });
    assert.ok(placed.body.length <= most, `${most}: ${JSON.stringify(placed.body)}`);
  }
});

test("the Roster Report's commentary alone keeps the cut at the bound, less any space left at its end", () => {
  const text = `${words(POST - 5)} ${'x'.repeat(20)}`;
  assert.equal(rosterCommentary({ commentary: text }, POST).text, text.slice(0, POST));
  assert.equal(rosterCommentary({ commentary: `${words(POST - 1)} more` }, POST).text, words(POST - 1));
  assert.equal(rosterCommentary({ commentary: `${'x'.repeat(POST - 1)}\u{1F600}` }, POST).text, 'x'.repeat(POST - 1));
});
