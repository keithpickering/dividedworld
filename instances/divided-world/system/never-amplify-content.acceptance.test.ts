// The never-amplify list in Divided World's own prompts (docs/plans/2026-12-28-staff-meeting-plan.md, Task 3): every persona, in every
// office and as the Boss at a meeting, is told every entry.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { instance as dividedWorld } from '../index.ts';
import { personaPrompt } from '../../../engine/system/prompt.ts';
import { meetingSystemPrompt } from '../../../engine/system/meeting.ts';
import { phaseAt } from '../../../engine/system/phases.ts';
import { PRONOUN_PRESETS } from '../../../engine/rules/pronouns.ts';

const { system, settings } = dividedWorld;
const NOW = Date.parse('2026-12-28T12:00:00Z');
const count = (text: string, needle: string) => text.split(needle).length - 1;

test('every persona in every office has every entry of the list in its prompt', () => {
  assert.ok(system.realWorld.length > 0);
  for (const persona of system.roster) {
    for (const office of ['boss', 'mod', 'member'] as const) {
      const prompt = personaPrompt(system, persona, office);
      for (const entry of system.realWorld) assert.ok(prompt.includes(entry), `${persona.key}, ${office}: ${entry}`);
    }
  }
});

test('the meeting\'s system prompt, with each persona as the Boss, holds every entry once', () => {
  assert.ok(system.realWorld.length > 0);
  for (const boss of system.roster) {
    const prompt = meetingSystemPrompt({
      boss,
      bossPronouns: PRONOUN_PRESETS.it,
      system,
      settings,
      phase: phaseAt({ startsAt: NOW - 30 * 86_400_000, endsAt: NOW + 60 * 86_400_000 }, NOW, settings),
      bank: 5,
      mods: [],
      posting: [],
      characterName: () => 'someone',
      successorAllowed: false,
      roster: [],
      career: { led: [], offices: [] },
    });
    for (const entry of system.realWorld) assert.equal(count(prompt, entry), 1, `${boss.key}: ${entry}`);
  }
});
