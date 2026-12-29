/** What a left form's draft is, as it is kept and read back, and which of its choices still fit (left-form.ts, issue #2584). */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, refuse, type CardEffect, type CardRules, type CardTarget } from '../../rules/cards.ts';
import { clearDrafts } from '../composer/draft.ts';
import { testInstance } from '../test-world.tsx';
import { asItFits, clearLanded, clearLeft, hasLeft, holds, keepLeft, leftKey, readLeft, sameSettings, saysOf, writeLeft, type LeftForm, type Now } from './left-form.ts';
import { noConditions } from './SetConditions.tsx';
import type { CardPlay } from './types.ts';

const card = (key: string, extra: Partial<CardRules> = {}): CardRules => ({
  key, name: key, alignment: 'salty', rarity: 'common', stack: 3, playPrice: () => 0, validateConfig: (c) => ok(c ?? {}), canApply: (t, e, _c, now) => landsOn({ key, stack: 3 }, t, e, now), ...extra,
});
const named = (config: unknown) => (typeof (config as { card?: unknown }).card === 'string' ? ok(config) : refuse('name a card'));
const note = card('note');
const shield = card('shield', { play: 'use', gimmick: { kind: 'ward', upTo: 'uncommon' }, lasts: { unit: 'day', count: 7 } });
const cutter = card('cutter', { cuts: { upTo: 'rare' } });
const waiter = card('waiter', { validateConfig: named, catches: (c) => (c as { card: string }).card });
const box = card('box', { wraps: true });
const gone = card('gone', { retired: true });
const cards = [note, shield, cutter, waiter, box, gone];

const empty: LeftForm = { message: '', reply: '', gift: null, when: noConditions, thread: null, faceDown: false, unheard: [] };
const target = { reach: 'post', act: 'p1', kind: 'post', length: 4, text: 'word', links: [] } as unknown as CardTarget;
const up: CardEffect = { card: 'shield', act: 'g1' };
const at = (more: Partial<Now> = {}): Now => ({ cards, settings: testInstance.settings, held: cards.map((c) => ({ card: c.key, held: 1 })), target, effects: [up], now: new Date(), ...more });
const KEY = leftKey('a1', 'm1', 'note', 'p1');

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe('whether an account keeps words from a card\'s form', () => {
  test('one as the draft does, one that holds nothing and another account\'s do not', () => {
    expect(hasLeft('a1')).toBe(false);
    localStorage.setItem(KEY, JSON.stringify(empty));
    writeLeft(leftKey('a2', 'm1', 'note', 'p1'), { ...empty, message: 'a' });
    localStorage.setItem('kb-draft:a1:t1', JSON.stringify({ text: 'a reply', as: null }));
    expect(hasLeft('a1')).toBe(false);
    writeLeft(KEY, { ...empty, message: 'a' });
    expect(hasLeft('a1')).toBe(true);
  });

  test('what is kept for something other than a card is not counted, though it holds the same fields', () => {
    localStorage.setItem('kb-draft:a1:press:r1', JSON.stringify({ ...empty, message: 'a' }));
    expect(hasLeft('a1')).toBe(false);
  });

  test('a device that cannot be read keeps none', () => {
    vi.stubGlobal('localStorage', new Proxy({}, { ownKeys: () => { throw new Error('blocked'); } }));
    try { expect(hasLeft('a1')).toBe(false); } finally { vi.unstubAllGlobals(); }
  });

  test('a list under the draft counts alone', () => {
    localStorage.setItem(`${KEY}:under`, JSON.stringify([{ ...empty, message: 'waiting' }]));
    expect(readLeft(KEY)).toBeNull();
    expect(hasLeft('a1')).toBe(true);
  });
});

