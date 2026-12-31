import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRONOUN_FORMS, PRONOUN_PRESETS, ENGINE_DEFAULT_PRONOUNS, normalizePronouns, presetOf, pronounLabel, pronounProblems, pronounsOr, pronounsInFull, allPronouns, PRONOUN_SETS_MAX, selfPronounLine, taggedName, words } from './pronouns.ts';
import type { PronounForms, PronounSet } from './pronouns.ts';
import { Refused, characterPronouns } from './actions.ts';

const xe: PronounSet = { subject: 'xe', object: 'xem', determiner: 'xyr', possessive: 'xyrs', reflexive: 'xemself', plural: false };

test('every preset passes, and the engine default is it/its', () => {
  assert.deepEqual(Object.keys(PRONOUN_PRESETS), ['it', 'he', 'she', 'they']);
  for (const [k, set] of Object.entries(PRONOUN_PRESETS)) assert.deepEqual(pronounProblems(set), [], k);
  assert.deepEqual(pronounProblems(xe), []);
  assert.equal(ENGINE_DEFAULT_PRONOUNS, PRONOUN_PRESETS.it);
  assert.equal(PRONOUN_PRESETS.they.plural, true);
  assert.equal(PRONOUN_PRESETS.she.possessive, 'hers');
});

test('the words agree with the set', () => {
  assert.equal(PRONOUN_FORMS.length, 15);
  assert.equal(words(PRONOUN_PRESETS.they).is, 'are');
  assert.equal(words(PRONOUN_PRESETS.it).is, 'is');
  assert.equal(words(PRONOUN_PRESETS.it).s, 's');
  assert.equal(words(PRONOUN_PRESETS.they).s, '');
  assert.equal(words(PRONOUN_PRESETS.she).Their, 'Her');
  assert.equal(words(PRONOUN_PRESETS.they).was, 'were');
  assert.equal(words(PRONOUN_PRESETS.they).has, 'have');
  assert.equal(words(PRONOUN_PRESETS.he).does, 'does');
  assert.equal(words(PRONOUN_PRESETS.he).themself, 'himself');
  assert.equal(words(PRONOUN_PRESETS.it).Themself, 'Itself');
  assert.deepEqual(Object.keys(words(PRONOUN_PRESETS.he)).sort(), [...PRONOUN_FORMS].sort());
  assert.ok(Object.isFrozen(words(PRONOUN_PRESETS.he)));
});

test('labels, and which preset a set is', () => {
  assert.equal(pronounLabel(PRONOUN_PRESETS.he), 'he/him');
  assert.equal(pronounLabel(PRONOUN_PRESETS.she), 'she/her');
  assert.equal(pronounLabel(PRONOUN_PRESETS.they), 'they/them');
  assert.equal(pronounLabel(PRONOUN_PRESETS.it), 'it/its');
  assert.equal(pronounLabel(xe), 'xe/xem');
  assert.equal(presetOf(PRONOUN_PRESETS.she), 'she');
  assert.equal(presetOf(xe), null);
  assert.equal(presetOf({ ...PRONOUN_PRESETS.he, subject: 'HE ' }), 'he');
  assert.deepEqual(normalizePronouns({ ...xe, subject: ' Xe ' }), xe);
  assert.equal(selfPronounLine(PRONOUN_PRESETS.she), 'Your pronouns are she/her (she, her, her, hers, herself).');
});

test('each poison is refused with its predicate named', () => {
  const bad = (patch: Record<string, unknown>) => pronounProblems({ ...PRONOUN_PRESETS.they, ...patch }).join(' | ');
  assert.match(bad({ subject: 'abcdefghijklm' }), /subject has 13 characters; at most 12/);
  assert.match(bad({ object: '' }), /object is empty/);
  assert.match(bad({ subject: 'they ' }), /subject holds a space/);
  assert.match(bad({ subject: 'x​y' }), /subject holds a character that is not a letter \(U\+200B\)/);
  assert.match(bad({ determiner: '-xe' }), /determiner has a hyphen that is not between two letters/);
  assert.match(bad({ possessive: "xe'" }), /possessive has an apostrophe that is not between two letters/);
  assert.match(bad({ subject: 'x3' }), /subject holds a character that is not a letter \(U\+0033\)/);
  assert.match(bad({ plural: 'yes' }), /plural is not true or false/);
  assert.match(bad({ subject: 7 }), /subject is not text/);
  assert.match(pronounProblems({ subject: 'a', object: 'b', determiner: 'c', possessive: 'd', plural: true }).join('|'), /no reflexive/);
  assert.match(bad({ extra: 'x' }), /"extra", which is not a form/);
  assert.match(pronounProblems(null).join('|'), /not an object/);
  assert.match(pronounProblems([]).join('|'), /not an object/);
  assert.deepEqual(pronounProblems({ ...xe, subject: "x’e", object: 'xem-xem' }), []);
});

