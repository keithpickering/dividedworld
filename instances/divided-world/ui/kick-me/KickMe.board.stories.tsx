/**
 * Kick Me as stories for the owner's word (docs/plans/2026-12-06-kick-me-renders-plan.md, Task 9; design, sections 1 to 5): the rendered cardboard sign taped across a post's top border,
 * its four stages, its dirt, its kick, and the same sign in a spun thread's ORIGIN box. Open them at 1440 by 1120.
 *
 * - `SeedALight`, `SeedADark`, `SeedBLight`, `SeedBDark`: four posts of a thread, each with a sign at its own stage, 0 to 3 kicks (a kick is a Salty cast handed back to its caster), on a light board and a dark one. The two seeds
 *   differ in the play's id, which is all the boot prints and the splotches are drawn from, so the two seeds show two different sets of prints.
 * - `Boos5`, `Boos20`: a post at stage 0 with five boos and with twenty (the dirt stops at twelve splotches), over a post that has none.
 * - `KickPlaying`: a sign at stage 1 and, once it is drawn, a second Salty cast lands: the boot kicks the sign and leaves its print, the grit flies.
 * - `Origin`, `OriginKick`: the sign in a spun thread's ORIGIN box, at rest at stage 2, and with a kick landing: taped across that box's top border as it is across a post's.
 * - `Reduced`: motion reduced (`data-kb-motion="reduce"`), a kick landing: the sign goes to its new stage at once, with no frames and no grit.
 *
 * The owner uses the sign through the fake's own `useCard`; a second player's character casts Steel Chair (Salty) on the post, as the play form does, and the page is then signed in as the owner. A kick that plays on the page is a
 * cast made after the page is up, which the story does once the sign has been painted (the story route renders no play function).
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { Frame } from '../../../../engine/ui/frame/Frame.tsx';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import type { Fake } from '../../../../engine/ui/data/fake.ts';
import { cardOf, type World } from '../../../../engine/ui/story.tsx';
import { storyLater, storyPoll, storyWork } from '../../../../engine/ui/story-moves.ts';
import { kickMe } from '../../cards/kick-me.ts';

/** A Salty card that lands on a post with no setting: each cast of it is a kick. Named by its key; the story fails if the instance has none. */
const KICKER = 'steel-chair';
/** The spun thread's title, which the page finds it by. */
const SPUN = 'Spun out of the sign';
/** The boo the reactors give: in the Gimmick's quadrants (excited negative). */
const BOO = 'tomato';
const WORDS = [
  'The physics in the original engine were never the problem, and I will say so again.',
  'I played forty of the contest entries last weekend, and the ones that felt good all used the default settings.',
  'Anyway the new level editor is fine. Stop asking for slopes. That is all, and I will not be taking questions.',
].join('\n\n');

interface Spec {
  /** One post per entry, each with a sign at this many kicks. */
  readonly stages: readonly number[];
  /** The boos on the first post's sign. */
  readonly boos?: number;
  /** Which seed's prints: the play ids move with the number of posts made before the sign, so a second seed draws other prints. */
  readonly seed?: 'a' | 'b';
  /** Shown in a spun thread's ORIGIN box. */
  readonly origin?: boolean;
}

/** What the page shows once the world's play is done: the thread to open, and what lets a story land one more kick on the page. */
interface Made { readonly thread: string; readonly kick: () => void }
let made: Promise<Made> = Promise.resolve({ thread: '', kick: () => {} });

const worldOf = (spec: Spec): World => (fake, instance) => {
  /* The sign lasts three days from the fake's clock, and the page reads its own: the fake's catches up first, or the sign would be over (as a sign played then) the moment it is drawn. */
  fake.clock.advance(Math.max(0, Date.now() - fake.clock.now()));
  const [first, second] = instance.classes;
  const board = instance.boards.find((b) => !b.system)!.slug;
  const owner = fake.seed.account('story-owner', { seasoned: true });
  const author = fake.seed.character(owner, 'Spritey', first!.key);
  /* A second mask of the author's, which spins the thread an ORIGIN box shows. */
  const spinner = fake.seed.character(owner, 'Pipewrench', first!.key);
  const stranger = fake.seed.account('story-caster', { seasoned: true });
  const caster = fake.seed.character(stranger, 'Mrs. Hooligan', (second ?? first)!.key);
  const thread = fake.seed.thread(board, author, 'Season Two', 'The thread the signs are on.');
  /* The second seed's play ids start later: each play's prints are drawn from its id, so a few posts before the signs make other prints. */
  if (spec.seed === 'b') for (let i = 0; i < 7; i++) fake.seed.post(thread.thread, author, `Neighbor ${i + 1}: ${'ordinary words '.repeat(6)}`);
  const posts = spec.stages.map(() => fake.seed.post(thread.thread, author, WORDS));
  const kicker = cardOf(instance.cards, KICKER).key;
  const kicks = Math.max(0, ...spec.stages) + 1;
  fake.seed.cards(owner, { [kickMe.key]: posts.length });
  fake.seed.cards(stranger, { [kicker]: kicks * posts.length });
  const reactors = Array.from({ length: spec.boos ?? 0 }, (_, i) => {
    const who = fake.seed.account(`story-booer-${i}`, { seasoned: true });
    return { who, character: fake.seed.character(who, `Booer ${i + 1}`, first!.key) };
  });
  fake.signInAs(owner);
  const cast = async (post: string): Promise<void> => {
    fake.signInAs(stranger);
    const answer = await (fake as Fake).playCard(kicker, caster, post, {}, '');
    fake.signInAs(owner);
    if (!answer.ok) throw new Error(`the kick was refused: ${answer.error}`);
  };
  made = storyWork((async () => {
    for (const post of posts) {
      const taped = await (fake as Fake).useCard(kickMe.key, author, post, {}, '');
      if (!taped.ok) throw new Error(`the sign was refused: ${taped.error}`);
    }
    /* The boos come after the sign, so each is one since it went up. */
    reactors.forEach((r) => fake.seed.react(r.who, r.character, posts[0]!, BOO));
    for (const [i, post] of posts.entries()) for (let k = 0; k < spec.stages[i]!; k++) await cast(post);
    const kick = (): void => { void cast(posts[0]!); };
    if (!spec.origin) return { thread: thread.thread, kick };
    const spun = await fake.spin(posts[0]!, spinner, SPUN, 'Carrying on over here.');
    if (!spun.ok) throw new Error(`the spin was refused: ${spun.error}`);
    return { thread: spun.value.thread.id, kick };
  })());
};

