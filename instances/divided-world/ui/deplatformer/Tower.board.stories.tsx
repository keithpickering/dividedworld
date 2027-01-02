/**
 * The Deplatformer tower as stories, for the owner to play on a deploy preview on a computer and a phone (docs/plans/2027-01-01-deplatformer-plan.md,
 * Task 7). The card is not made yet, so each story puts the tower straight into a real thread's post row (TowerStage.tsx): the title, then the climb,
 * in the row on a desk and filling the window on a phone. Arrows or WASD and Space; on a phone a thumb for the stick and one for Jump.
 * Escape or Pause pauses, X lets a reaction go, and so does a press on one in orbit; a press on an ad's X shuts it. "Start near the top" is for the star.
 *
 * - `OneLine`, `Full`, `Long`: a post of one line, a full one and one of 3,000 characters; each also `…Dark`.
 * - `EveryPlatform`: the nine kinds low down, in order: still, belt, lift, slider, sinking, spinning, bridge, roller, turning block.
 * - `Chairs`: three chairs' worth. `Ads`: AdFlock's windows. `SwitchHead`: buttons that change the character, on the title and in a climb.
 * - `Twenty`: twenty title pictures on one page, for the memory they hold.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useRef, useState } from 'react';
import { KayfaProvider } from '../../../../engine/ui/context.tsx';
import { createFake } from '../../../../engine/ui/data/fake.ts';
import { seededChance } from '../../../../engine/ui/chance.ts';
import { Frame } from '../../../../engine/ui/frame/Frame.tsx';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import { PlayerProvider } from '../../../../engine/ui/player.tsx';
import { RouterProvider } from '../../../../engine/ui/router.tsx';
import { STORY_FACES } from '../../../../engine/ui/story-faces.ts';
import { onPageClock } from '../../../../web/src/data/fixtures/page-clock.ts';
import { fallbackSettings } from '../../../../web/src/data/settings.ts';
import { instance } from '../../index.ts';
import { instanceUi } from '../index.ts';
import { tower as towerOf } from './tower.ts';
import { everyPlatform, TowerStage, TwentyTitles } from './TowerStage.tsx';

const settings = { ...fallbackSettings, poundWaits: instance.settings.poundWaits };

const ONE = 'OK here is the castle. Nobody gets past the third room.';
const FULL = 'The new level editor is fine. Stop asking for slopes.\n\nI played forty of the contest entries last weekend, and every single one that felt good used the default settings. Every one that felt like ice skating had a readme that said "custom movement engine" in it.\n\nNobody has ever quit a fangame because the jump arc was off by two pixels. They quit because you put a spike pit after an unskippable cutscene and called it "old school."\n\nAlso, whoever made the clock tower level: I got to the top in four minutes, and the star was worth it. Mostly. Your gears clip through the walls, and the music loops a bar early, and I still played it twice.';
const LONG = Array.from({ length: 30 }, (_, i) => `${i + 1}. A jump is a promise: you press the button, and the game says it has you. When the little guy leaves the ground late, that is the game lying.`).join('\n\n').slice(0, 3000);

interface Args {
  readonly words: 'one' | 'full' | 'long';
  readonly mode?: 'light' | 'dark';
  readonly chairs?: 0 | 1 | 2 | 3;
  readonly ads?: boolean;
  readonly every?: boolean;
  readonly switches?: boolean;
}

const FACES = [['Pipewrench', STORY_FACES.red], ['Toadsworth', STORY_FACES.teal], ['Nobody yet', null]] as const;

function worldOf({ words }: Args) {
  const fake = createFake({ instance, settings });
  const [first] = instance.classes;
  const player = fake.seed.account('story-player', { seasoned: true });
  fake.seed.character(player, 'Pipewrench', first!.key);
  fake.clock.advance(Date.now() - fake.clock.now());
  const kooper = fake.seed.character(fake.seed.account('kooper'), 'Kooper Trooper', first!.key);
  const made = fake.seed.thread(instance.boards.find((b) => !b.system)!.slug, kooper, 'The castle level', { one: ONE, full: FULL, long: LONG }[words]);
  fake.signInAs(player);
  return { api: onPageClock(fake), thread: made.thread };
}

function Row({ args, seed, head, over }: { args: Args; seed: number; head: string | null; over?: React.ReactNode }) {
  const holder = useRef<HTMLDivElement>(null);
  const [{ api, thread }] = useState(() => worldOf(args));
  const [chance] = useState(() => seededChance('deplatformer'));
  const [wearing, setWearing] = useState({ author: STORY_FACES.gold as string | null, climber: head });
  useEffect(() => setWearing((w) => (w.climber === head ? w : { ...w, climber: head })), [head]);
  return (
    <div ref={holder}>
      <RouterProvider>
        <KayfaProvider value={{ api, instance, ui: instanceUi, settings, chance }}>
          <PlayerProvider api={api}>
            <Frame><LoadedThread thread={thread} /></Frame>
          </PlayerProvider>
        </KayfaProvider>
      </RouterProvider>
      <TowerStage
        holder={holder} seed={seed} by="Kooper Trooper" chance={chance.random} over={over} mode={args.mode ?? 'light'} wearing={wearing}
        {...(args.chairs ? { chairs: args.chairs } : {})} {...(args.ads ? { ads: true } : {})}
        {...(args.every ? { make: () => everyPlatform(towerOf(seed, 12)) } : {})}
      />
    </div>
  );
}

function Tower(args: Args) {
  const { mode = 'light', switches = false } = args;
  const [head, setHead] = useState<string | null>(STORY_FACES.red);
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-kb-mode', mode);
    return () => root.removeAttribute('data-kb-mode');
  }, [mode]);
  const over = switches && (
    <div role="group" aria-label="Character">
      {FACES.map(([name, url]) => (
        <button key={name} type="button" className="tower-button" aria-pressed={head === url} onClick={() => setHead(url)}>{name}</button>
      ))}
    </div>
  );
  return <Row args={args} seed={20270101} head={head} over={over} />;
}

const meta: Meta<typeof Tower> = {
  title: 'Boards/101 Deplatformer',
  component: Tower,
  parameters: { layout: 'fullscreen' },
  args: { words: 'full' },
};
export default meta;

type Story = StoryObj<typeof Tower>;
export const OneLine: Story = { args: { words: 'one' } };
export const OneLineDark: Story = { args: { words: 'one', mode: 'dark' } };
export const Full: Story = {};
export const FullDark: Story = { args: { mode: 'dark' } };
export const Long: Story = { args: { words: 'long' } };
export const LongDark: Story = { args: { words: 'long', mode: 'dark' } };
export const EveryPlatform: Story = { args: { every: true } };
export const Chairs: Story = { args: { chairs: 3 } };
export const Ads: Story = { args: { ads: true } };
export const SwitchHead: Story = { args: { switches: true } };
export const Twenty: Story = { render: () => <TwentyTitles chance={seededChance('deplatformer').random} /> };
