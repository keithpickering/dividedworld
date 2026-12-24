/** Playing a card: the play form once it is open, its price, its wallet and its ways out (the cards plan's Task 3 and its quality review). Its world is test-play.tsx's; play.test.tsx's header says where a later play.tsx test goes. */
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { isLive, landsOn, ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { LOST_ANSWER } from '../data/api.ts';
import { sentence } from '../glass/sentence.ts';
import { Frame } from '../frame/Frame.tsx';
import { usePlayer } from '../player.tsx';
import { usePlay } from './play.tsx';
import { renderIn } from '../test-world.tsx';
import { LoadedThread } from '../loaded.tsx';
import { CUE_WORLD, heard } from '../glass/cue-recorder.ts';
import { resetSound, setSoundPreference } from '../audio/sound.ts';
import { economy, whoopsRules, stickRules, instance, cards, post, handButton, drawer, here, arm, world, open, resetPlay, restorePlay } from './test-play.tsx';

/* The landing's host has its own tests (cards/Landing.test.tsx). Here none joins, so a play that arrives is drawn at once, as the store of landings says of a post with no host (landings.ts): this file holds what it is about, and its stub of the page's observer never says a post is framed. */
vi.mock('./Landing.tsx', () => ({ Landing: () => null }));

/* The sound cases hear what the mixer is asked to play (glass/cue-recorder.ts). */
vi.mock('../audio/mixer.ts', async (orig) => (await import('../glass/cue-recorder.ts')).wrapMixer(await orig<typeof import('../audio/mixer.ts')>()));

beforeEach(resetPlay);
afterEach(restorePlay);

describe('the play form', () => {
  const playHere = async (user: ReturnType<typeof userEvent.setup>, seq: number) => {
    await arm(user);
    await user.click(within(post(seq)).getByRole('button', { name: `Play Whoops! on post ${seq}` }));
    return screen.findByRole('dialog', { name: 'Whoops!' });
  };

  test('is the card\'s ink, the message with its count, the cost, the wallet after and the HUD character to play as', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    const form = await playHere(user, 2);
    expect(within(form).getByRole('radiogroup', { name: 'Ink color' })).toBeInTheDocument();
    expect(within(form).getByRole('radio', { name: 'Magenta' })).toBeChecked();
    const message = within(form).getByRole('textbox', { name: 'Your message' });
    expect(within(form).getByText('0 / 200')).toBeInTheDocument();
    await user.type(message, 'you dropped your ink');
    expect(within(form).getByText('20 / 200')).toBeInTheDocument();
    /* The board draws the count in the face's own figures; tabular ones are 4 to 5px wider at 21px, past the board match's tolerance on CI's browser. */
    expect(within(form).getByText('20 / 200')).not.toHaveClass('kb-num');
    /* Whoops! was paid for at the machine: the long post is what it costs now. */
    expect(within(form).getByText('Long post, +0.25 per 500 characters').closest('div')).toHaveTextContent('0.25');
    expect(within(form).getByText('To pay now').closest('div')).toHaveTextContent('0.25');
    expect(within(form).getByRole('img', { name: 'Wallet after playing: 4.37 of 6.00' })).toBeInTheDocument();
    expect(within(form).getByRole('link', { name: /Gloomba's post #2/u })).toHaveAttribute('href', `/t/${w.thread}?page=1#post-2`);
    expect(within(form).getByRole('button', { name: 'Play as Pipewrench' })).toBeEnabled();
    expect(within(form).getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
    expect(within(form).getByRole('button', { name: 'Close' })).toBeInTheDocument();
  });

  test('a use card that raises the cast says which card adds how much, where, and the total includes it', async () => {
    const user = userEvent.setup();
    const vibes: CardRules = { key: 'good-vibes', name: 'Good Vibes', alignment: 'sweet', rarity: 'uncommon', play: 'use', reaches: ['thread'], gimmick: { kind: 'price', flavors: ['salty'], add: 25 }, lasts: { unit: 'day', count: 1 }, playPrice: () => 0, validateConfig: (c) => ok(c), canApply: (t, e, _c, now) => landsOn({ key: 'good-vibes', reaches: ['thread'] }, t, e, now) };
    const served: Instance = { ...instance, cards: [...instance.cards, vibes] };
    const w = world(served);
    w.fake.seed.reach(w.gloomba, 'thread', w.thread, 'good-vibes', { ends: Date.now() + 86_400_000 });
    renderIn(w.fake, <Frame><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}`, instance: served, cards, settings: { postMaxLength: 1000, cardEconomy: (await w.fake.settings()).cardEconomy } });
    await screen.findByRole('article', { name: /^Post 4 /u });
    await screen.findByRole('button', { name: /^Hand, 3 postcards/u });
    const form = await playHere(user, 2);
    expect(within(form).getByText('Good Vibes adds 0.25 in this thread.')).toBeInTheDocument();
    expect(within(form).getByText('To pay now').closest('div')).toHaveTextContent('0.50');
    expect(within(form).getByRole('img', { name: 'Wallet after playing: 4.12 of 6.00' })).toBeInTheDocument();
  });

  test('a short post costs nothing more, and the form says so', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    const form = await playHere(user, 1);
    expect(within(form).getByText('To pay now').closest('div')).toHaveTextContent('0.00');
    expect(within(form).getByRole('img', { name: 'Wallet after playing: 4.62 of 6.00' })).toBeInTheDocument();
  });

  test('the message stops at 200 characters, counted as typed, and is plain text', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    const form = await playHere(user, 1);
    const message = within(form).getByRole('textbox', { name: 'Your message' });
    await user.click(message);
    await user.paste(`${'a'.repeat(190)}😀`.repeat(1) + 'b'.repeat(40));
    expect(message).toHaveValue(`${'a'.repeat(190)}😀${'b'.repeat(9)}`);
    expect(within(form).getByText('200 / 200')).toBeInTheDocument();
    await user.type(message, 'more');
    expect(within(form).getByText('200 / 200')).toBeInTheDocument();
  });

  /* #89 P2-2: the message's limit is said, not only drawn: the counter speaks politely as it nears the limit, never on every key. */
  test('pasting past 200 characters leaves 200 and says the limit; a key far from it says nothing', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    const form = await playHere(user, 1);
    const message = within(form).getByRole('textbox', { name: 'Your message' });
    const said = form.querySelector<HTMLElement>('[data-kb-count-said]');
    expect(said).not.toBeNull();
    expect(said).toHaveAttribute('aria-live', 'polite');
    await user.click(message);
    await user.type(message, 'hi');
    expect(said).toHaveTextContent('');
    await user.paste('x'.repeat(210));
    expect([...(message as HTMLTextAreaElement).value]).toHaveLength(200);
    expect(said).toHaveTextContent('200 of 200 characters: the message is full, and the rest was not kept.');
    expect(form.querySelector('[data-kb-count-said]')).toBe(said);
    /* Said again on a second paste past the limit: the region changes, so a screen reader hears it again. */
    const first = said!.textContent;
    await user.paste('y');
    expect(said).toHaveTextContent('200 of 200 characters: the message is full, and the rest was not kept.');
    expect(said!.textContent).not.toBe(first);
  });

  test('the counter speaks on entering its last 20 characters and on reaching the limit, takes back what stops being true, and says it again on a new crossing', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    const form = await playHere(user, 1);
    const message = within(form).getByRole('textbox', { name: 'Your message' });
    const said = form.querySelector<HTMLElement>('[data-kb-count-said]')!;
    await user.click(message);
    await user.paste('x'.repeat(179));
    expect(said).toBeEmptyDOMElement();
    await user.type(message, 'x');
    expect(said).toHaveTextContent('20 characters left.');
    await user.type(message, 'x'.repeat(20));
    expect(said).toHaveTextContent('200 of 200 characters: the message is full.');
    await user.type(message, '{Backspace}');
    expect(said).toBeEmptyDOMElement();
    await user.type(message, 'x');
    expect(said).toHaveTextContent('200 of 200 characters: the message is full.');
    await user.type(message, '{Backspace}'.repeat(30));
    expect(said).toBeEmptyDOMElement();
    await user.type(message, 'x'.repeat(10));
    expect(said).toHaveTextContent('20 characters left.');
  }, 20_000);

  test('the price shown is the price the server charges', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    const form = await playHere(user, 2);
    const shown = within(form).getByText('To pay now').closest('div')!.textContent!;
    await user.click(within(form).getByRole('button', { name: 'Play as Pipewrench' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const spent = 462 - (await w.fake.wallet()).balance;
    expect(shown).toContain((spent / 100).toFixed(2));
    expect(spent).toBe(25);
  });

  /* #86: the hand's postcards say their rules with the numbers the server prices with now, an admin's tuning included. */
  test('a number an admin has tuned is the one a hand\'s postcard says', async () => {
    const user = userEvent.setup();
    const w = world({ ...instance, settings: { ...instance.settings, economy: { ...economy, 'whoops.perLength': 150 } } });
    const saying = cards.map((c) => (c.key === 'whoops' ? { ...c, lasts: () => 'Until it ends', effect: (st: Instance['settings']) => `Splats a post for ${(st.economy['whoops.perLength']! / 100).toFixed(2)}.` } : c));
    await open(w, saying);
    await user.click(handButton());
    expect(within(drawer()).getAllByRole('button', { name: /^Whoops!, Salty, Cast, common postcard/u })[0]).toHaveAccessibleDescription(/Effect: Splats a post for 1\.50\.$/u);
  });

  /* #86: the server prices with the economy row an admin tunes; the form shows that price, not the compiled one. */
  test('a surcharge an admin has tuned is the one shown, and the one charged', async () => {
    const user = userEvent.setup();
    const tuned: Instance = { ...instance, settings: { ...instance.settings, economy: { ...economy, 'whoops.perLength': 40 } } };
    const w = world(tuned);
    await open(w);
    const form = await playHere(user, 2);
    expect(within(form).getByText('To pay now').closest('div')!.textContent).toContain('0.40');
    await user.click(within(form).getByRole('button', { name: 'Play as Pipewrench' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(462 - (await w.fake.wallet()).balance).toBe(40);
  });

  /* A card may price a play from the effects already on the post: the form hands the rules the same plays the server reads. */
  test('a card that prices from the plays already on the post is priced with them, in the surcharge row and the cost', async () => {
    const user = userEvent.setup();
    const reading: CardRules<{ color: string }> = { ...whoopsRules, playPrice: (_s, _t, _c, effects) => 100 * effects.filter((e) => e.card === 'whoops' && isLive(e)).length };
    const served: Instance = { ...instance, cards: [reading, stickRules] };
    const w = world(served);
    for (const layer of [1, 2]) w.fake.seed.card(w.gloomba, w.ids[1]!, 'whoops', { message: `layer ${layer}`, layer, config: { color: '#ff2bd6' } });
    await open(w, cards, served);
    const form = await playHere(user, 2);
    expect(within(form).getByText('To pay now').closest('div')!.textContent).toContain('2.00');
    expect(within(form).getByText('Long post, +0.25 per 500 characters').closest('div')!.textContent).toContain('2.00');
    await user.click(within(form).getByRole('button', { name: 'Play as Pipewrench' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(462 - (await w.fake.wallet()).balance).toBe(200);
  });

  test('on a post by another of the player\'s own characters it says so, and not on anyone else\'s', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    const own = await playHere(user, 3);
    expect(own).toHaveTextContent('You play both. It costs the same; your log will say so.');
    await user.click(within(own).getByRole('button', { name: 'Cancel' }));
    await user.click(within(post(1)).getByRole('button', { name: 'Play Whoops! on post 1' }));
    const theirs = await screen.findByRole('dialog', { name: 'Whoops!' });
    expect(theirs).not.toHaveTextContent('You play both');
  });

  test('a play on a staff post names it in lower case mid-sentence: "on the staff\'s post #1"', async () => {
    const user = userEvent.setup();
    const w = world();
    const sys = w.fake.seed.thread('announcements', null, 'Tally', 'the staff speak', { kind: 'post' });
    for (const i of [2, 3, 4]) w.fake.seed.post(sys.thread, null, `staff ${i}`, { kind: 'post' });
    await open({ ...w, thread: sys.thread });
    const form = await playHere(user, 1);
    expect(form).toHaveTextContent("the staff's post #1");
    expect(form).not.toHaveTextContent("The staff's post");
    await user.type(within(form).getByRole('textbox', { name: 'Your message' }), 'hello');
    await user.click(within(form).getByRole('button', { name: 'Play as Pipewrench' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByRole('status', { name: 'Playing a card' })).toHaveTextContent("Played Whoops! on the staff's post #1.");
  });

  test('playing lands the play as a tag on its post, takes a card out of the hand, drains the wallet and puts the card away', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    const form = await playHere(user, 2);
    await user.click(within(form).getByRole('radio', { name: 'Cyan' }).closest('label')!);
    await user.type(within(form).getByRole('textbox', { name: 'Your message' }), 'you dropped your ink');
    await user.click(within(form).getByRole('button', { name: 'Play as Pipewrench' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(await within(post(2)).findByRole('button', { name: /^Whoops!, 1 play, .* Opens the cards on this post\.$/u })).toBeInTheDocument();
    await waitFor(() => expect(handButton()).toHaveAccessibleName('Hand, 2 postcards'));
    expect(await w.fake.myCards()).toEqual(expect.arrayContaining([{ card: 'whoops', held: 1 }]));
    expect(screen.getByRole('img', { name: /^Wallet 4\.37 of 6 orbs/u })).toBeInTheDocument();
    /* Armed no longer, and a status says what was played. */
    expect(here(1)).toBeNull();
    expect(screen.getByRole('status', { name: 'Playing a card' })).toHaveTextContent('Played Whoops! on Gloomba\'s post #2.');
    /* The play kept the ink the player chose. */
    const played = (await w.fake.postPlays([w.ids[1]!])).plays.at(-1)!;
    expect(played.payload).toMatchObject({ card: 'whoops', layer: 1, message: 'you dropped your ink', config: { color: '#19e3ff' } });
  });

  test('the arming sounds once; the play and the put-back that follows it sound neither card.arm nor card.disarm', async () => {
    resetSound();
    setSoundPreference({ gameSound: 'off', gameVolume: 100, interfaceSound: 'on', interfaceVolume: 100, captions: 'all' });
    const user = userEvent.setup();
    const w = world();
    await open(w, cards, instance, 3, CUE_WORLD);
    await playHere(user, 2);
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(heard().filter((k) => k.startsWith('card.'))).toEqual(['card.arm:salty']);
    const form = screen.getByRole('dialog', { name: 'Whoops!' });
    await user.click(within(form).getByRole('button', { name: 'Play as Pipewrench' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(here(1)).toBeNull();
    expect(heard().filter((k) => k.startsWith('card.'))).toEqual([]);
  });


  test.each([
    ['Cancel', async (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Cancel' }))],
    /* The window's own Close is in its title bar's "Window" group; the form's is the one in the dialog. */
    ['Close', async (user: ReturnType<typeof userEvent.setup>) => user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }))],
    ['Esc', async (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
  ])('%s leaves without playing, and the card stays armed for another post', async (_name, leave) => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    const played = vi.spyOn(w.fake, 'playCard');
    await playHere(user, 2);
    await leave(user);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(played).not.toHaveBeenCalled();
    expect(here(1)).toBeInTheDocument();
    expect(handButton()).toHaveAccessibleName('Hand, 3 postcards');
  });

  test('a refusal is said in plain words, in the form, and nothing is lost', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    vi.spyOn(w.fake, 'playCard').mockResolvedValueOnce({ ok: false, error: 'this post already carries 3 of that card, the most it takes', field: 'target' });
    const form = await playHere(user, 2);
    await user.click(within(form).getByRole('button', { name: 'Play as Pipewrench' }));
    expect(await within(form).findByRole('alert')).toHaveTextContent('This post already carries 3 of that card, the most it takes.');
    expect(screen.getByRole('dialog', { name: 'Whoops!' })).toBeInTheDocument();
    expect(within(form).getByRole('button', { name: 'Play as Pipewrench' })).toBeEnabled();
  });

  test('a wallet that cannot pay is said before the server is asked, and the play waits', async () => {
    const user = userEvent.setup();
    const w = world();
    w.fake.seed.wallet(w.me, 10);
    await open(w);
    const played = vi.spyOn(w.fake, 'playCard');
    const form = await playHere(user, 2);
    expect(within(form).getByRole('status', { name: 'Cost' })).toHaveTextContent('That costs 0.25, and your wallet holds 0.10.');
    expect(within(form).getByRole('button', { name: 'Play as Pipewrench' })).toBeDisabled();
    expect(played).not.toHaveBeenCalled();
  });

  test('a lost answer that did not go through is looked for, then offered again', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    const lost = vi.spyOn(w.fake, 'playCard').mockResolvedValueOnce({ ok: false, error: LOST_ANSWER, uncertain: true });
    const rows = vi.spyOn(w.fake, 'myCards');
    const form = await playHere(user, 2);
    const before = rows.mock.calls.length;
    await user.click(within(form).getByRole('button', { name: 'Play as Pipewrench' }));
    const words = await within(form).findByRole('alert');
    expect(words).toHaveTextContent(sentence(LOST_ANSWER, []));
    expect(words).toHaveTextContent('Your play is not on the post yet.');
    expect(rows.mock.calls.length).toBeGreaterThan(before);
    /* Never a blind resend: it waits for the player, who presses what the button now says. */
    expect(lost).toHaveBeenCalledTimes(1);
    await user.click(within(form).getByRole('button', { name: 'Play again anyway' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(lost).toHaveBeenCalledTimes(2);
    expect((await w.fake.postPlays([w.ids[1]!])).plays).toHaveLength(1);
  });

  test('a lost answer whose look fails too says the post could not be checked, not that the play is absent', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    vi.spyOn(w.fake, 'playCard').mockResolvedValueOnce({ ok: false, error: LOST_ANSWER, uncertain: true });
    const form = await playHere(user, 2);
    vi.spyOn(w.fake, 'postPlays').mockRejectedValue(new Error('offline'));
    await user.click(within(form).getByRole('button', { name: 'Play as Pipewrench' }));
    const words = await within(form).findByRole('alert');
    expect(words).toHaveTextContent('The post could not be checked for it.');
    expect(words).not.toHaveTextContent('is not on the post yet');
    expect(within(form).getByRole('button', { name: 'Play again anyway' })).toBeInTheDocument();
  });

  test('a lost answer for a play that did go through: it is drawn on the post, and the form closes on the notice that says to look there', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    const real = w.fake.playCard.bind(w.fake);
    const lost = vi.spyOn(w.fake, 'playCard').mockImplementationOnce(async (...args) => {
      await real(...args);
      return { ok: false, error: LOST_ANSWER, uncertain: true };
    });
    const form = await playHere(user, 2);
    await user.click(within(form).getByRole('button', { name: 'Play as Pipewrench' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(lost).toHaveBeenCalledTimes(1);
    expect((await w.fake.postPlays([w.ids[1]!])).plays).toHaveLength(1);
    expect(await within(post(2)).findByRole('button', { name: /^Whoops!, 1 play, .* Opens the cards on this post\.$/u })).toBeInTheDocument();
    await waitFor(() => expect(handButton()).toHaveAccessibleName('Hand, 2 postcards'));
    /* The play found may be another press's (#2584), so it is not said to be this one. */
    expect(screen.getByRole('article', { name: /No answer came back for your Whoops!/u })).toHaveTextContent('first: that play may have landed.');
    expect(screen.getByRole('status', { name: 'Playing a card', hidden: true })).not.toHaveTextContent(/^Played/u);
    await act(async () => {});
  });
});

describe('from the Task 3 quality review', () => {
  const playHere = async (user: ReturnType<typeof userEvent.setup>, seq: number) => {
    await arm(user);
    await user.click(within(post(seq)).getByRole('button', { name: `Play Whoops! on post ${seq}` }));
    return screen.findByRole('dialog', { name: 'Whoops!' });
  };
  const threeOn = (w: ReturnType<typeof world>, post: number, live: boolean) => {
    for (const layer of [1, 2, 3]) w.fake.seed.card(w.gloomba, w.ids[post - 1]!, 'whoops', { message: `layer ${layer}`, layer, config: { color: '#ff2bd6' }, live });
  };
  /* The play is held until the test lets it go, so the form is mid-submit. */
  const held = (w: ReturnType<typeof world>) => {
    const real = w.fake.playCard.bind(w.fake);
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const spy = vi.spyOn(w.fake, 'playCard').mockImplementation(async (...args) => { const answer = await real(...args); await gate; return answer; });
    return { spy, release };
  };

  describe('the post as it stands', () => {
    test('an edit that makes the post longer changes the length, the price, the wallet after and what Play does', async () => {
      const user = userEvent.setup();
      const w = world();
      await open(w);
      const form = await playHere(user, 3);
      expect(form).toHaveTextContent('17 characters long');
      expect(within(form).getByText('To pay now').closest('div')).toHaveTextContent('0.00');
      await act(async () => { await w.fake.edit(w.ids[2]!, w.hooligan, 'y'.repeat(1000)); });
      await waitFor(() => expect(form).toHaveTextContent('1000 characters long'));
      /* Two surcharges of 0.25: the rules' price for 1000 characters, not the 17 it was opened on. */
      expect(within(form).getByText('To pay now').closest('div')).toHaveTextContent('0.50');
      expect(within(form).getByRole('img', { name: 'Wallet after playing: 4.12 of 6.00' })).toBeInTheDocument();
      await user.click(within(form).getByRole('button', { name: 'Play as Pipewrench' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(462 - (await w.fake.wallet()).balance).toBe(50);
    });

    test('a wallet that held enough for the short post and not for the long one stops the play', async () => {
      const user = userEvent.setup();
      const w = world();
      w.fake.seed.wallet(w.me, 30);
      await open(w);
      const form = await playHere(user, 3);
      expect(within(form).getByRole('button', { name: 'Play as Pipewrench' })).toBeEnabled();
      await act(async () => { await w.fake.edit(w.ids[2]!, w.hooligan, 'y'.repeat(1000)); });
      await waitFor(() => expect(within(form).getByRole('status', { name: 'Cost' })).toHaveTextContent('That costs 0.50, and your wallet holds 0.30.'));
      expect(within(form).getByRole('button', { name: 'Play as Pipewrench' })).toBeDisabled();
    });
  });

  describe('a play that did not take (0149)', () => {
    /* A card that writes: its play whose first generation failed was refunded and is over, so it is no layer on the post. */
    const writing = { ...whoopsRules, writes: { sampling: { temperature: 0.9, topP: 0.95 }, tokens: () => 40, frame: () => ({ prompt: '', stop: [] as string[] }) } };
    const server: Instance = { ...instance, cards: [writing, stickRules] };
    const three = (w: ReturnType<typeof world>) => [1, 2, 3].map((layer) => w.fake.seed.card(w.gloomba, w.ids[1]!, 'whoops', { message: `layer ${layer}`, layer, config: { color: '#ff2bd6' } }));

    test('the form takes a cast on a post with two live plays and one that did not take, as the server does, and refuses once a third is live', async () => {
      const user = userEvent.setup();
      const w = world(server);
      const [, , lost] = three(w);
      w.fake.seed.text(lost!, w.ids[1]!, { failed: true }, { quiet: true });
      await open(w);
      const form = await playHere(user, 2);
      expect(within(form).queryByText(/already carries/u)).toBeNull();
      expect(within(form).getByRole('button', { name: 'Play as Pipewrench' })).toBeEnabled();
      await user.click(within(form).getByRole('button', { name: 'Play as Pipewrench' }));
      await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Whoops!' })).toBeNull());
      /* Three plays are live now (the one that did not take is over and no stand-in, so the page no longer holds it; it counts as a play that did not take): a fourth is refused, in the form as at the server. */
      expect((await w.fake.postPlays([w.ids[1]!])).plays.filter((a) => a.kind === 'card')).toHaveLength(3);
      await waitFor(() => expect(here(2)).toBeNull());
    });

    test('three live plays and none that failed leave no room', async () => {
      const user = userEvent.setup();
      const w = world(server);
      three(w);
      await open(w);
      await arm(user);
      expect(here(2)).toBeNull();
    });
  });

  describe('a post that cannot take the play any more', () => {
    test('a refusal because a fourth landed first re-reads the post: Play waits, says why, and the post stops offering it', async () => {
      const user = userEvent.setup();
      const w = world();
      await open(w);
      const form = await playHere(user, 2);
      /* Three others landed that this screen has not heard of: the server refuses, and nothing is mocked. */
      threeOn(w, 2, false);
      await user.click(within(form).getByRole('button', { name: 'Play as Pipewrench' }));
      expect(await within(form).findByRole('alert')).toHaveTextContent(/already carries 3/u);
      await waitFor(() => expect(within(form).getByRole('button', { name: 'Play as Pipewrench' })).toBeDisabled());
      expect(within(form).getByRole('status', { name: 'Cost' })).toHaveTextContent(/already carries 3/u);
      await user.click(within(form).getByRole('button', { name: 'Cancel' }));
      expect(here(2)).toBeNull();
      expect(here(1)).toBeInTheDocument();
    });

    test('three Whoops! arriving live while the form is open do the same, and a submit that gets past the button plays nothing', async () => {
      const user = userEvent.setup();
      const w = world();
      await open(w);
      const form = await playHere(user, 2);
      const played = vi.spyOn(w.fake, 'playCard');
      await act(async () => { threeOn(w, 2, true); });
      await waitFor(() => expect(within(form).getByRole('button', { name: 'Play as Pipewrench' })).toBeDisabled());
      expect(within(form).getByRole('status', { name: 'Cost' })).toHaveTextContent(/already carries 3/u);
      fireEvent.submit(form.querySelector('form')!);
      await act(async () => {});
      expect(played).not.toHaveBeenCalled();
      await user.click(within(form).getByRole('button', { name: 'Cancel' }));
      expect(here(2)).toBeNull();
    });
  });

  describe('another account', () => {
    test('an open form and an armed card are the account\'s: signed in as another they are gone, and do not come back', async () => {
      const user = userEvent.setup();
      const w = world();
      await open(w);
      await playHere(user, 2);
      act(() => w.fake.signInAs(w.other));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      act(() => w.fake.signInAs(w.me));
      /* Waited for on the button's label, a plain attribute read: findByRole recomputes every role and name on the page at each DOM change, which on a slow runner (Stryker's instrumented one) is most of the wait, and its timeout then fires before the hand has loaded. */
      await waitFor(() => expect(document.querySelector('button[aria-label^="Hand, 3 postcards"]')).not.toBeNull());
      expect(screen.getByRole('button', { name: /^Hand, 3 postcards/u })).toBeInTheDocument();
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(here(1)).toBeNull();
      expect(screen.getByRole('status', { name: 'Playing a card' })).toHaveTextContent('');
    });

    test('an answer held while the account changed shows nothing, and arms nothing', async () => {
      const user = userEvent.setup();
      const w = world();
      await open(w);
      const form = await playHere(user, 2);
      const { release } = held(w);
      await user.click(within(form).getByRole('button', { name: 'Play as Pipewrench' }));
      act(() => w.fake.signInAs(w.other));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await act(async () => { release(); });
      await act(async () => {});
      expect(screen.getByRole('status', { name: 'Playing a card' })).toHaveTextContent('');
      act(() => w.fake.signInAs(w.me));
      await screen.findByRole('button', { name: /^Hand, \d postcards?/u });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(screen.getByRole('status', { name: 'Playing a card' })).toHaveTextContent('');
    });
  });

  describe('pinned: the render-time keying besides the clearing effect', () => {
    test('in the very commit an account changes, the armed card and the open form already read as nothing', async () => {
      const user = userEvent.setup();
      const w = world();
      const seen: { account: string | null; armed: string | null }[] = [];
      function Probe() {
        const play = usePlay();
        const account = usePlayer().session.account;
        seen.push({ account, armed: play?.armed ?? null });
        return null;
      }
      renderIn(w.fake, <Frame><Probe /><LoadedThread thread={w.thread} /></Frame>, { path: `/t/${w.thread}`, instance, cards, settings: { postMaxLength: 1000 } });
      await screen.findByRole('button', { name: /^Hand, 3 postcards/u });
      await arm(user);
      expect(seen.some((s) => s.account === w.me && s.armed === 'whoops')).toBe(true);
      seen.length = 0;
      act(() => w.fake.signInAs(w.other));
      await screen.findByRole('button', { name: /^Hand, \d postcards?/u });
      /* The clearing effect runs after a commit, so a render under the new account that still read the card would be seen here. */
      const under = seen.filter((s) => s.account === w.other);
      expect(under.length).toBeGreaterThan(0);
      expect(under.every((s) => s.armed === null)).toBe(true);
    });
  });

  describe('guards', () => {
    test('a second submit while the first is out plays once, even past the button', async () => {
      const user = userEvent.setup();
      const w = world();
      await open(w);
      const form = await playHere(user, 2);
      const { spy, release } = held(w);
      const el = form.querySelector('form')!;
      fireEvent.submit(el);
      fireEvent.submit(el);
      expect(spy).toHaveBeenCalledTimes(1);
      await act(async () => { release(); });
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      expect(spy).toHaveBeenCalledTimes(1);
    });

    test.each([
      ['Cancel', async (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole('button', { name: 'Cancel' }))],
      ['Esc', async (user: ReturnType<typeof userEvent.setup>) => user.keyboard('{Escape}')],
    ])('%s on the armed route gives focus back to the post\'s ghost mark', async (_name, leave) => {
      const user = userEvent.setup();
      const w = world();
      await open(w);
      await playHere(user, 2);
      await leave(user);
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await waitFor(() => expect(here(2)).toHaveFocus());
    });

    test('when the post stops taking the card, its button goes and focus falls back to the post', async () => {
      const user = userEvent.setup();
      const w = world();
      await open(w);
      const form = await playHere(user, 2);
      await act(async () => { threeOn(w, 2, true); });
      await waitFor(() => expect(here(2)).toBeNull());
      await user.click(within(form).getByRole('button', { name: 'Cancel' }));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await waitFor(() => expect(post(2)).toHaveFocus());
    });
  });

  test('the link to the post closes the form, as Cancel does, and the armed card stays armed', async () => {
    const user = userEvent.setup();
    const w = world();
    await open(w);
    const form = await playHere(user, 2);
    await user.click(within(form).getByRole('link', { name: /Gloomba's post #2/u }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(window.location.hash).toBe('#post-2');
    expect(here(1)).toBeInTheDocument();
  });
});
