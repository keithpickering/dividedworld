/** The connect function's edge as deployed, its flag dark. A file of its own: where a function is, is read once as it loads. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { edge } from './index-test-kit.ts';

const post = await edge({});

test('dark, every action is 404 and nothing is asked of anyone, with no Discord secret to be had', async () => {
  for (const request of [
    { action: 'begin', provider: 'discord', purpose: 'sign-in' },
    { action: 'finish', hold: 'h', params: { state: 's' } },
    { action: 'claim', claim: 'c' },
    { action: 'disconnect', provider: 'discord' },
  ]) {
    const { status, text, calls } = await post(request, { headers: { Authorization: 'Bearer a-session' } });
    assert.deepEqual([status, JSON.parse(text), calls], [404, { error: 'This is not open.' }, []], request.action);
  }
});
