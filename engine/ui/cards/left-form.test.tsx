/** What a left form's draft is, as it is kept and read back, and which of its choices still fit (left-form.ts, issue #2584). */
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { landsOn, ok, refuse, type CardEffect, type CardRules, type CardTarget } from '../../rules/cards.ts';
import { clearDrafts } from '../composer/draft.ts';
import { testInstance } from '../test-world.tsx';
import { anotherSent, asItFits, doubtAfter, doubtIn, doubtLess, holds, landedSince, leftKey, notTheOne, readLeft, sameSettings, saysOf, wentWith, writeLeft, type LeftForm, type Now } from './left-form.ts';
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

const empty: LeftForm = { message: '', reply: '', gift: null, when: noConditions, thread: null, faceDown: false, doubt: null };
const target = { reach: 'post', act: 'p1', kind: 'post', length: 4, text: 'word', links: [] } as unknown as CardTarget;
const up: CardEffect = { card: 'shield', act: 'g1' };
const at = (more: Partial<Now> = {}): Now => ({ cards, settings: testInstance.settings, held: cards.map((c) => ({ card: c.key, held: 1 })), target, effects: [up], now: new Date(), ...more });
const KEY = leftKey('a1', 'm1', 'note', 'p1');

beforeEach(() => localStorage.clear());
afterEach(() => localStorage.clear());

