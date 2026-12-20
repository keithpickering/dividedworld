/**
 * The marks and the Lens on the mockup's post, as stories for the owner (docs/plans/2026-10-31-marks-and-the-lens-plan.md, Task 8;
 * the mockup they are set against is docs/research/2026-10-31-marks-and-the-lens/, whose three shots are `rest.png`, `lens.png`
 * and `held.png`): post #41 of the boards fixture, carrying four plays of two cards, three Whoops! layers (Mrs. Hooligan's magenta
 * under Pipewrench's orange under Gloomba's yellow, the top one's wash 18% done) and one Stick Around by a character with a very
 * long name. `WashedCleanAsItLanded` is #41 washed clean by its author with the top play's moment shown from its Lens row (As it landed). `AsItLandedLoading` is `LensWhoopsWho` with the top play's As it landed pressed and its moment's read never answering, so the tile stays busy (its label hidden, its loader centered). `HeldInsideAsItLanded` is `HeldInside` with the top Whoops!'s As it landed pressed, so the moment shows in the view with its plate on the view's post box. `WashedCleanAsItLandedNamed` is the same with Stick Around played on #41 before the top play, which a moment does not draw, so the row says "Also on the post then: …" under the pressed tile (the moment-plate plan, Task 3). No board draws these. Open each at 1440 by 1120, and its `Phone` twin at 390 by 844.
 *
 * `reader` is a player who wrote none of the thread (a new account with one character, signed in before the thread is read);
 * `author` is the moment's own player, who wrote #41 and so is never held and may wash its ink. `Rest` is the page as it opens,
 * `Lens*` the Lens open from a card's mark with its Who row folded or unfolded, and `HeldInside` is Stick Around's view over #44 with
 * Whoops! played under it, the Lens opened from the mark the view draws over the post, beside the hold's own box.
 *
 * Stick Around's hold is set to the thread stage (`HoldStage`), so the page does not take the reader over on its own: a story opens at
 * one state and stays there.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useMemo, useState } from 'react';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { cardOf } from '../../../../engine/ui/story.tsx';
import type { Fake } from '../../../../engine/ui/data/fake.ts';
import { Frame } from '../../../../engine/ui/frame/Frame.tsx';
import { useLocation } from '../../../../engine/ui/router.tsx';
import { ThreadScreen } from '../../../../engine/ui/thread/Thread.tsx';
import { packStroke } from '../../cards/whoops/points.ts';
import { BRUSH_PX, brushOf } from '../../cards/whoops/scrub.ts';
import { HoldStage, type HoldStageValue } from '../stick-around/Effect.tsx';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import { storyWork, useStoryMove } from '../../../../engine/ui/story-moves.ts';

const MINUTE = 60_000;
const ORANGE = '#ff9f43';
const YELLOW = '#ffd93d';
const LONG_NAME = 'Professor Hootenanny McGillicuddy III';

/** The layered card: Whoops!. */
const WHOOPS = 'whoops';
/** The takeover card: Stick Around. */
const STICK_AROUND = 'stick-around';
/** The other three kinds of the five-kinds scene, in the order they are played: Force Field, Autocorrect, Glitter Bomb. */
const OTHER_KINDS = ['force-field', 'autocorrect', 'glitter-bomb'];

/** `as-is` keeps the moment's own signed-in player (the Hold board's, a reader who is held). */
type Viewer = 'reader' | 'author' | 'as-is';
type Open = 'none' | 'whoops' | 'stick-around';

/* Strokes across the top of a 988x330 body, in shares with its aspect, a brush apart, packed as the card saves them: 18 rows, each washed three times. A pass takes `WASH_TAKES` of the field and not all of what it touches (docs/plans/2026-11-12-whoops-ink-field-design.md), so this leaves the top layer 97% washed on the desktop (the headline's 32%) and 32% on the phone, part of a splat and never all of it. */
const WHERE = brushOf(BRUSH_PX, { w: 988, h: 330 });
const STEP = 0.7;
const ROWS = 18;
const PASSES = 3;
const PARTLY = Array.from({ length: ROWS * PASSES }, (_, n) => {
  const i = n % ROWS;
  const y = 0.05 + i * (WHERE.width * WHERE.aspect) * STEP;
  return packStroke({ tool: 'wash', ...WHERE, points: [[0, y], [1, y]] });
});

/**
 * Hand a post its plays and their reactions, and sign in who is to read it, then say it is ready. `post` is the number the plays
 * go on, `cards` which kinds (Stick Around, as a third, is the caster with the long name's).
 */
