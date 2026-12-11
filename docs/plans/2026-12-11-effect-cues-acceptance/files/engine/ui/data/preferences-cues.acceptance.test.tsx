/**
 * The preferences and the API carry the two cue lists (the effect-cues plan, Task 2): the fake answers closeCue and followCue
 * as close_cue and follow_cue answer, setPreferences leaves both lists alone, restoreTips empties them, and cardsMet and
 * meetCard are gone. A `.test.tsx` file for the same reason as fake.test.tsx: it runs under jsdom.
 */
import { describe, expect, test } from 'vitest';
import { createFake } from './fake.ts';
import type { Answer, Preferences } from './api.ts';
import { instance } from '../../../instances/divided-world/index.ts';

const MALFORMED = 'a card is named in lowercase words joined by hyphens';
const SIGN_IN = 'sign in with an account first';

function signedIn() {
  const fake = createFake({ instance });
  const ana = fake.seed.account('ana');
  fake.signInAs(ana);
  return fake;
}
const must = (a: Answer<Preferences>): Preferences => {
  if (!a.ok) throw new Error(`expected an answer, got a refusal: ${a.error}`);
  return a.value;
};
const refusalOf = (a: Answer<Preferences>): string => {
  if (a.ok) throw new Error('expected a refusal, got an answer');
  return a.error;
};

describe('closeCue and followCue keep a card in their own list', () => {
  test('closing a cue keeps its key in cuesClosed and follows nothing', async () => {
    const fake = signedIn();
    const a = await fake.closeCue('whoops');
    expect(a.ok).toBe(true);
    const p = must(a);
    expect(p.cuesClosed).toEqual(['whoops']);
    expect(p.cuesFollowed).toEqual([]);
  });

  test('closing it again answers the same', async () => {
    const fake = signedIn();
    const first = must(await fake.closeCue('whoops'));
    const again = must(await fake.closeCue('whoops'));
    expect(again.cuesClosed).toEqual(['whoops']);
    expect(again).toEqual(first);
  });

  test('following a cue keeps its key in cuesFollowed and leaves cuesClosed as it was', async () => {
    const fake = signedIn();
    await fake.closeCue('whoops');
    const p = must(await fake.followCue('autocorrect'));
    expect(p.cuesFollowed).toEqual(['autocorrect']);
    expect(p.cuesClosed).toEqual(['whoops']);
  });

  test('a malformed key is refused by its words, by either call', async () => {
    const fake = signedIn();
    for (const bad of ['Whoops', '-chess']) {
      expect(refusalOf(await fake.closeCue(bad))).toBe(MALFORMED);
      expect(refusalOf(await fake.followCue(bad))).toBe(MALFORMED);
    }
    expect((await fake.preferences()).cuesClosed).toEqual([]);
    expect((await fake.preferences()).cuesFollowed).toEqual([]);
  });

  test('a 65th closed key is refused by its words, and a held key still answers', async () => {
    const fake = signedIn();
    for (let i = 1; i <= 64; i++) must(await fake.closeCue(`card-${i}`));
    expect(refusalOf(await fake.closeCue('one-too-many'))).toBe('at most 64 cues are kept as closed');
    expect((await fake.preferences()).cuesClosed).toHaveLength(64);
    expect(must(await fake.closeCue('card-1')).cuesClosed).toHaveLength(64);
  });

  test('a 65th followed key is refused by its words, and a held key still answers', async () => {
    const fake = signedIn();
    for (let i = 1; i <= 64; i++) must(await fake.followCue(`card-${i}`));
    expect(refusalOf(await fake.followCue('one-too-many'))).toBe('at most 64 cues are kept as followed');
    expect((await fake.preferences()).cuesFollowed).toHaveLength(64);
    expect(must(await fake.followCue('card-1')).cuesFollowed).toHaveLength(64);
  });

  test('signed out, either is refused', async () => {
    const fake = createFake({ instance });
    expect(refusalOf(await fake.closeCue('whoops'))).toBe(SIGN_IN);
    expect(refusalOf(await fake.followCue('whoops'))).toBe(SIGN_IN);
  });
});

describe('the other calls leave the lists alone, or empty them', () => {
  test('setPreferences leaves both lists unchanged, and a stray list in its patch is ignored', async () => {
    const fake = signedIn();
    await fake.closeCue('whoops');
    await fake.followCue('autocorrect');
    const p = must(await fake.setPreferences({ smoke: 'low' }));
    expect(p.smoke).toBe('low');
    expect(p.cuesClosed).toEqual(['whoops']);
    expect(p.cuesFollowed).toEqual(['autocorrect']);
    const stray = must(await fake.setPreferences({ smoke: 'off', cuesClosed: ['x'], cuesFollowed: ['y'] } as never));
    expect(stray.smoke).toBe('off');
    expect(stray.cuesClosed).toEqual(['whoops']);
    expect(stray.cuesFollowed).toEqual(['autocorrect']);
  });

  test('restoreTips empties both lists, puts the tips on and forgets those seen', async () => {
    const fake = signedIn();
    await fake.closeCue('whoops');
    await fake.followCue('autocorrect');
    await fake.seeTip('some-tip');
    await fake.skipTips();
    const p = must(await fake.restoreTips());
    expect(p.cuesClosed).toEqual([]);
    expect(p.cuesFollowed).toEqual([]);
    expect(p.tips).toBe('on');
    expect(p.tipsSeen).toEqual([]);
  });

  test('preferences() reads the lists as kept, with no cardsMet key', async () => {
    const fake = signedIn();
    await fake.closeCue('whoops');
    await fake.followCue('autocorrect');
    await fake.setPreferences({ smoke: 'low' });
    const p = await fake.preferences();
    expect(p.cuesClosed).toEqual(['whoops']);
    expect(p.cuesFollowed).toEqual(['autocorrect']);
    expect('cardsMet' in p).toBe(false);
  });

  test('the fake has no meetCard', () => {
    expect('meetCard' in createFake({ instance })).toBe(false);
  });
});
