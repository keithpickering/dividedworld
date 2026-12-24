/**
 * A post under a Time Machine whose picture folds, covers and fills the row, and one whose picture leaves it, for e2e/brought-pieces.spec.ts: the row holds the empty elements of the pieces the rewind brought back (engine/ui/cards/brought.ts),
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

/** The thread each story's world makes, by the cards its post wears. */
const made = new Map<string, string>();

const worldOf = (cards: readonly string[]): World => (fake, instance) => {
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
    for (const key of cards) fake.seed.card(hooligan, post, cardOf(instance.cards, key).key, { message: '', config: {} });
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
    made.set(cards.join(), thread.thread);
  })());
};

function Brought({ cards, round = false }: { readonly cards: readonly string[]; readonly round?: boolean }) {
  const { api, instance } = useKayfa();
  const [thread, setThread] = useState<string | null>(null);
  useEffect(() => {
    if (!round) return undefined;
    const root = document.documentElement;
    /* A round theme's own radius (instances/divided-world/ui/themes/minimal-green.css). */
    root.style.setProperty('--kb-radius', '8px');
    return () => { root.style.removeProperty('--kb-radius'); };
  }, [round]);
  useEffect(() => {
    let live = true;
    void storyWork((async () => {
      /* Every card is met, so no one-line tip hangs off the bar. */
      for (const c of instance.cards) await api.closeCue(c.key);
      for (let i = 0; i < 40 && !made.has(cards.join()); i++) await storyWait(50);
      const found = made.get(cards.join());
      if (found === undefined) throw new Error('the rewound story has no thread');
      if (live) setThread(found);
    })());
    return () => { live = false; };
  }, [api, instance, cards]);
  return <Frame>{thread === null ? <div aria-busy="true" /> : <LoadedThread thread={thread} />}</Frame>;
}

const meta: Meta<typeof Brought> = {
  title: 'E2E/Brought Pieces',
  component: Brought,
  parameters: { layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof Brought>;

const under = (cards: readonly string[]): Story => ({ args: { cards }, parameters: { world: worldOf(cards) } });

export const Rewound: Story = under(['below-the-fold', 'its-curtains', 'hot-box']);
/** The rewound post is the thread's last, at the frame's round foot (round as a theme may make it), under the card whose layer is drawn past its row. */
export const LastPost: Story = { ...under(['adflock']), args: { cards: ['adflock'], round: true } };