function useSeeded(thread: string | null, viewer: Viewer, post: number, stickAround: boolean, clean = false, five = false, ended = false, earlier = false): boolean {
  const { api, instance } = useKayfa();
  const [ready, setReady] = useState(false);
  /* Looked up in render, so a key the instance lacks fails the story there and is not swallowed by the seeder's catch. */
  const whoops = cardOf(instance.cards, WHOOPS).key;
  const hold = cardOf(instance.cards, STICK_AROUND).key;
  const others = useMemo(() => (five ? OTHER_KINDS.map((k) => cardOf(instance.cards, k)) : []), [instance, five]);
  useEffect(() => {
    if (thread === null) return;
    let live = true;
    void storyWork((async () => {
      const fake = api as Fake;
      const acts = await api.acts(thread, 38, 46);
      const by = (seq: number) => acts.find((a) => a.seq === seq)?.character ?? null;
      const target = acts.find((a) => a.seq === post);
      const hooligan = by(40);
      const pipewrench = by(43);
      const gloomba = by(45) ?? by(38);
      if (!target || !pipewrench || !gloomba) throw new Error('the boards fixture has no post to play on, or no #43, and no #45 or #38');
      const played = (await api.postPlays([target.id])).plays.filter((a) => a.currentPayload.card === whoops);
      let bottom = played[0]?.id ?? null;
      const kinds = instance.reactions.map((r) => r.key);
      let fans = 0;
      const react = (act: string, kind: string | undefined, times: number) => {
        if (kind === undefined) return;
        for (let i = 0; i < times; i++) {
          const account = fake.seed.account(`story-fan-${++fans}`);
          fake.seed.react(account, fake.seed.character(account, `Story fan ${fans}`, instance.classes[0]!.key), act, kind);
        }
      };
      /* The first layer is the fixture's (on #41), or the story's own where the post has none (#44's). */
      if (bottom === null) {
        if (!hooligan) throw new Error('the boards fixture has no #40');
        bottom = fake.seed.card(hooligan, target.id, whoops, { layer: 1, config: { color: '#ff2bd6', seed: 101 }, message: 'you dropped your ink' });
      }
      react(bottom, kinds[0], 6);
      react(bottom, kinds[1], 2);
      fake.clock.advance(MINUTE);
      const second = fake.seed.card(pipewrench, target.id, whoops, { layer: 2, config: { color: ORANGE, seed: 202 }, message: 'for the archive' });
      react(second, kinds[2], 1);
      fake.clock.advance(MINUTE);
      /* `earlier`: Stick Around is played before the top layer, so the top play's moment finds it on the post and, as a takeover, names it and does not draw it. */
      const longName = () => {
        const account = fake.seed.account('story-long-name');
        const long = fake.seed.character(account, LONG_NAME, instance.classes[0]!.key);
        fake.clock.advance(MINUTE);
        fake.seed.card(long, target.id, hold, { message: 'required reading', ...(ended ? { ends: new Date(fake.clock.now() + 30 * MINUTE).toISOString() } : {}) });
      };
      if (stickAround && earlier) {
        longName();
        fake.clock.advance(MINUTE);
      }
      const top = fake.seed.card(gloomba, target.id, whoops, { layer: 3, config: { color: YELLOW, seed: 303 }, message: 'fine, I\'ll do it myself' });
      /*
       * Five kinds on the post (board 28): a play of each of the instance's other three cards, so the Lens's tab strip has more than it shows. Billing puts the
       * most drawn kind first (Whoops!) and then the newest, so these are played oldest first and Stick Around, below, last: the tabs stand in the board's order.
       */
      if (five) {
        for (const { key, name } of others) {
          fake.clock.advance(MINUTE);
          fake.seed.card(pipewrench, target.id, key, { message: `${name}, as one of five kinds` });
        }
      }
      if (stickAround) {
        if (!earlier) longName();
        /* Stick Around sets no duration of its own, so the story gives this play an end half an hour after it was played and lets the clock run past it: the row is an ended one, in a state the game can reach (a play an admin or a rule ends). */
        if (ended) fake.clock.advance(2 * 60 * MINUTE);
      }
      /* The top layer is partly washed, by the post's author, as they would save it; or, for `clean`, every layer washed clean since. */
      if (target.character && viewer !== 'as-is') {
        for (const [play, state] of clean ? [[bottom, { strokes: [], clean: true }], [second, { strokes: [], clean: true }], [top, { strokes: [], clean: true }]] as const : [[top, { strokes: PARTLY }]] as const) {
          const saved = await api.saveEffect(play, target.character, state);
          if (!saved.ok) throw new Error(`the wash was refused: ${saved.error}`);
        }
      }
      if (viewer === 'reader') {
        const account = fake.seed.account('story-reader');
        fake.seed.character(account, 'Story reader', instance.classes[0]!.key);
        fake.signInAs(account);
      }
      if (live) setReady(true);
      /* A seed refused leaves the story loading (aria-busy), and says why, rather than drawing a state its name does not. */
    })()).catch((e: unknown) => { console.error('the Lens story could not be seeded', e); });
    return () => { live = false; };
  }, [api, instance, thread, viewer, post, stickAround, clean, five, ended, earlier, whoops, hold, others]);
  return ready;
}

