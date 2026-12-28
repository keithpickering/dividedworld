/**
 * The world the tests of a form's kept words share (play-form-kept.test.tsx, play-form-asks.test.tsx): the real Frame, the engine's test cards, and a form opened on a target.
 * A test file stubs the browser in its own beforeEach (`resetKept`).
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState } from 'react';
import { expect, vi } from 'vitest';
import { landsOn, ok, type CardRules, type Reach } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import type { Act, Answer, Id } from '../data/api.ts';
import { createFake } from '../data/fake.ts';
import { Frame } from '../frame/Frame.tsx';
import { hudKey, usePlayer, type Player } from '../player.tsx';
import { renderIn, testCutter, testInstance } from '../test-world.tsx';
import { usePlay, type PlayControls, type PlayTarget } from './play.tsx';
import { createPlays } from './plays.ts';
import type { CardUi, ConfigFormProps } from './types.ts';

const card = (key: string, name: string, reach: Reach = 'post', extra: Partial<CardRules> = {}): CardRules => ({
  key, name, alignment: 'salty', rarity: 'common', stack: 3, reaches: [reach], playPrice: () => 25, validateConfig: (c) => ok(c ?? {}),
  canApply: (t, e, _config, now) => landsOn({ key, reaches: [reach], stack: 3 }, t, e, now), ...(reach === 'post' ? {} : { lasts: { unit: 'day', count: 1 } }), ...extra,
});
export const rules: CardRules[] = [card('note', 'Note'), card('ink', 'Ink'), card('box', 'Box', 'post', { wraps: true, stack: 1 }), card('sparkle', 'Sparkle', 'character'), card('rumble', 'Rumble', 'board'), testCutter];
export const instance: Instance = { ...testInstance, cards: rules, gear: [{ key: 'hat', name: 'Top Hat', line: 'Tall.', rarity: 'common' }], settings: { ...testInstance.settings, postEffects: 3 } };

/** A card's settings as the instance's are: a color it opens with, and a phrase it holds itself and hands on trimmed (as THIS does). */
function InkForm({ config, onChange }: ConfigFormProps) {
  const [phrase, setPhrase] = useState(typeof config?.phrase === 'string' ? config.phrase : '');
  const color = typeof config?.color === 'string' ? config.color : 'pink';
  useEffect(() => { if (config?.color === undefined) onChange({ color: 'pink' }); }, []);
  return (
    <>
      <label>Phrase<input value={phrase} onChange={(e) => { setPhrase(e.target.value); onChange({ color, phrase: e.target.value.trim() }); }} /></label>
      <button type="button" aria-pressed={color === 'blue'} onClick={() => onChange({ ...config, color: 'blue' })}>Blue</button>
    </>
  );
}
const BoxForm = ({ wrap }: ConfigFormProps) => (wrap ? <><button type="button" onClick={() => wrap.onGift({ kind: 'gear', gear: 'hat' })}>Hat</button><p data-testid="gift">{wrap.gift?.kind === 'gear' ? wrap.gift.gear : 'none'}</p></> : null);
const cards: CardUi[] = rules.map(({ key }) => ({
  key, art: { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' }, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.`,
  ...(key === 'ink' ? { ConfigForm: InkForm } : key === 'box' ? { ConfigForm: BoxForm } : {}),
}));

class Observer { observe() {} unobserve() {} disconnect() {} takeRecords() { return []; } }
export function resetKept() {
  vi.stubGlobal('IntersectionObserver', Observer);
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  document.documentElement.setAttribute('data-kb-motion', 'reduce');
}
export function restoreKept() { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.unstubAllGlobals(); vi.restoreAllMocks(); }

export async function page() {
  const fake = createFake({ instance, now: () => Date.now() });
  const me = fake.seed.account('me');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const lug = fake.seed.character(me, 'Lugnut', 'heel');
  const gloomba = fake.seed.character(fake.seed.account('other'), 'Gloomba', 'heel');
  const { thread, act: theirs } = fake.seed.thread('general', gloomba, 'a thread', 'the first post');
  const mine = fake.seed.post(thread, pipe, 'my own post');
  const last = fake.seed.post(thread, gloomba, 'the last post');
  fake.seed.cards(me, Object.fromEntries(rules.map((r) => [r.key, 3])));
  fake.seed.wallet(me, 462);
  fake.signInAs(me);
  localStorage.setItem(hudKey(me), pipe);
  const board = (await fake.thread(thread))!.board;
  const plays = createPlays();
  const now = {} as { play: PlayControls; player: Player; /** The page's own api: a copy of the fake after a reload. */ api: typeof fake };
  function Grab() { now.play = usePlay()!; now.player = usePlayer(); return null; }
  const settings = { postMaxLength: 1000, cardEconomy: (await fake.settings()).cardEconomy };
  const draw = async (api = fake) => {
    now.api = api;
    renderIn(api, <Frame><Grab /></Frame>, { path: `/t/${thread}`, instance, cards, settings });
    await waitFor(() => expect(now.player.wallet).toBeTruthy());
  };
  await draw();
  const on = async (id: Id, more: Partial<PlayTarget> = {}): Promise<PlayTarget> => ({ post: (await fake.act(id))!, title: 'a thread', author: 'Gloomba', to: `/t/${thread}`, plays, know: async () => {}, ...more });
  const targets = {
    theirs: await on(theirs), mine: await on(mine, { author: 'Pipewrench' }), last: await on(last),
    character: await on(theirs, { reach: { reach: 'character', target: gloomba, name: 'Gloomba' } }),
    board: { ...(await on(theirs)), post: null, reach: { reach: 'board', target: board, name: 'General' } } as PlayTarget,
  };
  const p = { fake, me, pipe, lug, gloomba, now, plays, targets, thread, theirs, mine, user: userEvent.setup(), draw, reload: async () => {
    cleanup();
    /* The page's own memory is gone with it: the store of plays, and what was sent from it. */
    p.plays = createPlays();
    for (const t of Object.values(p.targets)) Object.assign(t, { plays: p.plays });
    await draw({ ...fake });
  } };
  return p;
}
export type Page = Awaited<ReturnType<typeof page>>;

export async function open(p: Page, key: string, where: keyof Page['targets'], faceDown = false) {
  await act(async () => { p.now.play.arm(key); });
  await act(async () => { if (faceDown) p.now.play.choose(true); p.now.play.openForm(key, p.targets[where]); });
  return within(await screen.findByRole('dialog', { name: rules.find((r) => r.key === key)!.name }));
}
export type Form = Awaited<ReturnType<typeof open>>;

export const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });
export const shut = async (p: Page) => { await p.user.keyboard('{Escape}'); await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull()); };
const NO: Answer<Act> = { ok: false, error: 'the server says no' };
type End = 'refused' | 'caught' | 'caught, its answer lost' | 'unanswered' | 'landed' | 'landed later';

