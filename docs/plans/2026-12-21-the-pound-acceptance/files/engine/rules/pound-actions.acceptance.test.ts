/**
 * Acceptance tests for Task 12 of The Pound: what `decide` makes of giving up, taking back and writing a letter.
 * Written from the Spec before the code.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decide } from './actions.ts';
import { testInstance } from './test-instance.ts';

const CHARACTER = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const CLASS = testInstance.classes[0]!.key;

/** The call a request is decided into. */
function call(request: Record<string, unknown>): { rpc: string; args: unknown; asService: unknown } {
  const d = decide(request, testInstance);
  assert.ok(d.ok, `decided: ${JSON.stringify(request).slice(0, 120)}${d.ok ? '' : ` (${d.field} ${d.why})`}`);
  return { rpc: d.rpc, args: d.args, asService: d.asService };
}
const letter = (over: Record<string, unknown> = {}) => ({ action: 'writeLetter', character: CHARACTER, class: CLASS, text: 'Let me have this one.', ...over });

test('giveUp is give_up, as the player', () => {
  assert.deepEqual(call({ action: 'giveUp', character: CHARACTER }), { rpc: 'give_up', args: { of_character: CHARACTER }, asService: undefined });
});

test('reclaim is reclaim, as the player', () => {
  assert.deepEqual(call({ action: 'reclaim', character: CHARACTER }), { rpc: 'reclaim', args: { of_character: CHARACTER }, asService: undefined });
});

test('writeLetter is write_letter, the body trimmed', () => {
  assert.deepEqual(call(letter({ text: '  \n Let me have this one.\n\n ' })), {
    rpc: 'write_letter',
    args: { of_character: CHARACTER, as_class: CLASS, body: 'Let me have this one.' },
    asService: undefined,
  });
});

test('a letter is 1 to 1000 characters and names a class of the instance', () => {
  for (const text of ['a', 'a'.repeat(1000), '🎈'.repeat(1000), `  ${'a'.repeat(1000)}  `]) assert.equal(call(letter({ text })).rpc, 'write_letter');
  const refused: Record<string, unknown>[] = [
    letter({ text: '' }), letter({ text: '   \n\t ' }), letter({ text: 'a'.repeat(1001) }), letter({ text: '🎈'.repeat(1001) }), letter({ text: undefined }),
    letter({ class: 'no-such-class' }), letter({ class: undefined }),
  ];
  for (const request of refused) {
    const d = decide(request, testInstance);
    assert.equal(d.ok, false, `refused: ${JSON.stringify(request).slice(0, 120)}`);
  }
});
