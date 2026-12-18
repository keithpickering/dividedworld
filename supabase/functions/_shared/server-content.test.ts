import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onceChecked, serverContent } from './server-content.ts';
import type { ServerContent } from '../../../engine/rules/types.ts';

test('the content is checked and read once, then the same object comes back', () => {
  let reads = 0;
  const content: ServerContent = {};
  const get = onceChecked(() => { reads += 1; return content; });
  assert.equal(get(), content);
  assert.equal(get(), content);
  assert.equal(reads, 1);
});

test('content that is not whole throws with every problem named, and is checked again on the next call', () => {
  let reads = 0;
  const get = onceChecked(() => { reads += 1; return { calendar: { memorialYears: 101, entries: 'no' } } as never; });
  assert.throws(get, /^Error: the instance's server content is not whole: .*calendar/);
  assert.throws(get, /not whole/);
  assert.equal(reads, 2);
});

test('the deployed instance\'s server content is whole and carries its calendar', () => {
  assert.ok(serverContent().calendar !== undefined);
  assert.equal(serverContent(), serverContent());
});

test('the deployed instance\'s server content is frozen to its entries, as the instance\'s own content is', () => {
  const calendar = serverContent().calendar!;
  assert.ok(Object.isFrozen(serverContent()) && Object.isFrozen(calendar) && Object.isFrozen(calendar.entries) && Object.isFrozen(calendar.entries[0]));
});
