/**
 * Present For You as stories for the owner's word (docs/plans/2026-12-05-present-renders-plan.md, Task 10; docs/plans/2026-12-13-paper-confetti-plan.md, Task 5; design, sections 1 to 3 and 5): the rendered box in the giver's wrapping,
 * looming and centered under the post's words, its shake, the question the author is asked, and what each open sets off. Open them at 1440 by 1120; each has a `Phone` twin at 390 by 844.
 *
 * - `RestLight`, `RestDark`: four posts of a thread, each with a box in its own wrapping (Cherry and Gold, Forest and Red, Grape and Sky, Snow and Black), at rest, on a light board and a dark one. The reader is the giver, who sees the box as anyone but the author does.
 * - `Denied`: another reader presses the box: it shakes and rattles for 450 ms and the glass's tooltip stands, "Only Spritey can open this." (it closes itself after 3 seconds).
 * - `Asked`: the author presses the box and the glass's dialog asks "OPEN IT?" beside the box at rest; nothing is sent until Open it.
 * - `Narrow`: a post whose content area is 20rem wide, where the box is held to half of it.
 * - `Shake`: the author's box with the box pressed and Open it chosen and the answer never coming, so the box shakes for as long as the page is open.
 * - `OpenSweet`, `OpenSalty`, `OpenPepperoni`, `OpenGear`, `OpenMove`, `OpenReturned`: the author's box, pressed and confirmed once the box is drawn, holding a sweet card (confetti), a salty one (Steel Chair's puff from the box's mouth),
 *   a pepperoni one (both), a piece of gear (confetti), a Move that lands and one that cannot land (a small gray fizzle, the gift back in the giver's hand). Each is a gift to give, so it lands nothing and the burst is the whole show.
 * - `Origin`, `OriginOpenSalty`: the same post in a spun thread's ORIGIN box, shown live, as it is and with the box opened on a salty gift: the puff fills the box's content area, border to border.
 * - `Reduced`: motion reduced (`data-kb-motion="reduce"`), a sweet gift opened: no shake and no burst, the box goes with the answer.
 *
 * The giver wraps through the fake's own `playCard`, as the play form does, and the page is then signed in as the reader. The presses are the story's, since the story route renders no play function.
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
import { ASK } from './press.ts';

type Flavor = 'sweet' | 'salty' | 'pepperoni';
type Held = Flavor | 'gear' | 'returned' | 'move';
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
    : spec.held === 'returned' || spec.held === 'move' ? { kind: 'card', card: cardOf(instance.cards, 'whoops').key, config: { color: '#19e3ff', seed: 2591 }, how: 'spring' }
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
  /** What the story presses once the box is drawn: the box (`deny` for a reader it is not for, `ask` for the author, who is asked), or the box and then the question's Open it (`open`). */
  readonly press?: 'deny' | 'ask' | 'open';
  /** The post's content area is 20rem wide. */
  readonly narrow?: boolean;
  /** After the open, the post the box was on is brought into view, so a landing on it (a Move gift's) is seen. */
  readonly framed?: boolean;
}

