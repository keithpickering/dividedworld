/**
 * A drawing that got no answer is never made twice unwarned (docs/plans/2026-12-24-one-press-plan.md, Task 6; issue #2646): the first drawing, which plays the card
 * (`CardUi.Compose`), and a drawing on a wall already there (`surface.draw`). The card's screens here are stand-ins that draw nothing and press what a screen
 * presses; the real ones say the engine's line (Compose.test.tsx). The rules are Graffiti's own, so a post holds one wall.
 */
import { act, cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Instance } from '../../../../engine/rules/types.ts';
import type { CardUi, ComposeProps, EffectProps } from '../../../../engine/ui/cards/types.ts';
import type { Answer } from '../../../../engine/ui/data/api.ts';
import type { Fake } from '../../../../engine/ui/data/fake.ts';
import { didNotGo, SAFE_AGAIN, SECOND_DRAWING, wentThrough } from '../../../../engine/ui/once-words.ts';
import { didNot, full, KEPT, noAnswer, SAFE, SECOND, went } from '../../../../engine/ui/cards/left-words.ts';
import { Frame } from '../../../../engine/ui/frame/Frame.tsx';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import { secondTab } from '../../../../engine/ui/test-tabs.ts';
import { buildWorld, renderIn } from '../../../../engine/ui/test-world.tsx';
import { instance } from '../../index.ts';
import { ui as graffitiUi } from '../../ui/cards/graffiti/ui.ts';

vi.mock('../../../../engine/ui/cards/Landing.tsx', () => ({ Landing: () => null }));

const ASK = 'Leave without tagging?';
const HEART = { stencil: 'heart', can: 'red', spot: 4 };
const STAR = { stencil: 'crown', can: 'teal', spot: 0 };
const NO_ANSWER = `${full(noAnswer('Graffiti'))} ${SAFE}`;

function Tag({ submit, cancel, hold, line, shut, children }: ComposeProps) {
  const [drawing, setDrawing] = useState<object | null>(null);
  const [answer, setAnswer] = useState<Answer<unknown> | null>(null);
  const draw = (d: object) => { setDrawing(d); setAnswer(null); hold(ASK, d); };
  return (
    <div data-testid="compose">
      {children}
      <button type="button" onClick={() => draw(HEART)}>Heart</button>
      <button type="button" onClick={() => draw(STAR)}>Star</button>
      <button type="button" onClick={() => void submit({}, drawing).then(setAnswer)}>Tag it</button>
      <button type="button" onClick={cancel}>Cancel drawing</button>
      <output aria-label="Shut">{shut ?? ''}</output>
      <output aria-label="Toolbar">{line ?? (answer && !answer.ok ? answer.error : '')}</output>
    </div>
  );
}

function Wall({ surface, plays, children }: EffectProps) {
  const [answer, setAnswer] = useState('');
  const draw = (d: object) => void surface!.draw(plays[0]!.id, hud, d, d).then((a) => setAnswer(a.ok ? 'drawn' : a.error));
  return (
    <div>
      {children}
      <button type="button" onClick={() => draw(HEART)}>Draw heart</button>
      <button type="button" onClick={() => draw(STAR)}>Draw star</button>
      <button type="button" onClick={() => void surface!.draw(plays[0]!.id, hud, { ...STAR, spot: 8 }, STAR).then((a) => setAnswer(a.ok ? 'drawn' : a.error))}>Draw star on a narrower screen</button>
      <output aria-label="Wall">{surface!.line ?? answer}</output>
      <output aria-label="Answer">{answer}</output>
    </div>
  );
}

const card: CardUi = { ...graffitiUi, Effect: Wall, Compose: Tag };
let hud = '';

function world(on: Instance = instance) {
  const fake = buildWorld({ postMaxLength: 1000 }, on);
  const me = fake.seed.account('me');
  const other = fake.seed.account('other');
  const pipe = fake.seed.character(me, 'Pipewrench', 'heel');
  const gloomba = fake.seed.character(other, 'Gloomba', 'heel');
  const { thread, act: p1 } = fake.seed.thread('general', gloomba, 'walls', 'the first post');
  fake.seed.cards(me, { graffiti: 2 });
  fake.signInAs(me);
  localStorage.setItem(`kb-hud-character:${me}`, pipe);
  hud = pipe;
  return { fake, me, pipe, thread, post: p1 };
}
type World = ReturnType<typeof world>;

