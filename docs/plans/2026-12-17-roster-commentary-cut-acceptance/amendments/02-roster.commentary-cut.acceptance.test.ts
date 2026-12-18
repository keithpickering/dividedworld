/**
 * Acceptance (the roster commentary cut plan, Task 1, as the owner answered #1928): the Roster Report's commentary is
 * asked for at 280 characters, held to no fixed bound, and cut at a sentence only where it would not fit the first post
 * (`rosterCommentary(answer, postMaxLength)`). Run under node's own runner: `node --experimental-strip-types --test <this file>`.
 * The module is read as a namespace so a missing export is an assertion that fails, not a file that will not load.
 */
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import * as roster from './roster.ts';

const { rosterPrompt } = roster;
/** Read through the namespace with the signature under test, so the file type-checks against a roster.ts that has not taken the post limit yet: a case then fails, not the file. */
const rosterCommentary = roster.rosterCommentary as unknown as (answer: unknown, postMaxLength: number) => { readonly text: string | null; readonly trims: readonly { readonly path: string; readonly predicate: string; readonly before: number; readonly after: number }[] };

/** Text whose trimmed length is exactly n, with no sentence end in it. */
const exact = (n: number): string => `${'ab '.repeat(n)}`.slice(0, n - 1) + 'z';
/** Sentence i (1-based) is 35 characters: "Sentence 01 of the roster is noted." */
const sentence = (i: number): string => `Sentence ${String(i).padStart(2, '0')} of the roster is noted.`;
const sentences = (from: number, to: number): string => Array.from({ length: to - from + 1 }, (_, k) => sentence(from + k)).join(' ');

/** A post limit that holds every answer these cases give. */
const ROOMY = 20000;
const cutOf = (commentary: string, postMaxLength: number) => rosterCommentary({ commentary }, postMaxLength);

describe('COMMENTARY_MOST, and no bound past it', () => {
  test('[holds] the prompt still asks for 280', () => {
    assert.equal(roster.COMMENTARY_MOST, 280);
  });
  test('[holds] there is no fixed bound the answer is held to', () => {
    assert.equal((roster as Record<string, unknown>)['COMMENTARY_ACCEPT'], undefined);
  });
});

describe('rosterCommentary: what is not cut', () => {
  test('[holds] a short one is trimmed and returned with no trims', () => {
    assert.deepEqual(rosterCommentary({ commentary: '  Short.  ' }, ROOMY), { text: 'Short.', trims: [] });
  });
  test('[holds] a blank one, a non-string and a non-object are none', () => {
    for (const a of [{ commentary: '   ' }, { commentary: 7 }, null, 'text']) assert.deepEqual(rosterCommentary(a, ROOMY), { text: null, trims: [] });
  });
  test('an answer of exactly 384 characters (trimmed) is returned whole', () => {
    const t = exact(384);
    assert.equal(t.length, 384);
    assert.deepEqual(cutOf(`  ${t}\n`, ROOMY), { text: t, trims: [] });
  });
  test('the answer that brought this plan (over 280) is returned whole', () => {
    const t = 'Ah, the Roster Report, where I am pleased to observe that Snuckles has at last wandered over to the side of the angels, and Spritey has descended into Jabronihood with a thoroughness I find genuinely thematic. Both moves are on topic for a season that is, after all, about where people end up when the music stops.';
    assert.ok(t.length > 280);
    const r = cutOf(t, ROOMY);
    assert.equal(r.text, t);
    assert.ok(r.text!.endsWith('stops.'));
    assert.deepEqual(r.trims, []);
  });
  test('an answer of any length that fits the post is returned whole', () => {
    for (const raw of [exact(401), exact(700), exact(1000), sentences(1, 17), sentences(1, 30), ` ${'Yes! '.repeat(200)} `]) {
      const t = raw.trim();
      assert.deepEqual(cutOf(raw, ROOMY), { text: t, trims: [] }, `length ${t.length}`);
    }
  });
  test('an answer exactly as long as the post limit is returned whole; one character more is cut to it', () => {
    const t = exact(250);
    assert.deepEqual(cutOf(t, 250), { text: t, trims: [] });
    const over = exact(251);
    const r = cutOf(over, 250);
    assert.ok(r.text !== null && r.text.length <= 250 && over.startsWith(r.text));
    assert.deepEqual(r.trims, [{ path: 'commentary', predicate: 'postMaxLength(250)', before: 251, after: r.text!.length }]);
  });
});

