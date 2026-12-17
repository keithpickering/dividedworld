/**
 * A play's landing as stories for the owner's word (docs/plans/2026-12-16-play-landing-plan.md, Task 5; the look is the bench's, docs/research/2026-12-16-play-landing/play-landing.html).
 * Open them at 1440 by 1120 with game sounds on; `Phone` is `Salty` at 390 by 844. Each opens a thread, waits a moment for its posts to be framed, and then plays a card as the reader does, through the
 * fake's own `playCard` (or `setCard`, `spin`): the play comes back on the thread's channel as another player's would, so the post is withheld, the card is thrown at it and the effect is drawn under the flood.
 *
 * - `Salty`, `Sweet`, `Pepperoni`: a card that draws an effect of each flavor (Whoops!, Feelin' Fab, Heads Will Roll): the card comes in from outside the frame, hits, a frosted pane in the card's color fills the
 *   post border to border, and the card falls out through the foot with the flood following, opening on the post with the effect already whole.
 * - `NoEffect`: a card that draws nothing (Hype Up): it hits and falls with no flood, and its mark is in the post's date row.
 * - `FaceDown`: a card set face down on the reader's own post: the card's back is thrown, with no color and no name.
 * - `Second`: Feelin' Fab played over a post that already wears Whoops!: it lands over the first's effect.
 * - `Cascade`: a thread card (Feelin' Glam) on a thread of three posts: the posts in view (two at the e2e viewport, since a post is at least 22.5em tall) land top to bottom, one after another, with one sting.
 * - `Origin`: the card is played on a post a spun thread shows in its ORIGIN box: the flood fills the box's row, under its head.
 * - `HotBox`: Hot Box played on a bare post: the card is thrown, the flood covers the whole post (postbit, date line, words and foot) before the smoke is drawn, and opens on the post already smoked.
 * - `Curtains`: It's Curtains played on a bare post: the flood covers the whole post and opens on the curtain, shut.
 * - `Snappy`: `Salty` at the Snappy feel: the same in half the time. `Off`: motion off: the post changes at once and the hit sounds alone.
 * - `Curtained`: Steel Chair played on a post that wears It's Curtains, shut (docs/plans/2026-12-17-covered-landings-plan.md, Task 4): the card is thrown over the curtain, hits with the pepperoni sting
 *   and falls off with no flood, and no chair is heard. Opening the curtain then throws the chair.
 * - `CurtainOnCurtain`: a second It's Curtains played on that post: it is drawn outside the shut one, so the card floods and opens on the new curtain, in its own fabric, shut ("1 of 2").
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { useKayfa } from '../context.tsx';
import { Frame } from '../frame/Frame.tsx';
import { LoadedThread } from '../loaded.tsx';
import { cardOf, type World } from '../story.tsx';
import { storyWait, storyWork, useStoryMove } from '../story-moves.ts';

const DAY = 86_400_000;
const SALTY = 'whoops';
const SWEET = 'feelin-fab';
const PEPPERONI = 'heads-will-roll';
/** A card that acts on a post and draws no effect of its own: its mark alone. */
const PLAIN = 'hype-up';
/** A card that reaches the whole thread and is drawn by Feelin' Fab's effect. */
const THREAD = 'feelin-glam';
/** Hot Box, which smokes the post's row. */
const HOTBOX = 'hot-box';
/** A card that covers the post's row, shut until the reader opens it. */
const CURTAINS = 'its-curtains';
/** A card whose effect starts on sight, so it waits behind a shut cover. */
const CHAIR = 'steel-chair';

const WORDS = [
  'The physics in the original engine were never the problem, and I will say so again.',
  'I played forty of the contest entries last weekend, and the ones that felt good all used the default settings.',
  'Anyway the new level editor is fine. Stop asking for slopes. That is all, and I will not be taking questions.',
];

/** The config a card plays with: its stand-in at `at`, else its first (a Whoops!'s ink, a curtain's fabric), else none. */
const inkOf = (rules: { readonly staffConfigs?: readonly unknown[] }, at = 0): Readonly<Record<string, unknown>> => (rules.staffConfigs?.[at] ?? rules.staffConfigs?.[0] ?? {}) as Readonly<Record<string, unknown>>;

