/**
 * Stick Around's full-screen view, drawn first as a story for the owner (cards plan, Task 4 as amended 2026-10-30; glass
 * plan, board 08's amended entry): no board draws it, so it is looked at here before its tests or its manifest are
 * written. Board 08 (docs/research/2026-10-29-two-worlds/08-hold.html, 1440 by 980) stays the reference for the frame, the
 * tag, the release in the caster's words and the bar's look.
 *
 * Every story is Thwompson's view of #44 on the boards fixture's `08-hold` moment: Thwompson owns none of the thread's
 * characters, so the card holds them. The post is drawn by the thread's own article, with the real effect in it, as the
 * React board's story draws one post (engine/ui/reactions/Picker.board.stories.tsx); `HoldStage` holds one state still
 * (the thread with the post held, the view with its bar at 40%, the view with a long post scrolled midway) where the page
 * itself would move on.
 *
 * The last four are the hold under a Time Machine, from the rewind's picture, with the tape on the panel (docs/plans/2026-12-23-rewind-tape-plan.md, Task 3): the view on the light board, the dark and a phone, and the page itself. No board
 * moment holds a rewind, so each seeds a world of its own, and every other story names the board's moment for itself. e2e/time-machine.spec.ts reads these four.
 */
import { ENGINE_DEFAULT_PRONOUNS } from '../../../../engine/rules/pronouns.ts';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useMemo, useState } from 'react';
import { createPlays, effectCards, readPlays } from '../../../../engine/ui/cards/plays.ts';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import type { Act } from '../../../../engine/ui/data/api.ts';
import type { PostbitPerson } from '../../../../engine/ui/postbit/Postbit.tsx';
import { createMine } from '../../../../engine/ui/reactions/mine.ts';
import { useLocation } from '../../../../engine/ui/router.tsx';
import { seqOfHash } from '../../../../engine/ui/thread/pages.ts';
import { ActArticle, ThreadCtx, type ThreadContext } from '../../../../engine/ui/thread/Post.tsx';
import { createTallies } from '../../../../engine/ui/thread/tallies.ts';
import { Frame } from '../../../../engine/ui/frame/Frame.tsx';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import { cardOf, type World } from '../../../../engine/ui/story.tsx';
import { timeMachine } from '../../cards/time-machine.ts';
import { takeoverPending } from './takeover.ts';
import { HoldStage, type HoldStageValue } from './Effect.tsx';
import { storyWork, useStoryLift, useStoryMove } from '../../../../engine/ui/story-moves.ts';

/** A changelog long enough that the view has to scroll it: the real one, many times over, as Spritey would post it. */
const LONG_CHANGELOG = [
  '[b]Level editor 2.3: the full changelog (again, again, again)[/b]',
  ...Array.from({ length: 9 }, (_, i) => [
    `[b]Part ${i + 1}[/b]`,
    'Pipes can now face any of four directions. Diagonal pipes were tried and are not coming back.',
    'Undo goes back 200 steps instead of 20.\nThe tile picker remembers your last three tilesets.\nWater no longer flows uphill when the level is resized.\nCustom music loops at the point you set, not at the start of the file.\nFixed the crash when an enemy was placed inside another enemy.\nFixed a second, different crash when that happened in water.',
  ].join('\n\n')),
  'Every one of these was requested in this forum. You\'re welcome. Please read it this time.',
].join('\n\n');

interface Read { readonly context: ThreadContext; readonly act: Act; readonly person: PostbitPerson | undefined }

