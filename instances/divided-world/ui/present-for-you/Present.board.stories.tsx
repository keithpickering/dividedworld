/**
 * Present For You as stories for the owner's word (docs/plans/2026-12-05-present-renders-plan.md, Task 10; design, sections 1 to 3): the rendered box in the giver's wrapping, its shake, and what each open sets off.
 * Open them at 1440 by 1120.
 *
 * - `RestLight`, `RestDark`: four posts of a thread, each with a box in its own wrapping (Cherry and Gold, Forest and Red, Grape and Sky, Snow and Black), at rest, on a light board and a dark one. The reader is the giver.
 * - `Shake`: the author's box with the Open pressed and the answer never coming, so the box shakes for as long as the page is open.
 * - `OpenSweet`, `OpenSalty`, `OpenPepperoni`, `OpenGear`, `OpenReturned`: the author's box, with the Open pressed once the box is drawn, holding a sweet card (confetti), a salty one (Steel Chair's puff from the box's mouth),
 *   a pepperoni one (both), a piece of gear (confetti) and a Move that cannot land (a small gray fizzle, the gift back in the giver's hand). Each is a gift to give, so it lands nothing and the burst is the whole show.
 * - `Origin`, `OriginOpenSalty`: the same post in a spun thread's ORIGIN box, shown live, as it is and with the Open pressed on a salty gift: the puff fills the box's content area, border to border.
 * - `Reduced`: motion reduced (`data-kb-motion="reduce"`), a sweet gift opened: no shake and no burst, the box goes with the answer.
 *
 * The giver wraps through the fake's own `playCard`, as the play form does, and the page is then signed in as the reader. The Open is pressed by the story, since the story route renders no play function.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { Frame } from '../../../../engine/ui/frame/Frame.tsx';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import { useStoryMove } from '../../../../engine/ui/story-moves.ts';
import { giftChoices, type Gift } from '../../../../engine/rules/cards.ts';
import type { Instance } from '../../../../engine/rules/types.ts';
import type { Fake } from '../../../../engine/ui/data/fake.ts';
import { cardOf, type World } from '../../../../engine/ui/story.tsx';
import { presentForYou } from '../../cards/present-for-you.ts';

type Flavor = 'sweet' | 'salty' | 'pepperoni';
type Held = Flavor | 'gear' | 'returned';
type Role = 'giver' | 'author';

const WRAPPINGS = [
  { paper: 'cherry', ribbon: 'gold' },
  { paper: 'forest', ribbon: 'red' },
  { paper: 'grape', ribbon: 'sky' },
  { paper: 'snow', ribbon: 'black' },
] as const;
const GEAR = 'baseball-cap';
const WORDS = [
  'The physics in the original engine were never the problem, and I will say so again.',
  'I played forty of the contest entries last weekend, and the ones that felt good all used the default settings.',
  'Anyway the new level editor is fine. Stop asking for slopes. That is all, and I will not be taking questions.',
].join('\n\n');
/** The spun thread's title, which the page finds it by. */
const SPUN = 'Spun out of the box';

/** What the page shows once the world's wrapping is done: the thread to open, and the one spun from it where a story shows the ORIGIN box. */
interface Made { readonly thread: string }
let made: Promise<Made> = Promise.resolve({ thread: '' });

/** The first card of the instance of this flavor that a present can be given (`give`), so the story holds no card's name that the instance might drop. */
const giftOf = (instance: Instance, flavor: Flavor): string => {
  const found = giftChoices(presentForYou, instance.cards, instance.settings).find((c) => c.give && c.card.alignment === flavor);
  if (!found) throw new Error(`the instance has no ${flavor} card a present can be given`);
  return found.card.key;
};

interface Spec {
  /** One box per wrapping, each on its own post, or one box on one post. */
  readonly wrappings: readonly (typeof WRAPPINGS)[number][];
  readonly held: Held;
  readonly role: Role;
  /** Shown in a spun thread's ORIGIN box. */
  readonly origin?: boolean;
  /** The open's request never answers. */
  readonly hang?: boolean;
}

