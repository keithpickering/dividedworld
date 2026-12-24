import { describe, expect, test } from 'vitest';
import { answerPlay, isKnown, knowPlay, losePlay, mayBeAnother, othersThan, sendPlay } from './sent-plays.ts';

const never = () => false;

describe('the plays a page has sent', () => {
  test('two out at once that carried different things are each other\'s rivals, until one is answered for', () => {
    const store = {};
    const a = sendPlay(store, 'm:t:ink', 'a', never);
    const b = sendPlay(store, 'm:t:ink', 'b', never);
    expect([...a.rivals]).toEqual([b]);
    expect([...b.rivals]).toEqual([a]);
    answerPlay(store, a);
    expect(b.rivals.size).toBe(0);
  });

  test('the same words, another card or target, and another page\'s are no rivals', () => {
    const store = {};
    sendPlay(store, 'm:t:ink', 'a', never);
    expect(sendPlay(store, 'm:t:ink', 'a', never).rivals.size).toBe(0);
    expect(sendPlay(store, 'm:t:note', 'b', never).rivals.size).toBe(0);
    expect(sendPlay({}, 'm:t:ink', 'b', never).rivals.size).toBe(0);
  });

  test('one given up on is a rival still, to those out then and those sent after, until a play that may be it is there', () => {
    const store = {};
    const a = sendPlay(store, 'm:t:ink', 'a', never);
    const b = sendPlay(store, 'm:t:ink', 'b', never);
    losePlay(store, a, ['old']);
    expect([...b.rivals]).toEqual([a]);
    answerPlay(store, b);
    const c = sendPlay(store, 'm:t:ink', 'c', never);
    expect([...c.rivals]).toEqual([a]);
    answerPlay(store, c);
    /* A play of another card there says nothing of it. */
    expect(sendPlay(store, 'm:t:note', 'd', () => true).rivals.size).toBe(0);
    const seen: (readonly string[])[] = [];
    expect(sendPlay(store, 'm:t:ink', 'd', (there) => { seen.push(there); return true; }).rivals.size).toBe(0);
    expect(seen).toEqual([['old']]);
  });

  test('one answered for is not given up on after', () => {
    const store = {};
    const a = sendPlay(store, 'm:t:ink', 'a', never);
    answerPlay(store, a);
    losePlay(store, a, []);
    expect(sendPlay(store, 'm:t:ink', 'b', never).rivals.size).toBe(0);
  });

  test('a play that turns up may be another\'s only while one that carried something else is out', () => {
    const store = {};
    const a = sendPlay(store, 'm:t:ink', 'a', never);
    expect(mayBeAnother(store, 'm:t:ink', 'b')).toBe(true);
    expect(mayBeAnother(store, 'm:t:ink', 'a')).toBe(false);
    expect(mayBeAnother(store, 'm:t:note', 'b')).toBe(false);
    answerPlay(store, a);
    expect(mayBeAnother(store, 'm:t:ink', 'b')).toBe(false);
  });

  test('a play answered for is known, and is another\'s to every draft but its own', () => {
    const store = {};
    knowPlay(store, 'p1', null);
    knowPlay(store, 'p2', 'mine');
    expect([isKnown(store, 'p1'), isKnown(store, 'p2'), isKnown(store, 'p3'), isKnown({}, 'p1')]).toEqual([true, true, false, false]);
    expect(othersThan(store, 'mine')).toEqual(['p1']);
    expect(othersThan(store, 'yours')).toEqual(['p1', 'p2']);
  });
});
