/**
 * A rewound post with its picture, as a story for the owner's eye (docs/plans/2026-12-22-time-machine-moments-plan.md, Task 3): a Whoops! splat its author has washed since, an Autocorrect
 * strip its author has peeled since and a Kick Me sign whose time has run out, all back under a Time Machine as they stood at the edit it returns to. `Before` is the same post with no Time
 * Machine. Open it at 1440 by 1120; `Phone` is at 390 by 844. It stands beside the instance's own cards because a washed splat is saved in Whoops!'s own strokes, which the engine does not know.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { Frame } from '../../../../engine/ui/frame/Frame.tsx';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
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

function Rewound() {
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
