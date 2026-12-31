/**
 * pronoun-draft.ts: what the pronoun picker's form holds while it is being filled in, and what it makes of it.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRONOUN_PRESETS, type PronounForms } from '../../rules/pronouns.ts';
import { EMPTY_DRAFT, draftOf, leadOfDraft, pronounFieldProblems, setOfDraft, type PronounDraft, type PronounPick } from './pronoun-draft.ts';

const { it, he, she, they } = PRONOUN_PRESETS;
const BLANK: PronounForms = { subject: '', object: '', determiner: '', possessive: '', reflexive: '', plural: false };
const XE: PronounForms = { subject: 'xe', object: 'xem', determiner: 'xyr', possessive: 'xyrs', reflexive: 'xemself', plural: false };
const draft = (picks: readonly PronounPick[], custom: PronounForms = BLANK): PronounDraft => ({ picks, custom });

test('the empty draft has no picks, five empty words and verbs like "it is"', () => {
  assert.deepEqual(EMPTY_DRAFT, { picks: [], custom: BLANK });
});

test('draftOf reads the stored sets as picks, in their order', () => {
  assert.deepEqual(draftOf(she), draft(['she']));
  assert.deepEqual(draftOf({ ...she, also: [they, it, he] }), draft(['she', 'they', 'it', 'he']));
});

test('draftOf takes the first set that is no preset as the custom one, and drops another', () => {
  assert.deepEqual(draftOf(XE), draft(['custom'], XE));
  assert.deepEqual(draftOf({ ...they, also: [XE, { ...XE, subject: 'ze' }] }), draft(['they', 'custom'], XE));
});

test('setOfDraft is null with nothing picked', () => {
  assert.equal(setOfDraft(EMPTY_DRAFT), null);
  assert.equal(setOfDraft(draft([], XE)), null);
});

test('setOfDraft is the picks in order: one with no list, more with the rest under also', () => {
  assert.deepEqual(setOfDraft(draft(['she'])), she);
  assert.deepEqual(setOfDraft(draft(['she', 'they', 'he'])), { ...she, also: [they, he] });
  assert.deepEqual(setOfDraft(draft(['custom', 'it'], XE)), { ...XE, also: [it] });
});

test('setOfDraft normalizes the custom set, and leaves out one typed to equal a picked preset', () => {
  assert.deepEqual(setOfDraft(draft(['custom'], { ...XE, subject: ' XE ' })), XE);
  assert.deepEqual(setOfDraft(draft(['she', 'custom'], { ...she, subject: 'She' })), she);
});

test('setOfDraft is null while a picked custom set has a problem, and ignores one that is not picked', () => {
  assert.equal(setOfDraft(draft(['she', 'custom'])), null);
  assert.equal(setOfDraft(draft(['custom'], { ...XE, object: '' })), null);
  assert.equal(setOfDraft(draft(['she', 'custom'], { ...XE, object: 'two words' })), null);
  assert.deepEqual(setOfDraft(draft(['she'], { ...XE, object: 'two words' })), she);
});

test('the lead is the first pick, and they/them with none', () => {
  assert.deepEqual(leadOfDraft(EMPTY_DRAFT), they);
  assert.deepEqual(leadOfDraft(draft(['he', 'she'])), he);
  assert.deepEqual(leadOfDraft(draft(['custom', 'she'], XE)), XE);
});

test('the lead reads a blank or refused word of a custom set as the they-set\'s, and its verbs go with a stand-in subject', () => {
  assert.deepEqual(leadOfDraft(draft(['custom'])), they);
  assert.deepEqual(leadOfDraft(draft(['custom'], { ...XE, object: '', possessive: 'two words' })), { ...XE, object: 'them', possessive: 'theirs' });
  assert.deepEqual(leadOfDraft(draft(['custom'], { ...XE, subject: '' })), { ...XE, subject: 'they', plural: true });
});

test('a custom set\'s problems speak of each field as it is labeled, and say nothing of an empty word', () => {
  assert.deepEqual(pronounFieldProblems(BLANK), {});
  assert.deepEqual(pronounFieldProblems({ ...XE, subject: '  ' }), {});
  assert.deepEqual(pronounFieldProblems({ ...XE, determiner: 'abcdefghijklm' }), { determiner: ['the possessive adjective has 13 characters; at most 12'] });
});
