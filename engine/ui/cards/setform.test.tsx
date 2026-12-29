/**
 * The play form's two ways for a Move, and a set card's one (docs/plans/2026-11-07-face-down-moves-plan.md, Task 8; the design's section 8):
 * on one's own post a Move offers "Play it now" and "Set face down" (a radio pair, Play chosen); Set swaps the price and message rows for what
 * the set does and keeps the card's own settings; a set card opens as Set with no choice and says what it does, from its rules. The cards are
 * the engine's test set; none is a Divided World card.
 */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, refuse, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { Frame } from '../frame/Frame.tsx';
import { hudKey } from '../player.tsx';
import { buildWorld, renderIn, testInstance } from '../test-world.tsx';
import { LoadedThread } from '../loaded.tsx';
import { landing } from './land.ts';
import type { CardUi, ConfigFormProps } from './types.ts';

const base = { priceKey: 'x.price', playPrice: () => 0, validateConfig: (c: unknown) => ok(c ?? {}) };
const blot: CardRules = { ...base, key: 'blot', name: 'Blot', alignment: 'salty', rarity: 'common', canApply: (t, e, _config, now) => landsOn({ key: 'blot' }, t, e, now) };
const spark: CardRules = { ...base, key: 'spark', name: 'Spark', alignment: 'sweet', rarity: 'common', reaches: ['character'], canApply: (t, e, _config, now) => landsOn({ key: 'spark', reaches: ['character'] }, t, e, now) };
const snare: CardRules = { ...base, key: 'snare', name: 'Snare', alignment: 'salty', rarity: 'uncommon', play: 'set', trap: { trigger: { on: 'cast' } }, catches: (c) => (c as { card?: string }).card ?? '', canApply: () => ok(undefined),
  validateConfig: (c) => (typeof (c as { card?: unknown } | undefined)?.card === 'string' ? ok(c) : refuse('the card is the key of the card to catch')) };
/** A set card that waits for a match and not a named card: it has no `catches`. */
const lure: CardRules = { ...base, key: 'lure', name: 'Lure', alignment: 'salty', rarity: 'uncommon', play: 'set', trap: { trigger: { on: 'cast' }, match: { flavors: ['salty'], upTo: 'common' } }, canApply: () => ok(undefined) };
const pass: CardRules = { ...base, key: 'pass', name: 'Pass', alignment: 'sweet', rarity: 'uncommon', play: 'set', trap: { trigger: { on: 'visit' } }, canApply: () => ok(undefined) };
const dud: CardRules = { ...base, key: 'dud', name: 'Dud', alignment: 'pepperoni', rarity: 'common', play: 'set', trap: { trigger: { on: 'visit' } }, canApply: () => ok(undefined) };
const shield: CardRules = { ...base, key: 'shield', name: 'Shield', alignment: 'sweet', rarity: 'common', play: 'use', canApply: () => ok(undefined) };
/** Moves that can only be cast now and face up (faceUpOnly): one that writes, one that needs a message, one that draws, one with a drive. */
const scribe: CardRules = { ...blot, key: 'scribe', name: 'Scribe', writes: { sampling: { temperature: 0.9, topP: 0.95 }, tokens: () => 40, frame: () => ({ prompt: '', stop: [] }) } };
const plea: CardRules = { ...blot, key: 'plea', name: 'Plea', needsMessage: 'say why' };
const dealer: CardRules = { ...blot, key: 'dealer', name: 'Dealer', draws: ['a', 'b'] };
const appeal: CardRules = { ...blot, key: 'appeal', name: 'Appeal', drive: { lasts: { unit: 'day', count: 7 }, gifts: ['x.price'], overhead: 'x.price' } };
const instance: Instance = { ...testInstance, cards: [blot, spark, snare, pass, dud, shield], settings: { ...testInstance.settings, economy: { 'x.price': 100 }, setLasts: { unit: 'day', count: 7 } } };

