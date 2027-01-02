/**
 * The Deplatformer tower as stories, for the owner to play on a deploy preview on a computer and a phone (docs/plans/2027-01-01-deplatformer-plan.md,
 * Task 7). The card is not made yet, so each story puts the tower straight into a real thread's post row (TowerStage.tsx): the title, then the climb,
 * in the row on a desk and filling the window on a phone. Arrows or WASD and Space; on a phone a thumb for the stick and one for Jump.
 * Escape or Pause pauses, X lets a reaction go, and so does a press on one in orbit; a press on an ad's X shuts it. "Start near the top" is for the star.
 *
 * - `OneLine`, `Full`, `Long`: a post of one line, a full one and one of 3,000 characters; each also `…Dark`.
 * - `EveryPlatform`: the nine kinds low down, in order: still, belt, lift, slider, sinking, spinning, bridge, roller, turning block.
 * - `Chairs`: three chairs' worth. `Ads`: AdFlock's windows. `SwitchHead`: the HUD's Swap mask changes the head, on the title and mid-climb.
 * - `Phone`, `PhoneDark`: at a phone's width. `Themes`: every theme of the board, light and dark, changed on the spot.
 * - `Twenty`: twenty title pictures on one page, for the memory they hold.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useRef, useState } from 'react';
import { applyAppearance } from '../../../../engine/ui/appearance.ts';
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
  /** Buttons on the stage for the board's theme and its light or dark. */
  readonly themes?: boolean;
}

function worldOf({ words }: Args) {
  const fake = createFake({ instance, settings });
  const [first] = instance.classes;
  const player = fake.seed.account('story-player', { seasoned: true });
  /* Two with faces and one with none, for the HUD's switch to change the head. */
  for (const [name, face] of [['Pipewrench', STORY_FACES.red], ['Toadsworth', STORY_FACES.teal], ['Zed Blank', null]] as const) {
    const id = fake.seed.character(player, name, first!.key);
    if (face) fake.seed.avatar(id, { square: face });
  }
  fake.clock.advance(Date.now() - fake.clock.now());
  const kooper = fake.seed.character(fake.seed.account('kooper'), 'Kooper Trooper', first!.key);
  fake.seed.avatar(kooper, { square: STORY_FACES.gold });
  const made = fake.seed.thread(instance.boards.find((b) => !b.system)!.slug, kooper, 'The castle level', { one: ONE, full: FULL, long: LONG }[words]);
  fake.signInAs(player);
  return { api: onPageClock(fake), thread: made.thread };
}

function Tower(args: Args) {
  const holder = useRef<HTMLDivElement>(null);
  const [{ api, thread }] = useState(() => worldOf(args));
  const [chance] = useState(() => seededChance('deplatformer'));
  const [theme, setTheme] = useState('house');
  const [mode, setMode] = useState(args.mode ?? 'light');
  useEffect(() => {
    applyAppearance(document, { theme, mode, motion: 'system' }, instanceUi.themes, undefined, { remember: false });
  }, [theme, mode]);
  useEffect(() => () => void applyAppearance(document, { theme: 'default', motion: 'system' }, instanceUi.themes, undefined, { remember: false }), []);
  const over = args.themes && (
    <div role="group" aria-label="Theme" className="tower-themes">
      {instanceUi.themes.map((t) => (
        <button key={t.key} type="button" className="tower-button" aria-pressed={theme === t.key} onClick={() => setTheme(t.key)}>{t.name}</button>
      ))}
      {(['light', 'dark'] as const).map((m) => (
        <button key={m} type="button" className="tower-button" aria-pressed={mode === m} onClick={() => setMode(m)}>{m === 'light' ? 'Light' : 'Dark'}</button>
      ))}
    </div>
  );
  return (
    <div ref={holder}>
      <RouterProvider>
        <KayfaProvider value={{ api, instance, ui: instanceUi, settings, chance }}>
          <PlayerProvider api={api}>
            <Frame><LoadedThread thread={thread} /></Frame>
            <TowerStage
              holder={holder} seed={20270101} by="Kooper Trooper" author={STORY_FACES.gold} chance={chance.random} over={over}
              {...(args.chairs ? { chairs: args.chairs } : {})} {...(args.ads ? { ads: true } : {})}
              {...(args.every ? { make: () => everyPlatform(towerOf(20270101, 12)) } : {})}
            />
          </PlayerProvider>
        </KayfaProvider>
      </RouterProvider>
    </div>
  );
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
/** The HUD's own switch changes the head; where the window is filled, a button on the stage does. */
export const SwitchHead: Story = {};
const phone = { viewport: { value: 'glassPhone390', isRotated: false } };
export const Phone: Story = { globals: phone };
export const PhoneDark: Story = { args: { mode: 'dark' }, globals: phone };
export const Themes: Story = { args: { themes: true } };
export const Twenty: Story = { render: () => <TwentyTitles chance={seededChance('deplatformer').random} /> };
