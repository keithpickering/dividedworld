import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { GLASS_CUES, cueName, cuePlay, voiceOf, type CueVariant, type GlassCue } from './cues.ts';

/* The names and the variant are cast: they do not exist on the base, and the test holds what they do once they do. */
const arm = 'card.arm' as GlassCue;
const disarm = 'card.disarm' as GlassCue;
const v = (x: object) => x as CueVariant;
const MAIN = [
  'react.press', 'react.tick', 'react.undo', 'react.land', 'picker.open', 'picker.close',
  'menu.open', 'menu.back', 'tab.major', 'tab.minor', 'pane.screen', 'pane.strip',
  'dialog.open', 'dialog.close', 'dialog.confirm', 'btn.primary', 'btn.secondary', 'btn.quiet',
  'dead', 'toggle.on', 'toggle.off', 'step', 'toast', 'refusal', 'pane.open', 'pane.close',
];
const M = { 'card.arm:sweet': 'g.arm-sweet', 'card.arm': 'g.arm', 'card.disarm': 'g.undo' };

describe('the cue list', () => {
  test('the twenty-seventh and twenty-eighth are card.arm, card.disarm with no two names alike, and both play in the hand voice', () => {
    assert.deepEqual(GLASS_CUES.slice(26, 28), ['card.arm', 'card.disarm']);
    assert.equal(new Set(GLASS_CUES).size, GLASS_CUES.length);
    assert.equal(voiceOf(arm), 'hand');
    assert.equal(voiceOf(disarm), 'hand');
  });

  test('[holds] its first twenty-six are main\'s, in order', () => {
    assert.equal(MAIN.length, 26);
    assert.deepEqual(GLASS_CUES.slice(0, 26), MAIN);
  });
});

describe('names', () => {
  test('card.arm varies by flavor alone, and card.disarm by nothing', () => {
    assert.equal(cueName(arm, v({ flavor: 'sweet' })), 'card.arm:sweet');
    assert.equal(cueName(arm, v({ flavor: 'salty', feel: 'smooth', step: 2, quadrant: 'calmPositive', side: 'left' })), 'card.arm:salty');
    assert.equal(cueName(arm), 'card.arm');
    assert.equal(cueName(arm, {}), 'card.arm');
    assert.equal(cueName(arm, v({ flavor: '' })), 'card.arm');
    assert.equal(cueName(disarm, v({ flavor: 'sweet', feel: 'smooth' })), 'card.disarm');
  });

  test('[holds] a cue that reads a quadrant ignores a flavor', () => {
    assert.equal(cueName('react.press', v({ flavor: 'sweet', quadrant: 'calmPositive' })), 'react.press:calmPositive');
  });
});

describe('plays', () => {
  const play = (key: string) => ({ key, group: 'glass.hand', voices: 1, fadeMs: 40, lateMs: 120, captioned: false });

  test('card.arm reads its flavor, then its bare name; card.disarm reads its own name alone', () => {
    assert.deepEqual(cuePlay(M, arm, v({ flavor: 'sweet' })), play('g.arm-sweet'));
    assert.deepEqual(cuePlay(M, arm, v({ flavor: 'salty' })), play('g.arm'));
    assert.deepEqual(cuePlay(M, disarm, v({ flavor: 'sweet' })), play('g.undo'));
    assert.equal(cuePlay({ 'card.arm:sweet': 'x' }, arm, v({ flavor: 'salty' })), null);
  });
});
