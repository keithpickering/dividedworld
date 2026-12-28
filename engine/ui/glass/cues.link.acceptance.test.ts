import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { GLASS_CUES, cueName, cuePlay, voiceOf, type CueVariant, type GlassCue } from './cues.ts';

/* The name is cast: it does not exist on the base, and the test holds what it does once it does. */
const link = 'link' as GlassCue;
const v = (x: object) => x as CueVariant;
const MAIN = [
  'react.press', 'react.tick', 'react.undo', 'react.land', 'picker.open', 'picker.close',
  'menu.open', 'menu.back', 'tab.major', 'tab.minor', 'pane.screen', 'pane.strip',
  'dialog.open', 'dialog.close', 'dialog.confirm', 'btn.primary', 'btn.secondary', 'btn.quiet',
  'dead', 'toggle.on', 'toggle.off', 'step', 'toast', 'refusal', 'pane.open', 'pane.close',
  'card.arm', 'card.disarm',
];

describe('the cue list', () => {
  test('it ends link with no two names alike, and link plays in the hand voice', () => {
    assert.equal(GLASS_CUES[GLASS_CUES.length - 1], 'link');
    assert.equal(new Set(GLASS_CUES).size, GLASS_CUES.length);
    assert.equal(voiceOf(link), 'hand');
  });

  test("[holds] its first twenty-eight are main's, in order", () => {
    assert.equal(MAIN.length, 28);
    assert.deepEqual(GLASS_CUES.slice(0, 28), MAIN);
  });
});

describe('names', () => {
  test('[holds] link varies by nothing', () => {
    assert.equal(cueName(link, v({ quadrant: 'calmPositive', step: 2, feel: 'smooth', side: 'left', flavor: 'sweet' })), 'link');
    assert.equal(cueName(link), 'link');
    assert.equal(cueName(link, {}), 'link');
  });
});

describe('plays', () => {
  test('[holds] link reads its own name alone, in the hand voice', () => {
    assert.deepEqual(cuePlay({ link: 'g.link' }, link), { key: 'g.link', group: 'glass.hand', voices: 1, fadeMs: 40, lateMs: 120, captioned: false });
    assert.deepEqual(cuePlay({ link: 'g.link' }, link, v({ flavor: 'sweet', feel: 'smooth' })), { key: 'g.link', group: 'glass.hand', voices: 1, fadeMs: 40, lateMs: 120, captioned: false });
  });

  test('[holds] a map that does not name link plays nothing', () => {
    assert.equal(cuePlay({}, link), null);
    assert.equal(cuePlay({ 'btn.quiet': 'g.q' }, link), null);
  });
});
