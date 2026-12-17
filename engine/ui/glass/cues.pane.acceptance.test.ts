import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { GLASS_CUES, cueName, cuePlay, voiceOf, type GlassCue } from './cues.ts';

const open = 'pane.open' as GlassCue;
const close = 'pane.close' as GlassCue;
const MAIN = [
  'react.press', 'react.tick', 'react.undo', 'react.land', 'picker.open', 'picker.close',
  'menu.open', 'menu.back', 'tab.major', 'tab.minor', 'pane.screen', 'pane.strip',
  'dialog.open', 'dialog.close', 'dialog.confirm', 'btn.primary', 'btn.secondary', 'btn.quiet',
  'dead', 'toggle.on', 'toggle.off', 'step', 'toast', 'refusal',
];
const M = { 'pane.open:smooth': 'g.po-smooth', 'pane.open': 'g.po', 'pane.close:still': 'g.pc-still', 'dialog.open:smooth': 'g.do' };

describe('the cue list', () => {
  test('it holds twenty-six distinct names, the two new ones last', () => {
    assert.equal(GLASS_CUES.length, 26);
    assert.equal(new Set(GLASS_CUES).size, 26);
    assert.deepEqual(GLASS_CUES.slice(24), ['pane.open', 'pane.close']);
  });

  test('[holds] its first twenty-four are main\'s, in order', () => {
    assert.deepEqual(GLASS_CUES.slice(0, 24), MAIN);
  });
});

describe('voices', () => {
  test('pane.open plays in the hand voice and pane.close in the pane voice', () => {
    assert.equal(voiceOf(open), 'hand');
    assert.equal(voiceOf(close), 'pane');
  });

  test('[holds] every other cue keeps its voice', () => {
    const event = ['react.tick', 'react.land', 'toast', 'refusal'];
    const pane = ['menu.back', 'pane.screen', 'pane.strip', 'dialog.close'];
    for (const c of MAIN) assert.equal(voiceOf(c as GlassCue), event.includes(c) ? 'event' : pane.includes(c) ? 'pane' : 'hand', c);
  });
});

describe('names', () => {
  test('pane.open varies by feel alone', () => {
    assert.equal(cueName(open, { feel: 'smooth' }), 'pane.open:smooth');
    assert.equal(cueName(open, { feel: 'snappy' }), 'pane.open:snappy');
    assert.equal(cueName(open, { feel: null }), 'pane.open:still');
    assert.equal(cueName(open), 'pane.open:still');
  });

  test('pane.close varies by feel alone', () => {
    assert.equal(cueName(close, { feel: 'smooth', side: 'left', step: 2, quadrant: 'calmPositive' }), 'pane.close:smooth');
    assert.equal(cueName(close), 'pane.close:still');
  });

  test('[holds] dialog.open still varies by feel', () => {
    assert.equal(cueName('dialog.open', { feel: 'smooth' }), 'dialog.open:smooth');
  });
});

describe('plays', () => {
  const hand = { group: 'glass.hand', voices: 1, fadeMs: 40, lateMs: 120, captioned: false };
  const pane = { group: 'glass.pane', voices: 1, fadeMs: 60, lateMs: 250, captioned: false };

  test('pane.open reads its feel, then its bare name', () => {
    assert.deepEqual(cuePlay(M, open, { feel: 'smooth' }), { key: 'g.po-smooth', ...hand });
    assert.deepEqual(cuePlay(M, open, { feel: 'snappy' }), { key: 'g.po', ...hand });
    assert.deepEqual(cuePlay(M, open), { key: 'g.po', ...hand });
    assert.equal(cuePlay(undefined, open), null, 'no map, no sound');
  });

  test('pane.close plays its still name in the pane voice, and a smooth one finds nothing in this map', () => {
    assert.deepEqual(cuePlay(M, close), { key: 'g.pc-still', ...pane });
    assert.equal(cuePlay(M, close, { feel: 'smooth' }), null, 'a pane never falls back to a dialog\'s sound');
  });

  test('[holds] dialog.open plays its smooth name', () => {
    assert.deepEqual(cuePlay(M, 'dialog.open', { feel: 'smooth' }), { key: 'g.do', ...hand });
  });
});