type How = 'play' | 'set' | 'thread' | 'origin';

/** What a story's world made, for its page to read: the thread to show, the post the play is made on, and the character that makes it. */
interface Made { readonly thread: string; readonly target: string; readonly mask: string; readonly origin: string | null }
let made: Made | null = null;

const worldOf = (card: string, how: How, under?: string): World => (fake, instance) => {
  const first = instance.classes[0]!.key;
  const board = instance.boards.find((b) => !b.system)!.slug;
  const reader = fake.seed.account('story-reader', { seasoned: true });
  const mask = fake.seed.character(reader, 'Pipewrench', first);
  const author = fake.seed.character(fake.seed.account('story-author', { seasoned: true }), 'Kooper Trooper', first);
  const other = fake.seed.character(fake.seed.account('story-other', { seasoned: true }), 'Spritey', first);
  /* The fake's clock is brought to the page's: a play's end is read against it. */
  fake.clock.advance(Date.now() - fake.clock.now());
  const now = fake.clock.now();
  const board0 = fake.seed.thread(board, author, 'Ranking every Mario Kart', 'Ranking every Mario Kart, worst to best.', { at: now - 4 * DAY });
  const posts = WORDS.map((words, i) => fake.seed.post(board0.thread, i === 1 && how === 'set' ? mask : author, words, { at: now - (3 - i) * DAY }));
  const target = posts[1]!;
  const key = cardOf(instance.cards, card).key;
  fake.seed.cards(reader, { [key]: 1 });
  fake.seed.wallet(reader, 100_000);
  /* The card already on the post wears its own first stand-in, or its second where the play is of the same card, so the two are told apart (a curtain in another fabric). */
  if (under !== undefined) fake.seed.card(other, target, cardOf(instance.cards, under).key, { layer: 1, live: true, config: inkOf(cardOf(instance.cards, under), under === card ? 1 : 0), message: under === CURTAINS ? 'nothing to see here' : 'an ink, obviously' });
  fake.signInAs(reader);
  made = { thread: board0.thread, target, mask, origin: null };
  if (how === 'origin') {
    /* The thread is spun from the post, so a second thread shows it in its ORIGIN box, and the card is played on the post in its own thread, which the box hears. */
    const spun = fake.spin(target, mask, 'Spun out of the box', 'Carrying on over here.');
    made = null;
    void storyWork(spun.then((answer) => {
      if (!answer.ok) throw new Error(`the spin was refused: ${answer.error}`);
      made = { thread: answer.value.thread.id, target, mask, origin: target };
    }));
  }
};

interface Args {
  readonly how?: How;
  readonly card?: string;
  /** The feel the page is in: the player's own override on the root. */
  readonly feel?: 'smooth' | 'snappy' | 'off';
}

function Thrown({ how = 'play', card = SALTY, feel = 'smooth' }: Args) {
  const { api, instance } = useKayfa();
  const [thread, setThread] = useState<string | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-kb-motion', feel === 'off' ? 'reduce' : 'full');
    if (feel === 'snappy') root.setAttribute('data-kb-motion-feel', 'snappy');
    return () => { root.removeAttribute('data-kb-motion'); root.removeAttribute('data-kb-motion-feel'); };
  }, [feel]);
  useEffect(() => {
    let live = true;
    void storyWork((async () => {
      /* Every card is met, so no one-line tip hangs off a mark over the words. */
      for (const c of instance.cards) await api.closeCue(c.key);
      /* The origin case's spin is still being made when this runs: its thread is read once it has answered. */
      for (let i = 0; i < 40 && made === null; i++) await storyWait(50);
      if (made === null) throw new Error('the landing story has no thread');
      if (live) setThread(made.thread);
    })());
    return () => { live = false; };
  }, [api, instance]);
  /* The play is made once the posts have been in view as long as a landing waits for (LANDING_FRAMED_MS), and the document is busy until the landing is over. */
  useStoryMove(thread === null ? null : () => {
    const m = made;
    const rows = document.querySelectorAll('[data-kb-post-row]');
    if (m === null || rows.length === 0) return false;
    /* The post the card is for is brought into view, as a reader scrolls to it, so it is framed: the thread's own posts are taller than a third of the window. A thread card's posts are shown from the first of them. */
    rows[how === 'origin' ? 0 : how === 'thread' ? 1 : Math.min(2, rows.length - 1)]?.scrollIntoView?.({ block: how === 'thread' ? 'start' : 'center' });
    void storyWork((async () => {
      await storyWait(1000);
      const key = cardOf(instance.cards, card).key;
      const answer = how === 'set' ? await api.setCard(key, m.mask, m.target, {})
        : how === 'thread' ? await api.playCard(key, m.mask, m.thread, {}, '', 'thread', m.target)
          : await api.playCard(key, m.mask, m.target, inkOf(cardOf(instance.cards, key)), '', 'post');
      if (!answer.ok) throw new Error(`the play was refused: ${answer.error}`);
      /* Long enough for the throw, the flood, the hold and the fall at the smooth feel, and the settle wait's cap. */
      await storyWait(2400);
    })());
    return true;
  }, [thread, card, how]);
  return <Frame>{thread === null ? <div aria-busy="true" /> : <LoadedThread thread={thread} />}</Frame>;
}

