/**
 * A rewound post with its picture, as a story for the owner's eye (docs/plans/2026-12-22-time-machine-moments-plan.md, Task 3): a Whoops! splat its author has washed since, an Autocorrect
 * strip its author has peeled since and a Kick Me sign whose time has run out, all back under a Time Machine as they stood at the edit it returns to. `Before` is the same post with no Time
 * Machine. Open it at 1440 by 1120; `Phone` is at 390 by 844. It stands beside the instance's own cards because a washed splat is saved in Whoops!'s own strokes, which the engine does not know.
 *
 * The rest are one for each place the tape goes (docs/plans/2026-12-23-rewind-tape-plan.md, Task 2): a rewound post of a few lines between two others, under the card that folds (shut and open), the two that
 * cover and the two that fill, on the light board and the dark, and the bar on a phone. `HotBoxSign`, `AdFlockSign` and `BarCrowded` are what e2e/time-machine.spec.ts measures.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { Frame } from '../../../../engine/ui/frame/Frame.tsx';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import { storyPoll } from '../../../../engine/ui/story-moves.ts';
import { cardOf, type World } from '../../../../engine/ui/story.tsx';
import { timeMachine } from '../../cards/time-machine.ts';
import { packStroke } from '../../cards/whoops/points.ts';
import { BRUSH_PX, brushOf } from '../../cards/whoops/scrub.ts';

const MINUTE = 60_000;
const BODY = [
  'I played forty of the contest entries last weekend, and the ones that felt good all used the default settings.',
  'Anyway the new level editor is fine. Stop asking for slopes.',
  'That is all, and I will not be taking questions.',
].join('\n\n');

/* Passes of the brush across part of a 988x330 body, a brush apart: enough that the splat is plainly washed, with some left to see. */
const WHERE = brushOf(BRUSH_PX, { w: 988, h: 330 });
const WASHED = Array.from({ length: 12 }, (_, i) => {
  const y = 0.1 + i * WHERE.width * WHERE.aspect * 0.7;
  return packStroke({ tool: 'wash', ...WHERE, points: [[0, y], [0.7, y]] });
});

/** What the page shows once the world's plays are done. */
let made: Promise<string> = Promise.resolve('');

const worldOf = (rewinds: boolean): World => (fake, instance) => {
  const board = instance.boards.find((b) => !b.system)!.slug;
  const first = instance.classes[0]!.key;
  const owner = fake.seed.account('story-author', { seasoned: true });
  const author = fake.seed.character(owner, 'Spritey', first);
  const caster = fake.seed.account('story-caster', { seasoned: true });
  const hooligan = fake.seed.character(caster, 'Mrs. Hooligan', first);
  const reader = fake.seed.account('story-reader', { seasoned: true });
  /* The fake's clock is brought to shortly before the page's, so the cards are played, washed and run out in the past of the clock the rewind is played by. */
  fake.clock.advance(Date.now() - 30 * MINUTE - fake.clock.now());
  const wait = (minutes: number) => fake.clock.advance(minutes * MINUTE);
  const thread = fake.seed.thread(board, author, 'Season Two', 'The thread the tape is on.');
  const post = fake.seed.post(thread.thread, author, BODY);
  fake.seed.cards(caster, { [timeMachine.key]: 1 });
  made = (async () => {
    wait(1);
    const splat = fake.seed.card(hooligan, post, cardOf(instance.cards, 'whoops').key, { message: '', config: { color: '#ffd93d', seed: 303 } });
    const tape = fake.seed.card(hooligan, post, cardOf(instance.cards, 'autocorrect').key, { message: '', config: { phrase: 'That is all', replacement: 'This is war' } });
    fake.seed.card(hooligan, post, cardOf(instance.cards, 'kick-me').key, { message: '', ends: new Date(fake.clock.now() + 10 * MINUTE).toISOString() });
    wait(1);
    fake.signInAs(owner);
    wait(1);
    const point = await fake.edit(post, author, `${BODY}\n\nEdit: still not taking questions.`);
    if (!point.ok) throw new Error(`the edit was refused: ${point.error}`);
    const to = (await fake.history(post)).at(-1)!.id;
    wait(1);
    /* The author cleans up after the edit: what a rewind to it undoes for everyone to see. */
    for (const [play, state] of [[splat, { strokes: WASHED }], [tape, { peeled: [0] }]] as const) {
      const saved = await fake.saveEffect(play, author, state);
      if (!saved.ok) throw new Error(`the cleaning was refused: ${saved.error}`);
    }
    wait(20);
    if (!rewinds) { fake.signInAs(reader); return thread.thread; }
    fake.signInAs(caster);
    const answer = await fake.playCard(timeMachine.key, hooligan, post, { to }, '', 'post');
    if (!answer.ok) throw new Error(`the play was refused: ${answer.error}`);
    fake.signInAs(reader);
    return thread.thread;
  })();
};

/** A few lines, so a card over the row has a row to be seen on. */
const LINES = ['The new level editor is fine.', 'Stop asking for slopes. They are not coming.', 'I will not be taking questions.'].join('\n\n');

