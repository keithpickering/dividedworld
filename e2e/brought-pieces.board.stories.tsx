/**
 * A post under a Time Machine whose picture folds, covers and fills the row, for e2e/brought-pieces.spec.ts: the row holds the empty elements of the pieces the rewind brought back (engine/ui/cards/brought.ts),
 * and the spec asks a browser whether any of them takes a pointer. The story is the end-to-end build's alone: web/src/data/fixtures/stories.tsx adds `e2e/*.board.stories.tsx` to its globs.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { useKayfa } from '../engine/ui/context.tsx';
import { Frame } from '../engine/ui/frame/Frame.tsx';
import { LoadedThread } from '../engine/ui/loaded.tsx';
import { storyWait, storyWork } from '../engine/ui/story-moves.ts';
import { cardOf, type World } from '../engine/ui/story.tsx';

const MINUTE = 60_000;

let made: string | null = null;

const world: World = (fake, instance) => {
  const cls = instance.classes[0]!.key;
  const board = instance.boards.find((b) => !b.system)!.slug;
  const owner = fake.seed.account('story-author', { seasoned: true });
  const author = fake.seed.character(owner, 'Spritey', cls);
  const caster = fake.seed.account('story-caster', { seasoned: true });
  const hooligan = fake.seed.character(caster, 'Mrs. Hooligan', cls);
  const reader = fake.seed.account('story-reader', { seasoned: true });
  /* The fake's clock is brought to shortly before the page's, so the cards are played in the past of the clock the rewind is played by. */
  fake.clock.advance(Date.now() - 30 * MINUTE - fake.clock.now());
  const wait = (minutes: number) => fake.clock.advance(minutes * MINUTE);
  const thread = fake.seed.thread(board, author, 'Season Two', 'The thread the pieces are on.');
  const post = fake.seed.post(thread.thread, author, 'The first words.');
  const rewind = cardOf(instance.cards, 'time-machine').key;
  fake.seed.cards(caster, { [rewind]: 1 });
  void storyWork((async () => {
    wait(1);
    for (const key of ['below-the-fold', 'its-curtains', 'hot-box']) fake.seed.card(hooligan, post, cardOf(instance.cards, key).key, { message: '', config: {} });
    /* Past the edit grace window, so the edit is a version a rewind can name. */
    wait(10);
    fake.signInAs(owner);
    const edit = await fake.edit(post, author, 'The second words.');
    if (!edit.ok) throw new Error(`the edit was refused: ${edit.error}`);
    const to = (await fake.history(post)).at(-1)!.id;
    wait(1);
    /* The words move on, so there is something to go back from. */
    const later = await fake.edit(post, author, 'The third words.');
    if (!later.ok) throw new Error(`the edit was refused: ${later.error}`);
    wait(10);
    fake.signInAs(caster);
    const answer = await fake.playCard(rewind, hooligan, post, { to }, '', 'post');
    if (!answer.ok) throw new Error(`the play was refused: ${answer.error}`);
    fake.signInAs(reader);
    made = thread.thread;
  })());
};

function Brought() {
  const { api, instance } = useKayfa();
  const [thread, setThread] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void storyWork((async () => {
      /* Every card is met, so no one-line tip hangs off the bar. */
      for (const c of instance.cards) await api.closeCue(c.key);
      for (let i = 0; i < 40 && made === null; i++) await storyWait(50);
      if (made === null) throw new Error('the rewound story has no thread');
      if (live) setThread(made);
    })());
    return () => { live = false; };
  }, [api, instance]);
  return <Frame>{thread === null ? <div aria-busy="true" /> : <LoadedThread thread={thread} />}</Frame>;
}

const meta: Meta<typeof Brought> = {
  title: 'E2E/Brought Pieces',
  component: Brought,
  parameters: { layout: 'fullscreen', world },
};
export default meta;

export const Rewound: StoryObj<typeof Brought> = {};