/** The play is made and its answer lost, and the read of the post finds it caught (issue #2588). */
function caughtUnheard(p: Page) {
  const read = p.fake.postPlays.bind(p.fake);
  vi.spyOn(p.fake, 'postPlays').mockImplementation(async (posts) => {
    const got = await read(posts);
    return { ...got, plays: got.plays.map((a) => (a.kind === 'card' ? { ...a, payload: { ...a.payload, caught: 'a-set' } } : a)) };
  });
}

/** Presses Play with the answer held, leaves the form, does `between`, and then gives the answer. What it returns lands a play that was never answered and not found. */
async function playAndLeave(p: Page, form: Form, end: End, between?: () => Promise<void>) {
  const button = form.getByRole('button', { name: /^(?:Play|Set face down|Set again)/u, description: '' });
  await waitFor(() => expect(button).toBeEnabled());
  const verb = button.textContent!.startsWith('Set') ? 'setCard' : 'playCard';
  const real = p.fake[verb].bind(p.fake) as (...args: unknown[]) => Promise<Answer<Act>>;
  let sent: readonly unknown[] = [];
  let give!: (a: Answer<Act> | Error) => void;
  vi.spyOn(p.fake, verb).mockImplementationOnce(((...args: unknown[]) => { sent = args; return new Promise((yes, no) => { give = (a) => (a instanceof Error ? no(a) : yes(a)); }); }) as never);
  await p.user.click(button);
  await shut(p);
  await between?.();
  const lost = end === 'caught, its answer lost';
  if (lost) caughtUnheard(p);
  const made = end === 'landed' || end === 'caught' || lost ? await real(...sent) : NO;
  if (made !== NO) expect(made.ok).toBe(true);
  await act(async () => { give(end === 'caught' && made.ok ? { ...made, value: { ...made.value, payload: { ...made.value.payload, caught: 'a-set' } } } : end.startsWith('un') || end === 'landed later' || lost ? new Error('lost') : made); });
  await settle();
  return async () => { const late = await real(...sent); if (!late.ok) throw new Error(late.error); await act(async () => { p.plays.add([late.value]); }); };
}