/** A rewound post under `keys`, played before the edit the rewind returns to, so the rewind brings each back from the picture; a post stands before it and one after. */
const worldUnder = (keys: readonly string[], name = 'Spritey'): World => (fake, instance) => {
  const board = instance.boards.find((b) => !b.system)!.slug;
  const first = instance.classes[0]!.key;
  const owner = fake.seed.account('story-author', { seasoned: true });
  const author = fake.seed.character(owner, name, first);
  const caster = fake.seed.account('story-caster', { seasoned: true });
  const hooligan = fake.seed.character(caster, 'Mrs. Hooligan', first);
  const reader = fake.seed.account('story-reader', { seasoned: true });
  fake.clock.advance(Date.now() - 30 * MINUTE - fake.clock.now());
  const wait = (minutes: number) => fake.clock.advance(minutes * MINUTE);
  /* Each has posted before, so neither post here opens under a debut plate. */
  fake.seed.thread(board, author, 'Hello', 'Hello, all.');
  fake.seed.thread(board, hooligan, 'Me too', 'Hello, all.');
  const thread = fake.seed.thread(board, hooligan, 'Season Two', 'The thread the tape is on.');
  const post = fake.seed.post(thread.thread, author, LINES);
  fake.seed.post(thread.thread, hooligan, 'Noted, and ignored.');
  fake.seed.cards(caster, { [timeMachine.key]: 1 });
  made = (async () => {
    wait(1);
    for (const key of keys) fake.seed.card(hooligan, post, cardOf(instance.cards, key).key, { message: '', config: key === 'hot-box' ? { color: '#8c8c8c' } : key === 'whoops' ? { color: '#ffd93d', seed: 303 } : {} });
    /* Past the edit grace window, so the edit is a version a rewind can name. */
    wait(10);
    fake.signInAs(owner);
    const point = await fake.edit(post, author, `${LINES}\n\nEdit: still not taking questions.`);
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

interface Args {
  readonly mode?: 'light' | 'dark';
  /** Press the bar once it is up, so the story is the post open under it. */
  readonly open?: boolean;
}

function Rewound({ mode = 'light', open = false }: Args) {
  const { api, instance } = useKayfa();
  const [thread, setThread] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void made.then(async (id) => {
      /* Every card is met, so no one-line tip hangs off a mark over the words. */
      for (const c of instance.cards) await api.closeCue(c.key);
      if (live) setThread(id);
    }).catch((e: unknown) => { console.error('the rewound story could not be seeded', e); });
    return () => { live = false; };
  }, [api, instance]);
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-kb-mode', mode);
    return () => root.removeAttribute('data-kb-mode');
  }, [mode]);
  useEffect(() => {
    if (!open || thread === null) return undefined;
    return storyPoll(() => {
      const show = [...document.querySelectorAll<HTMLButtonElement>('.kb-fold-toggle')].find((b) => b.getAttribute('aria-expanded') === 'false');
      show?.click();
      return show !== undefined;
    }, 100);
  }, [open, thread]);
  return <Frame>{thread === null ? <div aria-busy="true" /> : <LoadedThread thread={thread} />}</Frame>;
}

const meta: Meta<typeof Rewound> = {
  title: 'Boards/34 Time Machine/Picture',
  component: Rewound,
  parameters: { world: worldOf(true), layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof Rewound>;

export const Before: Story = { parameters: { world: worldOf(false) } };
export const WashedAndWornOff: Story = {};
export const WashedAndWornOffPhone: Story = { globals: { viewport: { value: 'glassPhone390', isRotated: false } } };

const under = (keys: readonly string[], args: Args = {}, name?: string): Story => ({ args, parameters: { world: worldUnder(keys, name) } });

export const BarShut: Story = under(['below-the-fold']);
export const BarShutDark: Story = under(['below-the-fold'], { mode: 'dark' });
export const BarOpen: Story = under(['below-the-fold'], { open: true });
export const BarOpenDark: Story = under(['below-the-fold'], { mode: 'dark', open: true });
export const BarPhone: Story = { ...under(['below-the-fold']), globals: { viewport: { value: 'glassPhone390', isRotated: false } } };
export const Curtain: Story = under(['its-curtains']);
export const CurtainDark: Story = under(['its-curtains'], { mode: 'dark' });
export const Tv: Story = under(['tune-it-out']);
export const TvDark: Story = under(['tune-it-out'], { mode: 'dark' });
export const AdFlock: Story = under(['adflock']);
export const AdFlockDark: Story = under(['adflock'], { mode: 'dark' });
export const HotBox: Story = under(['hot-box']);
export const HotBoxDark: Story = under(['hot-box'], { mode: 'dark' });
export const AdFlockSign: Story = under(['adflock', 'kick-me']);
export const HotBoxSign: Story = under(['hot-box', 'kick-me']);
/** A long name and a strip of marks, for the widths where the bar has no room for all of it. */
export const BarCrowded: Story = under(['below-the-fold', 'whoops', 'hot-box', 'kick-me', 'autocorrect', 'its-curtains', 'adflock'], {}, 'Sir Spritey of the Long Hall');
