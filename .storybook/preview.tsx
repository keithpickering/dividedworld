/**
 * Storybook's composition root: the engine's base stylesheet, an instance's house theme and its
 * glass (the glass's stylesheets, its tokens on the root and its fonts), as web/ loads them, and for a story that asks for one (`parameters.world`, engine/ui/story.tsx) an
 * in-memory world on the fake backend with the app's providers around it. Stories in engine/ui/
 * never import an instance; this file hands them one. A board story asks for a moment of the boards
 * fixture instead (`parameters.moment`), which this file seeds from web/src/data/fixtures/boards.ts,
 * the composition root's, and opens at the moment's route, as the end-to-end build's backend does for the app.
 * The toolbar's "Game sounds" switch holds the game bus on for every story (`stageSound`, as the front door's toggle does), since a
 * story's account starts with Game sounds off and has no Settings screen to turn them on; the browser still wants one press first.
 */
import type { Decorator, Preview } from '@storybook/react-vite';
import { useEffect, useMemo, useRef, useState } from 'react';
import '../engine/ui/base.css';
import '../instances/divided-world/ui/theme.css';
import '../engine/ui/glass/tokens.css';
import '../engine/ui/glass/base.css';
import '../engine/ui/glass/calm.css';
import '../engine/ui/glass/parts.css';
import '../engine/ui/glass/contrast.css';
import '../instances/divided-world/ui/vending/vending.css';
import { stageSound } from '../engine/ui/audio/sound.ts';
import { applyGlass, installGlassFonts } from '../engine/ui/glass/index.ts';
import { watchRoom } from '../engine/ui/room.ts';
import { boardSwitch } from '../engine/ui/glass/board.ts';
import { createFake } from '../engine/ui/data/fake.ts';
import { KayfaProvider } from '../engine/ui/context.tsx';
import { PlayerProvider } from '../engine/ui/player.tsx';
import { RouterProvider } from '../engine/ui/router.tsx';
import type { WorldParameters } from '../engine/ui/story.tsx';
import { instance } from '../instances/divided-world/index.ts';
import { instanceUi } from '../instances/divided-world/ui/index.ts';
import { fromAddress, seededChance, type Chance } from '../engine/ui/chance.ts';
import { fallbackSettings as compiled } from '../web/src/data/settings.ts';
import { assertMoment, boardMachine, createBoardsFake, seedBoards } from '../web/src/data/fixtures/boards.ts';
import { onPageClock } from '../web/src/data/fixtures/page-clock.ts';

/* What a deployed instance's screens read: the compiled settings, and the Pound's waits, which have no fallback (web/src/data/supabase.ts) and come from the instance's row. */
const fallbackSettings = { ...compiled, poundWaits: instance.settings.poundWaits };

/* The instance's glass, as the app puts it on the page. */
applyGlass(document.documentElement, instanceUi.glass, 'standard');
installGlassFonts(document, instanceUi.glass);
/* The root's mark the narrow layout hangs on, as the app keeps it. */
watchRoom();

/*
 * What the stories draw from. Storybook proper and the story tests: a fresh source on one fixed seed for each story mounted (`withWorld`),
 * so a story draws the same whatever ran before it. The end-to-end build's story route (web/src/data/fixtures/stories.tsx)
 * reads the page's address once, here at module load, as the app does (web/src/App.tsx), so one page load is one source: a test pins a
 * story's chair with `?seeds=` (the nth run of the page gets the nth listed seed) or `?seed=`. A story's address always carries
 * `fixture=boards`, which for the app means a chance that always picks first (`zeroChance`); a story is not the board fixture's app, so
 * that parameter is left out here and the stories keep the seed they have always had unless the address names another. Storybook's own
 * mode is not 'e2e', so `fromAddress` is reached only in the end-to-end build and a production bundle carries none of it.
 */
function addressChance(): Chance {
  const params = new URLSearchParams(globalThis.location.search);
  params.delete('fixture');
  if (!params.has('seed')) params.set('seed', 'storybook');
  return fromAddress(params.toString());
}
const E2E_CHANCE: Chance | null = import.meta.env.MODE === 'e2e' ? addressChance() : null;

/* Where the Main board's layout becomes the Phone board's, worked out from the instance's sizes (engine/ui/glass/board.ts). */
const SWITCH = boardSwitch(instanceUi.glass);
const ABOVE = SWITCH + 8;
const BELOW = SWITCH - 8;

