/** The note a browser keeps of the code it asked for (asked.ts): what counts, what is removed, and a storage that will not answer. */
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { ASKED_MS, askedFor, askedOn, deviceStorage, forgetAsked, noteAsked, sameAddress } from './asked.ts';

const AT = Date.parse('2026-12-30T12:00:00Z');
const kept = () => localStorage.getItem('kb-asked');
beforeEach(() => { vi.restoreAllMocks(); localStorage.clear(); });

describe('the note', () => {
  test('is the address and when, and stands for an hour', () => {
    noteAsked(localStorage, 'a@example.test', AT);
    expect(JSON.parse(kept()!)).toEqual({ address: 'a@example.test', at: AT });
    expect(askedFor(localStorage, AT)).toBe('a@example.test');
    expect(ASKED_MS).toBe(3_600_000);
    expect(askedFor(localStorage, AT + ASKED_MS)).toBe('a@example.test');
  });
  test('past the hour is no note, and is removed', () => {
    noteAsked(localStorage, 'a@example.test', AT);
    expect(askedFor(localStorage, AT + ASKED_MS + 1)).toBeNull();
    expect(kept()).toBeNull();
  });
  test('dated in the future is no note, and is removed', () => {
    noteAsked(localStorage, 'a@example.test', AT);
    expect(askedFor(localStorage, AT - 1)).toBeNull();
    expect(kept()).toBeNull();
  });
  test.each(['not json', 'null', '7', '[]', '{}', '{"address":"","at":1}', '{"address":7,"at":1}', `{"address":"a@example.test","at":"${AT}"}`, '{"address":"a@example.test","at":1e999}'])('%s is not of the shape, and is removed', (raw) => {
    localStorage.setItem('kb-asked', raw);
    expect(askedFor(localStorage, AT)).toBeNull();
    expect(kept()).toBeNull();
  });
  test('a new ask replaces it, and forgetting removes it', () => {
    noteAsked(localStorage, 'a@example.test', AT);
    noteAsked(localStorage, 'b@example.test', AT);
    expect(askedFor(localStorage, AT)).toBe('b@example.test');
    forgetAsked(localStorage);
    expect(kept()).toBeNull();
  });
  test('is found again only on the page it was asked on, while it stands', () => {
    noteAsked(localStorage, 'a@example.test', AT, 'register');
    expect(askedOn(localStorage, AT + ASKED_MS, 'register')).toBe('a@example.test');
    expect(askedOn(localStorage, AT, 'sign-in')).toBeNull();
    expect(askedFor(localStorage, AT)).toBe('a@example.test');
    expect(askedOn(localStorage, AT + ASKED_MS + 1, 'register')).toBeNull();
    noteAsked(localStorage, 'a@example.test', AT);
    expect(askedOn(localStorage, AT, 'register')).toBeNull();
  });
  test('storage that throws, or none, is no note', () => {
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('full'); }, removeItem: () => { throw new Error('blocked'); } } as unknown as Storage;
    for (const storage of [broken, null]) {
      expect(() => noteAsked(storage, 'a@example.test', AT)).not.toThrow();
      expect(askedFor(storage, AT)).toBeNull();
      expect(askedOn(storage, AT, 'sign-in')).toBeNull();
      expect(() => forgetAsked(storage)).not.toThrow();
    }
  });
  test('the device\'s storage is null where reading it throws', () => {
    expect(deviceStorage()).toBe(localStorage);
    vi.spyOn(globalThis, 'localStorage', 'get').mockImplementation(() => { throw new Error('SecurityError'); });
    expect(deviceStorage()).toBeNull();
    vi.restoreAllMocks();
  });
});

test('an address is the same trimmed and in lower case', () => {
  expect(sameAddress(' Demo@Example.test ', 'demo@example.test')).toBe(true);
  expect(sameAddress('demo@example.test', 'other@example.test')).toBe(false);
});
