/**
 * The world the play tests share (play.test.tsx, play-form.test.tsx, play-compose.test.tsx and play-reply.test.tsx,
 * split so that each of the mutation check's groups finishes within its cap, #2055): a thread of four posts in the
 * Frame, with a hand of three, a wallet of 4.62, a long post (812 characters, so Whoops! costs 0.25 more on it) and a
 * post that already carries three Whoops!. A test file calls `resetPlay` and `restorePlay` in its own beforeEach and
 * afterEach, and mocks ./Landing.tsx itself, since a mock holds only in the file that makes it.
 */
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useId } from 'react';
import { vi } from 'vitest';
import { landsOn, ok, refuse, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { Frame } from '../frame/Frame.tsx';
import { hudKey } from '../player.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import type { CardUi, ConfigFormProps } from './types.ts';
import { LoadedThread } from '../loaded.tsx';
import type { CUE_WORLD } from '../glass/cue-recorder.ts';
import { resetSound } from '../audio/sound.ts';

export const economy = { 'whoops.price': 100, 'whoops.perLength': 25, 'whoops.lengthStep': 500, 'stick.price': 100 };

export const whoopsRules: CardRules<{ color: string }> = {
  key: 'whoops', name: 'Whoops!', alignment: 'salty', rarity: 'common', stack: 3, reads: ['whoops.perLength', 'whoops.lengthStep'],
  playPrice: (settings, target) => settings.economy['whoops.perLength']! * Math.floor((target.reach === 'post' ? target.length : 0) / settings.economy['whoops.lengthStep']!),
  canApply: (target, effects, _config, now) => landsOn(whoopsRules, target, effects, now),
  validateConfig: (config) => {
    const color = typeof config === 'object' && config !== null ? (config as { color?: unknown }).color : undefined;
    return typeof color === 'string' ? ok({ color }) : refuse('the ink is a color');
  },
};
export const stickRules: CardRules = {
  key: 'stick-around', name: 'Stick Around', alignment: 'sweet', rarity: 'common', 
  playPrice: () => 0,
  canApply: (target, effects, _config, now) => landsOn({ key: 'stick-around' }, target, effects, now),
  validateConfig: (config) => ok(config),
};
export const instance: Instance = { ...testInstance, cards: [whoopsRules, stickRules], settings: { ...testInstance.settings, economy } };

/** The card's own settings in the form: two inks, the first chosen when untouched. */
function Ink({ config, onChange, id }: ConfigFormProps) {
  const label = useId();
  useEffect(() => { if (config?.color === undefined) onChange({ color: '#ff2bd6' }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <fieldset>
      <legend id={label}>Ink color</legend>
      <div role="radiogroup" aria-labelledby={label}>
        {[['Magenta', '#ff2bd6'], ['Cyan', '#19e3ff']].map(([name, color]) => (
          <label key={color}><input type="radio" name={`${id}-ink`} aria-label={name} checked={config?.color === color} onChange={() => onChange({ color })} /></label>
        ))}
      </div>
    </fieldset>
  );
}
export const cards: CardUi[] = [
  { key: 'whoops', art: { color: '#ff3d7f', ink: '#14030a', canvas: '', mark: '/whoops-mark.svg', credit: 'Test' }, ConfigForm: Ink, summary: 'x', lasts: () => 'Until it ends', effect: () => 'Splats a post.', surcharge: () => 'Long post, +0.25 per 500 characters' },
  { key: 'stick-around', art: { color: '#2ee6ff', ink: '#03141a', canvas: '', mark: '', credit: 'Test' }, summary: 'x', lasts: () => 'Until it ends', effect: () => 'Holds a reader.' },
];

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() { return []; }
}

/** The world; `server` is the instance the backend prices with, where an admin may have tuned the economy the screens were built with. */
export function world(server: Instance = instance) {
  const fake = buildWorld({ postMaxLength: 1000 }, server);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const hooligan = fake.seed.character(me, 'Mrs. Hooligan', 'face');
  const gloomba = fake.seed.character(other, 'Gloomba', 'heel');
  const { thread, act: p1 } = fake.seed.thread('general', gloomba, 'who keeps splatting', 'the first post');
  const p2 = fake.seed.post(thread, gloomba, 'x'.repeat(812));
  const p3 = fake.seed.post(thread, hooligan, 'my own, and short');
  const p4 = fake.seed.post(thread, gloomba, 'three on me');
  for (const layer of [1, 2, 3]) fake.seed.card(gloomba, p4, 'whoops', { message: `layer ${layer}`, layer, config: { color: '#ff2bd6' } });
  fake.seed.cards(me, { whoops: 2, 'stick-around': 1 });
  fake.seed.wallet(me, 462);
  fake.signInAs(me);
  /* The HUD is on Pipewrench, as the boards draw it: the player's choice on this device. */
  localStorage.setItem(hudKey(me), pipe);
  return { fake, thread, ids: [p1, p2, p3, p4], pipe, me, other, hooligan, gloomba };
}

/** `hand` is how many postcards the world's player holds: three (two Whoops! and a Stick Around) unless the test dealt more. */
export async function open(w: ReturnType<typeof world>, ui: CardUi[] = cards, on: Instance = instance, hand = 3, sounds: Partial<typeof CUE_WORLD> = {}) {
  /* The screens on the compiled instance, given the settings the backend reads, as the app gives them (web/src/App.tsx). */
  renderIn(w.fake, <Frame><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}`, instance: on, cards: ui, settings: { postMaxLength: 1000, cardEconomy: (await w.fake.settings()).cardEconomy }, ...sounds });
  await screen.findByRole('article', { name: /^Post 4 /u });
  await screen.findByRole('button', { name: new RegExp(`^Hand, ${hand} postcards`, 'u') });
}
export const post = (seq: number) => document.getElementById(`post-${seq}`)!;
export const handButton = () => screen.getByRole('button', { name: /^Hand, \d postcards?/u });
export const drawer = () => screen.getByRole('dialog', { name: 'Your hand' });
export const here = (seq: number) => within(post(seq)).queryByRole('button', { name: `Play Whoops! on post ${seq}` });
export const arm = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(handButton());
  await user.click(within(drawer()).getByRole('button', { name: 'Whoops!, Salty, Cast, common postcard, 2 in hand' }));
};

/** Each test's start and end for the play harness: each file that uses it calls these in its own hooks. */
export function resetPlay() {
  vi.stubGlobal('IntersectionObserver', Observer);
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
}
/* The sound cases set an Interface preference and unlock the mixer; restorePlay puts both back even when one of them fails. */
export function restorePlay() { vi.unstubAllGlobals(); vi.restoreAllMocks(); resetSound(); }