/** The post the moment's address names, read and drawn as the thread does, with its card plays read as the thread reads them. */
function HeldPost({ stage, long = false, inked = false }: { readonly stage: HoldStageValue; readonly long?: boolean; readonly inked?: boolean }) {
  const { api, settings, ui } = useKayfa();
  const loc = useLocation();
  const thread = /^\/t\/([^/]+)$/u.exec(loc.path)?.[1] ?? null;
  const seq = seqOfHash(loc.hash);
  const tallies = useMemo(() => createTallies(), []);
  const mine = useMemo(() => createMine(), []);
  const [read, setRead] = useState<Read | null>(null);
  useEffect(() => {
    void storyWork((async () => {
      if (thread === null || seq === null) return;
      const [summary, [found]] = await Promise.all([api.thread(thread), api.acts(thread, seq, seq)]);
      if (!summary || !found) return;
      const act: Act = long ? { ...found, currentPayload: { ...found.currentPayload, body: LONG_CHANGELOG } } : found;
      const author = act.character;
      let person: PostbitPerson | undefined;
      if (author !== null) {
        const [[character], stats, standings] = await Promise.all([api.characters([author]), api.characterStats([author]), api.standingAmounts([author])]);
        if (character) person = { character, posts: stats[author]?.posts ?? 0, standing: standings[author] ?? null, revealed: null };
      }
      tallies.merge(act.id, (await api.tallies([act.id]))[act.id] ?? {});
      mine.merge(act.id, await api.myReactions([act.id]));
      const plays = createPlays();
      await readPlays(api, plays, [act.id], effectCards(ui));
      /* A Whoops! played before the hold, so the hold wraps the ink (`inked`): the board draws no such post, and the e2e reads that its controls stay in front. */
      if (inked) {
        const first = Date.parse(plays.get(act.id).plays[0]?.playedAt ?? act.createdAt) - 60_000;
        const payload = { card: 'whoops', layer: 1, message: 'you dropped your ink', config: { color: '#ff2bd6', seed: 20261029 } };
        plays.add([{ ...act, id: '99999999-0000-4000-8000-0000000000a1', kind: 'card', seq: null, targetActId: act.id, createdAt: new Date(first).toISOString(), payload, currentPayload: payload }]);
      }
      setRead({
        act, person,
        context: { thread, perPage: settings.postsPerPage, summary, tallies, mine, plays, nameOf: () => 'Gloomba', faceOf: () => null, pronounsOf: () => ENGINE_DEFAULT_PRONOUNS, observer: null, quote: null, changed: () => {} },
      });
    })());
  }, [api, settings, ui, thread, seq, tallies, mine, long, inked]);
  /*
   * The card's effect is a lazy chunk (cards/stick-around/ui.ts) drawn inside a Suspense, and the view is its child: the seed lands before the chunk does, so the story is busy
   * until what it shows has drawn. A live story's view is lifted by the page's takeover once the reader has been quiet, which is the page's doing and not the story's drawing: it is the
   * story's lift, marked apart (engine/ui/story-moves.ts), so a harness reads the lifted view and a test that holds the lift off by scrolling on (e2e/hold.spec.ts) waits for the drawing alone.
   */
  useStoryMove(() => document.querySelector(stage.mode === 'view' ? '.kb-hold-view' : '[data-kb-hold]') !== null, [stage.mode]);
  useStoryLift(stage.mode === 'live' ? () => document.querySelector('[data-kb-hold]') !== null && !takeoverPending() : false, [stage.mode]);
  if (!read) return <div aria-busy="true" />;
  return (
    <div style={{ minHeight: '100vh', boxSizing: 'border-box', padding: stage.mode === 'live' ? '55vh 32px 150vh' : '24px 32px', background: 'var(--kb-bg)', color: 'var(--kb-fg)' }}>
      <HoldStage.Provider value={stage}>
        <ThreadCtx.Provider value={read.context}>
          <ActArticle act={read.act} person={read.person} layout="side" slid={false} />
        </ThreadCtx.Provider>
      </HoldStage.Provider>
    </div>
  );
}

const MINUTE = 60_000;
/** What the page shows once a rewound world's plays are done. */
let rewound: Promise<string> = Promise.resolve('');

/** A post held by Stick Around, edited since, under a Time Machine that returns it to the edit before: the reader, who played neither card and wrote nothing, is held from the picture. */
const rewoundWorld: World = (fake, instance) => {
  const board = instance.boards.find((b) => !b.system)!.slug;
  const first = instance.classes[0]!.key;
  const owner = fake.seed.account('story-author', { seasoned: true });
  const author = fake.seed.character(owner, 'Spritey', first);
  const caster = fake.seed.account('story-caster', { seasoned: true });
  const hooligan = fake.seed.character(caster, 'Mrs. Hooligan', first);
  const reader = fake.seed.account('story-reader', { seasoned: true });
  fake.clock.advance(Date.now() - 30 * MINUTE - fake.clock.now());
  const wait = (minutes: number) => fake.clock.advance(minutes * MINUTE);
  const thread = fake.seed.thread(board, author, 'Season Two', 'The thread the tape is on.');
  const body = 'The new level editor is fine.\n\nStop asking for slopes. They are not coming.';
  const post = fake.seed.post(thread.thread, author, body);
  /* Enough after it that the page scrolls on, so a reader can stop on the held post and be let go past it. */
  for (const words of ['Slopes when?', 'He said they are not coming.', 'So, next season then.', 'I would settle for a ramp.', 'A ramp is a slope.', 'A ramp is a slope with ambition.']) fake.seed.post(thread.thread, hooligan, words);
  fake.seed.cards(caster, { [timeMachine.key]: 1 });
  rewound = (async () => {
    wait(1);
    fake.seed.card(hooligan, post, cardOf(instance.cards, 'stick-around').key, { message: 'required reading' });
    wait(10);
    fake.signInAs(owner);
    const point = await fake.edit(post, author, `${body}\n\nEdit: still not taking questions.`);
    if (!point.ok) throw new Error(`the edit was refused: ${point.error}`);
    const to = (await fake.history(post)).at(-1)!.id;
    wait(1);
    const later = await fake.edit(post, author, 'Never mind.');
    if (!later.ok) throw new Error(`the edit was refused: ${later.error}`);
    wait(10);
    fake.signInAs(caster);
    const answer = await fake.playCard(timeMachine.key, hooligan, post, { to }, '', 'post');
    if (!answer.ok) throw new Error(`the play was refused: ${answer.error}`);
    fake.signInAs(reader);
    return thread.thread;
  })();
};