/** The card's own setting, in the form: one radio, to see that a Set keeps it, and the castable cards it was handed, to see the picker's list. */
function Ink({ config, onChange, id, castable }: ConfigFormProps) {
  return (
    <fieldset>
      <legend>Ink color</legend>
      <label><input type="radio" name={`${id}-ink`} aria-label="Magenta" checked={config?.color === 'm'} onChange={() => onChange({ color: 'm' })} /></label>
      <ul aria-label="Castable cards">{(castable ?? []).map((f) => <li key={f.key}>{f.name}</li>)}</ul>
    </fieldset>
  );
}
/** A picker as a catching set card's: one radio for each castable card, nothing chosen until the player chooses. */
function Pick({ config, onChange, id, castable }: ConfigFormProps) {
  return (
    <fieldset>
      <legend>The card it waits for</legend>
      {(castable ?? []).map((f) => <label key={f.key}><input type="radio" name={`${id}-catch`} aria-label={f.name} checked={config?.card === f.key} onChange={() => onChange({ card: f.key })} /></label>)}
    </fieldset>
  );
}
const art = (color: string) => ({ color, ink: '#000', canvas: '', mark: `/${color}.svg`, credit: 'Test' });
const cards: CardUi[] = [
  { key: 'blot', art: art('pink'), summary: 'x', lasts: () => 'Until it ends', effect: () => 'Splats.', ConfigForm: Ink },
  { key: 'spark', art: art('cyan'), summary: 'x', lasts: () => 'Until it ends', effect: () => 'Sparkles.' },
  { key: 'snare', art: art('red'), summary: 'x', lasts: () => 'Until it ends', effect: () => 'Catches.', ConfigForm: Pick },
  { key: 'lure', art: art('red'), summary: 'x', lasts: () => 'Until it ends', effect: () => 'Lures.' },
  { key: 'pass', art: art('blue'), summary: 'x', lasts: () => 'Until it ends', effect: () => 'Passes.' },
  { key: 'dud', art: art('orange'), summary: 'x', lasts: () => 'Until it ends', effect: () => 'Nothing.' },
  { key: 'shield', art: art('green'), summary: 'x', lasts: () => 'Until it ends', effect: () => 'Shields.' },
  { key: 'scribe', art: art('gray'), summary: 'x', lasts: () => 'Until it ends', effect: () => 'Writes.' },
  { key: 'plea', art: art('gray'), summary: 'x', lasts: () => 'Until it ends', effect: () => 'Pleads.' },
  { key: 'dealer', art: art('gray'), summary: 'x', lasts: () => 'Until it ends', effect: () => 'Draws.' },
  { key: 'appeal', art: art('gray'), summary: 'x', lasts: () => 'Until it ends', effect: () => 'Appeals.' },
];

class Observer {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() { return []; }
}
beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', Observer);
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  window.history.replaceState(null, '', '/');
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