function Presented({ mode = 'light', reduced = false, press, narrow = false, framed = false }: Args) {
  const { api, instance } = useKayfa();
  const [thread, setThread] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void made.then(async (m) => {
      /* Every card is met, so no one-line tip hangs off a mark over the box. */
      for (const c of instance.cards) await api.closeCue(c.key);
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
  /* The box is pressed once, when it is drawn (the page's first read has to come back), and for `open` the question's Open it after it; the harness waits for the moves (engine/ui/story-moves.ts). */
  useStoryMove(press === undefined ? false : thread === null ? null : (run) => {
    if (run.stage === 0) {
      const box = document.querySelector<HTMLButtonElement>('button.dw-present-box:not([aria-disabled="true"])');
      if (!box) return false;
      /* The post the box is on is the one a Move gift is thrown at: its row is kept, by its place among the page's, to be brought into view once the box is opened. */
      const row = box.closest('[data-kb-post-row]');
      run.pressed.add(String([...document.querySelectorAll('[data-kb-post-row]')].indexOf(row!)));
      box.click();
      run.stage = 1;
      return press !== 'open';
    }
    if (run.stage === 2) {
      /* A landing starts only on a post that is framed, as a reader scrolls to it, so the gift's post is brought into view: the page stays at its top otherwise. */
      const row = document.querySelectorAll('[data-kb-post-row]')[Number([...run.pressed][0])];
      if (!row) return false;
      row.scrollIntoView?.({ block: 'center' });
      return true;
    }
    const yes = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((b) => b.textContent === ASK.yes);
    if (!yes) return false;
    yes.click();
    run.stage = 2;
    return !framed;
  }, [press, thread, framed], 100);
  return <Frame>{narrow && <style>{'.kb-act-main { max-width: 20rem; }'}</style>}{thread === null ? <div aria-busy="true" /> : <LoadedThread thread={thread} />}</Frame>;
}

const meta: Meta<typeof Presented> = {
  title: 'Boards/27 Present For You',
  component: Presented,
  parameters: { world: worldOf({ wrappings: [WRAPPINGS[0]], held: 'sweet', role: 'author' }), layout: 'fullscreen' },
  args: { mode: 'light' },
};
export default meta;

type Story = StoryObj<typeof Presented>;
const opened = (held: Held, extra: Partial<Spec> = {}, args: Args = {}): Story => ({ args: { press: 'open', ...args }, parameters: { world: worldOf({ wrappings: [WRAPPINGS[1]], held, role: 'author', ...extra }) } });

/** Four boxes in four wrappings at rest, read by the giver (who cannot open them, and sees them as anyone but the author does). */
export const RestLight: Story = { args: { mode: 'light' }, parameters: { world: worldOf({ wrappings: WRAPPINGS, held: 'sweet', role: 'giver' }) } };
export const RestDark: Story = { args: { mode: 'dark' }, parameters: { world: worldOf({ wrappings: WRAPPINGS, held: 'sweet', role: 'giver' }) } };
/** The box is pressed and opened and the request never answers: the box shakes for as long as it is out. */
export const Shake: Story = opened('sweet', { hang: true });
export const OpenSweet: Story = opened('sweet');
export const OpenSalty: Story = opened('salty');
export const OpenPepperoni: Story = opened('pepperoni');
export const OpenGear: Story = opened('gear');
/** A Move that cannot land: the gift comes back, with a small gray fizzle. */
export const OpenReturned: Story = opened('returned');
/** A Move that lands: the unwrap plays out, and the gift is thrown at the post as the box fades. */
export const OpenMove: Story = opened('move', {}, { framed: true });
/** The post in a spun thread's ORIGIN box, live, with its box at rest and with it opened on a salty gift. */
export const Origin: Story = { parameters: { world: worldOf({ wrappings: [WRAPPINGS[2]], held: 'sweet', role: 'author', origin: true }) } };
export const OriginOpenSalty: Story = opened('salty', { origin: true, wrappings: [WRAPPINGS[2]] });
/** Motion reduced: no shake and no burst; the box goes with the answer. */
export const Reduced: Story = opened('sweet', {}, { reduced: true });

/** Another reader presses the box: it shakes and rattles, and the tooltip says whose it is. */
export const Denied: Story = { args: { press: 'deny' }, parameters: { world: worldOf({ wrappings: [WRAPPINGS[0]], held: 'sweet', role: 'giver' }) } };
/** The author presses the box: the dialog asks before anything is sent. */
export const Asked: Story = { args: { press: 'ask' }, parameters: { world: worldOf({ wrappings: [WRAPPINGS[0]], held: 'sweet', role: 'author' }) } };
/** A post 20rem wide, where half of it (10rem) is less than the box's 10.5rem. */
export const Narrow: Story = { args: { narrow: true }, parameters: { world: worldOf({ wrappings: [WRAPPINGS[2]], held: 'sweet', role: 'giver' }) } };

/* Each story again on the Phone board's layout, at 390 by 844. */
const phone = (story: Story): Story => ({ ...story, globals: { viewport: { value: 'glassPhone390', isRotated: false } } });
export const RestLightPhone: Story = phone(RestLight);
export const DeniedPhone: Story = phone(Denied);
export const AskedPhone: Story = phone(Asked);
export const NarrowPhone: Story = phone(Narrow);
export const ShakePhone: Story = phone(Shake);
export const OpenSweetPhone: Story = phone(OpenSweet);
export const OpenSaltyPhone: Story = phone(OpenSalty);
export const OpenPepperoniPhone: Story = phone(OpenPepperoni);
export const OpenGearPhone: Story = phone(OpenGear);
export const OpenReturnedPhone: Story = phone(OpenReturned);
export const OpenMovePhone: Story = phone(OpenMove);
export const RestDarkPhone: Story = phone(RestDark);
export const OriginPhone: Story = phone(Origin);
export const OriginOpenSaltyPhone: Story = phone(OriginOpenSalty);
export const ReducedPhone: Story = phone(Reduced);