describe('kept on the device', () => {
  test('all of it comes back as it was', () => {
    const full: LeftForm = {
      message: 'a', reply: 'b', config: { phrase: 'c' }, configAtOpen: { color: 'pink' }, gift: { kind: 'card', card: 'note', config: { x: 1 }, how: 'spring' }, when: { says: 'd', passage: 'e', mode: 'except', who: [{ id: 'g', name: 'Gloomba' }] },
      thread: { id: 't', title: 'T' }, faceDown: true, doubt: { plays: ['x'], said: 'y', press: 'p' },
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

  test('a play in doubt that is no id is left out', () => {
    localStorage.setItem(KEY, JSON.stringify({ ...empty, message: 'a', doubt: { plays: ['x', 7, null], said: 7, press: 7 } }));
    expect(readLeft(KEY)?.doubt).toEqual({ plays: ['x'], said: null, press: '' });
    localStorage.setItem(KEY, JSON.stringify({ ...empty, message: 'a', doubt: { said: 'a' } }));
    expect(readLeft(KEY)?.doubt).toBeNull();
  });

  test('one that holds nothing clears what was there', () => {
    writeLeft(KEY, { ...empty, message: 'a' });
    expect(writeLeft(KEY, { ...empty, message: ' ', config: { phrase: '', cues: [''] }, faceDown: true, doubt: { plays: ['x'], said: null, press: 'p' } })).toBe(false);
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

describe('a play in doubt that landed', () => {
  const play = (more: Partial<CardPlay>) => ({ id: 'n1', card: 'note', caster: 'm1', ...more }) as CardPlay;
  const unsure: LeftForm = { ...empty, message: 'a', doubt: { plays: ['old'], said: null, press: 'p' } };
  test.each<[string, Partial<LeftForm>, Partial<CardPlay>, CardRules, boolean]>([
    ['the mask\'s own play of the card', {}, {}, note, true],
    ['one that was there before', {}, { id: 'old' }, note, false],
    ['another mask\'s', {}, { caster: 'm2' }, note, false],
    ['another card', {}, { card: 'shield' }, note, false],
    ['a back, for a cast', {}, { card: 'back', faceDown: true }, note, false],
    ['a back, for a Set', { faceDown: true }, { card: 'back', faceDown: true }, note, true],
    ['another card, for a Set', { faceDown: true }, { card: 'shield' }, note, false],
    ['the card face up, for a Set', { faceDown: true }, {}, note, false],
    ['with no doubt', { doubt: null }, {}, note, false],
    ['caught, for a card that does not reply', {}, { caught: 's' }, note, true],
    ['caught, for a card that replies', {}, { caught: 's' }, { ...note, replies: true }, false],
  ])('%s', (_what, form, p, rules, landed) => { expect(landedSince({ ...unsure, ...form }, [play(p)], rules, 'm1')).toBe(landed); });

  const sent = saysOf(unsure);
  const there = [play({})];
  test('it takes with it only what it carried', () => {
    expect(wentWith({ ...unsure, doubt: { plays: ['old'], said: sent, press: 'p' } }, there, note, 'm1')).toBe(true);
    expect(wentWith({ ...unsure, doubt: { plays: ['old'], said: sent, press: 'p' } }, [], note, 'm1')).toBe(false);
    expect(wentWith({ ...unsure, message: 'b', doubt: { plays: ['old'], said: sent, press: 'p' } }, there, note, 'm1')).toBe(false);
    expect(wentWith(unsure, there, note, 'm1')).toBe(false);
  });

  test('a doubt less the plays known to be others\'', () => {
    const doubt = { plays: ['old'], said: sent, press: 'p' };
    expect(doubtLess(doubt, ['n1', 'old'])).toEqual({ ...doubt, plays: ['old', 'n1'] });
    expect(doubtLess(doubt, ['old'])).toBe(doubt);
    expect(doubtLess(null, ['n1'])).toBeNull();
  });

  test('a later play refused leaves the doubt as it was, and what is kept is no longer its to take once it is there', () => {
    const doubt = { plays: ['old'], said: sent, press: 'p' };
    expect(doubtAfter({ ...unsure, doubt }, [], note, 'm1')).toEqual(doubt);
    expect(doubtAfter({ ...unsure, doubt }, there, note, 'm1')).toEqual({ plays: ['old'], said: null, press: 'p' });
    expect(doubtAfter({ ...unsure, doubt: null }, there, note, 'm1')).toBeNull();
  });

  test('a later play in doubt too is known by what it carried, unless an older one that carried something else may still turn up', () => {
    const other = { plays: ['old'], said: 'other', press: 'p' };
    expect(doubtIn({ ...unsure, doubt: null }, sent, 'q', there, note, 'm1')).toEqual({ plays: ['n1'], said: sent, press: 'q' });
    expect(doubtIn({ ...unsure, doubt: { ...other, said: sent } }, sent, 'q', [], note, 'm1')).toEqual({ plays: [], said: sent, press: 'q' });
    expect(doubtIn({ ...unsure, doubt: other }, sent, 'q', [], note, 'm1')).toEqual({ plays: [], said: null, press: 'q' });
    expect(doubtIn({ ...unsure, doubt: other }, sent, 'q', there, note, 'm1')).toEqual({ plays: ['n1'], said: sent, press: 'q' });
  });

  test('two forms say the same whatever the order of their settings, the spaces around the words, and how they would be played', () => {
    expect(saysOf({ ...unsure, message: ' a ', config: { b: '', y: 1, x: [{ q: 1, p: 2 }] }, faceDown: true })).toBe(saysOf({ ...unsure, config: { x: [{ p: 2, q: 1 }], y: 1 }, doubt: null }));
    for (const more of [{ message: 'b' }, { reply: 'b' }, { config: { x: 1 } }, { gift: { kind: 'gear', gear: 'hat' } }, { thread: { id: 't', title: 'T' } }, { when: { ...noConditions, says: 'b' } }] as Partial<LeftForm>[]) expect(saysOf({ ...unsure, ...more })).not.toBe(sent);
  });

  test('another play by the mask is told apart, and one in no doubt is left as it is', () => {
    writeLeft(KEY, unsure);
    const others = [leftKey('a1', 'm2', 'note', 'p1'), leftKey('a1', 'm1', 'note', 'p2'), leftKey('a2', 'm1', 'note', 'p1')];
    const sameMask = leftKey('a1', 'm1', 'shield', 'p1');
    for (const key of [...others, sameMask]) writeLeft(key, unsure);
    notTheOne('a1', 'm1', 'p1', 'n1');
    expect(readLeft(KEY)!.doubt!.plays).toEqual(['old', 'n1']);
    expect(readLeft(sameMask)!.doubt!.plays).toEqual(['old', 'n1']);
    for (const key of others) expect(readLeft(key)!.doubt!.plays).toEqual(['old']);
    writeLeft(KEY, { ...unsure, doubt: null });
    notTheOne('a1', 'm1', 'p1', 'n1');
    expect(readLeft(KEY)!.doubt).toBeNull();
  });

  test.each<[string, Partial<LeftForm>, { card?: string; said?: string; faceDown?: boolean }, boolean, { said: boolean; besides: boolean }]>([
    ['the same card with other words', {}, {}, false, { said: false, besides: false }],
    ['the same words of the same card', {}, { said: 'its own' }, false, { said: true, besides: false }],
    ['another card', {}, { card: 'shield' }, false, { said: true, besides: false }],
    ['another card\'s Set, for a cast', {}, { card: 'shield', faceDown: true }, false, { said: true, besides: false }],
    ['another card\'s cast, for a Set', { faceDown: true }, { card: 'shield' }, false, { said: true, besides: false }],
    ['another card\'s Set that says the same, for a Set', { faceDown: true }, { card: 'shield', said: 'its own', faceDown: true }, false, { said: false, besides: true }],
    ['other words, once its own is there', {}, {}, true, { said: true, besides: false }],
  ])('a play sent is told from one in doubt, or neither can be: %s', (_what, form, sent, there, want) => {
    const kept = { ...unsure, ...form, doubt: { ...unsure.doubt!, said: 'its own' } };
    writeLeft(KEY, kept);
    const cards = [note, { ...note, key: 'shield' }];
    expect(anotherSent('a1', 'm1', 'p1', { card: 'note', said: 'other', faceDown: false, ...sent }, there ? [play({})] : [], cards)).toBe(want.besides);
    expect(readLeft(KEY)!.doubt).toEqual({ ...kept.doubt, said: want.said ? 'its own' : null });
  });

  test('two in doubt already, neither to be told apart: a third is no surer', () => {
    writeLeft(KEY, { ...unsure, faceDown: true, doubt: { ...unsure.doubt!, said: null } });
    expect(anotherSent('a1', 'm1', 'p1', { card: 'shield', said: 'x', faceDown: true }, [], [note])).toBe(true);
  });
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
