import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRONOUN_PRESETS } from '../rules/pronouns.ts';
import { shownCharacter, type ShownPost } from './shown.ts';

const GLOOMBA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const shown: ShownPost[] = [{ author: GLOOMBA, name: 'Gloomba', pronouns: { ...PRONOUN_PRESETS.she, also: [PRONOUN_PRESETS.they] }, body: 'hi' }];

test('an answer that names a character with two sets as the prompt does finds them, as a name and as a tag', () => {
  assert.equal(shownCharacter('Gloomba (she/her or they/them)', shown), GLOOMBA);
  assert.equal(shownCharacter(`@[Gloomba](${GLOOMBA}) (she/her or they/them)`, shown), GLOOMBA);
  assert.equal(shownCharacter('Gloomba', shown), GLOOMBA);
});