/** Post 2 is another player's; post 3 is the HUD's own (Pipewrench); post 4 is another of the player's masks' (Mrs. Hooligan). */
function world(held: Record<string, number> = { blot: 2, spark: 1, snare: 1, pass: 1, dud: 1, shield: 1 }, played: Instance = instance) {
  const fake = buildWorld({ postMaxLength: 1000 }, played);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const hooligan = fake.seed.character(me, 'Mrs. Hooligan', 'face');
  const gloomba = fake.seed.character(other, 'Gloomba', 'heel');
  const { thread } = fake.seed.thread('general', gloomba, 'A thread', 'post 1');
  fake.seed.post(thread, gloomba, 'post 2');
  fake.seed.post(thread, pipe, 'post 3');
  fake.seed.post(thread, hooligan, 'post 4');
  fake.seed.cards(me, held);
  fake.seed.wallet(me, 462);
  fake.signInAs(me);
  localStorage.setItem(hudKey(me), pipe);
  return { fake, thread, pipe, hooligan, me };
}
async function open(w: ReturnType<typeof world>, played: Instance = instance) {
  renderIn(w.fake, <Frame><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}`, instance: played, cards, settings: { postMaxLength: 1000 } });
  await screen.findByRole('article', { name: /^Post 4 /u });
  await screen.findByRole('button', { name: /^Hand, \d+ postcards?/u });
}
const post = (seq: number) => document.getElementById(`post-${seq}`)!;
/** Arm a card from the hand by its name, and press its mark on the post. */
async function armAndOpen(user: ReturnType<typeof userEvent.setup>, card: string, markName: string, seq: number) {
  await user.click(screen.getByRole('button', { name: /^Hand, \d+ postcards?/u }));
  await user.click(within(screen.getByRole('dialog', { name: 'Your hand' })).getAllByRole('button', { name: new RegExp(`^${card},`, 'u') })[0]!);
  await user.click(await within(post(seq)).findByRole('button', { name: markName }));
  return screen.findByRole('dialog');
}

describe('a card that writes, where the instance runs no old voice', () => {
  const typewriter: CardRules = { ...blot, key: 'typewriter', name: 'Typewriter', writes: { sampling: { temperature: 0.9, topP: 0.95 }, tokens: () => 40, frame: () => ({ prompt: '', stop: [] }) } };
  const castable = async (oldVoice: boolean) => {
    const user = userEvent.setup();
    const played: Instance = { ...instance, cards: [...instance.cards, typewriter], settings: { ...instance.settings, oldVoice } };
    const w = world({ blot: 2 }, played);
    await open(w, played);
    const dialog = await armAndOpen(user, 'Blot', 'Play Blot on post 2', 2);
    return within(within(dialog).getByRole('list', { name: 'Castable cards' })).getAllByRole('listitem').map((li) => li.textContent);
  };
  test('is among the castable cards a form is handed where the old voice runs', async () => {
    expect(await castable(true)).toContain('Typewriter');
  });
  test('is not among them where it does not', async () => {
    expect(await castable(false)).not.toContain('Typewriter');
  });
});

describe('a Move that can only be cast face up, on one\'s own post', () => {
  test.each([['Scribe', 'writes'], ['Plea', 'needs a message'], ['Dealer', 'draws'], ['Appeal', 'runs a drive']])('%s (%s) offers no Play it now or Set face down, and plays', async (name) => {
    const user = userEvent.setup();
    const played: Instance = { ...instance, cards: [...instance.cards, scribe, plea, dealer, appeal] };
    const w = world({ [name.toLowerCase()]: 1 }, played);
    await open(w, played);
    const dialog = await armAndOpen(user, name, `Play ${name} on post 3`, 3);
    expect(within(dialog).queryByRole('group', { name: 'How to play it' })).toBeNull();
    expect(within(dialog).queryByRole('radio', { name: /^(Play it now|Set face down)$/u })).toBeNull();
    expect(within(dialog).getByRole('button', { name: 'Play as Pipewrench' })).toBeInTheDocument();
  });
});

describe('a Move on one\'s own post', () => {
  test('offers Play it now (chosen) and Set face down, labeled radios, on its own post and not on another\'s', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    const dialog = await armAndOpen(user, 'Blot', 'Play Blot on post 3', 3);
    const group = within(dialog).getByRole('group', { name: 'How to play it' });
    /* The glass's Choice, which keeps main's role: a plain group of two radios, each drawn as a tab's face. */
    expect(group).toHaveClass('kb-glass-choice');
    expect(within(dialog).queryByRole('radiogroup', { name: 'How to play it' })).toBeNull();
    expect(within(group).getByRole('radio', { name: 'Set face down' }).closest('label')!.querySelector('.kb-glass-tab')).not.toBeNull();
    expect(within(group).getByRole('radio', { name: 'Play it now' })).toBeChecked();
    /* Play is a spend: the glass button in Salty, with no face of its own. */
    const play = within(dialog).getByRole('button', { name: 'Play as Pipewrench' });
    expect(play).toHaveClass('kb-glass-button');
    expect(play).toHaveAttribute('data-kb-kind', 'primary');
    expect(play).toHaveAttribute('data-kb-tone', 'salty');
    expect(play).not.toHaveAttribute('data-kb-own-face');
    expect(within(group).getByRole('radio', { name: 'Set face down' })).not.toBeChecked();
    expect(within(dialog).getByRole('button', { name: 'Play as Pipewrench' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await user.click(await within(post(2)).findByRole('button', { name: 'Play Blot on post 2' }));
    const other = await screen.findByRole('dialog');
    expect(within(other).queryByRole('radio', { name: /^(Play it now|Set face down)$/u })).toBeNull();
    expect(within(other).queryByRole('group', { name: 'How to play it' })).toBeNull();
  });

  test('is reached by the keyboard: an arrow key moves the choice to Set face down', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    const dialog = await armAndOpen(user, 'Blot', 'Play Blot on post 3', 3);
    within(dialog).getByRole('radio', { name: 'Play it now' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(within(dialog).getByRole('radio', { name: 'Set face down' })).toBeChecked();
    expect(within(dialog).getByRole('radio', { name: 'Set face down' })).toHaveFocus();
  });

  test('Set swaps the price and message rows for one sentence and "Ends by itself", keeps the card\'s settings, and sends a set', async () => {
    const user = userEvent.setup();
    const w = world();
    const setCard = vi.spyOn(w.fake, 'setCard');
    const playCard = vi.spyOn(w.fake, 'playCard');
    await open(w);
    const dialog = await armAndOpen(user, 'Blot', 'Play Blot on post 3', 3);
    expect(within(dialog).getByLabelText('Your message')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('radio', { name: 'Set face down' }).closest('label')!);
    expect(within(dialog).queryByLabelText('Your message')).toBeNull();
    expect(within(dialog).queryByText('To pay now')).toBeNull();
    expect(dialog.querySelector('[data-kb-sets]')).toHaveTextContent('Springs when someone quotes this post, and lands on the quoting post.');
    expect(dialog.querySelector('[data-kb-ends]')).toHaveTextContent('Ends by itself in 7 days.');
    await user.click(within(dialog).getByRole('radio', { name: 'Magenta' }).closest('label')!);
    await user.click(within(dialog).getByRole('button', { name: 'Set face down as Pipewrench' }));
    await waitFor(() => expect(setCard).toHaveBeenCalledWith('blot', w.pipe, expect.any(String), { color: 'm' }));
    expect(playCard).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('Play sends a play, as before', async () => {
    const user = userEvent.setup();
    const w = world();
    const setCard = vi.spyOn(w.fake, 'setCard');
    const playCard = vi.spyOn(w.fake, 'playCard');
    await open(w);
    const dialog = await armAndOpen(user, 'Blot', 'Play Blot on post 3', 3);
    await user.click(within(dialog).getByRole('radio', { name: 'Magenta' }).closest('label')!);
    await user.click(within(dialog).getByRole('button', { name: 'Play as Pipewrench' }));
    await waitFor(() => expect(playCard).toHaveBeenCalled());
    expect(setCard).not.toHaveBeenCalled();
  });

  test('says where it lands by the card\'s first reach, and Set on another mask\'s post is sent as that mask (a card that reaches a character is only ever set here, so no choice is asked)', async () => {
    const user = userEvent.setup();
    const w = world();
    const setCard = vi.spyOn(w.fake, 'setCard');
    await open(w);
    const dialog = await armAndOpen(user, 'Spark', 'Set Spark face down on post 4', 4);
    expect(within(dialog).queryByRole('group', { name: 'How to play it' })).toBeNull();
    expect(dialog.querySelector('[data-kb-sets]')).toHaveTextContent("Springs when someone quotes this post, and lands on the quoting post's writer.");
    await user.click(within(dialog).getByRole('button', { name: 'Set face down as Mrs. Hooligan' }));
    await waitFor(() => expect(setCard).toHaveBeenCalledWith('spark', w.hooligan, expect.any(String), {}));
  });

  test('the ghost\'s name follows the choice: after Set is chosen and the form is cancelled, the mark reads "Set Blot face down on post 3"', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    const dialog = await armAndOpen(user, 'Blot', 'Play Blot on post 3', 3);
    await user.click(within(dialog).getByRole('radio', { name: 'Set face down' }).closest('label')!);
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    const mark = await within(post(3)).findByRole('button', { name: 'Set Blot face down on post 3' });
    expect(within(post(2)).getByRole('button', { name: 'Play Blot on post 2' })).toBeInTheDocument();
    await user.click(mark);
    expect(within(await screen.findByRole('dialog')).getByRole('radio', { name: 'Set face down' })).toBeChecked();
  });
});

describe('the choice is asked only where both ways can happen', () => {
  test('a card that reaches a character, on one\'s own post, offers no pair and submits a set', async () => {
    const user = userEvent.setup();
    const w = world();
    const setCard = vi.spyOn(w.fake, 'setCard');
    const playCard = vi.spyOn(w.fake, 'playCard');
    await open(w);
    const dialog = await armAndOpen(user, 'Spark', 'Set Spark face down on post 3', 3);
    expect(within(dialog).queryByRole('group', { name: 'How to play it' })).toBeNull();
    expect(within(dialog).queryByRole('radio', { name: /^(Play it now|Set face down)$/u })).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Set face down as Pipewrench' }));
    await waitFor(() => expect(setCard).toHaveBeenCalledWith('spark', w.pipe, expect.any(String), {}));
    expect(playCard).not.toHaveBeenCalled();
  });

  test('a card that reaches a post still offers the pair on one\'s own post', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    const dialog = await armAndOpen(user, 'Blot', 'Play Blot on post 3', 3);
    expect(within(dialog).getByRole('group', { name: 'How to play it' })).toBeInTheDocument();
  });

  test('the card\'s own form is told: it can be set while the choice stands at Play it now, and will be once Set face down is chosen', async () => {
    const user = userEvent.setup();
    const seen: string[] = [];
    const Spy = (p: ConfigFormProps) => { seen.push(String(p.faceDown)); return null; };
    const w = world();
    renderIn(w.fake, <Frame><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}`, instance, cards: cards.map((c) => (c.key === 'blot' ? { ...c, ConfigForm: Spy } : c)), settings: { postMaxLength: 1000 } });
    await screen.findByRole('article', { name: /^Post 4 /u });
    await screen.findByRole('button', { name: /^Hand, \d+ postcards?/u });
    const dialog = await armAndOpen(user, 'Blot', 'Play Blot on post 3', 3);
    expect(seen.at(-1)).toBe('can');
    await user.click(within(dialog).getByRole('radio', { name: 'Set face down' }).closest('label')!);
    expect(seen.at(-1)).toBe('will');
    await user.keyboard('{Escape}');
    await user.click(await within(post(2)).findByRole('button', { name: 'Play Blot on post 2' }));
    await screen.findByRole('dialog');
    expect(seen.at(-1)).toBe('no');
  });
});