describe('kept on the device', () => {
  test('all of it comes back as it was', () => {
    const full: LeftForm = {
      message: 'a', reply: 'b', config: { phrase: 'c' }, configAtOpen: { color: 'pink' }, gift: { kind: 'card', card: 'note', config: { x: 1 }, how: 'spring' }, when: { says: 'd', passage: 'e', mode: 'except', who: [{ id: 'g', name: 'Gloomba' }] },
      thread: { id: 't', title: 'T' }, faceDown: true, unheard: ['p'],
    };
    expect(writeLeft(KEY, full)).toBe(true);
    expect(readLeft(KEY)).toEqual(full);
    const gear: LeftForm = { ...empty, gift: { kind: 'gear', gear: 'hat' } };
    writeLeft(KEY, gear);
    expect(readLeft(KEY)).toEqual(gear);
  });

  test('it goes with the account\'s reply drafts at its sign-out, and another account\'s stays', () => {
    const other = leftKey('a2', 'm1', 'note', 'p1');
    writeLeft(KEY, { ...empty, message: 'a' });
    writeLeft(other, { ...empty, message: 'a' });
    clearDrafts('a1');
    expect(readLeft(KEY)).toBeNull();
    expect(readLeft(other)).not.toBeNull();
  });

  test.each(['', '{', '[]', '7', '{"message":7}', '{"gift":{"kind":"card","card":"note"},"thread":{"id":1},"when":{"who":[{"id":1}]}}'])('what is not a draft is none: %s', (raw) => {
    localStorage.setItem(KEY, raw);
    expect(readLeft(KEY)).toBeNull();
  });

  test('a named character that is not one is left out, and the rest stays', () => {
    localStorage.setItem(KEY, JSON.stringify({ ...empty, message: 'a', when: { ...noConditions, mode: 'only', who: [null, { id: 1, name: 'A' }, { id: 'b' }, { id: 'g', name: 'Gloomba' }] } }));
    expect(readLeft(KEY)).toMatchObject({ message: 'a', when: { mode: 'only', who: [{ id: 'g', name: 'Gloomba' }] } });
  });

  test('an unanswered play that is no id is left out', () => {
    localStorage.setItem(KEY, JSON.stringify({ ...empty, message: 'a', unheard: ['x', 7, null] }));
    expect(readLeft(KEY)?.unheard).toEqual(['x']);
    localStorage.setItem(KEY, JSON.stringify({ ...empty, message: 'a', unheard: 'x' }));
    expect(readLeft(KEY)?.unheard).toEqual([]);
  });

  test('one that holds nothing clears what was there', () => {
    writeLeft(KEY, { ...empty, message: 'a' });
    expect(writeLeft(KEY, { ...empty, message: ' ', config: { phrase: '', cues: [''] }, faceDown: true, unheard: ['p'] })).toBe(false);
    expect(localStorage).toHaveLength(0);
  });

  test.each<Partial<LeftForm>>([
    { message: 'a' }, { reply: 'a' }, { config: { steps: 0 } }, { gift: { kind: 'gear', gear: 'hat' } }, { thread: { id: 't', title: 'T' } },
    { when: { ...noConditions, says: 'a' } }, { when: { ...noConditions, passage: 'a' } }, { when: { ...noConditions, mode: 'only' } }, { when: { ...noConditions, who: [{ id: 'g', name: 'G' }] } },
  ])('each part is something held: %j', (part) => { expect(holds({ ...empty, ...part })).toBe(true); });
});

test.each([
  [{ color: 'pink', phrase: '' }, { color: 'pink' }, true], [{ a: 1, b: 2 }, { b: 2, a: 1 }, true], [{ phrase: '' }, undefined, true],
  [{ color: 'blue' }, { color: 'pink' }, false], [{ steps: 0 }, undefined, false],
])('settings %j and %j are the same: %s', (a, b, same) => { expect(sameSettings(a, b)).toBe(same); });

test('two forms say the same whatever the order of their settings, the spaces around the words, how they would be played, and what came of them', () => {
  const a: LeftForm = { ...empty, message: 'a' };
  expect(saysOf({ ...a, message: ' a ', config: { b: '', y: 1, x: [{ q: 1, p: 2 }] }, faceDown: true, unheard: ['p'] })).toBe(saysOf({ ...a, config: { x: [{ p: 2, q: 1 }], y: 1 } }));
  for (const more of [{ message: 'b' }, { reply: 'b' }, { config: { x: 1 } }, { gift: { kind: 'gear', gear: 'hat' } }, { thread: { id: 't', title: 'T' } }, { when: { ...noConditions, says: 'b' } }] as Partial<LeftForm>[]) expect(saysOf({ ...a, ...more })).not.toBe(saysOf(a));
});

