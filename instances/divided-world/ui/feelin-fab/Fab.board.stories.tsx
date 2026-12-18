/**
 * Feelin' Fab's three levels as stories for the owner's word (docs/plans/2026-11-02-onboarding-plan.md, Task 10): post #41 of the boards
 * fixture at the Main board's moment with one, two and three Feelin' Fabs up, on the light board and the dark board, and under reduced
 * motion (the foil drawn once, at rest). The plays come from #42's author, who is not #41's. Open them at
 * 1440 by 1120; scroll #41 into view, since the foil is drawn only while its post is. The Twenty stories are the plan's scroll check: a
 * thread of twenty Feelin' Fab posts (a whole page, #41 to #60), mixed levels, to scroll and watch for dropped frames.
 *
 * The story page hands e2e/fab.spec.ts the loop's probe (`window.__kbShineDraws(n)`: how many times the loop has drawn the nth
 * Feelin' Fab on the page), the way the other board stories reach their internals; the app itself exposes nothing. The foil is drawn
 * in a worker where the browser can (engine/ui/shine/foilClient.ts), the application's own worker here, and the page cannot read a
 * transferred canvas: `window.__kbFabPixels(n)` gives the nth Feelin' Fab's foil canvas's pixels as the worker holds them (or, where the browser
 * draws on the page, as the canvas does), with the size they have; `window.__kbFabSize(n)` is its size from `foilProbe.sizes`, which says
 * 0 by 0 for a freed canvas where there are no pixels to read; `window.__kbFabAdopted(n)` is whether it was handed to the worker. The canvas is
 * not in its host but in the `ground` band of the content area the host stands in (engine/ui/cards/effect-bands.ts), so the nth host's is found there.
 *
 * The Glam stories (docs/plans/2026-11-11-card-notes-part-2-plan.md, Task 9) put a Feelin' Glam on the thread. Live: it was cast a day ago and has six
 * days left, so #41 with no Fab of its own is drawn at level 1 and #42, with two Fabs, at level 3 (two and one more, up to three). Over: its week
 * ended three days ago; a post written in its week (#47, dated four days ago) keeps level 1 and a later one (#48, dated yesterday) is bare, as are the
 * thread's other posts, which are older than the card. Each is on the light board and the dark.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState } from 'react';
import { Frame } from '../../../../engine/ui/frame/Frame.tsx';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import type { Fake } from '../../../../engine/ui/data/fake.ts';
import { useLocation } from '../../../../engine/ui/router.tsx';
import { probe } from '../../../../engine/ui/shine/loop.ts';
import { foilProbe } from '../../../../engine/ui/shine/foilClient.ts';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import { storyWork } from '../../../../engine/ui/story-moves.ts';

declare global {
  interface Window {
    __kbShineDraws?: (nth: number) => number;
    __kbFabPixels?: (nth: number) => Promise<{ width: number; height: number; data: Uint8ClampedArray } | null>;
    /** The nth foil canvas's size as the worker holds it (the canvas's own attributes where the browser draws on the page); 0 by 0 when freed. */
    __kbFabSize?: (nth: number) => Promise<{ w: number; h: number } | null>;
    /** Whether the nth foil canvas was handed to the foil worker (false: the page draws it). */
    __kbFabAdopted?: (nth: number) => boolean;
  }
}

interface Args {
  readonly level: 1 | 2 | 3;
  readonly mode: 'light' | 'dark';
  readonly reduced: boolean;
  /** Twenty posts carry Feelin' Fabs, at levels one to three in turn, instead of #41 alone. */
  readonly many?: boolean;
  /** A Feelin' Glam on the thread, in its week or after it, in place of the Fabs on #41 alone. */
  readonly glam?: 'live' | 'over';
}

const DAY = 86_400_000;