describe('a set card', () => {
  test('opens as Set with no choice, says what it does from its rules, and shows only its own posts\' marks', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    const dialog = await armAndOpen(user, 'Snare', 'Set Snare face down on post 3', 3);
    expect(within(dialog).queryByRole('group', { name: 'How to play it' })).toBeNull();
    expect(dialog.querySelector('[data-kb-sets]')).toHaveTextContent('Waits for the card it names to be cast on this post, and takes it.');
    expect(within(dialog).getByRole('button', { name: 'Set face down as Pipewrench' })).toBeInTheDocument();
    /* Only the cards cast on a post: no Use (Shield), no set card (Snare, Pass, Dud), no card beyond a post (Spark). */
    expect(within(dialog).getAllByRole('radio').map((r) => r.getAttribute('aria-label'))).toEqual(['Blot']);
    expect(within(post(2)).queryByRole('button', { name: /face down on post/u })).toBeNull();
  });

  test('a set card that waits for a match says what it matches, not a card it names', async () => {
    const user = userEvent.setup();
    const played: Instance = { ...instance, cards: [...instance.cards, lure] };
    const w = world({ lure: 1 }, played);
    await open(w, played);
    const dialog = await armAndOpen(user, 'Lure', 'Set Lure face down on post 3', 3);
    expect(dialog.querySelector('[data-kb-sets]')).toHaveTextContent('Waits for a Salty card, up to common, to be cast on this post, and takes it.');
  });

  test('an untouched picker chooses nothing: Set waits, said in words the button is tied to, until the card\'s settings are accepted', async () => {
    const user = userEvent.setup();
    const w = world();
    const setCard = vi.spyOn(w.fake, 'setCard');
    await open(w);
    const dialog = await armAndOpen(user, 'Snare', 'Set Snare face down on post 3', 3);
    expect(within(dialog).getByRole('radio', { name: 'Blot' })).not.toBeChecked();
    const button = within(dialog).getByRole('button', { name: 'Set face down as Pipewrench' });
    expect(button).toBeDisabled();
    const hint = document.getElementById(button.getAttribute('aria-describedby')!)!;
    expect(hint).toHaveTextContent('Choose the card\'s settings above to set it.');
    expect(hint).toHaveAttribute('role', 'status');
    await user.click(within(dialog).getByRole('radio', { name: 'Blot' }).closest('label')!);
    expect(button).toBeEnabled();
    expect(button.getAttribute('aria-describedby')).toBeNull();
    await user.click(button);
    await waitFor(() => expect(setCard).toHaveBeenCalledWith('snare', w.pipe, expect.any(String), { card: 'blot' }));
  });

  test('says its trigger: a visit ends', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    const dialog = await armAndOpen(user, 'Pass', 'Set Pass face down on post 3', 3);
    expect(dialog.querySelector('[data-kb-sets]')).toHaveTextContent('Ends the next Mod Bot visit to this post when the visit starts.');
  });

  test('a Use has no Set choice', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    const dialog = await armAndOpen(user, 'Shield', 'Use Shield on post 3', 3);
    expect(within(dialog).queryByRole('radio', { name: 'Set face down' })).toBeNull();
    expect(dialog.querySelector('[data-kb-sets]')).toBeNull();
  });
});

