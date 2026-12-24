/**
 * The screens' unit tests: Vitest with jsdom, over the engine's screens, each instance's ui and
 * the web app. A screen's test is a `.test.tsx` file, whatever it holds, because `test:engine`
 * runs every `engine/**\/*.test.ts` under plain node, which has no DOM.
 */
import { configDefaults, defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { themePreviewPlugin } from './tools/theme-preview.mjs';
import { pixelArtPlugin } from './tools/pixel-art.mjs';
import RoundRobinSequencer from './tools/vitest-sequencer.ts';

/**
 * The story sweep (web/a11y.test.tsx) is about a second of axe for each of several hundred stories, and a test file runs
 * on one worker. As one file it was 435 seconds on one CPU while every other file had finished on all of them in 225,
 * and the build was as long as that one file (issue #495). So the file runs once per part, each part a project of its
 * own and so a worker of its own, taking its share of the stories (web/a11y-share.ts). This number is the only place
 * the split is written; more parts cost each an import of every story (a few seconds), fewer leave a worker idle.
 */
const A11Y_PARTS = 8;
const A11Y_SWEEP = 'web/a11y.test.tsx';
/**
 * The bound for a story of the sweep. Nearly all of a story's time is axe asking jsdom for each element's style, which
 * jsdom works out by trying every rule of every stylesheet, so it grows with the page and with the instance's cards, and
 * all of it is computing. The largest story (Hype stage, 3,200 elements against about 4,500 rules) takes 15 s on an idle
 * machine; on CI it took 12 to 29 s in the runs that passed, and the 30 s every other test has cut off the slower ones
 * (#2126). This is twice the slowest of those. A story that never comes to rest does not wait for it: each settle ends
 * by itself in 20 s (web/a11y-stories.tsx).
 */
const A11Y_STORY_MS = 60_000;

/* Dates show in the reader's zone; a zone that is not UTC makes a local date and a UTC date differ, so a test cannot pass by luck of the machine. */
const env = { TZ: 'America/Los_Angeles' };

export default defineConfig({
  plugins: [themePreviewPlugin(), pixelArtPlugin(), react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['web/test-setup.ts'],
    css: true,
    /* `--shard i/n` deals files round-robin by project and path, so the sweep's parts spread across the shards (tools/vitest-sequencer.ts). */
    sequence: { sequencer: RoundRobinSequencer },
    env,
    /* One bound for every test, sized for the build and not an idle machine: tools/build.mjs runs this suite beside the other steps on
       every worker it has, while Vitest starts its own workers, so a test of a second alone (an a11y story, a form clicked sixty times)
       can take several on a busy machine, and jsdom on Windows is slower again. Vitest's default of 5s failed them there, and a test that
       overruns keeps acting on the next test's screen and fails it too. A real hang still fails, after 30s. One bound here, never one
       a test at a time; the sweep's stories have their own (`A11Y_STORY_MS`), one for all of them. */
    testTimeout: 30_000,
    /* Every project extends what is above. `screens` is every test file but the sweep; the rest are the sweep's parts
       (web/a11y-share.test.ts holds this list to one run of the sweep for each part). */
    projects: [
      {
        extends: true,
        test: {
          name: 'screens',
          include: ['engine/ui/**/*.test.tsx', 'instances/*/ui/**/*.test.tsx', 'instances/*/cards/**/*.test.tsx', 'web/**/*.test.tsx', 'web/**/*.test.ts', 'e2e/**/*.test.ts'],
          /* An acceptance `.test.ts` is written for `node --test` (tools/check-acceptance-red.mjs), which `test:engine` runs it with. */
          exclude: [...configDefaults.exclude, A11Y_SWEEP, 'web/**/*.acceptance.test.ts'],
        },
      },
      ...Array.from({ length: A11Y_PARTS }, (_, i) => ({
        extends: true as const,
        test: {
          name: `a11y ${i + 1}/${A11Y_PARTS}`,
          include: [A11Y_SWEEP],
          testTimeout: A11Y_STORY_MS,
          env: { ...env, A11Y_PART: `${i + 1}/${A11Y_PARTS}` },
        },
      })),
    ],
  },
});
