/**
 * Time Machine's tape as stories for the owner's word (docs/plans/2026-12-13-time-machine-tape-plan.md, Task 3): a post shown as it was, under the tape. Open them at 1440 by 1120; `Phone` is at 390 by 844.
 * Each opens on a thread whose post was edited, with a Time Machine played on it that sends it back to its first words, so the engine swaps them in and the effect draws the tape.
 *
 * - `Played`: the tape as it settles. The rewind runs once as the page draws (the read-out says REW), then the post stands as it was: the read-out says PLAY and the date, the band drifts and shivers, the foot and the snow step. A link in the words under the strip takes a press.
 * - `PlayedDark`: the same on a dark board.
 * - `Rewinding`: the rewind held on screen: seven strips of noise run across, and the read-out says REW with no date. The hold is the story's own (it keeps the effect's 600 ms timer from firing); the real page lets it go.
 * - `LongFirstLine`: a post whose first line is long, so no word lies under the read-out: the words begin under the strip.
 * - `Phone`: `Played` at 390 by 844, where the read-out's boxes wrap within the area.
 * - `Reduced`: motion reduced (`data-kb-motion="reduce"`): no band, no rewind; the foot and the snow hold still; the read-out says PLAY and the date from the start.
 *
 * The play is made through the fake's own `playCard`, as the play form does, and the page is then signed in as a reader.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { Frame } from '../../../../engine/ui/frame/Frame.tsx';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import type { World } from '../../../../engine/ui/story.tsx';
import { timeMachine } from '../../cards/time-machine.ts';
import { STREAK_MS } from './Effect.tsx';

const DAY = 86_400_000;
/** The link in the words under the strip: e2e/time-machine.spec.ts presses it. */
const LINK_NAME = 'a link under the tape';
const FIRST = `The words as first posted, with ${'[url=https://example.com/tape]'}${LINK_NAME}[/url] in them.`;
const REST = [
  'I played forty of the contest entries last weekend, and the ones that felt good all used the default settings.',
  'Anyway the new level editor is fine. Stop asking for slopes. That is all, and I will not be taking questions.',
].join('\n\n');
/** A first line that runs long, so that it wraps over several lines of the strip's width. */
const LONG = 'Nothing here breaks, and nothing breaks here either, so this first line just keeps going and going, '.repeat(3).trim();

/** What the page shows once the world's play is done. */
let made: Promise<string> = Promise.resolve('');

const worldOf = (long: boolean): World => (fake, instance) => {
  const board = instance.boards.find((b) => !b.system)!.slug;
  const first = instance.classes[0]!.key;
  const owner = fake.seed.account('story-author', { seasoned: true });
  const author = fake.seed.character(owner, 'Spritey', first);
  const caster = fake.seed.account('story-caster', { seasoned: true });
  const hooligan = fake.seed.character(caster, 'Mrs. Hooligan', first);
  const reader = fake.seed.account('story-reader', { seasoned: true });
  /* The fake's clock is brought to the page's, and the post is dated against it: a rewind's point must lie in the past of the clock the play is made by. */
  fake.clock.advance(Date.now() - fake.clock.now());
  const now = fake.clock.now();
  const thread = fake.seed.thread(board, author, 'Season Two', 'The thread the tape is on.', { at: now - 4 * DAY });
  const post = fake.seed.post(thread.thread, author, `${long ? LONG : FIRST}\n\n${REST}`, { at: now - 3 * DAY });
  fake.seed.edit(post, author, 'The words as they stand now, after the edit.', { at: now - 2 * DAY });
  fake.seed.cards(caster, { [timeMachine.key]: 1 });
  fake.signInAs(caster);
  made = (async () => {
    const answer = await fake.playCard(timeMachine.key, hooligan, post, { to: post }, '', 'post');
    if (!answer.ok) throw new Error(`the play was refused: ${answer.error}`);
    fake.signInAs(reader);
    return thread.thread;
  })();
};

interface Args {
  readonly mode?: 'light' | 'dark';
  readonly reduced?: boolean;
  /** Keep the rewind on screen: its 600 ms timer is not let fire while the story is up. */
  readonly hold?: boolean;
}

function Taped({ mode = 'light', reduced = false, hold = false }: Args) {
  const { api, instance } = useKayfa();
  const [thread, setThread] = useState<string | null>(null);
  /* Before any child mounts (its effects would arm the timer first), the page's setTimeout lets the rewind's one timer go unheard; every other timer runs as it does. */
  useState(() => {
    if (!hold) return;
    const real = window.setTimeout.bind(window);
    window.setTimeout = ((fn: TimerHandler, ms?: number, ...rest: unknown[]) => (ms === STREAK_MS ? 0 : real(fn, ms, ...rest))) as typeof window.setTimeout;
    (window as { __twRealSetTimeout?: typeof real }).__twRealSetTimeout = real;
  });
  useEffect(() => () => {
    const real = (window as { __twRealSetTimeout?: typeof window.setTimeout }).__twRealSetTimeout;
    if (real) window.setTimeout = real;
  }, []);
  useEffect(() => {
    let live = true;
    void made.then(async (id) => {
      /* Every card is met, so no one-line tip hangs off a mark over the words. */
      for (const c of instance.cards) await api.closeCue(c.key);
      if (live) setThread(id);
    });
    return () => { live = false; };
  }, [api, instance]);
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-kb-mode', mode);
    root.setAttribute('data-kb-motion', reduced ? 'reduce' : 'full');
    return () => { root.removeAttribute('data-kb-mode'); root.removeAttribute('data-kb-motion'); };
  }, [mode, reduced]);
  return <Frame>{thread === null ? <div aria-busy="true" /> : <LoadedThread thread={thread} />}</Frame>;
}

const meta: Meta<typeof Taped> = {
  title: 'Boards/34 Time Machine',
  component: Taped,
  parameters: { world: worldOf(false), layout: 'fullscreen' },
  args: { mode: 'light' },
};
export default meta;

type Story = StoryObj<typeof Taped>;

export const Played: Story = {};
export const PlayedDark: Story = { args: { mode: 'dark' } };
/** The rewind held on screen, REW with no date. */
export const Rewinding: Story = { args: { hold: true } };
export const LongFirstLine: Story = { parameters: { world: worldOf(true) } };
export const Phone: Story = { globals: { viewport: { value: 'glassPhone390', isRotated: false } } };
export const Reduced: Story = { args: { reduced: true } };
