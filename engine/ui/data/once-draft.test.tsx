/** The words a form keeps once pressed (once-draft.ts), by the hook alone: what the forms' own tests (composer/once-forms.test.tsx) cannot reach. */
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { readDraft, writeDraft, type Draft } from '../composer/draft.ts';
import { useKeptDraft, useOpenedDraft } from './once-draft.ts';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
afterEach(cleanup);

const KEY = 'kb-draft:a:start:b';
const draft = (text: string): Draft => ({ text, as: null });
const told = (key: string) => act(() => { window.dispatchEvent(new StorageEvent('storage', { key })); });

test('a form drawn before its account is known follows the draft once it is', () => {
  const adopt = vi.fn();
  const { rerender } = renderHook(({ key }) => useKeptDraft(key, null, draft(''), false, adopt), { initialProps: { key: null as string | null } });
  rerender({ key: KEY });
  writeDraft(KEY, draft('theirs'));
  told(KEY);
  expect(adopt).toHaveBeenCalledWith(draft('theirs'));
});

test('a form whose own words went takes in the draft under the thing\'s key again', () => {
  writeDraft(KEY, draft('theirs'));
  const adopt = vi.fn();
  const { result } = renderHook(() => useKeptDraft(KEY, null, draft(''), false, adopt));
  result.current.keep(draft('mine'));
  const own = result.current.mine()!;
  expect(own).not.toBe(KEY);
  expect(readDraft(own)).toEqual(draft('mine'));
  writeDraft(own, draft(''));
  told(own);
  expect(adopt).toHaveBeenLastCalledWith(null);
  told(KEY);
  expect(adopt).toHaveBeenLastCalledWith(draft('theirs'));
});

test('words thrown away leave what another tab kept, and the form keeps none', () => {
  writeDraft(KEY, draft('theirs'));
  const { result } = renderHook(() => useKeptDraft(KEY, null, draft(''), false, () => {}));
  result.current.drop();
  result.current.keep(draft('mine'));
  result.current.drop();
  expect(result.current.mine()).toBeNull();
  expect(result.current.at()).toBe(KEY);
  expect(Object.keys(localStorage)).toEqual([KEY]);
  expect(readDraft(KEY)).toEqual(draft('theirs'));
});

test('a form opened on the words beside the key writes on there, and leaves the first ones', () => {
  writeDraft(KEY, draft('theirs'));
  writeDraft(`${KEY}~1`, draft('mine'));
  sessionStorage.setItem(KEY, `${KEY}~1`);
  const { result, rerender } = renderHook(({ text }) => useKeptDraft(KEY, useOpenedDraft(KEY), draft(text), true, () => {}), { initialProps: { text: 'mine' } });
  expect(result.current.mine()).toBe(`${KEY}~1`);
  rerender({ text: 'mine too' });
  expect(readDraft(`${KEY}~1`)).toEqual(draft('mine too'));
  expect(readDraft(KEY)).toEqual(draft('theirs'));
});

test('a kept title is read back, and one that is not words is left out', () => {
  localStorage.setItem(KEY, JSON.stringify({ title: 'T', text: 'words', as: null }));
  expect(readDraft(KEY)).toStrictEqual({ title: 'T', text: 'words', as: null });
  localStorage.setItem(KEY, JSON.stringify({ title: 5, text: 'words', as: null }));
  expect(readDraft(KEY)).toStrictEqual({ text: 'words', as: null });
});