test('a character is written Name (label) in a prompt, and a missing set falls back to the one given', () => {
  assert.equal(taggedName('Gloomba', PRONOUN_PRESETS.she), 'Gloomba (she/her)');
  assert.equal(taggedName('Gabe', PRONOUN_PRESETS.it), 'Gabe (it/its)');
  assert.equal(pronounsOr(null, PRONOUN_PRESETS.they), PRONOUN_PRESETS.they);
  assert.equal(pronounsOr(undefined, PRONOUN_PRESETS.they), PRONOUN_PRESETS.they);
  assert.equal(pronounsOr(PRONOUN_PRESETS.he, PRONOUN_PRESETS.they), PRONOUN_PRESETS.he);
});

const { it: IT, he: HE, she: SHE, they: THEY } = PRONOUN_PRESETS;
const shem: PronounForms = { subject: 'she', object: 'shem', determiner: 'shir', possessive: 'shirs', reflexive: 'shemself', plural: false };

test('every set, the first first and without the others', () => {
  assert.equal(PRONOUN_SETS_MAX, 5);
  assert.deepEqual(allPronouns(SHE), [SHE]);
  assert.deepEqual(allPronouns({ ...SHE, also: [] }), [SHE]);
  assert.deepEqual(allPronouns({ ...SHE, also: [THEY, IT] }), [SHE, THEY, IT]);
});

test('a label for more than one set, and in full', () => {
  assert.equal(pronounLabel({ ...SHE, also: [] }), 'she/her');
  assert.equal(pronounLabel({ ...SHE, also: [THEY, HE] }), 'she/they/he');
  assert.equal(pronounLabel({ ...IT, also: [SHE] }), 'it/she');
  assert.equal(pronounLabel({ ...SHE, also: [THEY, shem] }), 'she/her or they/them or she/shem');
  assert.equal(pronounsInFull(IT), 'it/its');
  assert.equal(pronounsInFull({ ...IT, also: [xe] }), 'it/its or xe/xem');
  assert.equal(taggedName('Gloomba', { ...SHE, also: [THEY] }), 'Gloomba (she/her or they/them)');
  assert.equal(selfPronounLine({ ...SHE, also: [THEY] }), 'Your pronouns are she/her (she, her, her, hers, herself) or they/them (they, them, their, theirs, themself). Any of them is right.');
});

test('the others are judged: each poison names its predicate', () => {
  const bad = (also: unknown) => pronounProblems({ ...SHE, also }).join(' | ');
  assert.equal(bad(undefined), '');
  assert.equal(bad([]), '');
  assert.equal(bad([THEY, HE, IT, xe]), '');
  assert.match(bad(null), /the other sets are not a list/);
  assert.match(bad(THEY), /the other sets are not a list/);
  assert.match(bad('they'), /the other sets are not a list/);
  assert.match(bad([THEY, HE, IT, xe, shem]), /there are 5 other sets; at most 4/);
  assert.match(bad([SHE]), /the same set is listed twice/);
  assert.match(bad([THEY, THEY]), /the same set is listed twice/);
  assert.match(bad([{ ...SHE, subject: 'SHE' }]), /the same set is listed twice/);
  assert.match(bad([null]), /another set: the pronouns are not an object/);
  assert.match(bad([{ ...THEY, subject: 'abcdefghijklm' }]), /another set: the subject has 13 characters; at most 12/);
  assert.match(bad([{ ...THEY, also: [] }]), /another set: the pronouns have "also", which is not a form/);
  assert.deepEqual(pronounProblems({ ...SHE, subject: '', also: {} }), ['the subject is empty', 'the other sets are not a list']);
  assert.deepEqual(pronounProblems({ ...SHE, subject: '', also: [THEY] }), ['the subject is empty']);
});

test('as stored, a repeat is left out and the earlier stays, and an empty list is no key', () => {
  assert.deepEqual(normalizePronouns({ ...SHE, also: [{ ...THEY, subject: ' They ' }, SHE, THEY, HE] }), { ...SHE, also: [THEY, HE] });
  assert.ok(!('also' in normalizePronouns({ ...SHE, also: [SHE] })));
  assert.ok(!('also' in normalizePronouns({ ...SHE, also: [] })));
  assert.equal(presetOf({ ...SHE, also: [THEY] }), 'she');
});

test('a character\'s pronouns are lowered in every set, and a repeat sent is refused', () => {
  assert.deepEqual(characterPronouns({ ...SHE, also: [{ ...THEY, subject: ' THEY ' }] }), { ...SHE, also: [THEY] });
  assert.throws(() => characterPronouns({ ...SHE, also: [{ ...SHE, subject: 'SHE' }] }), /the same set is listed twice/);
  assert.throws(() => characterPronouns([SHE]), /pronouns are not an object/);
  assert.throws(() => characterPronouns({ ...SHE, also: [[THEY]] }), /another set: the pronouns are not an object/);
});

test('a hostile set is refused, however deep, wide or long', () => {
  let deep: unknown = SHE;
  for (let i = 0; i < 100_000; i++) deep = { also: [deep] };
  assert.throws(() => characterPronouns({ ...SHE, also: [deep] }), Refused);
  const wide = Object.fromEntries(Array.from({ length: 200_000 }, (_, i) => [`k${i}`, 1]));
  assert.throws(() => characterPronouns({ ...SHE, also: [wide] }), Refused);
  assert.deepEqual(pronounProblems({ ...SHE, also: Array.from({ length: 5000 }, () => null) }), ['there are 5000 other sets; at most 4']);
});