async function open(w: World, api: Fake = w.fake, on: Instance = instance) {
  renderIn(api, <Frame><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}`, instance: on, cards: [card], settings: { postMaxLength: 1000, cardEconomy: (await w.fake.settings()).cardEconomy } });
  await screen.findByRole('article', { name: /^Post 1 /u });
}

const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 30)); });
const online = async () => { await act(async () => { window.dispatchEvent(new Event('online')); }); await settle(); };
const post1 = () => document.getElementById('post-1')!;
const toolbar = () => screen.getByRole('status', { name: 'Toolbar' });
const shut = () => screen.getByRole('status', { name: 'Shut' }).textContent;
const ALREADY = 'This post is already a wall. Draw on it instead.';
const wall = () => screen.getByRole('status', { name: 'Wall' });
const said = () => screen.getByRole('status', { name: 'Playing a card' });
const notices = () => [...document.querySelectorAll('.kb-toast-line')].map((n) => `${n.textContent}|${n.parentElement!.querySelector('.kb-toast-detail')?.textContent ?? ''}`);
const plays = async (w: World) => (await w.fake.postPlays([w.post])).plays.filter((a) => a.kind === 'card').length;
const held = async (w: World) => (await w.fake.myCards()).find((c) => c.card === 'graffiti')?.held ?? 0;

type User = ReturnType<typeof userEvent.setup>;
async function compose(user: User) {
  /* A compose left leaves its card armed: the mark is there, and pressing the card in the hand again would put it back. */
  if (within(post1()).queryByRole('button', { name: 'Play Graffiti on post 1' }) === null) {
    await user.click(await screen.findByRole('button', { name: /^Hand, \d postcards?/u }));
    await user.click(within(screen.getByRole('dialog', { name: 'Your hand' })).getAllByRole('button', { name: /^Graffiti, / })[0]!);
  }
  await user.click(await within(post1()).findByRole('button', { name: 'Play Graffiti on post 1' }));
  await screen.findByTestId('compose');
}
const press = async (user: User, name: string) => { await user.click(screen.getByRole('button', { name })); await settle(); };
/** Draw a heart and tag it, with its answer lost; `went` is whether the server played it. */
async function lose(w: World, user: User, landed: boolean) {
  await compose(user);
  await press(user, 'Heart');
  w.fake.seed.loseNextAnswer(landed);
  await press(user, 'Tag it');
}
async function leave(user: User) {
  await press(user, 'Cancel drawing');
  await user.click(within(screen.getByRole('dialog', { name: 'Leave?' })).getByRole('button', { name: 'Leave' }));
}
function hold<K extends 'settle' | 'playCard' | 'draw'>(fake: Fake, name: K) {
  const real = fake[name].bind(fake) as (...a: unknown[]) => Promise<unknown>;
  let release!: () => void;
  const gate = new Promise<void>((r) => { release = r; });
  vi.spyOn(fake, name).mockImplementationOnce((async (...a: unknown[]) => { await gate; return real(...a); }) as never);
  return () => release();
}

beforeEach(() => { localStorage.clear(); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const WHEN = [['landed', true], ['did not land', false]] as const;

describe('the first drawing, which plays the card', () => {
  it('with no answer says that playing again is safe, and keeps the drawing', async () => {
    const w = world(); const user = userEvent.setup(); await open(w);
    await lose(w, user, true);
    expect(toolbar()).toHaveTextContent(NO_ANSWER);
    expect(screen.getByTestId('compose')).toBeInTheDocument();
  });

  it.each(WHEN)('the same drawing pressed again is one play, when the first %s', async (_w, landed) => {
    const w = world(); const user = userEvent.setup(); await open(w);
    await lose(w, user, landed);
    await press(user, 'Tag it');
    await waitFor(() => expect(screen.queryByTestId('compose')).toBeNull());
    expect(said()).toHaveTextContent('Played Graffiti on Gloomba\'s post #1.');
    expect(await plays(w)).toBe(1);
    expect(await held(w)).toBe(1);
  });

  it('a drawing changed after the first landed says it went through where the post takes no second one, and sends nothing', async () => {
    const w = world(); const user = userEvent.setup(); await open(w);
    const sends = vi.spyOn(w.fake, 'playCard');
    await lose(w, user, true);
    await press(user, 'Star');
    await press(user, 'Tag it');
    expect(toolbar()).toHaveTextContent(`${full(went('Graffiti'))} ${KEPT}`);
    expect(shut()).toBe(ALREADY);
    expect(sends).toHaveBeenCalledTimes(1);
    expect(await plays(w)).toBe(1);
    /* Changed again, it still cannot be played; the wall ended, it can. */
    await press(user, 'Heart');
    expect(toolbar()).toHaveTextContent('');
    expect(shut()).toBe(ALREADY);
    await press(user, 'Cancel drawing');
    await user.click(within(screen.getByRole('dialog', { name: 'Leave?' })).getByRole('button', { name: 'Leave' }));
    expect(screen.queryByTestId('compose')).toBeNull();
  });

  it('a compose shut by a play that landed opens again once an admin has ended that wall', async () => {
    const w = world(); const user = userEvent.setup(); await open(w);
    await lose(w, user, true);
    await press(user, 'Star');
    await online();
    expect(shut()).toBe(ALREADY);
    w.fake.seed.admin(w.me);
    const first = (await w.fake.postPlays([w.post])).plays.find((a) => a.kind === 'card')!.id;
    await act(async () => { expect((await w.fake.reverseCard(first)).ok).toBe(true); });
    await waitFor(() => expect(shut()).toBe(''));
  });

  it.each([['the page asks', online], ['it is pressed', async (user: User) => { await press(user, 'Tag it'); }]] as const)('a drawing changed after the first landed is told of it though the post cannot be read, when %s', async (_w, then) => {
    const w = world(); const user = userEvent.setup(); await open(w);
    const sends = vi.spyOn(w.fake, 'playCard');
    await lose(w, user, true);
    await press(user, 'Star');
    vi.spyOn(w.fake, 'postPlays').mockRejectedValue(new Error('offline'));
    await then(user);
    expect(toolbar()).toHaveTextContent(`${full(went('Graffiti'))} ${KEPT}`);
    expect(shut()).toBe('');
    expect(sends).toHaveBeenCalledTimes(1);
  });

  it('a drawing changed after the first landed, where an admin has ended that wall, says so and sends it only when pressed again', async () => {
    const w = world(); const user = userEvent.setup(); await open(w);
    await lose(w, user, true);
    w.fake.seed.admin(w.me);
    const first = (await w.fake.postPlays([w.post])).plays.find((a) => a.kind === 'card')!.id;
    await act(async () => { expect((await w.fake.reverseCard(first)).ok).toBe(true); });
    await press(user, 'Star');
    await press(user, 'Tag it');
    expect(toolbar()).toHaveTextContent(SECOND);
    expect(shut()).toBe('');
    expect(await held(w)).toBe(1);
    await press(user, 'Tag it');
    await waitFor(() => expect(screen.queryByTestId('compose')).toBeNull());
    expect(await held(w)).toBe(0);
  });

  it.each(WHEN)('a compose closed and opened again while the first is asked after sends once, when the first %s', async (_w, landed) => {
    const w = world(); const user = userEvent.setup();
    /* A page that has not heard of the play, so the post still offers the card. */
    vi.spyOn(w.fake, 'subscribeThread').mockReturnValue(() => {});
    await open(w);
    await lose(w, user, landed);
    await leave(user);
    const go = hold(w.fake, 'settle');
    const sends = vi.spyOn(w.fake, 'playCard');
    await online();
    await compose(user);
    await press(user, 'Heart');
    await press(user, 'Tag it');
    await act(async () => { go(); });
    await settle();
    expect(await plays(w)).toBe(1);
    expect(sends).toHaveBeenCalledTimes(landed ? 0 : 1);
  });

  it.each(WHEN)('after a reload the line is there and the card is played once, when the first %s', async (_w, landed) => {
    const w = world(); const user = userEvent.setup(); await open(w);
    await lose(w, user, landed);
    cleanup();
    /* A later page life: its own api object on the same device. Its asking on load waits, so the screen is pressed first. */
    const later = { ...w.fake };
    const go = hold(later, 'settle');
    await open(w, later);
    if (landed) {
      await act(async () => { go(); });
      await waitFor(() => expect(notices()).toEqual([`${went('Graffiti')}|`]));
      expect(await plays(w)).toBe(1);
      return;
    }
    await compose(user);
    expect(toolbar()).toHaveTextContent(NO_ANSWER);
    await press(user, 'Heart');
    await press(user, 'Tag it');
    await act(async () => { go(); });
    await settle();
    expect(await plays(w)).toBe(1);
  });

  it('a sign-out leaves no notice and nothing said, though the answer comes after', async () => {
    const w = world(); const user = userEvent.setup(); await open(w);
    await lose(w, user, true);
    await leave(user);
    const go = hold(w.fake, 'settle');
    await online();
    await act(async () => { await w.fake.signOut(); });
    await act(async () => { go(); });
    await settle();
    expect(notices()).toEqual([]);
  });

  it('asked by the page with the compose open, a landed drawing unchanged finishes as a play that answered', async () => {
    const w = world(); const user = userEvent.setup(); await open(w);
    await lose(w, user, true);
    await online();
    await waitFor(() => expect(screen.queryByTestId('compose')).toBeNull());
    expect(said()).toHaveTextContent('Played Graffiti');
    expect(await held(w)).toBe(1);
    expect(await plays(w)).toBe(1);
  });

  it('asked by the page, a landed drawing that was changed since is said on the compose', async () => {
    const w = world(); const user = userEvent.setup(); await open(w);
    await lose(w, user, true);
    await press(user, 'Star');
    await online();
    expect(toolbar()).toHaveTextContent(`${full(went('Graffiti'))} ${KEPT}`);
    expect(screen.getByTestId('compose')).toBeInTheDocument();
  });

  it('played in another tab that learns it never landed, it is said here too, and nothing is sent', async () => {
    const w = world(); const user = userEvent.setup(); await open(w);
    await lose(w, user, false);
    const tab = secondTab(w.fake, w.me);
    await open(w, tab.page);
    await compose(user);
    await press(user, 'Heart');
    await tab.loses();
    expect(toolbar()).toHaveTextContent(NO_ANSWER);
    const sends = vi.spyOn(tab.page, 'playCard');
    await tab.learns();
    expect(toolbar()).toHaveTextContent(`${full(didNot('Graffiti'))} ${KEPT}`);
    expect(sends).not.toHaveBeenCalled();
  });

  it('asked by the page, a drawing that never landed says so, and that the drawing is kept', async () => {
    const w = world(); const user = userEvent.setup(); await open(w);
    await lose(w, user, false);
    await online();
    expect(toolbar()).toHaveTextContent(`Your Graffiti didn't go through. ${KEPT}`);
    /* The line read out by itself does not go on saying that no answer came. */
    expect(said()).not.toHaveTextContent('No answer came back');
    expect(await plays(w)).toBe(0);
  });

  it('says a play is on its way until it is answered', async () => {
    const w = world(); const user = userEvent.setup(); await open(w);
    await compose(user);
    await press(user, 'Heart');
    const go = hold(w.fake, 'playCard');
    await press(user, 'Tag it');
    expect(document.body).toHaveTextContent('Your play is on its way.');
    await act(async () => { go(); });
    await waitFor(() => expect(screen.queryByTestId('compose')).toBeNull());
    expect(document.body).not.toHaveTextContent('Your play is on its way.');
  });

  it('opened again with nothing drawn, a drawing the page finds never landed claims nothing is kept', async () => {
    const w = world(); const user = userEvent.setup(); await open(w);
    const settle = vi.spyOn(w.fake, 'settle').mockResolvedValue({ ok: false, error: 'offline', uncertain: true });
    await lose(w, user, false);
    await leave(user);
    await compose(user);
    settle.mockRestore();
    await online();
    expect(toolbar()).toHaveTextContent(`Your Graffiti didn't go through.`);
    expect(toolbar()).not.toHaveTextContent(KEPT);
  });

  it.each(WHEN)('left with no answer, the page tells what came of it and claims nothing is kept, when it %s', async (_w, landed) => {
    const w = world(); const user = userEvent.setup(); await open(w);
    await lose(w, user, landed);
    await leave(user);
    await online();
    expect(notices()).toEqual([landed ? 'Your Graffiti went through|' : 'Your Graffiti didn\'t go through|']);
  });
});

