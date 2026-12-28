/**
 * Acceptance tests for Task 3 of the old voice in pieces: a completion that carries on from the words before it, and a scrubber that reads
 * the two together (docs/plans/2026-12-24-old-voice-pieces-plan.md). Written from the Spec before the code; laid in unchanged by the build.
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { AnswerRejected, type CompletionRequest, type ModelResult, type Models } from './model.ts';
import { scrubHit, scrubbedComplete } from './scrub.ts';
import { cutCompletion } from './validate.ts';

describe('cutCompletion, onward', () => {
  const start = (text: string) => { const c = cutCompletion(text, [], 200, 'onward'); return c.ok ? c.text : c; };

  test('leading white space is kept as it joins on: one newline, a paragraph break, one space, or none', () => {
    const table: readonly (readonly [string, string])[] = [
      [' and', ' and'], ['    and', ' and'], ['\t and', ' and'],
      ['\nThen', '\nThen'], ['  \n Then', '\nThen'],
      ['\n\nThen', '\n\nThen'], [' \n \n Then', '\n\nThen'], ['\n\n\n\n\nThen', '\n\nThen'],
      ['s of it', 's of it'],
    ];
    for (const [given, kept] of table) assert.equal(start(given), kept, JSON.stringify(given));
  });

  test('the stops, the pattern, the cap, the blank lines, the trimmed end and the refusal of nothing are those of \'many\'', () => {
    const pattern = /-{2,}[ \t]*Posted by /;
    const cases: readonly (readonly [string, readonly string[], number, RegExp | undefined])[] = [
      ['one\ntwo\nQuote: three', ['\nQuote:'], 200, undefined],
      ['one\ntwo -- Posted by X: c', [], 200, pattern],
      ['one END two -- Posted by X', ['END'], 200, pattern],
      ['one\n\n\n\n\ntwo\n \n\t\n\nthree \n\n', [], 200, undefined],
      ['x'.repeat(300), [], 200, undefined],
      ['one\n' + 'x'.repeat(300), [], 200, undefined],
      ['', [], 200, undefined], [' \n \n', [], 200, undefined], ['\nQuote: someone else', ['\nQuote:'], 200, undefined],
    ];
    for (const [text, stop, most, pat] of cases) {
      assert.deepEqual(cutCompletion(text, stop, most, 'onward', pat), cutCompletion(text, stop, most, 'many', pat), JSON.stringify(text.slice(0, 40)));
    }
    assert.deepEqual(cutCompletion('one\ntwo\nQuote: three', ['\nQuote:'], 200, 'onward'), { ok: true, text: 'one\ntwo', trims: [] });
    assert.deepEqual(cutCompletion(' \n \n', [], 200, 'onward'), { ok: false, predicate: 'nonEmpty' });
  });

  test('the white space kept counts toward the cap', () => {
    const long = 'x'.repeat(300);
    for (const [given, kept] of [[' ', ' '], ['\n', '\n'], ['\n\n', '\n\n']] as const) {
      const c = cutCompletion(given + long, [], 200, 'onward');
      assert.equal(c.ok && c.text, kept + 'x'.repeat(200 - kept.length), JSON.stringify(given));
    }
    assert.deepEqual(cutCompletion(` ${long}`, [], 200, 'onward'), cutCompletion(` ${long}`, [], 200, 'many'));
  });

  test('[holds] \'many\' and \'one\' are unchanged', () => {
    assert.deepEqual(cutCompletion('\n\nThen\nmore', [], 200, 'many'), { ok: true, text: 'Then\nmore', trims: [] });
    assert.deepEqual(cutCompletion('   and\nmore', [], 200, 'many'), { ok: true, text: ' and\nmore', trims: [] });
    assert.deepEqual(cutCompletion('  \n Then\nmore', [], 200, 'one'), { ok: true, text: 'Then', trims: [] });
    assert.deepEqual(cutCompletion(' and\nmore', [], 200), { ok: true, text: 'and', trims: [] });
  });
});

describe('scrubbedComplete, reading the whole', () => {
  const REQUEST: CompletionRequest = { duty: 'cardText', prompt: 'p', temperature: 1, topP: 1, stop: [], maxTokens: 10 };
  const result = (value: string): ModelResult<string> => ({ value, usage: {}, provider: 'fake', model: 'fake', trims: [], retries: 0, costMicrodollars: 0 });
  function fake(answers: readonly string[]) {
    const calls: CompletionRequest[] = [];
    const models: Models = {
      async chat() { throw new Error('no chat'); },
      async complete(r) { calls.push(r); return result(answers[calls.length - 1]!); },
    };
    return { models, calls };
  }
  const SOFAR = 'call 555-123';
  const join = (value: string) => SOFAR + value;

  test('a phone number split over the words so far and the value is a hit, though neither half is', async () => {
    assert.equal(scrubHit(SOFAR, []), null);
    assert.equal(scrubHit('-4567 now', []), null);
    const f = fake(['-4567 now', '-4567 then']);
    await assert.rejects(scrubbedComplete(f.models, REQUEST, [], undefined, join), (e: unknown) => e instanceof AnswerRejected && e.predicate === 'scrub:phone');
    assert.equal(f.calls.length, 2, 'asked again once');
  });

  test('a listed word split over the two is a hit, and the clean second answer comes back as the model gave it', async () => {
    const f = fake(['orp is here', ' is fine']);
    const out = await scrubbedComplete(f.models, REQUEST, ['florp'], undefined, (v) => `a fl${v}`);
    assert.equal(out.value, ' is fine');
    assert.equal(f.calls.length, 2);
  });

  test('the check reads the whole in place of the value', async () => {
    const f = fake(['florp', 'never asked for']);
    const out = await scrubbedComplete(f.models, REQUEST, ['florp'], undefined, (v) => `a${v}`);
    assert.equal(out.value, 'florp');
    assert.equal(f.calls.length, 1);
  });

  test('[holds] without it the value alone is read', async () => {
    const clean = fake(['-4567 now']);
    assert.equal((await scrubbedComplete(clean.models, REQUEST, [])).value, '-4567 now');
    assert.equal(clean.calls.length, 1);
    const hit = fake(['a florp', 'fine']);
    assert.equal((await scrubbedComplete(hit.models, REQUEST, ['florp'])).value, 'fine');
    assert.equal(hit.calls.length, 2);
  });
});
