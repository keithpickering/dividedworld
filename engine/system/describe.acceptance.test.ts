/** Acceptance for Task 3 of docs/plans/2027-01-01-picture-descriptions-plan.md: the request for a description, and the reading of its answer. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { describedOf, describeRequest } from './describe.ts';

const images = [{ type: 'image/png', base64: 'AAAA' }, { type: 'image/png', base64: 'BBBB' }];
const about = 'The board is for people who make and talk about fan games, so sprites, sprite sheets, screenshots and jokes about them are common.';

/** The request's one message. */
function message(request: ReturnType<typeof describeRequest>): { role: string; content: string; images?: unknown } {
  assert.equal(request.messages.length, 1, 'one message');
  return request.messages[0] as { role: string; content: string; images?: unknown };
}

test('1. the request: duty picture, tier steady, 1,200 tokens, one user message with the images, three strings', () => {
  const request = describeRequest({ images, moving: null, about });
  assert.equal(request.duty as string, 'picture');
  assert.equal(request.tier, 'steady');
  assert.equal(request.maxTokens, 1200);
  assert.equal(message(request).role, 'user');
  assert.deepEqual(message(request).images, images);
  const schema = request.schema as { type: string; properties: Record<string, { type: string }>; required: string[]; additionalProperties: boolean };
  assert.equal(schema.type, 'object');
  assert.deepEqual(Object.keys(schema.properties).sort(), ['description', 'motion', 'words']);
  for (const property of Object.values(schema.properties)) assert.equal(property.type, 'string');
  assert.deepEqual([...schema.required].sort(), ['description', 'motion', 'words']);
  assert.equal(schema.additionalProperties, false);
});

test('2. the system words hold the instance\'s sentence when there is one', () => {
  assert.ok(describeRequest({ images, moving: null, about }).system.includes(about));
  const without = describeRequest({ images, moving: null, about: undefined }).system;
  assert.ok(without.length > 0);
  assert.ok(!without.includes('undefined'));
});

test('3. a moving picture\'s message says the frames and the loop in seconds to one place; a still\'s says neither', () => {
  const moving = message(describeRequest({ images, moving: { frames: 6, ms: 800 }, about })).content;
  assert.match(moving, /\b6\b/);
  assert.ok(moving.includes('0.8 seconds'), moving);
  assert.ok(message(describeRequest({ images, moving: { frames: 7, ms: 2000 }, about })).content.includes('2.0 seconds'));
  const still = message(describeRequest({ images: [images[0]!], moving: null, about })).content;
  assert.doesNotMatch(still, /\d\s*seconds?\b/i);
  assert.doesNotMatch(still, /\d\s*frames?\b/i);
});

test('4. an answer is trimmed and its white space made one space; a missing motion or words is empty', () => {
  assert.deepEqual(describedOf({ description: '  A red \n\n hat.\t ', motion: ' It   spins. ', words: '\nGO  NOW ' }), { description: 'A red hat.', motion: 'It spins.', words: 'GO NOW' });
  assert.deepEqual(describedOf({ description: 'A hat.' }), { description: 'A hat.', motion: '', words: '' });
});

test('4. each part over its length is cut at a word, with an ellipsis', () => {
  const long = Array.from({ length: 200 }, () => 'abcd').join(' ');
  const read = describedOf({ description: long, motion: long, words: long });
  assert.ok(read);
  for (const [text, most] of [[read.description, 600], [read.motion, 300], [read.words, 300]] as const) {
    assert.ok(text.endsWith('…'), 'an ellipsis after a cut');
    const kept = text.slice(0, -1).trimEnd();
    assert.match(kept, /^(abcd )*abcd$/, 'cut at a word');
    assert.ok(kept.length <= most && kept.length > most - 10, `${kept.length} kept of at most ${most}`);
  }
  const exact = 'a'.repeat(295) + ' bbbb';
  assert.equal(describedOf({ description: 'A hat.', motion: exact })?.motion, exact);
});

test('4. no description, or no object, is null, and nothing throws', () => {
  assert.equal(describedOf({ description: 'A hat.' })?.description, 'A hat.');
  for (const value of [{ description: '' }, { description: '  \n ' }, { motion: 'It spins.' }, {}, null, undefined, 'A hat.', 5, true]) {
    assert.equal(describedOf(value), null, JSON.stringify(value));
  }
  for (const value of [{ description: 5 }, { description: 'x', motion: 5, words: null }, []]) assert.doesNotThrow(() => describedOf(value));
});
