/** Task 3: the words of the alert that tells a player an apology was not heard. */
import { describe, expect, test } from 'vitest';
import type { Act, Alert } from '../data/api.ts';
import { RULING_SUBS } from '../../rules/alerts.ts';
import { plainText, wordsFor, type WordsContext } from './words.ts';

const AT = '2026-12-24T09:41:00.000Z';
const apology: Act = {
  id: 'a1', character: 'c1', kind: 'spin', thread: 't1', targetActId: 'move1', seq: 1, createdAt: AT, payload: { title: 'Sorry', body: 'So sorry.' },
  currentPayload: { title: 'Sorry', body: 'So sorry.' }, editedAt: null, shownEditedAt: null,
};
const row = (o: Partial<Alert> = {}): Alert => ({
  kind: 'ruling', sub: 'apologyReturned', act: 'a1', character: 'c1', at: AT, thread: 't1', name: 'Pipewrench', title: 'Sorry', count: null, ...o,
});
const ctx = (acts: readonly Act[]): WordsContext => ({
  instance: { cards: [] } as unknown as WordsContext['instance'],
  ui: { copy: { siteName: 'T' } } as unknown as WordsContext['ui'],
  acts: new Map(acts.map((a) => [a.id, a])),
  reading: null,
  startedBy: new Map(),
  perPage: 20,
  newestSettlement: null,
});
const said = (r: Alert, acts: readonly Act[] = [apology]) => {
  const s = wordsFor(r, ctx(acts));
  return { line: plainText(s.line), detail: plainText(s.detail), ways: s.ways };
};
const toPost = [{ text: 'Go to the post', to: '/t/t1?page=1#post-1' }];

describe('an apology that was not heard', () => {
  test('is one of the ruling subs', () => {
    expect([...RULING_SUBS] as string[]).toContain('apologyReturned');
  });
  test('names the character, says another can be written and in which thread, and goes to the post', () => {
    expect(said(row())).toEqual({ line: "Pipewrench's apology was not heard", detail: 'You can write another. In Sorry.', ways: toPost });
  });
  test('with no name it is your apology', () => {
    expect(said(row({ name: null }))).toEqual({ line: 'Your apology was not heard', detail: 'You can write another. In Sorry.', ways: toPost });
  });
  test('with no title the detail is only that another can be written', () => {
    expect(said(row({ title: null }))).toEqual({ line: "Pipewrench's apology was not heard", detail: 'You can write another.', ways: toPost });
  });
  test('with the Act not loaded the way is the thread', () => {
    expect(said(row(), [])).toMatchObject({ line: "Pipewrench's apology was not heard", ways: [{ text: 'Go to the thread', to: '/t/t1' }] });
  });
});
