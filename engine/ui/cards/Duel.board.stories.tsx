/**
 * A duel's mark and Lens (docs/plans/2026-12-21-loser-leaves-town-plan.md, Task 10), one story for each state: `BeforeTheWindow`, `DuringTheWindow` and `AfterTheWindow`
 * open from the target's postbit, and `FromTheCaster` is the same duel opened from the postbit of the one who played it. Two characters each have a post in the thread, so
 * the mark shows on both. After the window the mark is gone, as any timed card on a character is, so that story opens nothing.
 * No card of the instance is a duel, so the story brings a stand-in of its own, with its own world on a fake that knows it (the fake takes its instance when it is made),
 * and the preview's providers are given that instance and the card's face under the providers the story already has.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { ok, type CardRules } from '../../rules/cards.ts';
import type { Instance } from '../../rules/types.ts';
import { KayfaProvider, useKayfa, type Kayfa } from '../context.tsx';
import { createFake } from '../data/fake.ts';
import { Frame } from '../frame/Frame.tsx';
import { LoadedThread } from '../loaded.tsx';
import { PlayerProvider } from '../player.tsx';
import { RouterProvider } from '../router.tsx';
import { cardOf } from '../story.tsx';
import { storyWork, useStoryMove } from '../story-moves.ts';
import type { CardUi } from './types.ts';

type Scene = 'before' | 'during' | 'after';
type Opener = 'target' | 'caster';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const KEY = 'stand-in-duel';
const NAME = 'Stand-In Duel';

/** The stand-in: a duel card with no rules of its own, and the face of a card the instance has, under its own words. */
function withDuel({ instance, ui }: Pick<Kayfa, 'instance' | 'ui'>): Pick<Kayfa, 'instance' | 'ui'> {
  const rules: CardRules = {
    key: KEY, name: NAME, alignment: 'salty', rarity: 'legendary', reaches: ['character'], lasts: { unit: 'day', count: 2 }, duel: { banDays: 3, restDays: 7 },
    playPrice: () => 0, validateConfig: () => ok({}), canApply: () => ok(undefined),
  };
  const face: CardUi = { key: KEY, art: cardOf(ui.cards, 'tattle-tale').art, summary: 'Matches two characters for a window.', lasts: () => 'Until the window’s settlement', effect: () => 'Whoever earns less Aura in the window is banned.' };
  const played: Instance = { ...instance, cards: [...instance.cards, rules] };
  return { instance: played, ui: { ...ui, cards: [...ui.cards, face] } };
}

interface World { readonly kayfa: Kayfa; readonly path: string }

/** Seeds the duel where the scene reads it: the fake's clock runs `shift` behind while the cast is made, and is the real one from then on. */
async function seeded(base: Kayfa, scene: Scene): Promise<World> {
  const { instance, ui } = withDuel(base);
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
  fake.seed.cards(caster, { [KEY]: 1 });
  fake.seed.settle({ at: Date.now() + shift - 1_000, ledger: [] });
  fake.seed.nextSettlementAt(Date.now() + shift + HOUR);
  fake.signInAs(caster);
  for (const c of instance.cards) await fake.closeCue(c.key);
  const played = await fake.playCard(KEY, ash, birch, {}, '', 'character', post);
  if (!played.ok) throw new Error(`the duel was refused: ${played.error}`);
  shift = 0;
  return { kayfa: { ...base, api: fake, instance, ui }, path: `/t/${thread}` };
}

/** Does what a player does: presses the card's mark on the post's author to open its Lens, then unfolds Who. */
function Opened({ opener }: { readonly opener: Opener }) {
  useStoryMove((run) => {
    if (run.stage === 0) {
      const post = document.getElementById(opener === 'caster' ? 'post-1' : 'post-2');
      const mark = post?.querySelector<HTMLElement>(`.kb-postbit .kb-mark[data-kb-card="${KEY}"]`);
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
  }, [opener], 100);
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
            {scene !== 'after' && <Opened opener={opener} />}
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