describe('a drawing on a wall already there', () => {
  async function walled(on: Instance = instance) {
    const w = world(); const user = userEvent.setup();
    const made = await w.fake.playCard('graffiti', w.pipe, w.post, {}, '', undefined, undefined, HEART);
    expect(made.ok).toBe(true);
    await open(w, w.fake, on);
    await screen.findByRole('button', { name: 'Draw heart' });
    return { w, user, sends: vi.spyOn(w.fake, 'draw') };
  }
  const draws = async (w: World) => {
    const play = (await w.fake.postPlays([w.post])).plays.find((a) => a.kind === 'card')!.id;
    return (await w.fake.surfaceActs(play))!.acts.filter((a) => a.kind === 'draw').length;
  };
  async function loseDraw(w: World, user: User, landed: boolean) {
    w.fake.seed.loseNextAnswer(landed);
    await press(user, 'Draw star');
  }

  it('a wall that is full by now is only asked about, and the drawing is said not to have gone', async () => {
    /* The screen reads a smaller limit than the wall was painted under, as after an admin lowers it. */
    const limit: Record<string, number> = { ...instance.settings.cardSettings };
    const { w, user, sends } = await walled({ ...instance, settings: { ...instance.settings, cardSettings: limit } });
    await loseDraw(w, user, false);
    limit['graffiti.limit'] = 1;
    await press(user, 'Draw star');
    expect(wall()).toHaveTextContent(`Your drawing didn't go through. The wall is full.`);
    expect(sends).toHaveBeenCalledTimes(1);
  });

  it.each(WHEN)('the same drawing pressed again is one draw, when the first %s', async (_w, landed) => {
    const { w, user, sends } = await walled();
    await loseDraw(w, user, landed);
    expect(wall().textContent).toBe(SAFE_AGAIN);
    await press(user, 'Draw star');
    await waitFor(() => expect(wall()).toHaveTextContent('drawn'));
    expect(await draws(w)).toBe(2);
    expect(sends).toHaveBeenCalledTimes(landed ? 1 : 2);
  });

  it('the same drawing measured on another screen size is still the same one', async () => {
    const { w, user, sends } = await walled();
    await loseDraw(w, user, true);
    await press(user, 'Draw star on a narrower screen');
    await waitFor(() => expect(wall()).toHaveTextContent('drawn'));
    expect(sends).toHaveBeenCalledTimes(1);
    expect(await draws(w)).toBe(2);
  });

  it('pressed again while the first cannot be asked after, sends nothing and answers that trying again is safe', async () => {
    const { w, user, sends } = await walled();
    vi.spyOn(w.fake, 'settle').mockResolvedValue({ ok: false, error: 'offline', uncertain: true });
    await loseDraw(w, user, false);
    await press(user, 'Draw heart');
    expect(screen.getByRole('status', { name: 'Answer' }).textContent).toBe(SAFE_AGAIN);
    expect(sends).toHaveBeenCalledTimes(1);
  });

  it('a drawing changed after the first landed says so, and is sent only when pressed again', async () => {
    const { w, user } = await walled();
    await loseDraw(w, user, true);
    await press(user, 'Draw heart');
    expect(wall()).toHaveTextContent(SECOND_DRAWING);
    expect(await draws(w)).toBe(2);
    await press(user, 'Draw heart');
    expect(await draws(w)).toBe(3);
  });

  it.each(WHEN)('pressed again while the first is asked after, it is drawn once, when the first %s', async (_w, landed) => {
    const { w, user } = await walled();
    await loseDraw(w, user, landed);
    const go = hold(w.fake, 'settle');
    await online();
    await press(user, 'Draw star');
    await act(async () => { go(); });
    await settle();
    expect(await draws(w)).toBe(2);
  });

  it.each(WHEN)('after a reload it is drawn once, when the first %s', async (_w, landed) => {
    const { w, user } = await walled();
    await loseDraw(w, user, landed);
    cleanup();
    const later = { ...w.fake };
    const go = hold(later, 'settle');
    await open(w, later);
    await screen.findByRole('button', { name: 'Draw star' });
    expect(wall()).toHaveTextContent(SAFE_AGAIN);
    await press(user, 'Draw star');
    await act(async () => { go(); });
    await settle();
    expect(await draws(w)).toBe(2);
  });

  it.each(WHEN)('asked by the page, the line says what came of it until the next press, when it %s', async (_w, landed) => {
    const { w, user, sends } = await walled();
    await loseDraw(w, user, landed);
    await online();
    expect(wall().textContent).toBe(landed ? wentThrough('drawing') : didNotGo('drawing'));
    expect(sends).toHaveBeenCalledTimes(1);
    await press(user, 'Draw star');
    await waitFor(() => expect(wall()).toHaveTextContent('drawn'));
    expect(await draws(w)).toBe(2);
  });

  async function besideAnother(landed: boolean) {
    const { w, user } = await walled();
    await loseDraw(w, user, landed);
    const tab = secondTab(w.fake, w.me);
    await open(w, tab.page);
    await screen.findByRole('button', { name: 'Draw heart' });
    await tab.loses();
    expect(wall().textContent).toBe(SAFE_AGAIN);
    const sends = vi.spyOn(tab.page, 'draw');
    sends.mockClear();
    return { w, user, tab, sends };
  }

  it.each(WHEN)('made and learned of in another tab, it is said here too, when it %s', async (_w, landed) => {
    const { tab, sends } = await besideAnother(landed);
    await tab.learns();
    expect(wall().textContent).toBe(landed ? wentThrough('drawing') : didNotGo('drawing'));
    expect(sends).not.toHaveBeenCalled();
  });

  it('drawn again in another tab once the first came to nothing, it is said here to have gone through', async () => {
    const { w, tab, sends } = await besideAnother(false);
    const play = (await w.fake.postPlays([w.post])).plays.find((a) => a.kind === 'card')!.id;
    await tab.learns();
    sends.mockClear();
    await tab.pressesAgain(() => w.fake.draw(play, hud, STAR));
    expect(wall().textContent).toBe(wentThrough('drawing'));
    expect(await draws(w)).toBe(2);
  });

  it('learned in another tab to have landed, while this one cannot ask: the line stays, and pressing here draws no second one', async () => {
    const { w, user, tab, sends } = await besideAnother(true);
    vi.spyOn(tab.page, 'settle').mockResolvedValueOnce({ ok: false, error: 'lost', uncertain: true });
    await tab.learns();
    expect(wall().textContent).toBe(SAFE_AGAIN);
    await press(user, 'Draw star');
    await waitFor(() => expect(wall()).toHaveTextContent('drawn'));
    expect(sends).not.toHaveBeenCalled();
    expect(await draws(w)).toBe(2);
  });

  it('what the page found is not said to another account, or after a sign-out', async () => {
    const { w, user } = await walled();
    await loseDraw(w, user, true);
    await online();
    expect(wall().textContent).toBe(wentThrough('drawing'));
    await act(async () => { await w.fake.signOut(); });
    await settle();
    expect(screen.queryByText(wentThrough('drawing'))).toBeNull();
  });

  it('a sign-out leaves nothing said', async () => {
    const { w, user } = await walled();
    const go = hold(w.fake, 'draw');
    await press(user, 'Draw star');
    await act(async () => { await w.fake.signOut(); });
    await act(async () => { go(); });
    await settle();
    expect(screen.queryByText(SAFE_AGAIN)).toBeNull();
    expect(notices()).toEqual([]);
  });
});