describe('rosterCommentary: cut at a sentence to fit the post', () => {
  test('a 600-character answer of short sentences, under a 400-character post limit, is cut at its last whole sentence within 400, and the cut is recorded', () => {
    const t = sentences(1, 17);
    assert.ok(t.length >= 600, `${t.length}`);
    const r = cutOf(t, 400);
    assert.equal(r.text, sentences(1, 11), 'sentence 11 ends at 395, sentence 12 at 431');
    assert.deepEqual(r.trims, [{ path: 'commentary', predicate: 'postMaxLength(400)', before: t.length, after: r.text!.length }]);
  });
  test('a closing quote after the sentence end is kept', () => {
    const t = `${sentences(1, 10)} The Boss said "that is all." ${sentences(11, 16)}`;
    const end = t.indexOf('all."') + 'all."'.length;
    assert.ok(end > 80 && end <= 400 && t.length > 400);
    assert.equal(cutOf(t, 400).text, t.slice(0, end));
  });
  test('a period with no whitespace after it is no sentence end', () => {
    const t = `${sentences(1, 10)} Release 2.5.1 is pending the long review of everything we have seen so far this season, and more besides`;
    const real = sentences(1, 10).length;
    assert.ok(t.indexOf('2.5') < 400 && t.length > 400);
    assert.equal(cutOf(t, 400).text, t.slice(0, real));
  });
  test('an exclamation or a question mark ends a sentence too', () => {
    const t = `${sentences(1, 10)} Is that so? ${sentences(11, 16)}`;
    const end = t.indexOf('so?') + 3;
    const next = t.indexOf('noted.', end) + 'noted.'.length;
    assert.ok(end <= 400 && next > 400 && t.length > 400);
    assert.equal(cutOf(t, 400).text, t.slice(0, end));
    const bang = `${sentences(1, 10)} It is so! ${sentences(11, 16)}`;
    assert.equal(cutOf(bang, 400).text, bang.slice(0, bang.indexOf('so!') + 3));
  });
});

describe('rosterCommentary: no sentence end to cut at', () => {
  test('with none at all, it is cut to the first postMaxLength characters, trailing space removed', () => {
    const t = exact(700);
    const r = cutOf(t, 400);
    assert.equal(r.text, t.slice(0, 400).trimEnd());
    assert.deepEqual(r.trims, [{ path: 'commentary', predicate: 'postMaxLength(400)', before: 700, after: r.text!.length }]);
  });
  test('one character over, it is cut to at most the limit and recorded', () => {
    const t = exact(401);
    const r = cutOf(t, 400);
    assert.ok(r.text !== null && r.text.length <= 400 && t.startsWith(r.text));
    assert.deepEqual(r.trims, [{ path: 'commentary', predicate: 'postMaxLength(400)', before: 401, after: r.text!.length }]);
  });
  test('a sentence end before the 80th character does not count: the cut is the first postMaxLength characters', () => {
    const t = `Short one. ${exact(700)}`;
    const r = cutOf(t, 400);
    assert.equal(r.text, t.slice(0, 400).trimEnd());
    assert.equal(r.trims.length, 1);
  });
});

describe('rosterCommentary: invariants of any cut', () => {
  test('the text is never longer than the post limit and is always a prefix of the trimmed answer', () => {
    const inputs = [exact(401), exact(1000), sentences(1, 30), `${sentences(1, 14)} ${exact(300)}`, `Hi. ${exact(500)}`, `${'Yes! '.repeat(200)}`, `  ${sentences(1, 25)}  `];
    for (const limit of [400, 333]) {
      for (const raw of inputs) {
        const trimmed = raw.trim();
        const r = cutOf(raw, limit);
        assert.ok(r.text !== null && r.text.length <= limit, `length ${r.text?.length}`);
        assert.ok(trimmed.startsWith(r.text!), 'a prefix of the trimmed answer');
        assert.deepEqual(r.trims, [{ path: 'commentary', predicate: `postMaxLength(${limit})`, before: trimmed.length, after: r.text!.length }]);
      }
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
  test('the rule the model layer repairs the answer against cuts nothing: the shape only', () => {
    assert.deepEqual(p.rules, { type: 'object', fields: { commentary: { type: 'string' } } });
    assert.deepEqual(p.rules, roster.COMMENTARY_RULE);
  });
});
