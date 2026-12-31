/** Playing a card that is played on the post (CardUi.Compose). Its world is test-play.tsx's; play.test.tsx's header says where a later play.tsx test goes. */
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { lazy, Profiler, useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { Frame } from '../frame/Frame.tsx';
import { buildWorld, renderIn } from '../test-world.tsx';
import { presses } from '../data/unanswered.ts';
import { PlayProvider } from './play.tsx';
import type { Answer } from '../data/api.ts';
import type { CardUi, ComposeProps } from './types.ts';
import { LoadedThread } from '../loaded.tsx';
import { CUE_WORLD, heard } from '../glass/cue-recorder.ts';
import { resetSound, setSoundPreference } from '../audio/sound.ts';
import { instance, cards, post, handButton, drawer, world, resetPlay, restorePlay } from './test-play.tsx';

/* The landing's host has its own tests (cards/Landing.test.tsx). Here none joins, so a play that arrives is drawn at once, as the store of landings says of a post with no host (landings.ts): this file holds what it is about, and its stub of the page's observer never says a post is framed. */
vi.mock('./Landing.tsx', () => ({ Landing: () => null }));

/* The sound cases hear what the mixer is asked to play (glass/cue-recorder.ts). */
vi.mock('../audio/mixer.ts', async (orig) => (await import('../glass/cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

beforeEach(resetPlay);
afterEach(restorePlay);

/*
 * A card whose play is made on the post itself (the graffiti plan's Task 5): `CardUi.Compose` mounts in the post's effect slot in place of the
 * play form. The card here draws nothing; its buttons stand for a stroke (`hold`), a play (`submit`) and a way out (`cancel`), and the engine
 * knows only what they say.
 */
describe('a card that is played on the post (CardUi.Compose)', () => {
  const taggerRules: CardRules = { key: 'tagger', name: 'Tagger', alignment: 'salty', rarity: 'common', playPrice: () => 0, canApply: (target, effects, _c, now) => landsOn({ key: 'tagger' }, target, effects, now), validateConfig: (config) => ok(config) };
  const ASK = 'Leave without tagging? Your drawing isn\'t saved.';
  let answered: Answer<unknown> | null = null;
  let seen: ComposeProps | null = null;
  function Draw(props: ComposeProps) {
    const { post, submit, cancel, hold, ready, children } = props;
    const [answer, setAnswer] = useState<Answer<unknown> | null>(null);
    const [strokes, setStrokes] = useState(0);
    seen = props;
    return (
      <div data-testid="compose" data-post={post.seq}>
        {children}
        <input aria-label="Tag name" />
        <button type="button" onClick={() => { setStrokes((n) => n + 1); hold(ASK); }}>Scribble</button>
        <output aria-label="Strokes">{strokes}</output>
        <button type="button" onClick={() => hold(null)}>Wipe</button>
        <button type="button" onClick={() => void submit({ color: '#ff2bd6' }, { strokes: 1 }).then((a) => { answered = a; setAnswer(a); })}>Tag it</button>
        <button type="button" onClick={cancel}>Cancel drawing</button>
        <button type="button" onClick={ready}>Screen is up</button>
        {answer && !answer.ok && <p role="alert">{answer.error}</p>}
      </div>
    );
  }
  const fx: CardUi[] = cards.map((c) => (c.key === 'whoops' ? { ...c, Effect: ({ children }) => <div data-testid="whoops-fx">{children}</div> } : c));
  const tagger: CardUi = { key: 'tagger', art: { color: '#ffb000', ink: '#140f03', canvas: '', mark: '', credit: 'Test' }, Compose: Draw, summary: 'x', lasts: () => 'Until it ends', effect: () => 'Tags a post.' };
  /* A second compose card that also reaches a character, so a reach ghost stands in a postbit beside the post's own ghost. */
  const sprayRules: CardRules = { ...taggerRules, key: 'spray', name: 'Spray', reaches: ['post', 'character'], canApply: (target, effects, _c, now) => landsOn({ key: 'spray', reaches: ['post', 'character'] }, target, effects, now) };
  const spray: CardUi = { ...tagger, key: 'spray' };
  const withTagger: Instance = { ...instance, cards: [...instance.cards, taggerRules, sprayRules] };
  async function onPost(sounds: Partial<typeof CUE_WORLD> = {}, played: CardUi = tagger) {
    const w = world(withTagger);
    w.fake.seed.cards(w.me, { whoops: 2, 'stick-around': 1, tagger: 2, spray: 1 });
    renderIn(w.fake, <Frame><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}`, instance: withTagger, cards: [...fx, played, spray], settings: { postMaxLength: 1000, cardEconomy: (await w.fake.settings()).cardEconomy }, ...sounds });
    await screen.findByRole('article', { name: /^Post 4 /u });
    await screen.findByRole('button', { name: /^Hand, \d postcards?/u });
    return w;
  }
  const armTagger = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(handButton());
    await user.click(within(drawer()).getAllByRole('button', { name: /^Tagger, / })[0]!);
  };
  beforeEach(() => { answered = null; seen = null; });

  test('pressing its ghost mark mounts Compose on that post, as a cast, and the play form does not open', async () => {
    const user = userEvent.setup();
    const w = await onPost();
    await armTagger(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    const compose = await within(post(2)).findByTestId('compose');
    expect(within(compose).getByText('x'.repeat(812))).toBeInTheDocument();
    expect(seen!.post.id).toBe(w.ids[1]);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('compose')).toBe(compose);
  });

  /* Issue #2772: the code of the card's own playing screen is gone, or its load failed. */
  test('a Compose whose code did not load leaves the page and the post, says so, and Cancel ends the play with nothing spent', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const Gone = lazy<(p: ComposeProps) => null>(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module: https://x.test/assets/Compose-abc.js')));
    const user = userEvent.setup();
    const w = await onPost({}, { ...tagger, Compose: Gone });
    const played = vi.spyOn(w.fake, 'playCard');
    await armTagger(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    expect(await within(post(2)).findByText("This card didn't load. Reload the page to play it.")).toBeInTheDocument();
    expect(within(post(2)).getByText('x'.repeat(812))).toBeInTheDocument();
    expect(post(4)).toBeInTheDocument();
    await user.click(within(post(2)).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByText("This card didn't load. Reload the page to play it.")).toBeNull());
    expect(within(post(2)).getByText('x'.repeat(812))).toBeInTheDocument();
    expect(played).not.toHaveBeenCalled();
  });

  test('submit plays through playCard with the first draw, says it in the status, and closes the compose', async () => {
    const user = userEvent.setup();
    const w = await onPost();
    const played = vi.spyOn(w.fake, 'playCard');
    await armTagger(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    await user.click(await screen.findByRole('button', { name: 'Tag it' }));
    await waitFor(() => expect(played).toHaveBeenCalledWith('tagger', w.pipe, w.ids[1], { color: '#ff2bd6' }, '', undefined, undefined, { strokes: 1 }));
    await waitFor(() => expect(screen.queryByTestId('compose')).toBeNull());
    expect(screen.getByRole('status', { name: 'Playing a card' })).toHaveTextContent('Played Tagger on Gloomba\'s post #2.');
    expect(answered).toMatchObject({ ok: true });
  });

  test('a refusal comes back to Compose, which stays mounted with its drawing', async () => {
    const user = userEvent.setup();
    const w = await onPost();
    vi.spyOn(w.fake, 'playCard').mockResolvedValueOnce({ ok: false, error: 'the wall is full', field: 'first' });
    await armTagger(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    await user.click(await screen.findByRole('button', { name: 'Scribble' }));
    await user.click(screen.getByRole('button', { name: 'Tag it' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('the wall is full');
    expect(screen.getByTestId('compose')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Playing a card' })).toHaveTextContent('The wall is full.');
  });

  test('Esc with nothing drawn closes it at once, and the card stays armed', async () => {
    const user = userEvent.setup();
    await onPost();
    await armTagger(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    await screen.findByTestId('compose');
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('compose')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' })).toBeInTheDocument();
  });

  test('Esc with a drawing asks in the card\'s words first: Stay keeps it, Leave closes it', async () => {
    const user = userEvent.setup();
    await onPost();
    await armTagger(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    await user.click(await screen.findByRole('button', { name: 'Scribble' }));
    await user.keyboard('{Escape}');
    const ask = await screen.findByRole('dialog', { name: 'Leave?' });
    expect(within(ask).getByText(ASK)).toBeInTheDocument();
    await user.click(within(ask).getByRole('button', { name: 'Stay' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('compose')).toBeInTheDocument();
    await waitFor(() => expect(document.querySelector('[aria-modal="true"]')).toBeNull());
    await user.keyboard('{Escape}');
    await user.click(within(await screen.findByRole('dialog', { name: 'Leave?' })).getByRole('button', { name: 'Leave' }));
    expect(screen.queryByTestId('compose')).toBeNull();
  });

  test('Cancel and the armed card pressed again leave the same way, and a wiped drawing asks nothing', async () => {
    const user = userEvent.setup();
    await onPost();
    await armTagger(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    await user.click(await screen.findByRole('button', { name: 'Scribble' }));
    await user.click(screen.getByRole('button', { name: 'Cancel drawing' }));
    expect(within(await screen.findByRole('dialog', { name: 'Leave?' })).getByText(ASK)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Stay' }));
    await user.click(screen.getByRole('button', { name: 'Wipe' }));
    await user.click(screen.getByRole('button', { name: 'Cancel drawing' }));
    expect(screen.queryByTestId('compose')).toBeNull();
    expect(screen.queryByRole('dialog')).toBeNull();
    /* The card is put back from the hand: with a drawing held, that asks too, and Leave puts the card back as well. */
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    await user.click(await screen.findByRole('button', { name: 'Scribble' }));
    await user.click(handButton());
    await user.click(within(drawer()).getAllByRole('button', { name: /^Tagger, / })[0]!);
    await user.click(within(await screen.findByRole('dialog', { name: 'Leave?' })).getByRole('button', { name: 'Leave' }));
    expect(screen.queryByTestId('compose')).toBeNull();
    expect(within(post(2)).queryByRole('button', { name: 'Play Tagger on post 2' })).toBeNull();
  });

  test('arming another card while a compose holds work sounds nothing on the press or on Stay, and card.arm (in its flavor) once on Leave, with no card.disarm', async () => {
    resetSound();
    setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'all' });
    const user = userEvent.setup();
    await onPost(CUE_WORLD);
    const flavor = withTagger.cards.find((c) => c.key === 'spray')!.alignment;
    const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    const cards = () => heard().filter((k) => k.startsWith('card.'));
    await armTagger(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    await user.click(await screen.findByRole('button', { name: 'Scribble' }));
    await settle();
    /* What the first arming sounded is read off here, so the asserts below hear only what follows it. */
    cards();
    await user.click(handButton());
    await user.click(within(drawer()).getAllByRole('button', { name: /^Spray, / })[0]!);
    await screen.findByRole('dialog', { name: 'Leave?' });
    await settle();
    expect(cards()).toEqual([]);
    await user.click(screen.getByRole('button', { name: 'Stay' }));
    await settle();
    expect(cards()).toEqual([]);
    await user.click(handButton());
    await user.click(within(drawer()).getAllByRole('button', { name: /^Spray, / })[0]!);
    await user.click(within(await screen.findByRole('dialog', { name: 'Leave?' })).getByRole('button', { name: 'Leave' }));
    await settle();
    expect(cards()).toEqual([`card.arm:${flavor}`]);
  });


  test('a second card replaces the first compose, after the same ask: the other posts offer nothing while one is open', async () => {
    const user = userEvent.setup();
    await onPost();
    await armTagger(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    await user.click(await screen.findByRole('button', { name: 'Scribble' }));
    expect(within(post(4)).queryByRole('button', { name: 'Play Tagger on post 4' })).toBeNull();
    await user.click(handButton());
    await user.click(within(drawer()).getAllByRole('button', { name: /^Spray, / })[0]!);
    await user.click(within(await screen.findByRole('dialog', { name: 'Leave?' })).getByRole('button', { name: 'Leave' }));
    expect(within(post(2)).queryByTestId('compose')).toBeNull();
    await user.click(within(post(4)).getByRole('button', { name: 'Play Spray on post 4' }));
    expect(within(post(4)).getByTestId('compose')).toHaveAttribute('data-post', '4');
  });

  test('a drawing held asks the browser before the page is left, and nothing held does not', async () => {
    const user = userEvent.setup();
    await onPost();
    await armTagger(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    await screen.findByTestId('compose');
    const clean = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(clean);
    expect(clean.defaultPrevented).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Scribble' }));
    const held = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(held);
    expect(held.defaultPrevented).toBe(true);
  });

  test('a play landing on the post mid-compose keeps the compose and the card\'s own state', async () => {
    const user = userEvent.setup();
    const w = await onPost();
    await armTagger(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    await user.click(await screen.findByRole('button', { name: 'Scribble' }));
    await user.click(screen.getByRole('button', { name: 'Scribble' }));
    expect(screen.getByRole('status', { name: 'Strokes' })).toHaveTextContent('2');
    const compose = screen.getByTestId('compose');
    const under = seen!.under;
    expect(under).not.toBeNull();
    expect(within(post(2)).queryByTestId('whoops-fx')).toBeNull();
    expect(await w.fake.playCard('whoops', w.hooligan, w.ids[1]!, { color: '#ff2bd6' }, 'late')).toMatchObject({ ok: true });
    await within(post(2)).findByTestId('whoops-fx');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('compose')).toBe(compose);
    expect(screen.getByRole('status', { name: 'Strokes' })).toHaveTextContent('2');
    /* The body the card previews under is the same element, now inside the layer that landed. */
    expect(seen!.under).toBe(under);
    expect(within(post(2)).getByTestId('whoops-fx').contains(under)).toBe(true);
    expect(within(post(2)).getByTestId('compose').contains(within(post(2)).getByTestId('whoops-fx'))).toBe(true);
    /* Nothing about the landing ended the ask: the drawing is still held. */
    await user.keyboard('{Escape}');
    expect(within(await screen.findByRole('dialog', { name: 'Leave?' })).getByText(ASK)).toBeInTheDocument();
  });

  test('box is the post body\'s, not the slot\'s, and the body holds the post\'s words', async () => {
    const user = userEvent.setup();
    const rect = (w: number, h: number) => ({ width: w, height: h, top: 0, left: 0, right: w, bottom: h, x: 0, y: 0, toJSON: () => ({}) });
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      return this.parentElement?.classList.contains('kb-compose-body') ? rect(300, 120) : rect(999, 999);
    });
    await onPost();
    await armTagger(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    await screen.findByTestId('compose');
    await waitFor(() => expect(seen!.box).toEqual({ w: 300, h: 120 }));
    expect(seen!.under!.textContent).toContain('x'.repeat(812));
  });

  test('while a play is out the wait is said on the screen, where a sighted player sees it', async () => {
    const user = userEvent.setup();
    const w = await onPost();
    vi.spyOn(w.fake, 'playCard').mockImplementation(() => new Promise(() => undefined));
    await armTagger(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    await user.click(await screen.findByRole('button', { name: 'Tag it' }));
    await user.keyboard('{Escape}');
    expect(within(screen.getByTestId('compose').parentElement!).getByText('Your play is on its way.')).toBeVisible();
  });

  test('Esc is the compose\'s on a plain control, and the field\'s on an open disclosure or a list', async () => {
    const user = userEvent.setup();
    await onPost();
    await armTagger(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    const compose = await screen.findByTestId('compose');
    const open = document.createElement('button');
    open.setAttribute('aria-expanded', 'true');
    const wrapper = document.createElement('div');
    wrapper.setAttribute('aria-expanded', 'true');
    const inside = document.createElement('button');
    wrapper.append(inside);
    compose.append(open, wrapper);
    open.focus();
    await user.keyboard('{Escape}');
    expect(screen.getByTestId('compose')).toBeInTheDocument();
    /* An ancestor that is expanded does not keep Esc from a control inside it. */
    inside.focus();
    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('compose')).toBeNull());
  });

  test('when the ghost mark is gone and what opened the ask is gone too, Leave puts focus on the post', async () => {
    const user = userEvent.setup();
    const w = await onPost();
    await armTagger(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    await user.click(await screen.findByRole('button', { name: 'Scribble' }));
    /* Another Tagger lands on the post: it takes no more, so the mark goes. */
    expect(await w.fake.playCard('tagger', w.hooligan, w.ids[1]!, {}, '')).toMatchObject({ ok: true });
    await waitFor(() => expect(within(post(2)).queryByRole('button', { name: 'Play Tagger on post 2' })).toBeNull());
    await user.keyboard('{Escape}');
    await user.click(within(await screen.findByRole('dialog', { name: 'Leave?' })).getByRole('button', { name: 'Leave' }));
    await waitFor(() => expect(post(2)).toHaveFocus());
  });

  test('while a play is out Esc and Cancel ask nothing and end nothing, and a second submit is the same send', async () => {
    const user = userEvent.setup();
    const w = await onPost();
    let release: () => void = () => undefined;
    const real = w.fake.playCard.bind(w.fake);
    const played = vi.spyOn(w.fake, 'playCard').mockImplementation((...args) => new Promise((resolve) => { release = () => resolve(real(...args)); }));
    await armTagger(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    await user.click(await screen.findByRole('button', { name: 'Scribble' }));
    await user.click(screen.getByRole('button', { name: 'Tag it' }));
    await user.click(screen.getByRole('button', { name: 'Tag it' }));
    expect(played).toHaveBeenCalledTimes(1);
    await user.keyboard('{Escape}');
    await user.click(screen.getByRole('button', { name: 'Cancel drawing' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('compose')).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Playing a card' })).toHaveTextContent('Your play is on its way.');
    act(() => release());
    await waitFor(() => expect(screen.queryByTestId('compose')).toBeNull());
    expect(played).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status', { name: 'Playing a card' })).toHaveTextContent('Played Tagger on Gloomba\'s post #2.');
  });

  test('Esc typed in a field of the card is the field\'s, not the compose\'s', async () => {
    const user = userEvent.setup();
    await onPost();
    await armTagger(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    await user.click(await screen.findByRole('textbox', { name: 'Tag name' }));
    await user.keyboard('{Escape}');
    expect(screen.getByTestId('compose')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('the ask is described by its question and starts on Stay; Leave returns focus to the ghost mark, or to what opened the ask', async () => {
    const user = userEvent.setup();
    await onPost();
    await armTagger(user);
    const ghost = () => within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' });
    await user.click(ghost());
    await user.click(await screen.findByRole('button', { name: 'Scribble' }));
    await user.keyboard('{Escape}');
    const ask = await screen.findByRole('dialog', { name: 'Leave?' });
    expect(ask).toHaveAccessibleDescription(ASK);
    expect(within(ask).getByRole('button', { name: 'Stay' })).toHaveFocus();
    await user.click(within(ask).getByRole('button', { name: 'Leave' }));
    await waitFor(() => expect(ghost()).toHaveFocus());
    /* Put the card back with a drawing held: the ask returns focus to what opened it, the hand's card. */
    await user.click(ghost());
    await user.click(await screen.findByRole('button', { name: 'Scribble' }));
    await user.click(handButton());
    await user.click(within(drawer()).getAllByRole('button', { name: /^Tagger, / })[0]!);
    await user.click(within(await screen.findByRole('dialog', { name: 'Leave?' })).getByRole('button', { name: 'Leave' }));
    await waitFor(() => expect(within(drawer()).getAllByRole('button', { name: /^Tagger, / })[0]).toHaveFocus());
    expect(within(post(2)).queryByRole('button', { name: 'Play Tagger on post 2' })).toBeNull();
  });

  test('another account: an open compose is gone in the commit the account changes, and does not come back', async () => {
    const user = userEvent.setup();
    const w = await onPost();
    await armTagger(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    await user.click(await screen.findByRole('button', { name: 'Scribble' }));
    act(() => w.fake.signInAs(w.other));
    await waitFor(() => expect(screen.queryByTestId('compose')).toBeNull());
    act(() => w.fake.signInAs(w.me));
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Hand, / })).not.toBeNull());
    expect(screen.queryByTestId('compose')).toBeNull();
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload);
    expect(unload.defaultPrevented).toBe(false);
  });

  test('a link or Back while a drawing is held asks the same question: Stay keeps the page and the drawing, Leave goes on', async () => {
    const user = userEvent.setup();
    await onPost();
    await armTagger(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    await user.click(await screen.findByRole('button', { name: 'Scribble' }));
    const here = window.location.pathname;
    const link = [...document.querySelectorAll<HTMLAnchorElement>('a[href]')].find((l) => new URL(l.href).origin === window.location.origin && new URL(l.href).pathname !== here && !l.closest('[aria-hidden="true"]'))!;
    const to = new URL(link.href).pathname;
    await user.click(link);
    const ask = await screen.findByRole('dialog', { name: 'Leave?' });
    expect(within(ask).getByText(ASK)).toBeInTheDocument();
    expect(window.location.pathname).toBe(here);
    await user.click(within(ask).getByRole('button', { name: 'Stay' }));
    expect(window.location.pathname).toBe(here);
    expect(screen.getByTestId('compose')).toBeInTheDocument();
    /* Back is asked too: the address is put back while the reader answers. */
    const kept = window.history.state;
    window.history.replaceState(null, '', '/prev');
    window.history.pushState(kept, '', here);
    window.history.back();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeNull());
    expect(window.location.pathname).toBe(here);
    await user.click(screen.getByRole('button', { name: 'Stay' }));
    await user.click(link);
    await user.click(within(await screen.findByRole('dialog', { name: 'Leave?' })).getByRole('button', { name: 'Leave' }));
    await waitFor(() => expect(window.location.pathname).toBe(to));
    expect(screen.queryByTestId('compose')).toBeNull();
  });

  test('with nothing held, a link goes at once', async () => {
    const user = userEvent.setup();
    await onPost();
    await armTagger(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
    await screen.findByTestId('compose');
    const here = window.location.pathname;
    const link = [...document.querySelectorAll<HTMLAnchorElement>('a[href]')].find((l) => new URL(l.href).origin === window.location.origin && new URL(l.href).pathname !== here && !l.closest('[aria-hidden="true"]'))!;
    await user.click(link);
    expect(screen.queryByRole('dialog')).toBeNull();
    await waitFor(() => expect(window.location.pathname).toBe(new URL(link.href).pathname));
  });

  test('an armed Compose card shows exactly one ghost on one\'s own post, named for the cast', async () => {
    const user = userEvent.setup();
    await onPost();
    await armTagger(user);
    expect(within(post(3)).getAllByRole('button', { name: /Tagger/ })).toHaveLength(1);
    expect(within(post(3)).getByRole('button', { name: 'Play Tagger on post 3' })).toBeInTheDocument();
    expect(within(post(2)).getAllByRole('button', { name: /Tagger/ })).toHaveLength(1);
  });

  /* Playing: the post that is picked keeps its ghost, pressed, and no other post or character offers the card while it is open (the graffiti face-up design, section 3). */
  const armSpray = async (user: ReturnType<typeof userEvent.setup>) => {
    await user.click(handButton());
    await user.click(within(drawer()).getAllByRole('button', { name: /^Spray, / })[0]!);
  };
  const reachGhost = () => screen.queryAllByRole('button', { name: /^Play Spray on / }).filter((b) => b.hasAttribute('data-kb-reach'));

  test('opening a compose hides the ghost on another post and a reach ghost, and keeps its own, pressed', async () => {
    const user = userEvent.setup();
    await onPost();
    await armSpray(user);
    expect(within(post(4)).getByRole('button', { name: 'Play Spray on post 4' })).toBeInTheDocument();
    expect(reachGhost().length).toBeGreaterThan(0);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Spray on post 2' }));
    await screen.findByTestId('compose');
    expect(within(post(2)).getByRole('button', { name: 'Play Spray on post 2' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(post(4)).queryByRole('button', { name: 'Play Spray on post 4' })).toBeNull();
    expect(reachGhost()).toHaveLength(0);
  });

  test('Esc ends the compose, brings the other ghosts back, and the card is still armed', async () => {
    const user = userEvent.setup();
    await onPost();
    await armSpray(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Spray on post 2' }));
    await screen.findByTestId('compose');
    await user.keyboard('{Escape}');
    expect(screen.queryByTestId('compose')).toBeNull();
    expect(within(post(4)).getByRole('button', { name: 'Play Spray on post 4' })).toBeInTheDocument();
    expect(reachGhost().length).toBeGreaterThan(0);
    expect(within(post(2)).getByRole('button', { name: 'Play Spray on post 2' })).toHaveAttribute('aria-pressed', 'false');
  });

  test('landing the play clears the armed card', async () => {
    const user = userEvent.setup();
    await onPost();
    await armSpray(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Spray on post 2' }));
    await user.click(await screen.findByRole('button', { name: 'Tag it' }));
    await waitFor(() => expect(screen.queryByTestId('compose')).toBeNull());
    expect(within(post(4)).queryByRole('button', { name: 'Play Spray on post 4' })).toBeNull();
    expect(screen.getByRole('status', { name: 'Playing a card' })).toHaveTextContent('Played Spray');
  });

  describe('opening a compose brings the post into view', () => {
    const body = (seq: number) => post(seq).querySelector<HTMLElement>('.kb-act-main')!;
    const boxAt = (seq: number, top: number, height = 200) => { body(seq).getBoundingClientRect = () => ({ top, bottom: top + height, left: 0, right: 300, width: 300, height, x: 0, y: top, toJSON: () => ({}) }); };
    const topAt = (seq: number, top: number) => boxAt(seq, top);
    /* The measure waits a frame, for the card's own screen to have mounted and set its scroll padding. */
    const frame = () => act(async () => { await new Promise((done) => requestAnimationFrame(() => done(null))); });
    const open = async (user: ReturnType<typeof userEvent.setup>, seq = 2) => {
      await armTagger(user);
      await user.click(within(post(seq)).getByRole('button', { name: `Play Tagger on post ${seq}` }));
      await screen.findByTestId('compose');
      await frame();
    };
    beforeEach(() => {
      vi.stubGlobal('innerHeight', 800);
      document.documentElement.style.scrollPaddingTop = '60px';
      document.documentElement.style.scrollPaddingBottom = '400px';
    });
    afterEach(() => {
      vi.unstubAllGlobals();
      document.documentElement.removeAttribute('data-kb-motion');
      document.documentElement.style.removeProperty('scroll-padding-top');
      document.documentElement.style.removeProperty('scroll-padding-bottom');
    });

    test('a post whose top is off screen is scrolled to, at once', async () => {
      const user = userEvent.setup();
      await onPost();
      const scroll = vi.fn();
      body(2).scrollIntoView = scroll;
      topAt(2, -400);
      await open(user);
      expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' });
    });

    test('under reduced motion the scroll is instant', async () => {
      document.documentElement.setAttribute('data-kb-motion', 'reduce');
      const user = userEvent.setup();
      await onPost();
      const scroll = vi.fn();
      body(2).scrollIntoView = scroll;
      topAt(2, -400);
      await open(user);
      expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' });
    });

    test('a post wholly inside the clear area is not scrolled', async () => {
      const user = userEvent.setup();
      await onPost();
      const scroll = vi.fn();
      body(2).scrollIntoView = scroll;
      boxAt(2, 120, 200);
      await open(user);
      expect(scroll).not.toHaveBeenCalled();
    });

    test('a post whose top is on screen but whose bottom is behind the dock is scrolled to the top of the clear area', async () => {
      const user = userEvent.setup();
      await onPost();
      const scroll = vi.fn();
      body(2).scrollIntoView = scroll;
      boxAt(2, 300, 300);
      await open(user);
      expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' });
    });

    test('a post taller than the clear area whose top is already at its top is not scrolled again', async () => {
      const user = userEvent.setup();
      await onPost();
      const scroll = vi.fn();
      body(2).scrollIntoView = scroll;
      boxAt(2, 60, 900);
      await open(user);
      expect(scroll).not.toHaveBeenCalled();
    });

    test('a card whose screen mounts late says so, and the post is brought clear then, once the padding is set', async () => {
      const user = userEvent.setup();
      await onPost();
      const scroll = vi.fn();
      body(2).scrollIntoView = scroll;
      boxAt(2, 300, 300);
      /* The card's screen is not up yet (a lazy chunk): no padding, so the post, wholly in the window, is left where it is. */
      document.documentElement.style.scrollPaddingBottom = '0px';
      await open(user);
      expect(scroll).not.toHaveBeenCalled();
      document.documentElement.style.scrollPaddingBottom = '400px';
      await user.click(screen.getByRole('button', { name: 'Screen is up' }));
      await frame();
      expect(scroll).toHaveBeenCalledWith({ block: 'start', behavior: 'instant' });
      expect(scroll).toHaveBeenCalledTimes(1);
    });

    test('the measure is made after the card has set the scroll padding, and only once for one compose', async () => {
      const user = userEvent.setup();
      await onPost();
      const scroll = vi.fn();
      body(2).scrollIntoView = scroll;
      boxAt(2, 300, 300);
      await armTagger(user);
      await user.click(within(post(2)).getByRole('button', { name: 'Play Tagger on post 2' }));
      await screen.findByTestId('compose');
      await frame();
      expect(scroll).toHaveBeenCalledTimes(1);
      await frame();
      await user.keyboard('{Escape}');
      await frame();
      expect(scroll).toHaveBeenCalledTimes(1);
    });
  });
});

test('a press elsewhere on the page does not draw the play screen again', async () => {
  const fake = buildWorld();
  const me = fake.seed.account('me');
  fake.seed.character(me, 'Pipewrench', 'heel');
  fake.signInAs(me);
  const drawn = vi.fn();
  renderIn(fake, <Profiler id="play" onRender={drawn}><PlayProvider>words</PlayProvider></Profiler>);
  await act(async () => { await new Promise((r) => { setTimeout(r, 50); }); });
  drawn.mockClear();
  await act(async () => { await presses(fake).make(me, { kind: 'buy', about: 'machine', said: 'x', note: null }, async () => { fake.seed.loseNextAnswer(true); return fake.donate('nobody', 'd1', 10); }); });
  expect(presses(fake).unanswered(me, 'buy')).toHaveLength(1);
  expect(drawn).not.toHaveBeenCalled();
});
