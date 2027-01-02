import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXCERPT_WORDS } from './excerpt.ts';
import { PICTURE_WORDS } from './pictures.ts';
import { testSystem } from '../rules/test-system.ts';
import { APOLOGY_RULE, APOLOGY_VERDICTS, apologyPrompt, repairApology } from './apology.ts';
import { schemaProblems } from './schema.ts';
import { personaPrompt } from './prompt.ts';
import { POSTING_OFFICES } from './pool.ts';
import type { Persona } from '../rules/types.ts';

const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i + 1}`).join(' ');

test('a verdict in the list passes, its ruling kept', () => {
  assert.deepEqual(repairApology({ verdict: 'accepted', ruling: 'Fine. Go.' }, 80), { verdict: 'accepted', ruling: 'Fine. Go.', trims: [], dropped: [] });
  assert.equal(repairApology({ verdict: ' Rejected ', ruling: 'No.' }, 80).verdict, 'rejected');
  assert.deepEqual([...APOLOGY_VERDICTS], ['accepted', 'rejected']);
});

test('a verdict outside the list is rejected, naming oneOf', () => {
  const r = repairApology({ verdict: 'maybe', ruling: 'We shall see.' }, 80);
  assert.equal(r.verdict, null);
  assert.deepEqual(r.dropped, [{ path: 'verdict', predicate: 'oneOf(accepted, rejected)' }]);
  assert.equal(repairApology('accepted', 80).verdict, null);
});

test('a ruling of 81 words is trimmed to 80 and the trim recorded', () => {
  const r = repairApology({ verdict: 'accepted', ruling: words(81) }, 80);
  assert.equal(r.verdict, 'accepted');
  assert.equal(r.ruling, words(80));
  assert.deepEqual(r.trims, [{ path: 'ruling', predicate: 'maxWords(80)', before: 81, after: 80 }]);
});

test('a ruling of 80 words is kept whole, and a blank ruling is rejected naming atLeast', () => {
  assert.deepEqual(repairApology({ verdict: 'rejected', ruling: words(80) }, 80).trims, []);
  const r = repairApology({ verdict: 'rejected', ruling: '  ' }, 80);
  assert.equal(r.verdict, null);
  assert.deepEqual(r.dropped, [{ path: 'ruling', predicate: 'atLeast(1)' }]);
});

test('the shape the model layer repairs against passes anything, so a bad answer costs nothing there', () => {
  assert.equal(APOLOGY_RULE.type, 'object');
});

const persona = { selfPrompt: 'You are the Monitor, dry and fair.' } as Persona;
test('the prompt carries the voice, the move in words, the apology and both verdicts, and no owner', () => {
  const p = apologyPrompt(testSystem, persona, 'mod', 'Ann was made Pariah on Games.', 'I am sorry I bumped.', 80);
  assert.match(p.system, /dry and fair/);
  assert.match(p.system, /accepted/);
  assert.match(p.system, /rejected/);
  assert.match(p.system, /80 words/);
  assert.match(p.message, /Ann was made Pariah on Games\./);
  assert.match(p.message, /I am sorry I bumped\./);
  assert.doesNotMatch(p.system + p.message, /owner|class/i);
  assert.ok(p.system.includes('You cannot know who is playing any character; do not guess aloud at who plays one.'), 'in the board\'s words (#2195)');
  assert.doesNotMatch(p.system + p.message, /\bmasks?\b|who is behind/i);
  assert.deepEqual((p.schema as any).properties.verdict.enum, ['accepted', 'rejected']);
});

test('the judge is told the premise of the office it holds: a Mod\'s, a Boss\'s or, once benched, a member\'s', () => {
  for (const [office, premise] of [['mod', 'Mod premise.'], ['boss', 'Boss premise.'], ['member', 'Member premise.']] as const) {
    const p = apologyPrompt(testSystem, persona, office, 'Ann was made Pariah on Games.', 'Sorry.', 80);
    assert.ok(p.system.startsWith(premise), office);
  }
});

test('the apology schema is one the provider accepts', () => {
  for (const office of POSTING_OFFICES) assert.deepEqual(schemaProblems(apologyPrompt(testSystem, persona, office, 'Ann was made Pariah on Games.', 'Sorry.', 80).schema), [], office);
});

test('a long apology is cut at a word with an ellipsis, and the prompt says once what that means', () => {
  const body = `${'sorry '.repeat(1000)}end`;
  const p = apologyPrompt(testSystem, persona, 'mod', 'Ann was made Pariah on Games.', body, 80);
  assert.match(p.message, /sorry…"/);
  assert.ok(p.message.length < 4500);
  assert.equal((p.system + p.message).split(EXCERPT_WORDS).length - 1, 1);
  const short = apologyPrompt(testSystem, persona, 'mod', 'x', 'I am sorry.', 80);
  assert.equal((short.system + short.message).split(EXCERPT_WORDS).length - 1, 1, 'an apology is always an excerpt shown');
});

test('an apology\'s ruling is the same with or without an announcing', () => {
  const voiced: Persona = { ...persona, announcing: 'Shout it.' };
  assert.deepEqual(apologyPrompt(testSystem, voiced, 'mod', 'Ann was made Pariah on Games.', 'Sorry.', 80), apologyPrompt(testSystem, persona, 'mod', 'Ann was made Pariah on Games.', 'Sorry.', 80));
});

const NEVER = 'The never-amplify list. Leave these subjects alone, in play and out of it:';

test('apologyPrompt holds the never-amplify list at the end of the persona part, once, and none when none is given', () => {
  const realWorld = ['turnip elections', 'anybody\'s dentist'];
  const { system } = apologyPrompt({ ...testSystem, realWorld }, persona, 'mod', 'A move.', 'Sorry.', 80);
  assert.ok(system.includes(personaPrompt({ offices: testSystem.offices, realWorld }, persona, 'mod')));
  for (const needle of [NEVER, ...realWorld]) assert.equal(system.split(needle).length - 1, 1, needle);
  assert.ok(!apologyPrompt({ offices: testSystem.offices }, persona, 'mod', 'A move.', 'Sorry.', 80).system.includes(NEVER));
});

test('an apology\'s picture is a note, and only then does the prompt say what a note is', () => {
  const p = apologyPrompt(testSystem, persona, 'mod', 'A bar.', 'sorry [img]https://i.example.com/a.gif[/img]', 80);
  assert.ok(p.message.includes('"sorry [picture, which you cannot see: a.gif from i.example.com]"'), p.message);
  assert.ok(p.system.includes(PICTURE_WORDS));
  assert.equal(apologyPrompt(testSystem, persona, 'mod', 'A bar.', 'sorry', 80).system, p.system.replace(`${PICTURE_WORDS}\n\n`, ''));
});

test('an apology typed in the shape of a picture note is shortened as any words are', () => {
  const size = (opening: string) => apologyPrompt(testSystem, persona, 'mod', 'A bar.', `${opening}${'word '.repeat(3_990)}] and more`, 80).message.length;
  const [typed, plain] = [size('[picture, which you cannot see: '), size('I am sorry: ')];
  assert.ok(Math.abs(typed - plain) <= 10, `${typed} characters, against ${plain} for plain words`);
});

test('an apology\'s picture is told by its description', () => {
  const p = apologyPrompt(testSystem, persona, 'mod', 'A bar.', 'sorry [img]https://i.example.com/a.gif[/img]', 80, () => ({ description: 'A caterpillar.', motion: '', words: '' }));
  assert.equal(p.message, 'What you did: A bar.\n\nTheir apology: "sorry [picture. A machine describes it: A caterpillar.]"\n\nGive your ruling.');
  assert.ok(p.system.includes(PICTURE_WORDS));
});
