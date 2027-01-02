/** Acceptance for Task 3 of docs/plans/2027-01-01-picture-descriptions-plan.md: pictures through the model interface. The fetch is a fake; no model is called. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { anthropicChat } from './anthropic.ts';
import type { ChatMessage, ChatRequest } from '../../../../engine/system/model.ts';

/** The messages of the body sent for one request holding `message`. */
async function sent(message: unknown): Promise<{ role: string; content: unknown }[]> {
  const bodies: string[] = [];
  const fake = (async (_url: unknown, init?: RequestInit) => {
    bodies.push(String(init?.body));
    return new Response(JSON.stringify({ model: 'fake', stop_reason: 'end_turn', content: [{ type: 'text', text: '{}' }], usage: {} }), { status: 200 });
  }) as typeof fetch;
  const request = { duty: 'picture', tier: 'steady', system: 'S', messages: [message as ChatMessage], schema: { type: 'object' }, maxTokens: 10 } as unknown as ChatRequest;
  await anthropicChat(request, 'fake', 'fake-key', { fetch: fake, timeoutMs: 1000, now: Date.now });
  assert.equal(bodies.length, 1);
  return JSON.parse(bodies[0]!).messages;
}

test('5. a message with two images is sent as image, image, text blocks', async () => {
  const images = [{ type: 'image/png', base64: 'AAAA' }, { type: 'image/jpeg', base64: 'BBBB' }];
  assert.deepEqual(await sent({ role: 'user', content: 'Look.', images }), [{
    role: 'user',
    content: [
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } },
      { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'BBBB' } },
      { type: 'text', text: 'Look.' },
    ],
  }]);
});

test('5. [holds] a message with no images is sent with its content as a string', async () => {
  assert.deepEqual(await sent({ role: 'user', content: 'Look.' }), [{ role: 'user', content: 'Look.' }]);
});