function Fabbed({ level, mode, reduced, many = false, glam }: Args) {
  const { api } = useKayfa();
  /* The thread the moment opens on (`/t/<thread>`). */
  const thread = /^\/t\/([^/]+)/u.exec(useLocation().path)?.[1] ?? null;
  /* The thread is drawn once the plays are seeded: its page is read once, so a play seeded after the read, and before the page listens, is never drawn. */
  const [seeded, setSeeded] = useState<string | null>(null);
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-kb-mode', mode);
    if (reduced) root.setAttribute('data-kb-motion', 'reduce'); else root.setAttribute('data-kb-motion', 'full');
    return () => { root.removeAttribute('data-kb-mode'); root.removeAttribute('data-kb-motion'); };
  }, [mode, reduced]);
  useEffect(() => {
    window.__kbShineDraws = (nth) => probe.draws(document.querySelectorAll('[data-kb-fab]')[nth] ?? {});
    /* The nth host's canvas, in the `ground` band's slot of the content area the host stands in (or of the host, where it stands in none). */
    const nthCanvas = (nth: number): HTMLCanvasElement | undefined => {
      const host = document.querySelectorAll('[data-kb-fab]')[nth];
      return (host?.closest('[data-kb-content-area]') ?? host)?.querySelector<HTMLCanvasElement>(':scope > [data-kb-band="ground"] canvas.dw-fab-foil') ?? undefined;
    };
    window.__kbFabPixels = async (nth) => {
      const cv = nthCanvas(nth);
      if (!cv) return null;
      if (foilProbe.idOf(cv) !== undefined) return foilProbe.pixels(cv);
      const g = cv.getContext('2d');
      return g ? { width: cv.width, height: cv.height, data: g.getImageData(0, 0, cv.width, cv.height).data } : null;
    };
    window.__kbFabAdopted = (nth) => { const cv = nthCanvas(nth); return cv !== undefined && foilProbe.idOf(cv) !== undefined; };
    window.__kbFabSize = async (nth) => {
      const cv = nthCanvas(nth);
      if (!cv) return null;
      if (foilProbe.idOf(cv) === undefined) return { w: cv.width, h: cv.height };
      return (await foilProbe.sizes()).get(cv) ?? null;
    };
    return () => { delete window.__kbShineDraws; delete window.__kbFabPixels; delete window.__kbFabSize; delete window.__kbFabAdopted; };
  }, []);
  useEffect(() => {
    if (thread === null) return;
    let live = true;
    void storyWork((async () => {
      const [[target], [caster]] = await Promise.all([api.acts(thread, 41, 41), api.acts(thread, 42, 42)]);
      if (!target || !caster?.character) return;
      if (glam) {
        const fake = api as Fake;
        const now = api.now();
        const from = target.character!;
        if (glam === 'live') {
          /* #41 has none of its own, #42 two: the Glam is one more level on each. */
          fake.seed.reach(caster.character, 'thread', thread, 'feelin-glam', { at: now - DAY, ends: now + 6 * DAY, message: 'Everyone, shine.', live: true });
          for (let layer = 1; layer <= 2; layer += 1) fake.seed.card(from, caster.id, 'feelin-fab', { layer, live: true, config: {}, message: `Fab ${layer}` });
        } else {
          fake.seed.reach(caster.character, 'thread', thread, 'feelin-glam', { at: now - 10 * DAY, ends: now - 3 * DAY, message: 'Everyone, shine.' });
          fake.seed.post(thread, target.character!, 'Written in the Glam\'s week, so it keeps its level.', { at: now - 4 * DAY });
          fake.seed.post(thread, caster.character!, 'Written after the week, so it is bare.', { at: now - DAY });
        }
      } else if (many) {
        const fake = api as Fake;
        /* One page of the thread, seq 41 to 60 (the page holds twenty): the fixture has #41 to #46, so 14 more posts of #41's author fill it. */
        for (let i = 0; i < 14; i += 1) fake.seed.post(thread, target.character!, `Post ${i + 47} of the scroll check. ${'The rainbow sits under these words, which must stay readable as it moves. '.repeat(1 + (i % 3))}`);
        const page = (await api.acts(thread, 41, 60)).filter((a) => a.kind === 'post');
        /* Each is played on by a character that is not its author: #42's author, or #41's author on #42 itself. */
        page.forEach((post, i) => {
          const from = post.character === caster.character ? target.character! : caster.character!;
          for (let layer = 1; layer <= (i % 3) + 1; layer += 1) fake.seed.card(from, post.id, 'feelin-fab', { layer, live: true, config: {}, message: `Fab ${layer}` });
        });
      } else {
        for (let layer = 1; layer <= level; layer += 1) (api as Fake).seed.card(caster.character, target.id, 'feelin-fab', { layer, live: true, config: {}, message: `Fab ${layer}` });
      }
      if (live) setSeeded(thread);
    })());
    return () => { live = false; };
  }, [api, thread, level, many, glam]);
  return <Frame>{thread && seeded === thread ? <LoadedThread thread={thread} /> : <div aria-busy="true" />}</Frame>;
}

const meta: Meta<typeof Fabbed> = {
  title: "Boards/10 Feelin' Fab",
  component: Fabbed,
  parameters: { moment: '01-main', layout: 'fullscreen' },
  args: { level: 1, mode: 'light', reduced: false },
};
export default meta;

type Story = StoryObj<typeof Fabbed>;

export const OneLight: Story = { args: { level: 1, mode: 'light' } };
export const TwoLight: Story = { args: { level: 2, mode: 'light' } };
export const ThreeLight: Story = { args: { level: 3, mode: 'light' } };
export const OneDark: Story = { args: { level: 1, mode: 'dark' } };
export const TwoDark: Story = { args: { level: 2, mode: 'dark' } };
export const ThreeDark: Story = { args: { level: 3, mode: 'dark' } };
export const OneStill: Story = { args: { level: 1, reduced: true } };
export const TwoStill: Story = { args: { level: 2, reduced: true } };
export const ThreeStill: Story = { args: { level: 3, reduced: true, mode: 'dark' } };
export const TwentyLight: Story = { args: { many: true, mode: 'light' } };
export const TwentyDark: Story = { args: { many: true, mode: 'dark' } };
export const GlamLiveLight: Story = { args: { glam: 'live', mode: 'light' } };
export const GlamLiveDark: Story = { args: { glam: 'live', mode: 'dark' } };
export const GlamOverLight: Story = { args: { glam: 'over', mode: 'light' } };
export const GlamOverDark: Story = { args: { glam: 'over', mode: 'dark' } };
