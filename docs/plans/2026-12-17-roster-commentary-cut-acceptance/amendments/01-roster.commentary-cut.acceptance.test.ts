/**
 * Acceptance (the roster commentary cut plan, Task 1): the Roster Report's commentary is asked for at 280 characters,
 * held to 400, and cut at a sentence. Run under node's own runner: `node --experimental-strip-types --test <this file>`.
 * The module is read as a namespace so a missing export is an assertion that fails, not a file that will not load.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import * as roster from './roster.ts';

const { rosterCommentary, rosterPrompt } = roster;

/** Text whose trimmed length is exactly n, with no sentence end in it. */
const exact = (n: number): string => `${'ab '.repeat(n)}`.slice(0, n - 1) + 'z';
/** Sentence i (1-based) is 35 characters: "Sentence 01 of the roster is noted." */
const sentence = (i: number): string => `Sentence ${String(i).padStart(2, '0')} of the roster is noted.`;
const sentences = (from: number, to: number): string => Array.from({ length: to - from + 1 }, (_, k) => sentence(from + k)).join(' ');

const cutOf = (commentary: string) => rosterCommentary({ commentary });

describe('COMMENTARY_MOST and COMMENTARY_ACCEPT', () => {
  test('[holds] the prompt still asks for 280', () => {
    assert.equal(roster.COMMENTARY_MOST, 280);
  });
  test('the answer is held to 400', () => {
    assert.equal((roster as Record<string, unknown>)['COMMENTARY_ACCEPT'], 400);
  });
});

describe('rosterCommentary: what is not cut', () => {
  test('[holds] a short one is trimmed and returned with no trims', () => {
    assert.deepEqual(rosterCommentary({ commentary: '  Short.  ' }), { text: 'Short.', trims: [] });
  });
  test('[holds] a blank one, a non-string and a non-object are none', () => {
    for (const a of [{ commentary: '   ' }, { commentary: 7 }, null, 'text']) assert.deepEqual(rosterCommentary(a), { text: null, trims: [] });
  });
  test('an answer of exactly 384 characters (trimmed) is returned whole', () => {
    const t = exact(384);
    assert.equal(t.length, 384);
    assert.deepEqual(cutOf(`  ${t}\n`), { text: t, trims: [] });
  });
  test('an answer of exactly 400 characters is returned whole', () => {
    const t = exact(400);
    assert.equal(t.length, 400);
    assert.deepEqual(cutOf(` ${t} `), { text: t, trims: [] });
  });
  test('the answer that brought this plan (over 280, under 400) is returned whole', () => {
    const t = 'Ah, the Roster Report, where I am pleased to observe that Snuckles has at last wandered over to the side of the angels, and Spritey has descended into Jabronihood with a thoroughness I find genuinely thematic. Both moves are on topic for a season that is, after all, about where people end up when the music stops.';
    assert.ok(t.length > 280 && t.length < 400);
    const r = cutOf(t);
    assert.equal(r.text, t);
    assert.ok(r.text!.endsWith('stops.'));
    assert.deepEqual(r.trims, []);
  });
});