describe('a choice that no longer fits is dropped', () => {
  const held = (config: Record<string, unknown>): LeftForm => ({ ...empty, message: 'a', config });
  const wrapped = (key: string, how: 'spring' | 'give', config = {}): LeftForm => ({ ...empty, message: 'a', gift: { kind: 'card', card: key, config, how } });
  test('the Gimmick a card was to end', () => {
    expect(asItFits(cutter, held({ play: 'g1' }), at())!.config).toEqual({ play: 'g1' });
    expect(asItFits(cutter, held({ play: 'g1' }), at({ effects: [] }))!.config).toEqual({});
  });
  test('the card a trap was to wait for, and what else was chosen stays', () => {
    expect(asItFits(waiter, held({ card: 'note', quadrant: 'q' }), at())!.config).toEqual({ card: 'note', quadrant: 'q' });
    expect(asItFits(waiter, held({ card: 'pulled', quadrant: 'q' }), at())!.config).toEqual({ quadrant: 'q' });
    expect(asItFits(waiter, held({ quadrant: 'q' }), at())!.config).toEqual({ quadrant: 'q' });
  });
  test('the card a box was to hold: gone from the hand, or no longer able to go that way', () => {
    expect(asItFits(box, wrapped('note', 'spring'), at())!.gift).toEqual({ kind: 'card', card: 'note', config: {}, how: 'spring' });
    expect(asItFits(box, wrapped('note', 'spring'), at({ held: [{ card: 'shield', held: 1 }] }))!.gift).toBeNull();
    expect(asItFits(box, wrapped('gone', 'give'), at())!.gift).toBeNull();
    expect(asItFits(box, wrapped('never', 'give'), at())!.gift).toBeNull();
  });
  test('and what that card was to end', () => {
    expect(asItFits(box, wrapped('cutter', 'spring', { play: 'g1' }), at({ effects: [] }))!.gift).toEqual({ kind: 'card', card: 'cutter', config: {}, how: 'spring' });
  });
  test('typed words stay, and a form with nothing left is none', () => {
    expect(asItFits(note, held({ phrase: 'not in the post' }), at())).toEqual(held({ phrase: 'not in the post' }));
    expect(asItFits(cutter, { ...empty, config: { play: 'g1' } }, at({ effects: [] }))).toBeNull();
  });
});

describe('words of more than one play on one key', () => {
  const said = (message: string, at?: number): LeftForm => ({ ...empty, message, ...(at === undefined ? {} : { at }) });
  const all = () => { const found: string[] = []; for (let f = readLeft('k'); f !== null; f = readLeft('k')) { found.push(f.message); clearLeft('k', saysOf(f)); } return found; };
  beforeEach(() => localStorage.clear());

  test('the ones typed last are the draft, whichever was kept first', () => {
    for (const [m, at] of [['b', 2], ['c', 3], ['a', 1]] as const) expect(keepLeft('k', said(m, at))).toBe(true);
    expect(all()).toEqual(['c', 'b', 'a']);
  });
  test('a change takes the place of what it changed, wherever that stands, and of the same words', () => {
    for (const [m, at] of [['a', 1], ['b', 2]] as const) keepLeft('k', said(m, at));
    keepLeft('k', said('a!', 3), saysOf(said('a')));
    keepLeft('k', said('b', 1));
    expect(all()).toEqual(['a!', 'b']);
  });
  test('a change that passes through other words that wait does not take them', () => {
    for (const [m, at] of [['lol', 1], ['lol get', 2]] as const) keepLeft('k', said(m, at));
    keepLeft('k', said('lol', 3), saysOf(said('lol get')));
    keepLeft('k', said('lol nice', 4), saysOf(said('lol')));
    expect(all()).toEqual(['lol nice', 'lol']);
  });
  test('words with no time go under any that have one, and nothing filled in is not kept', () => {
    keepLeft('k', said('new', 5));
    keepLeft('k', said('old'));
    expect(keepLeft('k', said('  '))).toBe(false);
    expect(all()).toEqual(['new', 'old']);
  });
  test('a play that landed takes its words from under the draft too, unless another press still carries them', () => {
    for (const [m, at] of [['a', 1], ['b', 2]] as const) keepLeft('k', said(m, at));
    const note = { card: 'x', says: saysOf(said('a')) };
    expect(clearLanded('k', note.says, [{ note }])).toBe(false);
    expect(clearLanded('k', note.says, [])).toBe(true);
    expect(clearLanded('k', note.says, [])).toBe(false);
    expect(all()).toEqual(['b']);
  });
  test('what waits is not read where it is not as it was written', () => {
    keepLeft('k', said('a', 1));
    localStorage.setItem('k:under', '{"message":"b"}');
    expect(all()).toEqual(['a']);
  });
});