describe('landing, asked as a Set', () => {
  test('a Move lands face down where its cast is not offered, and a cast set card without a configuration still lands', () => {
    const ctx = { postEffects: 8, cards: instance.cards };
    const target = { id: 'p', kind: 'post', currentPayload: { body: 'x' } } as never;
    expect(landing(spark, target, [], { ...ctx, faceDown: true }).ok).toBe(true);
    expect(landing(snare, target, [], ctx).ok).toBe(true);
  });
});

/**
 * A card whose settings cost Aura to play is set at the size that costs nothing (`CardRules.setAs`, docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 5),
 * so the form asks for no settings while it sets one.
 */
describe('a card with setAs', () => {
  const sizeOf = (c: unknown) => (c as { size?: number } | undefined)?.size ?? 1;
  const sized: CardRules = { ...blot, key: 'sized', name: 'Sized', validateConfig: (c) => (sizeOf(c) <= 3 ? ok({ size: sizeOf(c) }) : refuse('a size up to 3')), setAs: () => ({ size: 1 }), setPhrase: (c) => `size ${sizeOf(c)}` };
  /** As `sized`, with no default its validator takes. */
  const picky: CardRules = { ...sized, key: 'picky', name: 'Picky', setPhrase: undefined, validateConfig: (c) => ((c as { size?: number } | undefined)?.size === undefined ? refuse('choose a size') : ok(c)) };
  /** As `sized`, and never cast on a post, so its form there only sets it. */
  const setOnly: CardRules = { ...sized, key: 'set-only', name: 'Set Only', setPhrase: undefined, reaches: ['character'], canApply: spark.canApply };
  const Size = ({ config, onChange, id }: ConfigFormProps) => (
    <fieldset>
      <legend>Size</legend>
      {[2, 3, 9].map((size) => <label key={size}><input type="radio" name={`${id}-size`} aria-label={`Size ${size}`} checked={config?.size === size} onChange={() => onChange({ size })} /></label>)}
    </fieldset>
  );
  /** As `Size`, putting its default in as it mounts, as the instance's card forms do. */
  const Defaulted = (p: ConfigFormProps) => { useEffect(() => { if (p.config?.size === undefined) p.onChange({ size: 2 }); }, []); return <Size {...p} />; };
  const played: Instance = { ...instance, cards: [...instance.cards, sized, picky, setOnly] };
  async function form(card: CardRules, Config = Size) {
    const user = userEvent.setup();
    const w = world({ [card.key]: 1 }, played);
    const ui: CardUi[] = [...cards, ...[sized, picky, setOnly].map((c) => ({ key: c.key, art: art('gray'), summary: 'x', lasts: () => 'Until it ends', effect: () => `${c.name}.`, ConfigForm: Config }))];
    renderIn(w.fake, <Frame><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}`, instance: played, cards: ui, settings: { postMaxLength: 1000 } });
    await screen.findByRole('article', { name: /^Post 4 /u });
    await screen.findByRole('button', { name: /^Hand, \d+ postcards?/u });
    const dialog = await armAndOpen(user, card.name, `${card === setOnly ? 'Set' : 'Play'} ${card.name}${card === setOnly ? ' face down' : ''} on post 3`, 3);
    const press = async (name: string, on = dialog) => { await user.click(within(on).getByRole('radio', { name }).closest('label')!); };
    return { user, w, dialog, press };
  }

  test('asks for no settings while it is set, and has the choice kept at Play it now', async () => {
    const { dialog, press } = await form(sized);
    await press('Size 3');
    await press('Set face down');
    expect(within(dialog).queryByRole('group', { name: 'Size' })).toBeNull();
    await press('Play it now');
    expect(within(dialog).getByRole('radio', { name: 'Size 3' })).toBeChecked();
  });

  test('is set though the choice behind the hidden form is not accepted: nothing of it is sent', async () => {
    const { user, w, dialog, press } = await form(sized);
    const setCard = vi.spyOn(w.fake, 'setCard');
    await press('Size 9');
    await press('Set face down');
    expect(within(dialog).queryByText('Choose the card\'s settings above to set it.')).toBeNull();
    await user.click(within(dialog).getByRole('button', { name: 'Set face down as Pipewrench' }));
    await waitFor(() => expect(setCard).toHaveBeenCalledWith('sized', w.pipe, expect.any(String), {}));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  test('sends a choice it accepts as it is held, for the rules to set', async () => {
    const { user, w, dialog, press } = await form(sized);
    const setCard = vi.spyOn(w.fake, 'setCard');
    await press('Size 3');
    await press('Set face down');
    await user.click(within(dialog).getByRole('button', { name: 'Set face down as Pipewrench' }));
    await waitFor(() => expect(setCard).toHaveBeenCalledWith('sized', w.pipe, expect.any(String), { size: 3 }));
  });

  test.each(['Size 3', 'Size 9'])('says the phrase of the configuration it is set with, whatever was chosen (%s)', async (name) => {
    const { dialog, press } = await form(sized);
    await press(name);
    await press('Set face down');
    expect(dialog.querySelector('[data-kb-sets]')).toHaveTextContent('size 1');
  });

  test('asks the rules about the conditions with what it would send, so a passage is refused beside its field', async () => {
    const { user, dialog, press } = await form(sized);
    await press('Size 9');
    await press('Set face down');
    await user.click(within(dialog).getByRole('button', { name: /^Only when/u }));
    await user.type(within(dialog).getByRole('textbox', { name: 'They quote…' }), 'not in there');
    expect(within(dialog).getByRole('group', { name: 'Only when' })).toHaveTextContent('that passage is not in this post\'s words'.replace(/^t/u, 'T'));
  });

  test('opened face down, a default its form puts in is no choice of the player\'s: nothing is kept', async () => {
    const first = await form(sized, Defaulted);
    const { user, w, press } = first;
    /* The choice is remembered on the armed card, so the next form opens face down. */
    await press('Set face down');
    await user.click(within(first.dialog).getByRole('button', { name: 'Cancel' }));
    await user.click(await within(post(3)).findByRole('button', { name: 'Set Sized face down on post 3' }));
    const dialog = await screen.findByRole('dialog', { name: 'Sized' });
    expect(within(dialog).getByRole('radio', { name: 'Set face down' })).toBeChecked();
    vi.spyOn(w.fake, 'playCard').mockResolvedValueOnce({ ok: false, error: 'the server says no' });
    await press('Play it now', dialog);
    await user.click(within(dialog).getByRole('button', { name: 'Play as Pipewrench' }));
    await within(dialog).findByRole('alert');
    expect(Object.keys(localStorage).filter((k) => k.startsWith('kb-draft:') && !k.includes(':press:'))).toEqual([]);
  });

  test('sends none of it with conditions either', async () => {
    const { user, w, dialog, press } = await form(sized);
    const setCard = vi.spyOn(w.fake, 'setCard');
    await press('Size 9');
    await press('Set face down');
    await user.click(within(dialog).getByRole('button', { name: /^Only when/u }));
    await user.type(within(dialog).getByRole('textbox', { name: 'They quote…' }), 'post');
    await user.click(within(dialog).getByRole('button', { name: 'Set face down as Pipewrench' }));
    await waitFor(() => expect(setCard).toHaveBeenCalledWith('sized', w.pipe, expect.any(String), {}, { passage: 'post' }));
  });

  test.each([
    ['a field the player can see', sized, true, (again: HTMLElement) => within(again).getByRole('textbox', { name: 'They say…' })],
    ['the way it is played, where there is no such field', sized, false, (again: HTMLElement) => within(again).getByRole('radio', { name: 'Set face down' })],
    ['the first button left, where there is no such choice', setOnly, false, (again: HTMLElement) => within(again).getByRole('button', { name: /^Only when/u })],
  ])('after Clear, focus goes to %s', async (_, card, conditions, where) => {
    const Typed = (p: ConfigFormProps) => <><Size {...p} /><input aria-label="Tag" /></>;
    const { user, w, dialog, press } = await form(card, Typed);
    vi.spyOn(w.fake, 'setCard').mockResolvedValueOnce({ ok: false, error: 'the server says no' });
    if (card !== setOnly) {
      await press('Size 3');
      await press('Set face down');
    }
    await user.click(within(dialog).getByRole('button', { name: /^Only when/u }));
    await user.type(within(dialog).getByRole('textbox', { name: 'They quote…' }), 'post');
    await user.click(within(dialog).getByRole('button', { name: 'Set face down as Pipewrench' }));
    await within(dialog).findByRole('alert');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await user.click(await within(post(3)).findByRole('button', { name: `Set ${card.name} face down on post 3` }));
    const again = await screen.findByRole('dialog', { name: card.name });
    if (conditions) await user.click(within(again).getByRole('button', { name: /^Only when/u }));
    await user.click(within(again).getByRole('button', { name: 'Clear' }));
    expect(where(again)).toHaveFocus();
  });

  test('keeps its form while set where its validator takes no default, since the set needs a choice', async () => {
    const { dialog, press } = await form(picky);
    await press('Set face down');
    expect(within(dialog).getByRole('group', { name: 'Size' })).toBeInTheDocument();
  });
});

test('a card with no setAs keeps its form while it is set', async () => {
  const user = userEvent.setup();
  const w = world();
  await open(w);
  const dialog = await armAndOpen(user, 'Blot', 'Play Blot on post 3', 3);
  await user.click(within(dialog).getByRole('radio', { name: 'Set face down' }).closest('label')!);
  expect(within(dialog).getByRole('group', { name: 'Ink color' })).toBeInTheDocument();
});
