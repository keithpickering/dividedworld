/** What the device keeps of a draft (draft.ts). */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { clearDrafts, draftKey, hasDrafts, writeDraft } from './draft.ts';

const words = { text: 'typed', as: null };
beforeEach(() => localStorage.clear());
afterEach(() => { vi.restoreAllMocks(); clearDrafts('a1'); clearDrafts('a2'); localStorage.clear(); });

describe('whether an account keeps any words', () => {
  test('none, then a reply draft, then another left beside it', () => {
    expect(hasDrafts('a1')).toBe(false);
    writeDraft(draftKey('a1', 't1'), words);
    expect(hasDrafts('a1')).toBe(true);
    clearDrafts('a1');
    writeDraft(`${draftKey('a1', 't1')}~beside`, words);
    expect(hasDrafts('a1')).toBe(true);
  });

  test('a draft that holds no words is none', () => {
    localStorage.setItem(draftKey('a1', 't1'), JSON.stringify({ text: '', board: 'b', as: null }));
    localStorage.setItem(draftKey('a1', 't2'), 'not json');
    expect(hasDrafts('a1')).toBe(false);
  });

  test('another account\'s draft is not this one\'s', () => {
    writeDraft(draftKey('a2', 't1'), words);
    expect(hasDrafts('a1')).toBe(false);
  });

  test('a card\'s form and a press are not drafts, whatever they are shaped like', () => {
    localStorage.setItem(draftKey('a1', 'play:m1:note:p1'), JSON.stringify(words));
    localStorage.setItem(draftKey('a1', 'press:r1'), JSON.stringify(words));
    expect(hasDrafts('a1')).toBe(false);
  });

  test('words only this page holds count, on a device that keeps nothing or cannot be read', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('full'); });
    writeDraft(draftKey('a1', 't1'), words);
    expect(localStorage).toHaveLength(0);
    expect(hasDrafts('a1')).toBe(true);
    vi.stubGlobal('localStorage', new Proxy({}, { ownKeys: () => { throw new Error('blocked'); } }));
    expect(hasDrafts('a1')).toBe(true);
    vi.unstubAllGlobals();
  });
});