const worldOf = (spec: Spec): World => (fake, instance) => {
  const [first, second] = instance.classes;
  const board = instance.boards.find((b) => !b.system)!.slug;
  const giver = fake.seed.account('story-giver', { seasoned: true });
  const hooligan = fake.seed.character(giver, 'Mrs. Hooligan', (second ?? first)!.key);
  const owner = fake.seed.account('story-author', { seasoned: true });
  const author = fake.seed.character(owner, 'Spritey', first!.key);
  /* A second mask of the author's, which spins the thread an ORIGIN box shows: the box is the author's own post. */
  const spinner = fake.seed.character(owner, 'Pipewrench', first!.key);
  const thread = fake.seed.thread(board, author, 'Season Two', 'The thread the presents are on.');
  const posts = spec.wrappings.map(() => fake.seed.post(thread.thread, author, WORDS));
  fake.seed.wallet(giver, 900 * spec.wrappings.length);
  const gift: Gift = spec.held === 'gear' ? { kind: 'gear', gear: GEAR }
    : spec.held === 'returned' ? { kind: 'card', card: cardOf(instance.cards, 'whoops').key, config: { color: '#19e3ff', seed: 2591 }, how: 'spring' }
      : { kind: 'card', card: giftOf(instance, spec.held), config: {}, how: 'give' };
  fake.seed.cards(giver, { [presentForYou.key]: spec.wrappings.length, ...(gift.kind === 'card' ? { [gift.card]: spec.wrappings.length } : {}) });
  if (gift.kind === 'gear') fake.seed.gear(giver, { [GEAR]: spec.wrappings.length });
  if (spec.held === 'returned') {
    /* Three Whoops! on the post already: a fourth cannot land, so the open comes back with the Move in the giver's hand. */
    const filler = fake.seed.character(fake.seed.account('filler', { seasoned: true }), 'Filler', first!.key);
    posts.forEach((post) => [1, 2, 3].forEach((layer) => fake.seed.card(filler, post, gift.kind === 'card' ? gift.card : 'whoops', { layer, live: true, config: gift.kind === 'card' ? gift.config : {}, message: 'Filler' })));
  }
  fake.signInAs(giver);
  made = (async () => {
    for (const [i, post] of posts.entries()) {
      const answer = await (fake as Fake).playCard(presentForYou.key, hooligan, post, spec.wrappings[i]!, '', 'post', undefined, undefined, undefined, undefined, gift);
      if (!answer.ok) throw new Error(`the wrap was refused: ${answer.error}`);
    }
    fake.signInAs(spec.role === 'author' ? owner : giver);
    if (spec.hang) fake.openGift = () => new Promise(() => {});
    if (!spec.origin) return { thread: thread.thread };
    const spun = await fake.spin(posts[0]!, spinner, SPUN, 'Carrying on over here.');
    if (!spun.ok) throw new Error(`the spin was refused: ${spun.error}`);
    return { thread: spun.value.thread.id };
  })();
};

interface Args {
  readonly mode?: 'light' | 'dark';
  readonly reduced?: boolean;
  /** Press the author's Open once the box is drawn. */
  readonly press?: boolean;
}

function Presented({ mode = 'light', reduced = false, press = false }: Args) {
  const { api, instance } = useKayfa();
  const [thread, setThread] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void made.then(async (m) => {
      /* Every card is met, so no one-line tip hangs off a mark over the box. */
      for (const c of instance.cards) await api.meetCard(c.key);
      if (live) setThread(m.thread);
    });
    return () => { live = false; };
  }, [api, instance]);
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-kb-mode', mode);
    root.setAttribute('data-kb-motion', reduced ? 'reduce' : 'full');
    return () => { root.removeAttribute('data-kb-mode'); root.removeAttribute('data-kb-motion'); };
  }, [mode, reduced]);
  /* The Open is pressed once, when the box has drawn it (the page's first read has to come back); the harness waits for the press (engine/ui/story-moves.ts). */
  useStoryMove(!press ? false : thread === null ? null : () => {
    const open = document.querySelector<HTMLButtonElement>('.dw-present-open:not(:disabled)');
    if (!open) return false;
    open.click();
    return true;
  }, [press, thread], 100);
  return <Frame>{thread === null ? <div aria-busy="true" /> : <LoadedThread thread={thread} />}</Frame>;
}

const meta: Meta<typeof Presented> = {
  title: 'Boards/27 Present For You',
  component: Presented,
  parameters: { world: worldOf({ wrappings: [WRAPPINGS[0]], held: 'sweet', role: 'author' }), layout: 'fullscreen' },
  args: { mode: 'light' },
};
export default meta;

type Story = StoryObj<typeof Presented>;
const opened = (held: Held, extra: Partial<Spec> = {}, args: Args = {}): Story => ({ args: { press: true, ...args }, parameters: { world: worldOf({ wrappings: [WRAPPINGS[1]], held, role: 'author', ...extra }) } });

/** Four boxes in four wrappings at rest, read by the giver (who has no Open). */
export const RestLight: Story = { args: { mode: 'light' }, parameters: { world: worldOf({ wrappings: WRAPPINGS, held: 'sweet', role: 'giver' }) } };
export const RestDark: Story = { args: { mode: 'dark' }, parameters: { world: worldOf({ wrappings: WRAPPINGS, held: 'sweet', role: 'giver' }) } };
/** The Open is pressed and the request never answers: the box shakes for as long as it is out. */
export const Shake: Story = opened('sweet', { hang: true });
export const OpenSweet: Story = opened('sweet');
export const OpenSalty: Story = opened('salty');
export const OpenPepperoni: Story = opened('pepperoni');
export const OpenGear: Story = opened('gear');
/** A Move that cannot land: the gift comes back, with a small gray fizzle. */
export const OpenReturned: Story = opened('returned');
/** The post in a spun thread's ORIGIN box, live, with its box at rest and with the Open pressed on a salty gift. */
export const Origin: Story = { parameters: { world: worldOf({ wrappings: [WRAPPINGS[2]], held: 'sweet', role: 'author', origin: true }) } };
export const OriginOpenSalty: Story = opened('salty', { origin: true, wrappings: [WRAPPINGS[2]] });
/** Motion reduced: no shake and no burst; the box goes with the answer. */
export const Reduced: Story = opened('sweet', {}, { reduced: true });
