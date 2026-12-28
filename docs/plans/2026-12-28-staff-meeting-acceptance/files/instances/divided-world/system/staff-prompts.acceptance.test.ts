// The new prompts (docs/plans/2026-12-28-staff-meeting-plan.md, Task 4): what Divided World's staff are told. Whether they are better is
// the owner's to judge by eye; these hold only what the plan states.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instance as dividedWorld } from '../index.ts';
import { personaPrompt } from '../../../engine/system/prompt.ts';
import { meetingSystemPrompt, type PromptFacts } from '../../../engine/system/meeting.ts';
import { phaseAt } from '../../../engine/system/phases.ts';
import { PRONOUN_PRESETS } from '../../../engine/rules/pronouns.ts';

const { system, settings } = dividedWorld;
const OFFICES = ['boss', 'mod', 'member'] as const;
const premises = () => OFFICES.map((o) => [o, system.offices[o].premise] as const);
const persona = (key: string) => system.roster.find((p) => p.key === key)!;

for (const p of system.roster) {
  test(`${p.name} has a line for each of the three offices, and its Boss line asks what it wants to change`, () => {
    for (const office of OFFICES) assert.ok(p.officeLines?.[office]?.trim(), `${p.key}.${office}`);
    assert.ok(p.officeLines!.boss!.includes('What you want to change'), p.officeLines!.boss);
  });
}

test('the Boss premise drops the petty, foolish, all-powerful Boss and says what to change is the Boss\'s own', () => {
  const premise = system.offices.boss.premise;
  for (const gone of ['You are not clever', 'petty for years', 'a feud delights you', 'omnipotent']) assert.ok(!premise.includes(gone), gone);
  assert.ok(premise.includes('What you want to change about the board is your own'));
});

test('no premise says the setting is a year, and each says the board looks like it is from 2003', () => {
  for (const [office, premise] of premises()) {
    assert.ok(!premise.includes('set in 2003'), office);
    assert.ok(premise.includes('looks like it\'s from 2003'), office);
  }
});

test('no title on the roster names an office, in any case, and each is at most 40 characters', () => {
  for (const p of system.roster) {
    assert.ok(!/mod bot|boss|member/i.test(p.title), p.title);
    assert.ok(p.title.length <= 40, `${p.title}: ${p.title.length}`);
  }
});

test('each premise forbids guessing who is behind an account, asks for the listed pronouns and never says mask', () => {
  for (const [office, premise] of premises()) {
    assert.ok(premise.includes('Never guess who is behind an account'), office);
    assert.ok(premise.includes('Use the pronouns listed beside each character\'s name'), office);
    assert.ok(!/mask/i.test(premise), office);
  }
});

test('FanGaME\'s prompt holds no escape room, in any office', () => {
  for (const office of OFFICES) assert.ok(!/escape room/i.test(personaPrompt(system, persona('fangame'), office)), office);
});

test('coolguy2003\'s prompt holds no nearest player, in any office', () => {
  for (const office of OFFICES) assert.ok(!/nearest player/i.test(personaPrompt(system, persona('coolguy'), office)), office);
});

const NOW = Date.parse('2026-12-28T12:00:00Z');
const facts = (over: Pick<PromptFacts, 'mods' | 'posting'>): PromptFacts => ({
  boss: persona(system.firstBoss),
  bossPronouns: PRONOUN_PRESETS.it,
  system,
  settings,
  phase: phaseAt({ startsAt: NOW - 30 * 86_400_000, endsAt: NOW + 60 * 86_400_000 }, NOW, settings),
  bank: 5,
  characterName: () => 'someone',
  successorAllowed: false,
  roster: [],
  career: { led: [], offices: [] },
  ...over,
});
const oneLine = (s: string) => s.replace(/\s+/g, ' ').trim();
const ontopic = persona('ontopic');

test('the meeting\'s staff section holds ONTOPIC 5.0\'s whole temperament when she is a Mod', () => {
  const prompt = meetingSystemPrompt(facts({
    mods: [{ key: ontopic.key, name: ontopic.name, pronouns: PRONOUN_PRESETS.she, temperament: ontopic.temperament, beats: ontopic.beats, petRules: ontopic.petRules, career: { led: [], offices: [] }, day: null, mood: null, memory: null, granted: null, unspent: 0, boards: [], order: null }],
    posting: [],
  }));
  assert.ok(oneLine(prompt).includes(oneLine(ontopic.temperament)));
});

test('the meeting\'s staff section holds ONTOPIC 5.0\'s whole temperament when she is a posting persona', () => {
  const prompt = meetingSystemPrompt(facts({
    mods: [],
    posting: [{ key: ontopic.key, name: ontopic.name, pronouns: PRONOUN_PRESETS.she, office: 'member', temperament: ontopic.temperament, day: null, mood: null, word: null }],
  }));
  assert.ok(oneLine(prompt).includes(oneLine(ontopic.temperament)));
});

const asMod = (temperament: string) => meetingSystemPrompt(facts({
  mods: [{ key: ontopic.key, name: ontopic.name, pronouns: PRONOUN_PRESETS.she, temperament, beats: ontopic.beats, petRules: ontopic.petRules, career: { led: [], offices: [] }, day: null, mood: null, memory: null, granted: null, unspent: 0, boards: [], order: null }],
  posting: [],
}));
const asPosting = (temperament: string) => meetingSystemPrompt(facts({
  mods: [],
  posting: [{ key: ontopic.key, name: ontopic.name, pronouns: PRONOUN_PRESETS.she, office: 'member', temperament, day: null, mood: null, word: null }],
}));
const FOUR_HUNDRED = `${'q'.repeat(399)}Z`;

for (const [place, prompt] of [['a Mod', asMod], ['a posting persona', asPosting]] as const) {
  test(`an invented temperament of 400 characters is held whole for ${place}`, () => {
    assert.ok(prompt(FOUR_HUNDRED).includes(FOUR_HUNDRED));
  });

  test(`an invented temperament of 401 characters is cut to its first 400 for ${place}`, () => {
    const text = prompt(`${FOUR_HUNDRED}J`);
    assert.ok(text.includes(FOUR_HUNDRED));
    assert.ok(!text.includes(`${FOUR_HUNDRED}J`));
  });
}

test('[holds] every premise still ends with the tone passage and the bits passage', () => {
  for (const [office, premise] of premises()) {
    const [tone, bits] = premise.split('\n\n').slice(-2);
    assert.ok(tone!.startsWith('Tone. This board is for adults who are all in on the game'), office);
    assert.ok(tone!.endsWith('the never-amplify subjects stay off limits however good the joke.'), office);
    assert.ok(bits!.startsWith('Bits. Many characters are bits'), office);
    assert.ok(bits!.endsWith('a bit that touches the never-amplify subjects is left alone like anything else.'), office);
  }
});
