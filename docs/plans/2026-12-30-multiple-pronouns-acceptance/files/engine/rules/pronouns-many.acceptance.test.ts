/**
 * Acceptance for Task 1 of docs/plans/2026-12-30-multiple-pronouns-plan.md: the rule, the labels and what `decide` passes on when a
 * character has more than one set of pronouns.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decide } from './actions.ts';
import {
  normalizePronouns, PRONOUN_PRESETS, pronounLabel, pronounProblems, pronounsInFull, selfPronounLine, taggedName, words,
  type PronounForms, type PronounSet,
} from './pronouns.ts';
import { testInstance } from './test-instance.ts';

const { it: IT, they: THEY, she: SHE, he: HE } = PRONOUN_PRESETS;
const XE: PronounForms = { subject: 'xe', object: 'xem', determiner: 'xyr', possessive: 'xyrs', reflexive: 'xemself', plural: false };
const SHEM: PronounForms = { subject: 'she', object: 'shem', determiner: 'shir', possessive: 'shirs', reflexive: 'shemself', plural: false };
const many = (first: PronounForms, ...also: PronounForms[]): PronounSet => ({ ...first, also });
/** A value the types refuse, as a request or a stored row may hold it. */
const raw = (v: unknown) => v as PronounSet;
/** A set with every form in capitals and, when asked, spaces around it. */
const loud = (s: PronounForms, pad = ''): PronounForms => ({
  subject: `${pad}${s.subject.toUpperCase()}${pad}`, object: `${pad}${s.object.toUpperCase()}${pad}`, determiner: `${pad}${s.determiner.toUpperCase()}${pad}`,
  possessive: `${pad}${s.possessive.toUpperCase()}${pad}`, reflexive: `${pad}${s.reflexive.toUpperCase()}${pad}`, plural: s.plural,
});

test('1. the label of one set [holds]', () => {
  assert.equal(pronounLabel(SHE), 'she/her');
  assert.equal(pronounLabel(IT), 'it/its');
  assert.equal(pronounLabel(XE), 'xe/xem');
});

test('1. the label of more than one set', () => {
  assert.equal(pronounLabel(many(SHE, THEY)), 'she/they');
  assert.equal(pronounLabel(many(THEY, SHE)), 'they/she');
  assert.equal(pronounLabel(many(IT, SHE)), 'it/she');
  assert.equal(pronounLabel(many(SHE, IT)), 'she/it');
  assert.equal(pronounLabel(many(THEY, XE)), 'they/xe');
  assert.equal(pronounLabel(many(SHE, THEY, HE)), 'she/they/he');
});

test('2. two sets with one subject are each written in full', () => {
  assert.equal(pronounLabel(many(SHE, SHEM)), 'she/her or she/shem');
  assert.equal(pronounLabel(many(SHE, THEY, SHEM)), 'she/her or they/them or she/shem');
});

test('3. a tag with one set [holds]', () => {
  assert.equal(taggedName('Gloomba', SHE), 'Gloomba (she/her)');
});

test('3. in full', () => {
  assert.equal(pronounsInFull(SHE), 'she/her');
  assert.equal(pronounsInFull(many(SHE, THEY)), 'she/her or they/them');
  assert.equal(pronounsInFull(many(IT, XE)), 'it/its or xe/xem');
  assert.equal(taggedName('Gloomba', many(SHE, THEY)), 'Gloomba (she/her or they/them)');
});

test("4. a persona's line with one set [holds]", () => {
  assert.equal(selfPronounLine(SHE), 'Your pronouns are she/her (she, her, her, hers, herself).');
});

test("4. a persona's line with two sets", () => {
  assert.equal(selfPronounLine(many(SHE, THEY)), 'Your pronouns are she/her (she, her, her, hers, herself) or they/them (they, them, their, theirs, themself). Any of them is right.');
});

test("5. the game's words are the first set's [holds]", () => {
  assert.deepEqual(words(many(SHE, THEY)), words(SHE));
  assert.deepEqual(words(many(THEY, SHE)), words(THEY));
});

test('6. what is good', () => {
  assert.deepEqual(pronounProblems(many(SHE, THEY)), []);
  assert.deepEqual(pronounProblems(many(SHE)), []);
  assert.deepEqual(pronounProblems(many(IT, THEY, SHE, HE, XE)), []);
});

test('7. what is not', () => {
  const long = pronounProblems(many(SHE, { ...THEY, subject: 'abcdefghijklm' }));
  assert.ok(long.includes('another set: the subject has 13 characters; at most 12'), long.join(' | '));
  const { reflexive: _left, ...lacking } = THEY;
  const bad: readonly [string, unknown][] = [
    ['also is null', { ...SHE, also: null }],
    ['also is an object', { ...SHE, also: THEY }],
    ['also is a string', { ...SHE, also: 'they' }],
    ['five others', many(SHE, THEY, HE, IT, XE, SHEM)],
    ['the first set again', many(SHE, SHE)],
    ['the first set again in capitals', many(SHE, loud(SHE))],
    ['an entry that is null', { ...SHE, also: [null] }],
    ['an entry that lacks a form', { ...SHE, also: [lacking] }],
    ['an entry with its own also', { ...SHE, also: [{ ...THEY, also: [HE] }] }],
  ];
  for (const [what, set] of bad) assert.notDeepEqual(pronounProblems(set), [], what);
});

test('8. as stored', () => {
  assert.deepEqual(normalizePronouns(many(loud(SHE, ' '), loud(THEY, ' '))), many(SHE, THEY));
  assert.deepEqual(normalizePronouns(many(SHE, SHE, THEY)), many(SHE, THEY));
  assert.deepEqual(normalizePronouns(many(SHE, SHE)), { ...SHE });
  assert.deepEqual(normalizePronouns(many(SHE)), { ...SHE });
});

const make = (pronouns: PronounSet) => decide({ action: 'createCharacter', name: 'Gloomba', class: 'a', pronouns: raw(pronouns) }, testInstance);

test('9. a character is made with them', () => {
  assert.deepEqual(make(many(loud(SHE, ' '), loud(THEY, ' '))), { ok: true, rpc: 'create_character', args: { name: 'Gloomba', class: 'a', pronouns: many(SHE, THEY) } });
});

test('9. six sets are refused on the pronouns [holds]', () => {
  const answer = make(many(SHE, THEY, HE, IT, XE, SHEM));
  assert.equal(answer.ok, false);
  if (!answer.ok) assert.equal(answer.field, 'pronouns');
});
