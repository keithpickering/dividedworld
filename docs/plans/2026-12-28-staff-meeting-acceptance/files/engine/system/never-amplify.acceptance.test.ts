// The never-amplify list, in every staff prompt (docs/plans/2026-12-28-staff-meeting-plan.md, Task 3; boundary engine/system/prompt.ts,
// chatter.ts, meeting.ts and phases.ts, and engine/rules/pronouns.ts). The system is invented here, since the engine imports no instance.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { personaPrompt } from './prompt.ts';
import { chatterPrompt, type ChatterInput } from './chatter.ts';
import { meetingSystemPrompt, type PromptFacts } from './meeting.ts';
import { phaseAt } from './phases.ts';
import { PRONOUN_PRESETS } from '../rules/pronouns.ts';

const HEADING = 'The never-amplify list. Leave these subjects alone, in play and out of it:';
const LIST = ['turnip elections', 'the great accordion war', 'anybody\'s actual dentist'];
const OFFICES = ['boss', 'mod', 'member'] as const;
const offices = {
  boss: { premise: 'Boss premise.', answerRules: 'Boss rules.' },
  mod: { premise: 'Mod premise.', answerRules: 'Mod rules.' },
  member: { premise: 'Member premise.', answerRules: 'Member rules.' },
};
const plain = { selfPrompt: 'You are Plain.' };
const lined = { selfPrompt: 'You are Lined.', officeLines: { boss: 'Lined runs it.', mod: 'Lined patrols.', member: 'Lined posts.' } };
const count = (text: string, needle: string) => text.split(needle).length - 1;
const todays = (persona: typeof plain | typeof lined, office: (typeof OFFICES)[number]) =>
  [offices[office].premise, persona.selfPrompt, ...('officeLines' in persona ? [persona.officeLines[office]] : []), offices[office].answerRules].join('\n\n');

test('with a list, the prompt is today\'s, a blank line, then the heading and each entry on its own line in order', () => {
  for (const persona of [plain, lined]) {
    for (const office of OFFICES) {
      assert.equal(personaPrompt({ offices, realWorld: LIST }, persona, office), `${todays(persona, office)}\n\n${HEADING}\n${LIST.map((e) => `- ${e}`).join('\n')}`);
    }
  }
});

test('a list of one entry has the same heading and one line', () => {
  assert.equal(personaPrompt({ offices, realWorld: ['turnips'] }, plain, 'mod'), `${todays(plain, 'mod')}\n\n${HEADING}\n- turnips`);
});

test('[holds] with the list left out or empty, the prompt is today\'s word for word', () => {
  for (const persona of [plain, lined]) {
    for (const office of OFFICES) {
      assert.equal(personaPrompt({ offices }, persona, office), todays(persona, office));
      assert.equal(personaPrompt({ offices, realWorld: [] }, persona, office), todays(persona, office));
    }
  }
});

const settings = {
  structuralHoldHours: 24, talkingPointsHours: 30, boardNameMaxLength: 60, moveExpiryLeastHours: 24, meetingFloorDays: 1, reactionCap: 3, moveExpiryMostDays: 42,
  modBots: { allowanceMost: 4, patrolsPerDay: 2, ruleDaysMost: 7 }, bundleMostParts: 4, staffRequests: { daysMost: 3, meetingMost: 10 }, titleMaxLength: 120,
  phases: {
    honeymoon: { days: 14, weeklyMoves: 2, bankCap: 4, moveExpiryMostDays: 7 },
    reign: { weeklyMoves: 5, bankCap: 10, moveExpiryMostDays: 28 },
    meltdown: { days: 21, weeklyMoves: 8, bankCap: 14, moveExpiryMostDays: 42 },
  },
};
const NOW = Date.parse('2026-12-28T12:00:00Z');
const facts = (): PromptFacts => ({
  boss: { ...lined, key: 'lined', name: 'Lined', phases: {} } as unknown as PromptFacts['boss'],
  bossPronouns: PRONOUN_PRESETS.it,
  system: { offices, realWorld: LIST, nameStyleBrief: 'any name' },
  settings: settings as unknown as PromptFacts['settings'],
  phase: phaseAt({ startsAt: NOW - 30 * 86_400_000, endsAt: NOW + 60 * 86_400_000 }, NOW, settings),
  bank: 5,
  mods: [{ key: 'bot', name: 'Bot', pronouns: PRONOUN_PRESETS.it, temperament: 'earnest', beats: [], petRules: [], career: { led: [], offices: [] }, day: null, mood: null, memory: null, granted: null, unspent: 0, boards: [], order: null }],
  posting: [{ key: 'plain', name: 'Plain', pronouns: PRONOUN_PRESETS.it, office: 'member', temperament: 'quiet', day: null, mood: null, word: null }],
  characterName: () => 'someone',
  successorAllowed: false,
  roster: [],
  career: { led: [], offices: [] },
});

test('the meeting\'s system prompt holds every entry of the list, once', () => {
  const prompt = meetingSystemPrompt(facts());
  for (const entry of LIST) assert.equal(count(prompt, entry), 1, entry);
  assert.equal(count(prompt, HEADING), 1);
});

const chat = (): ChatterInput => ({
  now: NOW,
  see: { now: NOW, seen: () => null },
  diary: [],
  looseEnds: [],
  takesACard: 'You read a card\'s words as the author\'s own.',
  premise: 'You are posting on your own today.',
  persona: plain,
  office: 'member',
  offices,
  pronouns: PRONOUN_PRESETS.it,
  career: { led: [], offices: [] },
  memory: null,
  notes: [],
  title: null,
  read: null,
  trigger: 'hotOnBeat',
  offeredCards: [],
  startThread: true,
  limits: { readMost: 40_000, postMaxLength: 200, titleMaxLength: 40 },
});

test('a pool post\'s prompt holds every entry of the list it is given, once', () => {
  const { system, message } = chatterPrompt({ ...chat(), realWorld: LIST });
  for (const entry of LIST) assert.equal(count(`${system}\n${message}`, entry), 1, entry);
  assert.equal(count(system, HEADING), 1);
});

test('[holds] a pool post\'s prompt says nothing of a list when none is given or it is empty', () => {
  for (const input of [chat(), { ...chat(), realWorld: [] }]) {
    const { system, message } = chatterPrompt(input);
    assert.ok(!`${system}\n${message}`.includes('never-amplify list.'));
    assert.ok(!`${system}\n${message}`.includes(HEADING));
  }
});
