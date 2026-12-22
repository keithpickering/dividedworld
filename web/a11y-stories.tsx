/**
 * Every Storybook story in its fake world, for the two tests that hold them: web/a11y.test.tsx (no axe violation, each
 * run its part of the stories) and web/a11y-screens.test.tsx (each screen has a story that shows it).
 *
 * The composition root's: it imports the preview, which hands the stories an instance's look and words, so it lives in
 * web/ and not in engine/ui/ (the engine never knows an instance; the pure check, engine/ui/a11y.ts, and its poisoned
 * twin stay in the engine). The stories are found by glob, so a screen's new story is held the day it is written.
 */
import { getConfig, render, waitFor } from '@testing-library/react';
import { composeStories, setProjectAnnotations } from '@storybook/react-vite';
import { expect } from 'vitest';
import { LOADING_MARK } from '../engine/ui/cards/settling.ts';
import * as preview from '../.storybook/preview.tsx';

setProjectAnnotations(preview as never);

const modules = import.meta.glob<Record<string, unknown>>(
  ['../engine/ui/**/*.stories.tsx', '../instances/*/ui/**/*.stories.tsx'],
  { eager: true },
);

type Composed = { storyName?: string; parameters?: { a11y?: { frames?: boolean } }; id: string; play?: (ctx: { canvasElement: HTMLElement }) => Promise<void>; (): unknown };
export type Found = { file: string; key: string; name: string; Story: Composed };

/** Every story, in an order that is the same in every run: by file, then as the file declares them. The split deals from this order. */
export const stories: Found[] = Object.entries(modules)
  .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  .flatMap(([file, mod]) =>
    Object.entries(composeStories(mod as never) as Record<string, Composed>).map(([key, Story]) => ({
      file,
      key,
      name: `${(mod.default as { title?: string }).title ?? file} / ${Story.storyName ?? key}`,
      Story,
    })),
  );

/** What proves a screen's own content is on the page: each screen's directory, and a selector only that content has. */
export const SCREENS: readonly (readonly [string, string])[] = [
  ['index', '.kb-board-row'], ['board', '.kb-thread-row'], ['thread', '.kb-act'], ['reactions', '.kb-picker'],
  ['composer', '.kb-composer'], ['spin', '.kb-spin-form, [role="group"][aria-label="Origin"]'], ['characters', '.kb-roster-card'],
  ['profile-edit', '.kb-profile-edit'], ['profile', '.kb-profile'], ['season', '.kb-season, .kb-rankings'], ['reveal', '.kb-reveal-post, .kb-tally-post'],
  ['frame', '.kb-hud-bar'], ['front-door', '.kb-front-door .kb-act'], ['account', '.kb-acct'], ['postbit', '.kb-postbit-text'], ['orbs', '.kb-orbs-row'], ['alerts', '.kb-alerts-row'],
];

/** The directory a story's file is in, which is its screen's name in SCREENS. */
export const screenOf = (file: string): string => /\/([a-z-]+)\/[^/]+\.stories\.tsx$/u.exec(file)?.[1] ?? '';

/** Stories that are an error or an empty state on purpose: a missing thing, a signed-out reader, a bare orb row. */
const BY_DESIGN = /NotFound|SignedOut|\/ SignIn$|\/ Register$|^HUD\/Orbs/u;
/** Least visible text a story that shows a screen has. */
const FLOOR = 30;

/**
 * How long a card's code may take to load (#1850). On an idle machine a card's chunk loads about 2 s after the story
 * renders; under the mutation check, which runs this sweep on Stryker's instrumented code with its groups sharing the
 * CPUs, a first load passed 5 s. 15 s holds that with room, and only the load gets it: the rest of the settle keeps the
 * configured wait (5 s, web/test-setup.ts), counted from the last moment anything was loading.
 */
const LOAD_ALLOWANCE = 15_000;

/**
 * What the page draws, for the settle to compare: its markup without the loading meter (`Toolbar.tsx`). The meter
 * creeps toward 90 for about 20 s while a load is out, longer than the settle waits. It writes every 120 ms, and the
 * settle used to pass in the gap between two writes, until a loaded runner looked late and met the next one (#1851).
 */
function drawn(container: HTMLElement): string {
  let html = container.innerHTML;
  for (const meter of container.querySelectorAll('.kb-meter')) html = html.replace(meter.outerHTML, () => '');
  return html;
}

/**
 * Settled: nothing busy, something on the page, no card's code still loading (`LOADING_MARK` on any element), the
 * loading meter not held full (it reads 100 only from a load's end until it empties, 250 ms later, and takes the "Page
 * loaded" status with it: a settle inside that hold gave back a page about to change, #2296), and the
 * page (`drawn`) unchanged for at least 100 ms and at least 3 animation frames (a world fills in over several reads, and a frame
 * loop on a loaded machine can go quiet for a moment without being done). A load may take `LOAD_ALLOWANCE`; the rest
 * must come within the configured wait after the last load ends, or the last failed assertion is thrown. The frame
 * counter is cancelled however the wait ends, so no animation frame it requested is left pending.
 */
async function settled(container: HTMLElement, floor: number): Promise<void> {
  let last = '';
  let since = Date.now();
  let frames = 0;
  let raf = 0;
  const count = (): void => { frames += 1; raf = requestAnimationFrame(count); };
  raf = requestAnimationFrame(count);
  const still = getConfig().asyncUtilTimeout;
  let loadEnded = Date.now();
  let failed: unknown = null;
  try {
    await waitFor(() => {
      const loading = container.querySelector(`[${LOADING_MARK}]`);
      if (loading) loadEnded = Date.now();
      try {
        expect(container.querySelector('[aria-busy="true"]:not(button, a, [role="button"])')).toBeNull();
        expect((container.textContent ?? '').trim().length).toBeGreaterThan(floor);
        expect(loading, 'a card is still loading its code').toBeNull();
        expect(container.querySelector('.kb-meter[aria-valuenow="100"]'), 'the loading meter is still held full').toBeNull();
        const now = drawn(container);
        if (now !== last) { last = now; since = Date.now(); frames = 0; }
        expect(Date.now() - since).toBeGreaterThanOrEqual(100);
        expect(frames).toBeGreaterThanOrEqual(3);
      } catch (error) {
        /* Past the configured wait since the last load ended: stop waiting, and fail with this assertion. */
        if (Date.now() - loadEnded >= still) { failed = error; return; }
        throw error;
      }
    }, { timeout: LOAD_ALLOWANCE + still });
  } finally {
    cancelAnimationFrame(raf);
  }
  if (failed) throw failed;
}

/**
 * Renders a story as a reader would find it and returns its container: settled, its play function run, and showing its
 * screen. A story that renders an error or an empty page is checked against nothing, so it fails here unless it is one
 * of the by-design states above.
 */
export async function show({ Story, name }: Found): Promise<HTMLElement> {
  const Shown = Story as unknown as React.ComponentType;
  const { container } = render(<Shown />);
  const designed = BY_DESIGN.test(name);
  await settled(container, designed ? 0 : FLOOR);
  /* A story's play function is part of what it shows (an opened picker): run it, then settle again. */
  if (Story.play) {
    await Story.play({ canvasElement: container });
    await settled(container, 0);
  }
  if (!designed) {
    const heading = container.querySelector('h1')?.textContent ?? '';
    expect(heading, 'a story must not render an error page').not.toMatch(/^(No such|Not found|Could not)/iu);
  }
  return container;
}
