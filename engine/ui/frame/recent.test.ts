import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { clearRecent, pushRecent, readRecent, RECENT_KEY } from './recent.ts';

const store = (initial?: string) => {
  const m = new Map<string, string>(initial === undefined ? [] : [[RECENT_KEY, initial]]);
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
const throwing = { getItem: () => { throw new Error('no'); }, setItem: () => { throw new Error('no'); }, removeItem: () => { throw new Error('no'); } };

describe('recent pages', () => {
  test('the newest is first and a repeat moves to the front', () => {
    const s = store();
    pushRecent(s, '/a'); pushRecent(s, '/b'); pushRecent(s, '/a');
    assert.deepEqual(readRecent(s), ['/a', '/b']);
  });
  test('ten are kept', () => {
    const s = store();
    for (let i = 0; i < 12; i++) pushRecent(s, `/p${i}`);
    const list = readRecent(s);
    assert.equal(list.length, 10);
    assert.equal(list[0], '/p11');
  });
  for (const [text] of [['["javascript:x"]'], ['{}'], ['"/a"'], ['not json'], ['["//evil.example/x"]'], ['["/a",3]'], [JSON.stringify(['/\\evil.example'])], [JSON.stringify(['/a\u0001b'])], [JSON.stringify(['/a\u007fb'])], [JSON.stringify(Array.from({ length: 11 }, (_, i) => `/${i}`))]] as const) {
    test(`a poisoned stored value ${text.slice(0, 40)} reads as none`, () => {
      assert.deepEqual(readRecent(store(text)), []);
    });
  }
  test('a path that is not one is not pushed', () => {
    const s = store();
    pushRecent(s, 'javascript:x'); pushRecent(s, '//evil.example/x'); pushRecent(s, '/\\evil.example'); pushRecent(s, '/a\nb');
    assert.deepEqual(readRecent(s), []);
  });
  test('clear removes the key', () => {
    const s = store();
    pushRecent(s, '/a'); clearRecent(s);
    assert.deepEqual(readRecent(s), []);
  });
  test('a storage that throws, or none, is survived', () => {
    assert.deepEqual(readRecent(throwing), []);
    assert.doesNotThrow(() => pushRecent(throwing, '/a'));
    assert.doesNotThrow(() => clearRecent(throwing));
    assert.deepEqual(readRecent(null), []);
    assert.doesNotThrow(() => pushRecent(null, '/a'));
  });
});
