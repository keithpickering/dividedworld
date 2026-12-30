/** Playing a card that replies: its play form. Its world is test-play.tsx's; play.test.tsx's header says where a later play.tsx test goes. */
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Instance } from '../../rules/types.ts';
import { testCutter } from '../test-world.tsx';
import type { CardUi } from './types.ts';
import { instance, cards, post, handButton, drawer, arm, world, open, resetPlay, restorePlay } from './test-play.tsx';

/* The landing's host has its own tests (cards/Landing.test.tsx). Here none joins, so a play that arrives is drawn at once, as the store of landings says of a post with no host (landings.ts): this file holds what it is about, and its stub of the page's observer never says a post is framed. */
vi.mock('./Landing.tsx', () => ({ Landing: () => null }));

beforeEach(resetPlay);
afterEach(restorePlay);

/* A card that carries a reply (Line Cutter's rule): the form holds an editor for the post written under the post played on, and the play waits for words in it. */
describe('the play form of a card that replies', () => {
  const replying: Instance = { ...instance, cards: [...instance.cards, testCutter] };
  const ui: CardUi[] = [...cards, { key: 'cutter', art: { color: '#e8a33d', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' }, summary: 'x', lasts: () => 'Until it ends', effect: () => 'Cuts a reply in under a post.' }];
  const REPLY = 'Excuse me, I was next.';
  async function setup() {
    const w = world(replying);
    w.fake.seed.cards(w.me, { whoops: 2, 'stick-around': 1, cutter: 2 });
    await open(w, ui, replying, 5);
    return w;
  }
  const armCutter = async (user: ReturnType<typeof userEvent.setup>, seq: number) => {
    await user.click(handButton());
    await user.click(within(drawer()).getByRole('button', { name: /^Cutter, /u }));
    await user.click(within(post(seq)).getByRole('button', { name: `Play Cutter on post ${seq}` }));
    return screen.findByRole('dialog', { name: 'Cutter' });
  };
  const play = (form: HTMLElement) => within(form).getByRole('button', { name: /^Play as Pipewrench/u });

  test('the editor, labeled "Your reply", is in the form of a card that replies and in no other', async () => {
    const user = userEvent.setup();
    const w = await setup();
    const form = await armCutter(user, 2);
    const editor = within(form).getByRole('textbox', { name: 'Your reply' });
    expect(editor).toHaveAccessibleDescription(/Posted with the card, right under that post\./u);
    expect(within(form).getByText('Posted with the card, right under that post.')).toBeInTheDocument();
    expect(within(form).getByRole('textbox', { name: 'Your message' })).toBeInTheDocument();
    /* The post's own bound: the editor counts against it. */
    expect(within(form).getByText('0 of 1000')).toBeInTheDocument();
  });

  test('another card\'s form has no editor', async () => {
    const user = userEvent.setup();
    await setup();
    await arm(user);
    await user.click(within(post(2)).getByRole('button', { name: 'Play Whoops! on post 2' }));
    const other = await screen.findByRole('dialog', { name: 'Whoops!' });
    expect(within(other).queryByRole('textbox', { name: 'Your reply' })).toBeNull();
    expect(within(other).getByRole('textbox', { name: 'Your message' })).toBeInTheDocument();
  });

  test('Play waits for a reply with a letter or a digit in it', async () => {
    const user = userEvent.setup();
    await setup();
    const form = await armCutter(user, 2);
    expect(play(form)).toBeDisabled();
    const editor = within(form).getByRole('textbox', { name: 'Your reply' });
    await user.type(editor, '  ... !?  ');
    expect(play(form)).toBeDisabled();
    await user.clear(editor);
    await user.type(editor, 'a1');
    expect(play(form)).toBeEnabled();
  });

  test('a reply longer than a post may be keeps Play disabled until it is cut back', async () => {
    const user = userEvent.setup();
    await setup();
    const form = await armCutter(user, 2);
    const editor = within(form).getByRole('textbox', { name: 'Your reply' });
    await user.click(editor);
    await user.paste('a'.repeat(1001));
    expect(play(form)).toBeDisabled();
    await user.keyboard('{Backspace}');
    expect(play(form)).toBeEnabled();
  });

  test('Ctrl+Enter in the editor plays only where Play is enabled: not on an empty reply, not on one that is too long', async () => {
    const user = userEvent.setup();
    const w = await setup();
    const sent = vi.spyOn(w.fake, 'playCard');
    const form = await armCutter(user, 2);
    const editor = within(form).getByRole('textbox', { name: 'Your reply' });
    await user.click(editor);
    await user.keyboard('{Control>}{Enter}{/Control}');
    await user.paste('a'.repeat(1001));
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(sent).not.toHaveBeenCalled();
    await user.keyboard('{Backspace}{Control>}{Enter}{/Control}');
    await waitFor(() => expect(sent).toHaveBeenCalledTimes(1));
  });

  test('the fake backend is given the words of the reply with the play, and the post is played on', async () => {
    const user = userEvent.setup();
    const w = await setup();
    const sent = vi.spyOn(w.fake, 'playCard');
    const form = await armCutter(user, 2);
    await user.type(within(form).getByRole('textbox', { name: 'Your reply' }), REPLY);
    await user.click(play(form));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(sent).toHaveBeenCalledTimes(1);
    expect(sent.mock.calls[0]![0]).toBe('cutter');
    expect(sent.mock.calls[0]![2]).toBe(w.ids[1]);
    expect(sent.mock.calls[0]![8]).toEqual({ body: REPLY });
    expect((await w.fake.postPlays([w.ids[1]!])).plays.map((a) => a.payload.card)).toEqual(['cutter']);
  });

  test('the framing the editor holds goes with the words', async () => {
    const user = userEvent.setup();
    const w = await setup();
    const sent = vi.spyOn(w.fake, 'playCard');
    const form = await armCutter(user, 2);
    const who = w.gloomba;
    await user.click(within(form).getByRole('textbox', { name: 'Your reply' }));
    await user.paste(`[quote user=${who}]said it[/quote]`);
    await user.click(play(form));
    await waitFor(() => expect(sent).toHaveBeenCalled());
    const reply = sent.mock.calls[0]![8] as { body: string; framing?: string[] };
    expect(reply.body).toBe(`[quote user=${who}]said it[/quote]`);
    expect(reply.framing).toEqual([who]);
  });

  test('it is only ever cast face up: no face-down choice, even on one\'s own post, where another card is asked how', async () => {
    const user = userEvent.setup();
    await setup();
    const form = await armCutter(user, 3);
    expect(within(form).queryByRole('group', { name: 'How to play it' })).toBeNull();
    expect(within(form).queryByRole('radio', { name: 'Set face down' })).toBeNull();
  });

  test('where another card is asked how to be played on one\'s own post, this one is not', async () => {
    const user = userEvent.setup();
    await setup();
    await arm(user);
    await user.click(within(post(3)).getByRole('button', { name: 'Play Whoops! on post 3' }));
    const asked = await screen.findByRole('dialog', { name: 'Whoops!' });
    expect(within(asked).getByRole('radio', { name: 'Set face down' })).toBeInTheDocument();
  });

  test('a card that may be set face down on one\'s own post names its ghost for the choice the form keeps: set face down once chosen, played again once it is switched back', async () => {
    const user = userEvent.setup();
    await setup();
    await arm(user);
    await user.click(within(post(3)).getByRole('button', { name: 'Play Whoops! on post 3' }));
    const asked = await screen.findByRole('dialog', { name: 'Whoops!' });
    await user.click(within(asked).getByRole('radio', { name: 'Set face down' }).closest('label')!);
    await user.click(within(asked).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Whoops!' })).toBeNull());
    expect(within(post(3)).getByRole('button', { name: 'Set Whoops! face down on post 3' })).toBeInTheDocument();
  });

  test('an answer lost after the play went through: the next press finds the play, the form closes, and the thread draws the reply under its post though no broadcast came', async () => {
    const user = userEvent.setup();
    const w = await setup();
    const form = await armCutter(user, 2);
    await user.type(within(form).getByRole('textbox', { name: 'Your reply' }), REPLY);
    w.fake.seed.loseNextAnswer(true);
    w.fake.broadcast.hold();
    await user.click(play(form));
    await waitFor(() => expect(form).toHaveTextContent('No answer came back for your Cutter.'));
    await user.click(play(form));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Cutter' })).toBeNull());
    const reply = await screen.findByRole('article', { name: /^Post 5 by Pipewrench, cut in under post 2$/u });
    expect(post(2).nextElementSibling).toBe(reply);
  });

  /** The next cast comes back caught: the play's Act as the server writes it, naming the set that caught it, with no reply made. */
  const caughtOnce = (w: Awaited<ReturnType<typeof setup>>) => {
    /* The fake wrote an ordinary play: its broadcast is held, so the screen hears only the caught Act it was answered with. */
    w.fake.broadcast.hold();
    const real = w.fake.playCard.bind(w.fake);
    return vi.spyOn(w.fake, 'playCard').mockImplementationOnce(async (...args) => {
      const answer = await real(...args);
      return answer.ok ? { ok: true, value: { ...answer.value, payload: { ...answer.value.payload, caught: 'a-set' } } } : answer;
    });
  };

  test('after a caught cast the play is finished: Play stays disabled and the notice stays until the reply is changed, so a second press cannot spend another card', async () => {
    const user = userEvent.setup();
    const w = await setup();
    const sent = caughtOnce(w);
    const form = await armCutter(user, 2);
    const editor = within(form).getByRole('textbox', { name: 'Your reply' });
    await user.type(editor, REPLY);
    await user.click(play(form));
    const notice = await within(form).findByRole('status', { name: 'What came of the play' });
    expect(notice).toHaveTextContent('Your reply was not posted.');
    expect(play(form)).toBeDisabled();
    await user.keyboard('{Control>}{Enter}{/Control}');
    expect(sent).toHaveBeenCalledTimes(1);
    expect(notice).toHaveTextContent('Your reply was not posted.');
    /* The player's own choice to try again, with another card: a change to the reply. */
    await user.type(editor, '!');
    expect(play(form)).toBeEnabled();
  });

  test('a caught cast tells the screen the play is over without closing the form: the card is no longer armed, and the post offers no play of it', async () => {
    const user = userEvent.setup();
    const w = await setup();
    caughtOnce(w);
    const form = await armCutter(user, 2);
    expect(within(post(1)).getByRole('button', { name: 'Play Cutter on post 1' })).toBeInTheDocument();
    await user.type(within(form).getByRole('textbox', { name: 'Your reply' }), REPLY);
    await user.click(play(form));
    await within(form).findByRole('status', { name: 'What came of the play' });
    await waitFor(() => expect(within(post(1)).queryByRole('button', { name: 'Play Cutter on post 1' })).toBeNull());
    expect(screen.getByRole('dialog', { name: 'Cutter' })).toBeInTheDocument();
  });

  test('a caught cast that spent the last card of its kind keeps Play disabled even after the reply is changed, and says so', async () => {
    const user = userEvent.setup();
    const w = await setup();
    w.fake.seed.cards(w.me, { cutter: 1 });
    caughtOnce(w);
    const form = await armCutter(user, 2);
    const editor = within(form).getByRole('textbox', { name: 'Your reply' });
    await user.type(editor, REPLY);
    await user.click(play(form));
    await within(form).findByRole('status', { name: 'What came of the play' });
    await user.type(editor, '!');
    expect(play(form)).toBeDisabled();
    expect(within(form).getByRole('status', { name: 'What came of the play' })).toHaveTextContent('You hold no more of this card, so it cannot be played again.');
  });

  test('a caught cast that spent the last card of its kind says at once both that it was caught and why Play is off', async () => {
    const user = userEvent.setup();
    const w = await setup();
    w.fake.seed.cards(w.me, { cutter: 1 });
    caughtOnce(w);
    const form = await armCutter(user, 2);
    await user.type(within(form).getByRole('textbox', { name: 'Your reply' }), REPLY);
    await user.click(play(form));
    const notice = await within(form).findByRole('status', { name: 'What came of the play' });
    await waitFor(() => expect(notice).toHaveTextContent(/^Caught by a trap\. It did nothing\. Your reply was not posted\. You hold no more of this card, so it cannot be played again\.$/u));
    expect(play(form)).toBeDisabled();
  });

  test('a caught cast with copies left does not say there are none', async () => {
    const user = userEvent.setup();
    const w = await setup();
    caughtOnce(w);
    const form = await armCutter(user, 2);
    await user.type(within(form).getByRole('textbox', { name: 'Your reply' }), REPLY);
    await user.click(play(form));
    const notice = await within(form).findByRole('status', { name: 'What came of the play' });
    await waitFor(() => expect(notice).toHaveTextContent(/^Caught by a trap\. It did nothing\. Your reply was not posted\.$/u));
  });

  test('a refusal says so in plain words and the reply is still in the editor', async () => {
    const user = userEvent.setup();
    const w = await setup();
    vi.spyOn(w.fake, 'playCard').mockResolvedValueOnce({ ok: false, error: 'a post carries one reply drawn under it at a time', field: 'target' });
    const form = await armCutter(user, 2);
    const editor = within(form).getByRole('textbox', { name: 'Your reply' });
    await user.type(editor, REPLY);
    await user.click(play(form));
    expect(await within(form).findByRole('alert')).toHaveTextContent('A post carries one reply drawn under it at a time.');
    expect(editor).toHaveValue(REPLY);
    expect(play(form)).toBeEnabled();
  });

  test('a cast a trap caught says, beside the caught words, that the reply was not posted, and keeps the reply for the player', async () => {
    const user = userEvent.setup();
    const w = await setup();
    const real = w.fake.playCard.bind(w.fake);
    /* The caught play's Act, as the server writes it: a card Act naming the set that caught it, with no reply made. */
    vi.spyOn(w.fake, 'playCard').mockImplementationOnce(async (...args) => {
      const answer = await real(...args);
      return answer.ok ? { ok: true, value: { ...answer.value, payload: { ...answer.value.payload, caught: 'a-set' } } } : answer;
    });
    const form = await armCutter(user, 2);
    const editor = within(form).getByRole('textbox', { name: 'Your reply' });
    await user.type(editor, REPLY);
    await user.click(play(form));
    expect(await within(form).findByRole('status', { name: 'What came of the play' })).toHaveTextContent('Caught by a trap. It did nothing. Your reply was not posted.');
    expect(screen.getByRole('dialog', { name: 'Cutter' })).toBeInTheDocument();
    expect(editor).toHaveValue(REPLY);
  });
});