describe('rosterCommentary: cut at a sentence', () => {
  test('a 600-character answer of short sentences is cut at its last whole sentence within 400, and the cut is recorded', () => {
    const t = sentences(1, 17);
    assert.ok(t.length >= 600, `${t.length}`);
    const r = cutOf(t);
    assert.equal(r.text, sentences(1, 11), 'sentence 11 ends at 395, sentence 12 at 431');
    assert.deepEqual(r.trims, [{ path: 'commentary', predicate: 'maxLength(400)', before: t.length, after: r.text!.length }]);
  });
  test('a closing quote after the sentence end is kept', () => {
    const t = `${sentences(1, 10)} The Boss said "that is all." ${sentences(11, 16)}`;
    const end = t.indexOf('all."') + 'all."'.length;
    assert.ok(end > 80 && end <= 400 && t.length > 400);
    assert.equal(cutOf(t).text, t.slice(0, end));
  });
  test('a period with no whitespace after it is no sentence end', () => {
    const t = `${sentences(1, 10)} Release 2.5.1 is pending the long review of everything we have seen so far this season, and more besides`;
    const real = sentences(1, 10).length;
    assert.ok(t.indexOf('2.5') < 400 && t.length > 400);
    assert.equal(cutOf(t).text, t.slice(0, real));
  });
  test('an exclamation or a question mark ends a sentence too', () => {
    const t = `${sentences(1, 10)} Is that so? ${sentences(11, 16)}`;
    const end = t.indexOf('so?') + 3;
    const next = t.indexOf('noted.', end) + 'noted.'.length;
    assert.ok(end <= 400 && next > 400 && t.length > 400);
    assert.equal(cutOf(t).text, t.slice(0, end));
    const bang = `${sentences(1, 10)} It is so! ${sentences(11, 16)}`;
    assert.equal(cutOf(bang).text, bang.slice(0, bang.indexOf('so!') + 3));
  });
});

describe('rosterCommentary: no sentence end to cut at', () => {
  test('with none at all, it is cut to the first 400 characters, trailing space removed', () => {
    const t = exact(700);
    const r = cutOf(t);
    assert.equal(r.text, t.slice(0, 400).trimEnd());
    assert.deepEqual(r.trims, [{ path: 'commentary', predicate: 'maxLength(400)', before: 700, after: r.text!.length }]);
  });
  test('one character over, it is cut to at most 400 and recorded', () => {
    const t = exact(401);
    const r = cutOf(t);
    assert.ok(r.text !== null && r.text.length <= 400 && t.startsWith(r.text));
    assert.deepEqual(r.trims, [{ path: 'commentary', predicate: 'maxLength(400)', before: 401, after: r.text!.length }]);
  });
  test('a sentence end before the 80th character does not count: the cut is the first 400 characters', () => {
    const t = `Short one. ${exact(700)}`;
    const r = cutOf(t);
    assert.equal(r.text, t.slice(0, 400).trimEnd());
    assert.equal(r.trims.length, 1);
  });
});

describe('rosterCommentary: invariants of any cut', () => {
  test('the text is never longer than 400 and is always a prefix of the trimmed answer', () => {
    const inputs = [exact(401), exact(1000), sentences(1, 30), `${sentences(1, 14)} ${exact(300)}`, `Hi. ${exact(500)}`, `${'Yes! '.repeat(200)}`, `  ${sentences(1, 25)}  `];
    for (const raw of inputs) {
      const trimmed = raw.trim();
      const r = cutOf(raw);
      assert.ok(r.text !== null && r.text.length <= 400, `length ${r.text?.length}`);
      assert.ok(trimmed.startsWith(r.text!), 'a prefix of the trimmed answer');
      assert.deepEqual(r.trims, [{ path: 'commentary', predicate: 'maxLength(400)', before: trimmed.length, after: r.text!.length }]);
    }
  });
});

describe('rosterPrompt', () => {
  const system = { offices: { boss: { premise: 'Boss premise.', answerRules: 'Boss rules.' }, mod: { premise: 'm', answerRules: 'm' }, member: { premise: 'mm', answerRules: 'mm' } } };
  const persona = { selfPrompt: 'I am the Boss.', officeLines: { boss: 'Run it.' } };
  const facts = { window: { start: '2026-11-01T08:00:00Z', end: '2026-11-02T08:00:00Z' }, season: 3, newcomers: [], announced: [], landed: [], reveals: [] } as unknown as Parameters<typeof rosterPrompt>[2];
  const p = rosterPrompt(system, persona, facts);

  test('[holds] the message still asks for at most 280 characters', () => {
    assert.match(p.message, /at most 280 characters/);
  });
  test('the rule the answer is repaired against holds it to 400', () => {
    assert.deepEqual(p.rules, { type: 'object', fields: { commentary: { type: 'string', maxLength: 400 } } });
    assert.deepEqual(p.rules, roster.COMMENTARY_RULE);
  });
});
