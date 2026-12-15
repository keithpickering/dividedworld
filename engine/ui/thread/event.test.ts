/** The builder's own cases for what a band says (the event band plan, Task 1), beside the acceptance pack's. */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { eventCard, isEvent, type EventAct } from './event.ts';

const C = (k: string): string => `C(${k})`;
const act = (kind: string, payload: Record<string, unknown>, id = 'a1'): EventAct => ({ id, kind, payload });

describe('eventCard', () => {
  test('a reveal is an unseal with its message after an em dash in curly quotes', () => {
    assert.deepEqual(eventCard(act('unmask', { class: 'x', message: 'hi' }), 'N', C, []), {
      kind: 'reveal', story: 'unseal', from: null, to: 'x', line: 'hi', effect: null, sentence: 'N revealed: C(x) — “hi”',
    });
  });
  test('a reveal without a named class is no band', () => {
    assert.equal(eventCard(act('unmask', { message: 'hi' }), 'N', C, []), null);
  });
  test('each Turn story has its own words', () => {
    const say = (p: Record<string, unknown>) => eventCard(act('announce', { what: 'turn', ...p }), 'N', C, []);
    assert.deepEqual([say({ was: 'a', class: 'b' })?.story, say({ was: 'a' })?.story, say({ class: 'b' })?.story, say({})?.story], ['cut-slam', 'cut-mount', 'slam', 'scan']);
    assert.equal(say({ was: 'a', class: 'b' })?.sentence, 'N has Turned from C(a) to C(b).');
    assert.equal(say({})?.sentence, 'N has Turned.');
  });
  test('an ahead Turn is ahead until a settlement entry for its Act lands it', () => {
    const a = act('announce', { what: 'turn', class: 'b', ahead: true }, 'a9');
    assert.deepEqual(eventCard(a, 'N', C, [{ act: 'a1', at: 'x' }])?.effect, { state: 'ahead' });
    assert.deepEqual(eventCard(a, 'N', C, [{ act: 'a9', at: 't1' }, { act: 'a9', at: 't2' }])?.effect, { state: 'landed', at: 't1' });
  });
  test('other kinds and non-Turn announcements are no band', () => {
    assert.equal(eventCard(act('post', {}), 'N', C, []), null);
    assert.equal(eventCard(act('announce', { what: 'debut', class: 'b' }), 'N', C, []), null);
  });
});

describe('isEvent', () => {
  test('agrees with eventCard for every kind of Act', () => {
    const acts = [act('unmask', { class: 'x' }), act('unmask', {}), act('announce', { what: 'turn' }), act('announce', { what: 'debut', class: 'x' }), act('post', { body: 'hi' })];
    for (const a of acts) assert.equal(isEvent(a), eventCard(a, 'N', C, []) !== null, a.kind);
    assert.deepEqual(acts.map(isEvent), [true, false, true, false, false]);
  });
});