/** Scrolls the post into view once its mark is drawn, and opens the Lens from the card's mark and unfolds Who, as a player would. */
function Look({ post, open, who, landed = false }: { readonly post: number; readonly open: string | null; readonly who: boolean; readonly landed?: boolean }) {
  useStoryMove((run) => {
    if (run.stage === 0) {
      const article = document.getElementById(`post-${post}`);
      const mark = article?.querySelector<HTMLElement>(`.kb-mark[data-kb-card]${open ? `[data-kb-card="${open}"]` : ''}`);
      if (!article || !mark) return false;
      /* jsdom, where the stories are swept for accessibility, has no scrollIntoView; a throw in this timer ends the whole test run. */
      article.scrollIntoView?.({ block: 'center' });
      if (open === null) return true;
      mark.click();
      run.stage = 1;
    }
    if (run.stage === 1) {
      if (who) {
        const fold = document.querySelector<HTMLElement>('.kb-lens-fold');
        if (!fold) return false;
        if (fold.getAttribute('aria-expanded') === 'false') fold.click();
      }
      run.stage = 2;
    }
    if (!landed) return true;
    /* The top layer's row is first: its As it landed draws the post as that play found it. */
    const button = [...document.querySelectorAll<HTMLElement>('.kb-lens-row button')].find((b) => b.textContent === 'As it landed');
    if (!button) return false;
    button.click();
    return true;
  }, [post, open, who, landed], 100);
  return null;
}

interface Props { readonly viewer: Viewer; readonly open: Open; readonly who: boolean; readonly landed?: boolean; readonly five?: boolean; readonly ended?: boolean; readonly unanswered?: boolean; readonly earlier?: boolean }

function Post({ viewer, open, who, landed = false, five = false, ended = false, unanswered = false, earlier = false }: Props) {
  const { api, instance } = useKayfa();
  /* A moment's read that never answers keeps the pressed As it landed busy; the world's own read is put back when the story goes. */
  useEffect(() => {
    if (!unanswered) return;
    const fake = api as Fake;
    const real = fake.playMoment;
    fake.playMoment = () => new Promise(() => {});
    return () => { fake.playMoment = real; };
  }, [api, unanswered]);
  const thread = /^\/t\/([^/]+)/u.exec(useLocation().path)?.[1] ?? null;
  const ready = useSeeded(thread, viewer, 41, true, landed, five, ended, earlier);
  const card = open === 'none' ? null : cardOf(instance.cards, open === 'whoops' ? WHOOPS : STICK_AROUND).key;
  const stage: HoldStageValue = { mode: 'thread' };
  return (
    <Frame>
      <Look post={41} open={card} who={who} landed={landed || unanswered} />
      <HoldStage.Provider value={stage}>
        {thread && ready ? <LoadedThread thread={thread} /> : <div aria-busy="true" />}
      </HoldStage.Provider>
    </Frame>
  );
}

/** Stick Around's view over #44 (the Hold board's moment, a reader who is held), Whoops! played under it, and its Lens opened from the mark the view draws. */
function Held({ landed = false }: { readonly landed?: boolean }) {
  const thread = /^\/t\/([^/]+)/u.exec(useLocation().path)?.[1] ?? null;
  const ready = useSeeded(thread, 'as-is', 44, false);
  const stage: HoldStageValue = { mode: 'view', level: 0.4 };
  return (
    <Frame>
      <HeldLook landed={landed} />
      <HoldStage.Provider value={stage}>
        {thread && ready ? <LoadedThread thread={thread} /> : <div aria-busy="true" />}
      </HoldStage.Provider>
    </Frame>
  );
}

/** Opens the Lens on Whoops! from the mark inside the hold's view, and unfolds Who; with `landed`, presses the top layer's As it landed, which carries the moment into the view. */
function HeldLook({ landed = false }: { readonly landed?: boolean }) {
  useStoryMove((run) => {
    if (run.stage === 0) {
      const mark = document.querySelector<HTMLElement>('.kb-hold-view .kb-mark[data-kb-card="whoops"]');
      if (!mark) return false;
      mark.click();
      run.stage = 1;
    }
    const fold = document.querySelector<HTMLElement>('.kb-lens-fold');
    if (!fold) return false;
    if (fold.getAttribute('aria-expanded') === 'false') fold.click();
    if (!landed) return true;
    /* The top layer's row is first, as in `Look`. */
    const button = [...document.querySelectorAll<HTMLElement>('.kb-lens-row button')].find((b) => b.textContent === 'As it landed');
    if (!button) return false;
    button.click();
    return true;
  }, [landed], 100);
  return null;
}

