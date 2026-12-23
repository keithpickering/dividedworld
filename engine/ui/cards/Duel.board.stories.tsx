/**
 * A duel's mark and Lens (docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 10), one story for each state: `BeforeTheWindow`, `DuringTheWindow` and `AfterTheWindow`
 * open from the target's postbit, and `FromTheCaster` is the same duel opened from the postbit of the one who played it. Two characters each have a post in the thread, so
 * the mark shows on both. After the window the mark is gone, as any timed card on a character is, so that story opens nothing; `AtRest` opens nothing either.
 * The card is the instance's own duel, found by its rules and never by name. The story has a world of its own, on a fake it seeds, under the providers the preview gives.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import type { CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { KayfaProvider, useKayfa, type Kayfa } from '../context.tsx';
import { createFake } from '../data/fake.ts';
import { Frame } from '../frame/Frame.tsx';
import { LoadedThread } from '../loaded.tsx';
import { PlayerProvider } from '../player.tsx';
import { RouterProvider } from '../router.tsx';
import { storyWork, useStoryMove } from '../story-moves.ts';

type Scene = 'before' | 'during' | 'after';
/** Whose postbit the story opens the Lens from, or `none` to leave it shut. */
type Opener = 'target' | 'caster' | 'none';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** The instance's duel card. */
function duelOf(instance: Pick<Instance, 'cards'>): CardRules {
  const card = instance.cards.find((c) => c.duel !== undefined);
  if (card === undefined) throw new Error('the instance has no duel card for the story to play');
  return card;
}

interface World { readonly kayfa: Kayfa; readonly path: string }

/** Seeds the duel where the scene reads it: the fake's clock runs `shift` behind while the cast is made, and is the real one from then on. */
async function seeded(base: Kayfa, scene: Scene): Promise<World> {
  const { instance } = base;
  const { key } = duelOf(instance);
  let shift = scene === 'before' ? 0 : scene === 'during' ? -2 * HOUR : -2 * DAY;
  const fake = createFake({ instance, settings: base.settings, now: () => Date.now() + shift });
  const caster = fake.seed.account('caster');
  const target = fake.seed.account('target');
  const ash = fake.seed.character(caster, 'Ash', 'face');
  const birch = fake.seed.character(target, 'Birch', 'heel');
  /* Each has posted elsewhere first, so neither post here is a debut, whose card would stand between the two postbits. */
  for (const c of [ash, birch]) fake.seed.thread('general', c, 'Hello', 'Hello.');
  const { thread } = fake.seed.thread('general', ash, 'Who posts the better recap', 'I will have the recap up first, and it will have charts.');
  const post = fake.seed.post(thread, birch, 'Charts are how you say you had nothing to add.');
  fake.seed.cards(caster, { [key]: 1 });
  fake.seed.settle({ at: Date.now() + shift - 1_000, ledger: [] });
  fake.seed.nextSettlementAt(Date.now() + shift + HOUR);
  fake.signInAs(caster);
  for (const c of instance.cards) await fake.closeCue(c.key);
  const played = await fake.playCard(key, ash, birch, {}, '', 'character', post);
  if (!played.ok) throw new Error(`the duel was refused: ${played.error}`);
  shift = 0;
  return { kayfa: { ...base, api: fake }, path: `/t/${thread}` };
}

/** Does what a player does: presses the card's mark on the post's author to open its Lens, then unfolds Who. */
function Opened({ opener }: { readonly opener: Opener }) {
  const { key } = duelOf(useKayfa().instance);
  useStoryMove((run) => {
    if (run.stage === 0) {
      const post = document.getElementById(opener === 'caster' ? 'post-1' : 'post-2');
      const mark = post?.querySelector<HTMLElement>(`.kb-postbit .kb-mark[data-kb-card="${key}"]`);
      if (!mark) return false;
      mark.scrollIntoView?.({ block: 'center' });
      mark.click();
      run.stage = 1;
      return false;
    }
    const fold = document.querySelector<HTMLElement>('.kb-lens .kb-lens-fold');
    if (!fold) return false;
    if (fold.getAttribute('aria-expanded') === 'false') fold.click();
    return true;
  }, [opener, key], 100);
  return null;
}

function Story({ scene, opener }: { readonly scene: Scene; readonly opener: Opener }) {
  const base = useKayfa();
  const [world, setWorld] = useState<World | null>(null);
  useEffect(() => {
    let live = true;
    void storyWork(seeded(base, scene).then((made) => {
      if (!live) return;
      window.history.replaceState(null, '', made.path);
      setWorld(made);
    })).catch((e: unknown) => { console.error('the story could not be seeded', String(e)); });
    return () => { live = false; };
    /* One world for each story mounted: the preview's providers are the same for as long as it is up. */
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scene]);
  if (world === null) return <div aria-busy="true" />;
  return (
    <RouterProvider>
      <KayfaProvider value={world.kayfa}>
        <PlayerProvider api={world.kayfa.api}>
          <Frame>
            {scene !== 'after' && opener !== 'none' && <Opened opener={opener} />}
            <LoadedThread thread={world.path.slice('/t/'.length)} />
          </Frame>
        </PlayerProvider>
      </KayfaProvider>
    </RouterProvider>
  );
}

/* `path` gives the story the preview's providers, which the story's own stand over. */
const meta: Meta<typeof Story> = { title: 'Boards/01 Lens: a duel', component: Story, parameters: { path: '/', layout: 'fullscreen' }, args: { opener: 'target' } };
export default meta;
type S = StoryObj<typeof Story>;

/** A duel whose window has not opened: the row says who is matched, the two settlements and what losing costs. */
export const BeforeTheWindow: S = { args: { scene: 'before' } };
/** The window is open: until which settlement, and what losing costs. */
export const DuringTheWindow: S = { args: { scene: 'during' } };
/** The window has closed: the mark is gone from both postbits, and the result is the log's to say. */
export const AfterTheWindow: S = { args: { scene: 'after' } };
/** The same duel before its window, opened from the postbit of the character that played it. */
export const FromTheCaster: S = { args: { scene: 'before', opener: 'caster' } };
/** The same duel before its window with no Lens open: its mark on both postbits, as a reader finds it. */
export const AtRest: S = { args: { scene: 'before', opener: 'none' } };