const meta: Meta<typeof Thrown> = {
  title: 'Boards/35 Landing',
  component: Thrown,
  parameters: { world: worldOf(SALTY, 'play'), layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof Thrown>;

/** A salty card that draws an effect: Whoops!, whose ink is whole when the card falls away. */
export const Salty: Story = { args: { card: SALTY } };
export const Sweet: Story = { args: { card: SWEET }, parameters: { world: worldOf(SWEET, 'play') } };
export const Pepperoni: Story = { args: { card: PEPPERONI }, parameters: { world: worldOf(PEPPERONI, 'play') } };
/** A card with no effect: the card hits and falls, no flood. */
export const NoEffect: Story = { args: { card: PLAIN }, parameters: { world: worldOf(PLAIN, 'play') } };
/** A set, face down, on the reader's own post: the back is thrown. */
export const FaceDown: Story = { args: { card: SWEET, how: 'set' }, parameters: { world: worldOf(SWEET, 'set') } };
/** A second play on a post that wears one: Feelin' Fab lands over Whoops!. */
export const Second: Story = { args: { card: SWEET }, parameters: { world: worldOf(SWEET, 'play', SALTY) } };
/** A thread card on three posts: those in view land top to bottom, and one below the fold lands when it is scrolled to. */
export const Cascade: Story = { args: { card: THREAD, how: 'thread' }, parameters: { world: worldOf(THREAD, 'thread') } };
/** A play on the post a spun thread shows in its ORIGIN box. */
export const Origin: Story = { args: { card: SWEET, how: 'origin' }, parameters: { world: worldOf(SWEET, 'origin') } };
/** Hot Box on a bare post: the flood covers the whole row, and the smoke is drawn under it. */
export const HotBox: Story = { args: { card: HOTBOX }, parameters: { world: worldOf(HOTBOX, 'play') } };
/** It's Curtains on a bare post: the flood covers the whole row and opens on the curtain, shut. */
export const Curtains: Story = { args: { card: CURTAINS }, parameters: { world: worldOf(CURTAINS, 'play') } };
export const Snappy: Story = { args: { card: SALTY, feel: 'snappy' } };
export const Off: Story = { args: { card: SALTY, feel: 'off' } };
/** Steel Chair played on a post behind a shut curtain: the card taps over the curtain, and the chair waits for the reader to open it. */
export const Curtained: Story = { args: { card: CHAIR }, parameters: { world: worldOf(CHAIR, 'play', CURTAINS) } };
/** A second It's Curtains on that post: drawn outside the shut one, so the card floods and opens on the new curtain, shut. */
export const CurtainOnCurtain: Story = { args: { card: CURTAINS }, parameters: { world: worldOf(CURTAINS, 'play', CURTAINS) } };
export const Phone: Story = { args: { card: SALTY }, globals: { viewport: { value: 'glassPhone390', isRotated: false } } };