interface Args {
  readonly mode?: 'light' | 'dark';
  readonly reduced?: boolean;
  /** Land one more kick on the first post once its sign is drawn. */
  readonly kick?: boolean;
}

function Taped({ mode = 'light', reduced = false, kick = false }: Args) {
  const { api, instance } = useKayfa();
  const [shown, setShown] = useState<Made | null>(null);
  useEffect(() => {
    let live = true;
    void made.then(async (m) => {
      /* Every card is met, so no one-line tip hangs off a mark over the post. */
      for (const c of instance.cards) await api.meetCard(c.key);
      if (live) setShown(m);
    });
    return () => { live = false; };
  }, [api, instance]);
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-kb-mode', mode);
    root.setAttribute('data-kb-motion', reduced ? 'reduce' : 'full');
    return () => { root.removeAttribute('data-kb-mode'); root.removeAttribute('data-kb-motion'); };
  }, [mode, reduced]);
  useEffect(() => {
    if (!kick || shown === null) return;
    /* Once the sign is painted (its frame holds a strip), one more cast lands. The look and the cast go through the story-move helpers, so the page is busy until the kick has landed (engine/ui/story-moves.ts). */
    const until = Date.now() + 10_000;
    const cast: { stop: (() => void) | null } = { stop: null };
    const look = storyPoll(() => {
      const painted = document.querySelector<HTMLElement>('.dw-kick-frame')?.style.backgroundImage.startsWith('url(');
      if (painted) { cast.stop = storyLater(shown.kick, 600); return true; }
      if (Date.now() > until) throw new Error('the sign was never painted, so no kick was landed on it');
      return false;
    }, 100);
    return () => { look(); cast.stop?.(); };
  }, [kick, shown]);
  return <Frame>{shown === null ? <div aria-busy="true" /> : <LoadedThread thread={shown.thread} />}</Frame>;
}

const meta: Meta<typeof Taped> = {
  title: 'Boards/30 Kick Me',
  component: Taped,
  parameters: { world: worldOf({ stages: [0, 1, 2, 3] }), layout: 'fullscreen' },
  args: { mode: 'light' },
};
export default meta;

type Story = StoryObj<typeof Taped>;
const staged = (seed: 'a' | 'b', mode: 'light' | 'dark'): Story => ({ args: { mode }, parameters: { world: worldOf({ stages: [0, 1, 2, 3], seed }) } });

/** Four signs at stages 0 to 3 (the first post's is the fresh one), at two seeds, on a light board and a dark one. */
export const SeedALight: Story = staged('a', 'light');
export const SeedADark: Story = staged('a', 'dark');
export const SeedBLight: Story = staged('b', 'light');
export const SeedBDark: Story = staged('b', 'dark');
/** Five boos on a fresh sign, and twenty (the dirt stops at twelve). */
export const Boos5: Story = { parameters: { world: worldOf({ stages: [0, 0], boos: 5 }) } };
export const Boos20: Story = { parameters: { world: worldOf({ stages: [0, 0], boos: 20 }) } };
/** A sign at stage 1, and a second cast kicks it once it is drawn: the boot, its print, the grit. */
export const KickPlaying: Story = { args: { kick: true }, parameters: { world: worldOf({ stages: [1] }) } };
/** The sign in a spun thread's ORIGIN box, at rest at stage 2, and with a kick landing. */
export const Origin: Story = { parameters: { world: worldOf({ stages: [2], origin: true }) } };
export const OriginKick: Story = { args: { kick: true }, parameters: { world: worldOf({ stages: [1], origin: true }) } };
/** Motion reduced: a kick lands and the sign goes to its new stage at once, with no frames and no grit. */
export const Reduced: Story = { args: { kick: true, reduced: true }, parameters: { world: worldOf({ stages: [1] }) } };
