/**
 * What the onboarding tips sound (issue #3071), through the real `useCue` path: a pane as a tip appears, a small tab's note as it moves to its next step, and the
 * pane's close as it is put away, one sound for one press, none before the page may play sound.
 */
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { resetSound, setSoundPreference } from '../audio/sound.ts';
import { fakeSound } from '../audio/test-sound.ts';
import { CUE_WORLD, heard, recorded, warmed } from '../glass/cue-recorder.ts';
import { buildWorld, renderIn } from '../test-world.tsx';
import type { TipKey } from './keys.ts';
import { TipsProvider, useTip } from './Tips.tsx';

vi.mock('../audio/mixer.ts', async (orig) => (await import('../glass/cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

const TOUR: readonly TipKey[] = ['tour-plate', 'tour-orbs', 'tour-hand'];

function Tip({ tip, n, of }: { readonly tip: TipKey; readonly n: number; readonly of: number }) {
  const ref = useRef<HTMLButtonElement>(null);
  useTip(tip, ref, { group: 'tour', step: { n, of } });
  return <button type="button" ref={ref}>{tip}</button>;
}

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });

async function draw(steps: readonly TipKey[]) {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  fake.signInAs(me);
  await fake.seeWelcome();
  /* The account's own setting is what the page plays by once it is read. */
  await fake.setPreferences({ interfaceSound: 'on' });
  renderIn(fake, <TipsProvider>{steps.map((tip, i) => <Tip key={tip} tip={tip} n={i + 1} of={steps.length} />)}</TipsProvider>, CUE_WORLD);
  await screen.findByRole('dialog');
  await settle();
}
const press = async (name: string) => { fireEvent.click(screen.getByRole('button', { name })); await settle(); };

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'full');
  document.documentElement.setAttribute('data-kb-motion-feel', 'smooth');
  setSoundPreference({ gameSound: 'on', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'important' });
  heard();
});
afterEach(async () => { cleanup(); await new Promise((r) => setTimeout(r, 0)); resetSound(); document.documentElement.removeAttribute('data-kb-motion'); document.documentElement.removeAttribute('data-kb-motion-feel'); });

test('a tip opens as a pane, moves to each next step as a small tab at that step, and closes as a pane, one sound for one press', async () => {
  await draw(TOUR);
  expect(heard()).toEqual(['pane.open:smooth']);
  await press('Got it');
  expect(heard()).toEqual(['tab.minor:1']);
  await press('Got it');
  expect(heard()).toEqual(['tab.minor:2']);
  await press('Got it');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(heard()).toEqual(['pane.close:smooth']);
});

test.each(['Skip all tips', 'Escape'])('put away by %s it is the pane\'s close alone', async (by) => {
  await draw(TOUR);
  heard();
  if (by === 'Escape') { fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' }); await settle(); } else await press(by);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(heard()).toEqual(['pane.close:smooth']);
});

test('a tip that is up has its next step\'s and its close\'s sounds ready', async () => {
  warmed();
  await draw(TOUR);
  expect(warmed()).toEqual(expect.arrayContaining(['tab.minor:1', 'pane.close:smooth']));
});

test('under Off a tip is the pane\'s still sound, and no sound of a tip says a caption', async () => {
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
  await draw(TOUR.slice(0, 2));
  await press('Got it');
  await press('Got it');
  expect(recorded.map((r) => (r.opts as { caption?: unknown }).caption)).toEqual([null, null, null]);
  expect(heard()).toEqual(['pane.open:still', 'tab.minor:1', 'pane.close:still']);
});

test('a tip that appears before the page may play sound is silent for good: the first press starts only its own sound', async () => {
  const { sources } = fakeSound();
  setSoundPreference({ gameSound: 'on', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'important' });
  await draw(TOUR);
  expect(heard()).toEqual(['pane.open:smooth']);
  expect(sources).toHaveLength(0);
  /* A key that is no press of a tip's: it unlocks the page's sound, and the opening it was asked for before is not played late. */
  fireEvent.keyDown(document.body, { key: 'a' });
  await settle();
  expect(sources).toHaveLength(0);
  await press('Got it');
  expect(sources).toHaveLength(1);
});