const withWorld: Decorator = (Story, context) => {
  const { world, path, moment, boardsMachine, settings: over } = context.parameters as WorldParameters;
  const made = useMemo(() => {
    if (moment !== undefined) {
      const named = assertMoment(moment);
      const fake = createBoardsFake(named);
      return { api: onPageClock(fake), path: seedBoards(fake, named) };
    }
    if (!world && !path) return null;
    const fake = createFake({ instance: world && boardsMachine ? { ...instance, machine: boardMachine(instance.machine) } : instance, settings: { ...fallbackSettings, ...over } });
    world?.(fake, instance);
    return { api: onPageClock(fake), path };
  }, [world, path, moment, boardsMachine, over]);
  const settings = useMemo(() => ({ ...fallbackSettings, ...over }), [over]);
  const chance = useMemo(() => E2E_CHANCE ?? seededChance('storybook'), []);
  if (!made) return <Story />;
  const { api } = made;
  if (made.path) window.history.replaceState(null, '', made.path);
  return (
    <RouterProvider>
      <KayfaProvider value={{ api, instance, ui: instanceUi, settings, chance }}>
        <PlayerProvider api={api}>
          <Story />
        </PlayerProvider>
      </KayfaProvider>
    </RouterProvider>
  );
};

/* Game sounds on from the toolbar: held over the story's account preference for as long as the switch is on. */
const withSound: Decorator = (Story, context) => {
  const on = context.globals.gameSound === 'on';
  useEffect(() => (on ? stageSound({ gameSound: 'on' }) : undefined), [on]);
  return <Story />;
};

/*
 * Storybook proper only (never the end-to-end route, the story tests or the pictures, so no story's picture or check changes): a story that
 * shows a glass page gets a "Replay entrance" button at its bottom right. A press mounts the story afresh, which is what the page does when it
 * opens: its visit has seen no screen, so the entrance plays in full on the feel the toolbar's story set (the page's own `enterScreen`, no hook
 * of its own). The whole story mounts afresh, its world and history included. A story with replay controls of its own sets `replay: false`.
 * The check for a glass page runs once a mount; a story whose page arrives later gets no button.
 */
const REPLAY = import.meta.env.MODE !== 'e2e' && !import.meta.env.VITEST;
const withReplay: Decorator = (Story, context) => {
  const [run, setRun] = useState(0);
  const [glass, setGlass] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const wanted = context.parameters.replay !== false;
  useEffect(() => { setGlass(wanted && holder.current?.querySelector('.kb-glass-page') != null); }, [run, wanted]);
  return (
    <>
      {glass && <button type="button" onClick={() => setRun(run + 1)} style={{ position: 'fixed', right: 8, bottom: 8, zIndex: 1000 }}>Replay entrance</button>}
      <div ref={holder} style={{ display: 'contents' }}><Story key={run} /></div>
    </>
  );
};

const preview: Preview = {
  decorators: REPLAY ? [withWorld, withSound, withReplay] : [withWorld, withSound],
  globalTypes: {
    gameSound: {
      description: 'Game sounds, for every story',
      toolbar: { title: 'Game sounds', icon: 'speaker', items: [{ value: 'off', title: 'Game sounds off' }, { value: 'on', title: 'Game sounds on' }], dynamicTitle: true },
    },
  },
  initialGlobals: { gameSound: 'off' },
  parameters: {
    a11y: { test: 'error' },
    /*
     * The widths the owner reviews the glass at, named for what they show: the glass plan's Phone
     * board (a 390 by 844 phone), and a window 8px either side of the width where the Main board's
     * layout, scaled with the window, becomes the Phone board's.
     */
    viewport: {
      options: {
        glassMain1440: { name: 'Main board, 1440 × 900', styles: { width: '1440px', height: '900px' }, type: 'desktop' },
        glassPhone390: { name: 'Phone board, 390 × 844', styles: { width: '390px', height: '844px' }, type: 'mobile' },
        boardAboveSwitch: { name: `Main board scaled, just above the switch, ${ABOVE} × 900`, styles: { width: `${ABOVE}px`, height: '900px' }, type: 'desktop' },
        boardBelowSwitch: { name: `Phone board, just below the switch, ${BELOW} × 900`, styles: { width: `${BELOW}px`, height: '900px' }, type: 'desktop' },
      },
    },
  },
};

export default preview;
