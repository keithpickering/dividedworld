/**
 * Effect bands as stories for the owner's eye (docs/plans/2026-12-18-effect-bands-plan.md, Task 7; design, section 2): each is one post in a thread with
 * several plays on it, and what the owner checks is how the pieces stack. Open them at 1440 by 1120; none has a phone twin. A reader opens one in Storybook
 * (`npm run storybook`, "Boards/36 Effect bands"), or photographs them all with `npm run shots -- take <label> --only Bands`.
 *
 * - `PresentSmokeOverSplat`: a Whoops! on the post, then a Present For You on it, opened on a salty gift. Check: the puff of smoke from the box's mouth is drawn over the splat's ink, not under it.
 * - `ChairOverSplat`: Steel Chair played, then Whoops!. Check: the chair on the floor stands in front of the ink, though the ink was played later.
 * - `SignThenSplat`, `SplatThenSign`: Kick Me and Whoops! in both orders. Both use a Whoops! seed (44) whose ink runs over the top edge where the sign hangs. Check: the later of the two is on top, the ink over the sign in the first and the sign over the ink in the second.
 * - `TapeOverSmoke`: a Present opened on a salty gift, then a Time Machine on the post. Check: the tape's strip, snow and read-out are over the puff of smoke.
 * - `FoilUnderEverything`: Feelin' Fab, Whoops!, Steel Chair and a Glitter Bomb on the post's author together. Check: the foil is under the words and under the ink and the chair; the glitter and the chair are over the ink.
 * - `CurtainOverAll`: the same post with It's Curtains shut over it. Check: the curtain covers everything, foil, ink, chair and words.
 * - `InOrigin`: Feelin' Fab, Whoops! and Steel Chair on the one post in a spun thread's ORIGIN box, shown live. Check: the bands fill the box's content area, border to border, in the same order.
 *
 * The puff of a Present's salty open is not held by any story hook (`Puff` has none; reduced motion draws none), so in `PresentSmokeOverSplat` and `TapeOverSmoke` it shows for about 5 s after load: reload to replay it. A picture taken after that shows the opened box's gift and no smoke.
 * Nothing about a post with one card alone should differ from before the bands (Present.board.stories.tsx, Whoops!'s, Kick Me's and Steel Chair's own stories show that).
 * The plays are seeded as plays (`fake.seed.card`) in the order they are listed, so a later one has the higher layer; the Present and the Time Machine are played through the fake's
 * own `playCard`, as their own stories do, and a Present is opened by the story's press on its box once it is drawn.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { Frame } from '../../../engine/ui/frame/Frame.tsx';
import { useKayfa } from '../../../engine/ui/context.tsx';
import { LoadedThread } from '../../../engine/ui/loaded.tsx';
import { useStoryMove, storyWork } from '../../../engine/ui/story-moves.ts';
import { giftChoices } from '../../../engine/rules/cards.ts';
import type { Instance } from '../../../engine/rules/types.ts';
import type { Fake } from '../../../engine/ui/data/fake.ts';
import { cardOf, type World } from '../../../engine/ui/story.tsx';
import { presentForYou } from '../cards/present-for-you.ts';
import { timeMachine } from '../cards/time-machine.ts';
import { ASK } from './present-for-you/press.ts';

type Case = 'present-splat' | 'chair-splat' | 'sign-splat' | 'splat-sign' | 'tape-smoke' | 'foil-all' | 'curtain-all' | 'origin';

const DAY = 86_400_000;
const SPUN = 'Spun out of the box';
const CYAN = '#19e3ff';
const CHAIR = 'play-0';
const WORDS = [
  'The physics in the original engine were never the problem, and I will say so again.',
  'I played forty of the contest entries last weekend, and the ones that felt good all used the default settings.',
  'Anyway the new level editor is fine. Stop asking for slopes. That is all, and I will not be taking questions.',
].join('\n\n');

/** What the page shows once the world's plays are made: the thread to open, and whether a Present waits to be opened. */
interface Made { readonly thread: string; readonly open: boolean }
let made: Promise<Made> = Promise.resolve({ thread: '', open: false });

/** The first salty card of the instance a present can be given, so the story holds no card's name the instance might drop. */
const salty = (instance: Instance): string => {
  const found = giftChoices(presentForYou, instance.cards, instance.settings).find((c) => c.give && c.card.alignment === 'salty');
  if (!found) throw new Error('the instance has no salty card a present can be given');
  return found.card.key;
};

