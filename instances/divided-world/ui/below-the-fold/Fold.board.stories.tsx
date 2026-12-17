/**
 * Below the Fold as stories for the owner's word (docs/plans/2026-11-11-below-the-fold-plan.md, Task 3; the row's bar is
 * docs/plans/2026-11-13-fold-the-row-design.md): post #41 of the boards fixture at
 * the Main board's moment, folded by a play of #42's author (who is not #41's), on the light board and on the dark. The Opened story is the
 * same post with its bar pressed by the play function (the story route renders no play, so e2e/fold.spec.ts presses the bar itself). The bar is the engine's row bar, drawn over the post's whole
 * row; `Reduced` is the same folded post with motion reduced (`data-kb-motion="reduce"`), where the unfold is instant.
 * `Landing` plays the card as a reader does (docs/plans/2026-12-16-play-landing-plan.md, Task 9; #1687): the card is thrown at a post in view, the flood opens on the post unfolded with its bar, and the post slams shut at once with the
 * fold's own motion, its slam sound and the jolt. "As it landed" in the card's moment does the same, and Reset repeats it.
 * Open them at 1440 by 1120.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { userEvent, within } from 'storybook/test';
import { Frame } from '../../../../engine/ui/frame/Frame.tsx';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import type { Fake } from '../../../../engine/ui/data/fake.ts';
import { useLocation } from '../../../../engine/ui/router.tsx';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import { storyWait, storyWork, useStoryMove } from '../../../../engine/ui/story-moves.ts';
import { cardOf, type World } from '../../../../engine/ui/story.tsx';

interface Args {
  readonly mode: 'light' | 'dark';
  readonly reduced?: boolean;
}

function Folded({ mode, reduced = false }: Args) {
  const { api } = useKayfa();
  /* The thread the moment opens on (`/t/<thread>`). */
  const thread = /^\/t\/([^/]+)/u.exec(useLocation().path)?.[1] ?? null;
  /* The thread is drawn once the play is seeded: its page is read once, so a play seeded after the read is never drawn. */
  const [seeded, setSeeded] = useState<string | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-kb-mode', mode);
    return () => { root.removeAttribute('data-kb-mode'); };
  }, [mode]);
  useEffect(() => {
    if (!reduced) return;
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    return () => { document.documentElement.removeAttribute('data-kb-motion'); };
  }, [reduced]);
  useEffect(() => {
    if (thread === null) return;
    let live = true;
    void storyWork((async () => {
      const [[target], [caster]] = await Promise.all([api.acts(thread, 41, 41), api.acts(thread, 42, 42)]);
      if (!target || !caster?.character) return;
      (api as Fake).seed.card(caster.character, target.id, 'below-the-fold', { layer: 1, live: true, config: {}, message: 'Below the fold' });
      if (live) setSeeded(thread);
    })());
    return () => { live = false; };
  }, [api, thread]);
  return <Frame>{thread && seeded === thread ? <LoadedThread thread={thread} /> : <div aria-busy="true" />}</Frame>;
}

const meta: Meta<typeof Folded> = {
  title: 'Boards/20 Below the Fold',
  component: Folded,
  parameters: { layout: 'fullscreen' },
  args: { mode: 'light' },
};
export default meta;

type Story = StoryObj<typeof Folded>;

/* The Main board's moment is each story's own, not the meta's: a story's `undefined` never overrides a meta's parameter (Storybook merges the defined ones), so the Landing story, which brings its own world, could not drop it. */
const MAIN = { moment: '01-main' } as const;

export const FoldedLight: Story = { args: { mode: 'light' }, parameters: MAIN };
export const FoldedDark: Story = { args: { mode: 'dark' }, parameters: MAIN };
export const OpenedLight: Story = {
  args: { mode: 'light' },
  parameters: MAIN,
  play: async ({ canvasElement }) => { await userEvent.click(await within(canvasElement).findByRole('button', { name: /^Show post/u })); },
};
export const OpenedDark: Story = {
  args: { mode: 'dark' },
  parameters: MAIN,
  play: async ({ canvasElement }) => { await userEvent.click(await within(canvasElement).findByRole('button', { name: /^Show post/u })); },
};
export const Reduced: Story = { args: { mode: 'light', reduced: true }, parameters: MAIN };

const DAY = 86_400_000;
const WORDS = [
  'The physics in the original engine were never the problem, and I will say so again.',
  'I played forty of the contest entries last weekend, and the ones that felt good all used the default settings.',
  'Anyway the new level editor is fine. Stop asking for slopes. That is all, and I will not be taking questions.',
];
/** What the world made, for the page to read: the thread, the post the card is played on and the mask that plays it. */
let made: { readonly thread: string; readonly target: string; readonly mask: string } | null = null;

/** A reader holding the card, on a thread of three posts whose middle one is the target. */
const playedWorld: World = (fake, instance) => {
  const first = instance.classes[0]!.key;
  const board = instance.boards.find((b) => !b.system)!.slug;
  const reader = fake.seed.account('story-reader', { seasoned: true });
  const mask = fake.seed.character(reader, 'Pipewrench', first);
  const author = fake.seed.character(fake.seed.account('story-author', { seasoned: true }), 'Kooper Trooper', first);
  /* The fake's clock is brought to the page's: a play's end is read against it. */
  fake.clock.advance(Date.now() - fake.clock.now());
  const now = fake.clock.now();
  const thread = fake.seed.thread(board, author, 'Ranking every Mario Kart', 'Ranking every Mario Kart, worst to best.', { at: now - 4 * DAY });
  const posts = WORDS.map((words, i) => fake.seed.post(thread.thread, author, words, { at: now - (3 - i) * DAY }));
  fake.seed.cards(reader, { [cardOf(instance.cards, 'below-the-fold').key]: 1 });
  fake.seed.wallet(reader, 100_000);
  fake.signInAs(reader);
  made = { thread: thread.thread, target: posts[1]!, mask };
};

function Played() {
  const { api, instance } = useKayfa();
  const [thread, setThread] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void storyWork((async () => {
      /* Every card is met, so no one-line tip hangs off a mark over the words. */
      for (const c of instance.cards) await api.closeCue(c.key);
      for (let i = 0; i < 40 && made === null; i++) await storyWait(50);
      if (made === null) throw new Error('the landing story has no thread');
      if (live) setThread(made.thread);
    })());
    return () => { live = false; };
  }, [api, instance]);
  /* The play is made once the post has been in view as long as a landing waits for, and the document is busy until the landing is over. */
  useStoryMove(thread === null ? null : () => {
    const m = made;
    const rows = document.querySelectorAll('[data-kb-post-row]');
    if (m === null || rows.length === 0) return false;
    rows[Math.min(2, rows.length - 1)]?.scrollIntoView?.({ block: 'center' });
    void storyWork((async () => {
      await storyWait(1000);
      const answer = await api.playCard(cardOf(instance.cards, 'below-the-fold').key, m.mask, m.target, {}, '', 'post');
      if (!answer.ok) throw new Error(`the play was refused: ${answer.error}`);
      /* Long enough for the throw, the flood, the slam and the settle wait's cap. */
      await storyWait(2400);
    })());
    return true;
  }, [thread, api, instance]);
  return <Frame>{thread === null ? <div aria-busy="true" /> : <LoadedThread thread={thread} />}</Frame>;
}

/** The card played on a post in view: it slams shut as it lands. */
export const Landing: Story = { render: () => <Played />, parameters: { world: playedWorld } };
