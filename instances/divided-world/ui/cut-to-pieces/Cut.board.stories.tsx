/**
 * Cut to Pieces as stories, for trying it and for the owner's checks (docs/plans/2026-12-28-cut-to-pieces-plan.md, Task 4). The card is registered nowhere a player could reach until the plan's Task 6, so each story
 * makes its own instance with the card in its lists (rules and screens of its own, borrowed from Tune It Out's where only the form is wanted) and its own backend; the engine then mounts the cover over a real
 * thread's row. Nothing here is read by the instance.
 *
 * - `Short`: a short post in 12 pieces. `Long`: 20,000 characters, held to the picture's tallest.
 * - `Ink`, `Foil`, `Glitter`: 48 pieces over a post under Whoops!'s ink, Feelin' Fab's foil and a Glitter Bomb, and `Three` under all of them.
 * - `Phone`: at 390 by 844. `Dark`: on the dark board. `Reduced`: motion reduced (`data-kb-motion="reduce"`): no glimpse and no cut.
 *
 * A document that cannot animate (the sweep's jsdom, web/a11y-stories.tsx) is given 12 pieces at most: each holds a copy of the whole row, inert and hidden from a screen reader, and axe walking 48 of them there
 * takes half a minute to find nothing more. The sweep in a browser (e2e/a11y.spec.ts) reads every story with all of its pieces.
 *
 * What a reader has solved is kept in the browser by play, and each load makes a new play, so a reload starts over.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { KayfaProvider } from '../../../../engine/ui/context.tsx';
import { createFake } from '../../../../engine/ui/data/fake.ts';
import { seededChance } from '../../../../engine/ui/chance.ts';
import { Frame } from '../../../../engine/ui/frame/Frame.tsx';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import { PlayerProvider } from '../../../../engine/ui/player.tsx';
import { RouterProvider } from '../../../../engine/ui/router.tsx';
import { cardOf } from '../../../../engine/ui/story.tsx';
import { onPageClock } from '../../../../web/src/data/fixtures/page-clock.ts';
import { fallbackSettings } from '../../../../web/src/data/settings.ts';
import { tuneItOut } from '../../cards/tune-it-out.ts';
import { instance } from '../../index.ts';
import { instanceUi } from '../index.ts';
import { CutToPiecesCover } from './Cover.tsx';
import { CutToPiecesEffect } from './Effect.tsx';
import type { Count } from './puzzle.ts';

const KEY = 'cut-to-pieces';
const settings = { ...fallbackSettings, poundWaits: instance.settings.poundWaits };
const played = { ...instance, cards: [...instance.cards, { ...tuneItOut, key: KEY, name: 'Cut to Pieces', screenReads: [] }] };
const { cue: _, ...form } = cardOf(instanceUi.cards, 'tune-it-out');
const shown = {
  ...instanceUi,
  rowOrder: ['tune-it-out', 'its-curtains', KEY, 'hot-box', 'adflock'],
  cards: [...instanceUi.cards, { ...form, key: KEY, Effect: CutToPiecesEffect, Cover: CutToPiecesCover, status: 'In pieces', summary: 'This post is in pieces.', effect: () => 'This post is in pieces.' }],
};

const SHORT = 'I would like to formally announce that I have been Toadsworth the whole time. This is the post that proves it.\n\nAlso, Double Dash is the greatest game ever made.';
const LONG = Array.from({ length: 150 }, (_, i) => `Paragraph ${i + 1}. Ranking every Mario Kart, worst to best, with notes on each cup, each shortcut and each time a blue shell ruined it.`).join('\n\n').slice(0, 20_000);

interface Args {
  readonly pieces: Count;
  readonly long?: boolean;
  readonly over?: readonly ('whoops' | 'feelin-fab' | 'glitter-bomb')[];
  readonly mode?: 'light' | 'dark';
  readonly reduced?: boolean;
}

/** A thread with one post by Kooper Trooper, cut, read by a player who is nobody in it. */
function worldOf({ pieces, long, over = [] }: Args) {
  const fake = createFake({ instance: played, settings });
  const [first, second] = instance.classes;
  const player = fake.seed.account('story-player', { seasoned: true });
  fake.seed.character(player, 'Pipewrench', first!.key);
  fake.clock.advance(Date.now() - fake.clock.now());
  const kooper = fake.seed.character(fake.seed.account('kooper'), 'Kooper Trooper', first!.key);
  const caster = fake.seed.character(fake.seed.account('caster'), 'Spritey', (second ?? first)!.key);
  const made = fake.seed.thread(instance.boards.find((b) => !b.system)!.slug, kooper, 'Ranking every Mario Kart', 'Ranking every Mario Kart, worst to best. Number one is Double Dash.');
  const post = fake.seed.post(made.thread, kooper, long ? LONG : SHORT);
  if (over.includes('whoops')) fake.seed.card(caster, post, 'whoops', { layer: 1, live: true, config: { color: '#ff2bd6', seed: 20261228 }, message: 'Whoops' });
  if (over.includes('feelin-fab')) fake.seed.card(caster, post, 'feelin-fab', { layer: 1, live: true, config: {}, message: 'Fab' });
  if (over.includes('glitter-bomb')) fake.seed.reach(caster, 'character', kooper, 'glitter-bomb', { post, ends: fake.clock.now() + 5 * 86_400_000, message: 'Sparkle.' });
  const drawn = typeof Element.prototype.animate === 'function' ? pieces : 12;
  fake.seed.card(caster, post, KEY, { layer: 1, live: true, config: { pieces: drawn }, message: 'Put it back together.' });
  fake.signInAs(player);
  return { api: onPageClock(fake), thread: made.thread };
}

function Cut(args: Args) {
  const { mode = 'light', reduced = false } = args;
  const [{ api, thread }] = useState(() => worldOf(args));
  const [chance] = useState(() => seededChance('cut-to-pieces'));
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-kb-mode', mode);
    if (reduced) root.setAttribute('data-kb-motion', 'reduce');
    return () => { root.removeAttribute('data-kb-mode'); root.removeAttribute('data-kb-motion'); };
  }, [mode, reduced]);
  return (
    <RouterProvider>
      <KayfaProvider value={{ api, instance: played, ui: shown, settings, chance }}>
        <PlayerProvider api={api}>
          <Frame><LoadedThread thread={thread} /></Frame>
        </PlayerProvider>
      </KayfaProvider>
    </RouterProvider>
  );
}

const meta: Meta<typeof Cut> = {
  title: 'Boards/100 Cut to Pieces',
  component: Cut,
  parameters: { layout: 'fullscreen' },
  args: { pieces: 12 },
};
export default meta;

type Story = StoryObj<typeof Cut>;
export const Short: Story = {};
export const Long: Story = { args: { pieces: 24, long: true } };
export const Ink: Story = { args: { pieces: 48, over: ['whoops'] } };
export const Foil: Story = { args: { pieces: 48, over: ['feelin-fab'] } };
export const Glitter: Story = { args: { pieces: 48, over: ['glitter-bomb'] } };
export const Three: Story = { args: { pieces: 48, over: ['whoops', 'feelin-fab', 'glitter-bomb'] } };
export const Phone: Story = { args: { pieces: 24 }, globals: { viewport: { value: 'glassPhone390', isRotated: false } } };
export const Dark: Story = { args: { pieces: 24, mode: 'dark' } };
export const Reduced: Story = { args: { reduced: true } };