const worldOf = (shown: Case): World => (fake, instance) => {
  /* The plays last days from the fake's clock, and the page reads its own: the fake's catches up first. */
  fake.clock.advance(Math.max(0, Date.now() - fake.clock.now()));
  const now = fake.clock.now();
  const [first, second] = instance.classes;
  const board = instance.boards.find((b) => !b.system)!.slug;
  const owner = fake.seed.account('story-author', { seasoned: true });
  const author = fake.seed.character(owner, 'Spritey', first!.key);
  const spinner = fake.seed.character(owner, 'Pipewrench', first!.key);
  const stranger = fake.seed.account('story-caster', { seasoned: true });
  const caster = fake.seed.character(stranger, 'Mrs. Hooligan', (second ?? first)!.key);
  const thread = fake.seed.thread(board, author, 'Season Two', 'The thread the effects are on.', { at: now - 4 * DAY });
  const post = fake.seed.post(thread.thread, author, WORDS, { at: now - 3 * DAY });
  const key = (k: string): string => cardOf(instance.cards, k).key;
  /* Seed 44's ink covers the whole stretch of the post's top edge where Kick Me's sign hangs (found with `covers` over the content area), so the order of the two shows; 2591's has a notch there. */
  const whoops = (layer: number, seed = 2591) => fake.seed.card(caster, post, key('whoops'), { layer, live: true, config: { color: CYAN, seed }, message: 'cyan, obviously' });
  const chair = (layer: number) => fake.seed.card(caster, post, key('steel-chair'), { layer, live: true, config: {}, message: 'Steel Chair', id: CHAIR });
  const sign = (layer: number) => fake.seed.card(caster, post, key('kick-me'), { layer, live: true, config: {}, message: 'Kick me' });
  const fab = (layer: number) => fake.seed.card(caster, post, key('feelin-fab'), { layer, live: true, config: {}, message: 'Fab' });
  const glitter = () => fake.seed.reach(caster, 'character', author, key('glitter-bomb'), { post, ends: now + 5 * DAY, message: 'Sparkle.' });
  let open = false;
  made = storyWork((async () => {
    const wrap = async (): Promise<void> => {
      fake.seed.cards(stranger, { [presentForYou.key]: 1, [salty(instance)]: 1 });
      fake.signInAs(stranger);
      const answer = await (fake as Fake).playCard(presentForYou.key, caster, post, { paper: 'cherry', ribbon: 'gold' }, '', 'post', undefined, undefined, undefined, undefined, { kind: 'card', card: salty(instance), config: {}, how: 'give' });
      if (!answer.ok) throw new Error(`the wrap was refused: ${answer.error}`);
      open = true;
    };
    if (shown === 'present-splat') { whoops(1); await wrap(); }
    else if (shown === 'chair-splat') { chair(1); whoops(2); }
    else if (shown === 'sign-splat') { sign(1); whoops(2, 44); }
    else if (shown === 'splat-sign') { whoops(1, 44); sign(2); }
    else if (shown === 'tape-smoke') {
      fake.seed.edit(post, author, 'The words as they stand now, after the edit.', { at: now - 2 * DAY });
      await wrap();
      fake.seed.cards(stranger, { [timeMachine.key]: 1 });
      const answer = await (fake as Fake).playCard(timeMachine.key, caster, post, { to: post }, '', 'post');
      if (!answer.ok) throw new Error(`the Time Machine was refused: ${answer.error}`);
    } else if (shown === 'foil-all' || shown === 'curtain-all') {
      fab(1); whoops(2); chair(3); glitter();
      if (shown === 'curtain-all') fake.seed.card(fake.seed.character(fake.seed.account('curtainer'), 'Gloomba', first!.key), post, key('its-curtains'), { layer: 4, live: true, config: { fabric: 'red' }, message: 'A red curtain' });
    } else {
      fab(1); whoops(2); chair(3);
    }
    fake.signInAs(owner);
    if (shown !== 'origin') return { thread: thread.thread, open };
    const spun = await fake.spin(post, spinner, SPUN, 'Carrying on over here.');
    if (!spun.ok) throw new Error(`the spin was refused: ${spun.error}`);
    return { thread: spun.value.thread.id, open };
  })());
};

function Banded() {
  const { api, instance } = useKayfa();
  const [shown, setShown] = useState<Made | null>(null);
  useEffect(() => {
    let live = true;
    void made.then(async (m) => {
      /* Every card is met, so no one-line tip hangs off a mark over the post. */
      for (const c of instance.cards) await api.closeCue(c.key);
      if (live) setShown(m);
    });
    return () => { live = false; };
  }, [api, instance]);
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-kb-mode', 'light');
    root.setAttribute('data-kb-motion', 'full');
    return () => { root.removeAttribute('data-kb-mode'); root.removeAttribute('data-kb-motion'); };
  }, []);
  /* A Present waiting is pressed once its box is drawn, and its question's Open it after it. */
  useStoryMove(shown === null || !shown.open ? false : (run) => {
    if (run.stage === 0) {
      const box = document.querySelector<HTMLButtonElement>('button.dw-present-box:not([aria-disabled="true"])');
      if (!box) return false;
      box.click();
      run.stage = 1;
      return false;
    }
    const yes = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find((b) => b.textContent === ASK.yes);
    if (!yes) return false;
    yes.click();
    return true;
  }, [shown], 100);
  return <Frame>{shown === null ? <div aria-busy="true" /> : <LoadedThread thread={shown.thread} />}</Frame>;
}

const meta: Meta<typeof Banded> = {
  title: 'Boards/36 Effect bands',
  component: Banded,
  parameters: { layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof Banded>;
const of = (shown: Case): Story => ({ parameters: { world: worldOf(shown) } });

export const PresentSmokeOverSplat: Story = of('present-splat');
export const ChairOverSplat: Story = of('chair-splat');
export const SignThenSplat: Story = of('sign-splat');
export const SplatThenSign: Story = of('splat-sign');
export const TapeOverSmoke: Story = of('tape-smoke');
export const FoilUnderEverything: Story = of('foil-all');
export const CurtainOverAll: Story = of('curtain-all');
export const InOrigin: Story = of('origin');