const VIEW: HoldStageValue = { mode: 'view', level: 0.4 };
const LIVE: HoldStageValue = { mode: 'live' };

function RewoundView({ mode, stage }: { readonly mode: 'light' | 'dark'; readonly stage: HoldStageValue }) {
  const [thread, setThread] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void storyWork(rewound.then((id) => { if (live) setThread(id); }).catch((e: unknown) => { console.error('the rewound story could not be seeded', e); }));
    return () => { live = false; };
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-kb-mode', mode);
    return () => root.removeAttribute('data-kb-mode');
  }, [mode]);
  useStoryMove(() => document.querySelector(stage.mode === 'view' ? '.kb-hold-view .dw-tm-layer' : '.dw-tm-layer') !== null, []);
  return <Frame>{thread === null ? <div aria-busy="true" /> : <HoldStage.Provider value={stage}><LoadedThread thread={thread} /></HoldStage.Provider>}</Frame>;
}

const meta: Meta<typeof HeldPost> = {
  title: 'Boards/08 Hold',
  component: HeldPost,
  parameters: { layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof HeldPost>;

/** Board 08's moment (engine/ui/story.tsx). */
const HOLD = { moment: '08-hold' };
const underRewind = (mode: 'light' | 'dark', stage: HoldStageValue = VIEW): Story => ({ parameters: { world: rewoundWorld }, render: () => <RewoundView mode={mode} stage={stage} /> });

/** The post held in its thread: the game's frame and the card's tag on the post, before it takes the reader over. */
export const HeldInThread: Story = { parameters: HOLD, args: { stage: { mode: 'thread' } } };

/** The full-screen view at board 08's size (1440 by 980), the bar at 40%, the caster's checkbox at the end of the short post. */
export const View: Story = { parameters: HOLD, args: { stage: { mode: 'view', level: 0.4 } } };

/** A long post, read midway in the view: it scrolls inside, and the release stands at its end, out of sight until it is read to. */
export const LongPostScrolled: Story = { parameters: HOLD, args: { stage: { mode: 'view', level: 0.4, scrolled: 0.5 }, long: true } };

/** The view on the Phone board's 390 by 844. */
export const Phone: Story = {
  parameters: HOLD,
  args: { stage: { mode: 'view', level: 0.4 } },
  globals: { viewport: { value: 'glassPhone390', isRotated: false } },
};

/** The page itself, on a longer page: the post pulls the reader in when they stop with it in view, and a push past its end fills the bar. Try it. */
export const Live: Story = { parameters: HOLD, args: { stage: { mode: 'live' } } };

/** The page itself with a long post, which the view has to scroll to its end before a push past it counts (e2e/hold.spec.ts reads it so). */
export const LiveLongPost: Story = { parameters: HOLD, args: { stage: { mode: 'live' }, long: true } };

/** A post with Whoops!'s ink under the hold, in its thread: the hold wraps the ink, and the post's tags, reactions and actions still stand in front of it (e2e/whoops.spec.ts reads it so). */
export const WhoopsUnderHold: Story = { parameters: HOLD, args: { stage: { mode: 'thread' }, inked: true } };

/** The page itself with Whoops!'s ink under the hold: a reader's unsaved scrubbing must survive the lift into the view and the release back (e2e/hold.spec.ts reads it so). */
export const LiveInked: Story = { parameters: HOLD, args: { stage: { mode: 'live' }, inked: true } };

/** The view under a Time Machine: the tape on the whole panel, its read-out in the title bar. */
export const UnderRewind: Story = underRewind('light');
export const UnderRewindDark: Story = underRewind('dark');
export const UnderRewindPhone: Story = { ...underRewind('light'), globals: { viewport: { value: 'glassPhone390', isRotated: false } } };

/** The page itself under a Time Machine: the reader is pulled in from the taped post, and let go back to it. Try it. */
export const UnderRewindLive: Story = underRewind('light', LIVE);