const meta: Meta<typeof Post> = {
  title: 'Boards/01 Lens',
  component: Post,
  parameters: { moment: '01-main', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof Post>;
const phone = { parameters: { moment: '02-phone' } } as const;

/** The page as it opens for a reader (the mockup's `rest.png`): #41's marks, no Lens. */
export const Rest: Story = { args: { viewer: 'reader', open: 'none', who: false } };
/** The same for the post's author: the Whoops! mark has its gold notch. */
export const RestAuthor: Story = { args: { viewer: 'author', open: 'none', who: false } };
/** The Lens on Whoops!'s tab, Who folded. */
export const LensWhoops: Story = { args: { viewer: 'reader', open: 'whoops', who: false } };
/** The Lens on Whoops!'s tab, Who unfolded (the mockup's `lens.png`). */
export const LensWhoopsWho: Story = { args: { viewer: 'reader', open: 'whoops', who: true } };
/** `LensWhoopsWho` with the top play's As it landed pressed and its moment's read never answering: the tile stays busy, its label hidden and its loader centered in the width the label keeps. */
export const AsItLandedLoading: Story = { args: { viewer: 'reader', open: 'whoops', who: true, unanswered: true } };
/** The Lens on Stick Around's tab, Who folded. */
export const LensStickAround: Story = { args: { viewer: 'reader', open: 'stick-around', who: false } };
/** The Lens on Stick Around's tab, Who unfolded: the long name in its one row. */
export const LensStickAroundWho: Story = { args: { viewer: 'reader', open: 'stick-around', who: true } };
/** The author's Lens on Whoops!, Who unfolded: Wash and Write in ink beside Hold to scrub. */
export const LensAuthorWhoopsWho: Story = { args: { viewer: 'author', open: 'whoops', who: true } };
/** Five kinds of card on #41 (Whoops!, Stick Around, Glitter Bomb, Autocorrect, Force Field), the Lens on Whoops! with Who unfolded: the tab strip scrolls (board 28). */
export const FiveKinds: Story = { args: { viewer: 'reader', open: 'whoops', who: true, five: true } };
/** Stick Around's only play has been ended (the story seeds its end half an hour after it was played and runs the clock past it): its row is the ended row's compact button, under "Ended". */
export const EndedRow: Story = { args: { viewer: 'reader', open: 'stick-around', who: true, ended: true } };
/** Stick Around's view with Whoops! played under it, and its Lens opened inside the hold (the mockup's `held.png`). */
export const HeldInside: StoryObj<typeof Held> = { render: () => <Held />, parameters: { moment: '08-hold' } };

export const RestPhone: Story = { args: { viewer: 'reader', open: 'none', who: false }, ...phone };
export const RestAuthorPhone: Story = { args: { viewer: 'author', open: 'none', who: false }, ...phone };
export const LensWhoopsPhone: Story = { args: { viewer: 'reader', open: 'whoops', who: false }, ...phone };
export const LensWhoopsWhoPhone: Story = { args: { viewer: 'reader', open: 'whoops', who: true }, ...phone };
export const LensStickAroundPhone: Story = { args: { viewer: 'reader', open: 'stick-around', who: false }, ...phone };
export const LensStickAroundWhoPhone: Story = { args: { viewer: 'reader', open: 'stick-around', who: true }, ...phone };
/** #41 washed clean by its author, and the top Whoops!'s moment shown (As it landed): the three layers as that play found them. */
export const WashedCleanAsItLanded: Story = { args: { viewer: 'reader', open: 'whoops', who: true, landed: true } };
export const WashedCleanAsItLandedPhone: Story = { args: { viewer: 'reader', open: 'whoops', who: true, landed: true }, ...phone };
export const LensAuthorWhoopsWhoPhone: Story = { args: { viewer: 'author', open: 'whoops', who: true }, ...phone };
/** Stick Around's view with the top Whoops!'s As it landed pressed in the Lens the view draws: the moment is carried into the view, with its plate on the view's post box and the moment's edge around the box, in place of the hold's ring (the moment-plate plan, Task 4). */
export const HeldInsideAsItLanded: StoryObj<typeof Held> = { render: () => <Held landed />, parameters: { moment: '08-hold' } };
export const HeldInsidePhone: StoryObj<typeof Held> = { render: () => <Held />, parameters: { moment: '08-hold' }, globals: { viewport: { value: 'glassPhone390', isRotated: false } } };
/** The same, with Stick Around played on #41 before the top Whoops!: its moment does not draw a takeover, so under the pressed As it landed the row says "Also on the post then: Stick Around". */
export const WashedCleanAsItLandedNamed: Story = { args: { viewer: 'reader', open: 'whoops', who: true, landed: true, earlier: true } };
