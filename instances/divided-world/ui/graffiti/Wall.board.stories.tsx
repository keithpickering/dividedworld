/**
 * Graffiti's wall on posts #41 and #42 of the boards fixture, as stories for the owner (docs/plans/2026-11-11-graffiti-plan.md, Task 12; the mockup they are set
 * against is docs/research/2026-11-11-graffiti/01-tool-styles.html, style D, the glass with drawn cans). `Drawing` is the mockup's moment: a wall at 31% of its
 * 40% limit on #42 that Mrs. Hooligan tagged earlier, and the reader's Draw tile pressed, so the toolbar is open under the post with a cyan stroke
 * in progress, the pointer still down. `UnderASplat` is #41 with the fixture's Whoops! over the same wall: the splat always covers the paint, so the wall shows
 * through only where the splat has none. No board draws these. Open each at 1200 by 900, and its `Phone` twin at 360 by 800.
 *
 * The wall is handed to the fake through its seed before the thread is read: Gloomba's play of the card, then Mrs. Hooligan's tag as a real draw (the fake runs
 * the surface model, so the figure the toolbar reads is the engine's). The stroke in progress is sent to the drawing surface as the pointer events a mouse
 * makes, with no release, so the toolbar's meter reads the cells it would add.
 *
 * To hear the sponge (docs/plans/2026-11-30-whoops-graffiti-sounds-design.md), turn on the toolbar's "Game sounds on",
 * then scrub the wall back and forth, in long sweeps and slowly, and hover the sponge still. The motion's numbers are in
 * instances/divided-world/cards/sponge/voice.ts and the levels in instances/divided-world/ui/sounds.ts.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState, useRef } from 'react';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import type { Fake } from '../../../../engine/ui/data/fake.ts';
import { Frame } from '../../../../engine/ui/frame/Frame.tsx';
import { useLocation } from '../../../../engine/ui/router.tsx';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import type { Can, Cap } from '../../cards/graffiti.ts';
import { Wall as Sprayed, paintWall, wallDensity, type WallAct } from '../../cards/graffiti/spray.ts';
import { storyLater, storyWork, useStoryMove } from '../../../../engine/ui/story-moves.ts';

const MINUTE = 60_000;
/** The box the seeded strokes are drawn in, in ems (a body three times as wide as it is tall, at the board's 15px); the cells they cover are shares of the box, so any body reads the same figure. */
const BOX = { w: 60, h: 20 } as const;
/** Shares of that box (0 to 1, across and down) as ems from the box's center, a group's own units. */
const ems = (points: [number, number][]): [number, number][] => points.map(([x, y]) => [Math.round((x - 0.5) * BOX.w * 100) / 100, Math.round((y - 0.5) * BOX.h * 100) / 100]);

/** A wave across the body, `n` points from `x0` to `x1` about the height `y`: a stroke with no two points on a line. */
function wave(y: number, x0: number, x1: number, amp: number, n = 24): [number, number][] {
  return Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n;
    return [Math.round((x0 + (x1 - x0) * t) * 1e4) / 1e4, Math.round((y + amp * Math.sin(t * Math.PI * 2)) * 1e4) / 1e4] as [number, number];
  });
}

/** Five strokes that cover 3,140 of the grid's 10,000 cells, which the toolbar and the Lens say as "31%". */
const TAG: readonly { can: Can; cap: Cap; points: [number, number][] }[] = [
  { can: 'red', cap: 'fat', points: ems(wave(0.3, 0.04, 0.7, 0.08)) },
  { can: 'orange', cap: 'fat', points: ems(wave(0.62, 0.2, 0.9, 0.1)) },
  { can: 'pink', cap: 'stock', points: ems(wave(0.82, 0.05, 0.6, 0.06)) },
  { can: 'lime', cap: 'fat', points: ems(wave(0.12, 0.4, 0.95, 0.05)) },
  { can: 'purple', cap: 'fat', points: ems(wave(0.45, 0.05, 0.26, 0.12)) },
];

/** Hand post `post` a Graffiti wall, drawn on, then say the thread is ready to be read. */
function useSeeded(thread: string | null, post: number): boolean {
  const { api, instance } = useKayfa();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (thread === null) return;
    let live = true;
    void storyWork((async () => {
      const fake = api as Fake;
      /* Every card's cue closed, so none hangs off a mark. */
      for (const c of instance.cards) await api.closeCue(c.key);
      const acts = await api.acts(thread, 40, 46);
      const target = acts.find((a) => a.seq === post);
      const caster = acts.find((a) => a.seq === 45)?.character ?? null;
      const drawer = acts.find((a) => a.seq === 40)?.character ?? null;
      if (!target || !caster || !drawer) throw new Error(`the boards fixture has no #${post}, or no author of #40 or #45`);
      fake.clock.advance(MINUTE);
      const play = fake.seed.card(caster, target.id, 'graffiti', { layer: 2 });
      const drawn = await api.draw(play, drawer, { box: BOX, groups: [{ at: [0.5, 0.5], anchor: { kind: 'box' }, unit: 'em', strokes: TAG }] });
      if (!drawn.ok) throw new Error(`the tag was refused: ${drawn.error}`);
      /* The story's name is its figure: a wall that is not 31% is a story that says what it is not. */
      const covered = (await api.surfaceActs(play))?.covered;
      if (covered === undefined || Math.floor(covered / 100) !== 31) throw new Error(`the Graffiti wall story's wall is ${covered === undefined ? 'unread' : `${Math.floor(covered / 100)}%`}, not 31%`);
      if (live) setReady(true);
      /* A seed or a draw refused leaves the story loading (aria-busy), and says why, rather than drawing a state its name does not. */
    })()).catch((e: unknown) => { console.error('the Graffiti wall story could not be seeded', e); });
    return () => { live = false; };
  }, [api, instance, thread, post]);
  return ready;
}

/**
 * Presses the post's Draw tile once the wall is drawn and puts a cyan stroke in progress on the drawing surface, as a mouse does: a press, then moves, and no release. The
 * surface holds a pointer it was never given, so it is handed a capture that does nothing (the real one needs a pointer the browser knows).
 */
function Look({ drawing, post: n }: { readonly drawing: boolean; readonly post: number }) {
  const tiled = useRef(false);
  const moves = useRef<(() => void)[]>([]);
  /* The stroke's moves are cancelled when the story is left. */
  useEffect(() => () => { for (const cancel of moves.current) cancel(); moves.current = []; }, []);
  useStoryMove(() => {
    /* The phone's toolbar is fixed to the foot, so the post is put at the top of the window above it. */
    const place: ScrollLogicalPosition = window.matchMedia?.('(max-width: 719px)').matches ? 'start' : 'center';
    const post = document.getElementById(`post-${n}`);
    if (!post) return false;
    if (!drawing) {
      post.scrollIntoView?.({ block: place });
      return true;
    }
    if (!tiled.current) {
      const tile = post.querySelector<HTMLElement>('.kb-graffiti-draw');
      if (!tile) return false;
      post.scrollIntoView?.({ block: place });
      tile.click();
      tiled.current = true;
      return false;
    }
    const surface = post.querySelector<HTMLElement>('[data-kb-draw-surface]');
    /* jsdom, where the stories are swept for accessibility, has no pointer events; the story rests at the open toolbar there. */
    if (!surface) return false;
    if (typeof PointerEvent !== 'function') return true;
    surface.setPointerCapture = () => {};
    const r = surface.getBoundingClientRect();
    const at = (x: number, y: number, type: string) => surface.dispatchEvent(new PointerEvent(type, {
      bubbles: true, cancelable: true, pointerId: 7, pointerType: 'mouse', button: 0, buttons: 1, clientX: r.left + x * r.width, clientY: r.top + y * r.height,
    }));
    const path = wave(0.72, 0.58, 0.9, 0.16, 16);
    path.forEach(([x, y], i) => moves.current.push(storyLater(() => at(x, y, i === 0 ? 'pointerdown' : 'pointermove'), i * 30)));
    return true;
  }, [drawing, n], 100);
  return null;
}

function Wall({ drawing, post }: { readonly drawing: boolean; readonly post: number }) {
  /* The thread the moment opens on (`/t/<thread>`). */
  const thread = /^\/t\/([^/]+)/u.exec(useLocation().path)?.[1] ?? null;
  const ready = useSeeded(thread, post);
  return (
    <Frame>
      <Look drawing={drawing} post={post} />
      {thread && ready ? <LoadedThread thread={thread} /> : <div aria-busy="true" />}
    </Frame>
  );
}

/* ---------------------------------------------------------------------------------- the paint ---- */

const PAINT = { w: 640, h: 300, em: 15 } as const;
const row = (y: number, x0: number, x1: number, amp: number, n = 24): [number, number][] => wave(y, x0, x1, amp, n);
/** The ring a loop of paint makes, a little more than once around. */
const loop = (cx: number, cy: number, rx: number, ry: number, n = 28): [number, number][] =>
  Array.from({ length: n + 1 }, (_, i) => { const t = (i / n) * Math.PI * 2.15; return [Math.round((cx + Math.cos(t) * rx) * 1e4) / 1e4, Math.round((cy + Math.sin(t) * ry) * 1e4) / 1e4] as [number, number]; });
const PAINT_BOX = { w: PAINT.w / PAINT.em, h: PAINT.h / PAINT.em };
const inEms = (points: [number, number][]): [number, number][] => points.map(([x, y]) => [Math.round((x - 0.5) * PAINT_BOX.w * 100) / 100, Math.round((y - 0.5) * PAINT_BOX.h * 100) / 100]);
/** The six lines of the wet-paint draft (docs/research/2026-12-13-graffiti-paint): two fat waves, a stock loop, a skinny scribble, a fat zigzag, and a stock dab. */
const SIX: readonly { can: Can; cap: Cap; points: [number, number][] }[] = [
  { can: 'red', cap: 'fat', points: inEms(row(0.3, 0.05, 0.6, 0.12)) },
  { can: 'cyan', cap: 'fat', points: inEms(row(0.68, 0.25, 0.93, 0.1)) },
  { can: 'yellow', cap: 'stock', points: inEms(loop(0.78, 0.3, 0.1, 0.18)) },
  { can: 'black', cap: 'skinny', points: inEms(row(0.5, 0.08, 0.5, 0.05, 40)) },
  { can: 'silver', cap: 'fat', points: inEms([[0.1, 0.8], [0.2, 0.62], [0.3, 0.86]]) },
  { can: 'pink', cap: 'stock', points: inEms([[0.62, 0.86], [0.63, 0.86]]) },
];
const SIX_ACT: WallAct = { kind: 'draw', id: 'six', payload: { box: PAINT_BOX, groups: [{ at: [0.5, 0.5], anchor: { kind: 'box' }, unit: 'em', strokes: SIX }] } };

/** The six lines painted on a canvas as a post's wall is, with the left of it scrubbed by the sponge: two passes over the first quarter, one over the second. */
function PaintedPost({ label, scrub, ground, ink }: { readonly label: string; readonly scrub: boolean; readonly ground: string; readonly ink: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = canvas.current, ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    const box = { w: PAINT.w, h: PAINT.h }, q = wallDensity(box, window.devicePixelRatio || 1);
    cv.width = Math.ceil(box.w * q); cv.height = Math.ceil(box.h * q);
    const wall = Sprayed.of([SIX_ACT], { box, emPx: PAINT.em });
    if (scrub) {
      const sweep = (x0: number, x1: number) => {
        for (let y = 14; y < box.h; y += 22) { const walker = { last: null, left: 0 }; for (let x = x0; x <= x1; x += 5) wall.walk(walker, [x, y]); }
      };
      sweep(0, box.w / 4); sweep(0, box.w / 4); sweep(box.w / 4, box.w / 2);
    }
    paintWall(ctx, box, window.devicePixelRatio || 1, wall);
  }, [scrub]);
  return (
    <figure style={{ margin: 0, padding: 16, background: ground, color: ink }}>
      <figcaption style={{ marginBottom: 8, font: '14px/1.4 system-ui, sans-serif' }}>{label}</figcaption>
      <canvas ref={canvas} role="img" aria-label={`${label}: six lines of spray paint`} style={{ display: 'block', width: '100%', maxWidth: PAINT.w, aspectRatio: `${PAINT.w} / ${PAINT.h}` }} />
    </figure>
  );
}

/** The paint itself, off the board: the same six lines on a light post and on a dark one, the dark one's left half scrubbed (thinned by one pass, gone by two, drips and all). */
function PaintSheet() {
  return (
    <div style={{ display: 'grid', gap: 16, padding: 16 }}>
      <PaintedPost label="A light post" scrub={false} ground="#f4efe6" ink="#1a1a1a" />
      <PaintedPost label="A dark post, its left half scrubbed" scrub ground="#16181d" ink="#f2f2f2" />
    </div>
  );
}

const meta: Meta<typeof Wall> = {
  title: 'Boards/01 Graffiti wall',
  component: Wall,
  parameters: { moment: '01-main', layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof Wall>;
const phone = { parameters: { moment: '02-phone' } } as const;

/** The mockup's moment: a wall at 31%, the toolbar open under #42, a cyan stroke in progress. */
export const Drawing: Story = { args: { drawing: true, post: 42 } };
export const DrawingPhone: Story = { args: { drawing: true, post: 42 }, ...phone };
/** The same wall under the fixture's Whoops! splat on #41: the splat covers the paint. */
export const UnderASplat: Story = { args: { drawing: false, post: 41 } };
export const UnderASplatPhone: Story = { args: { drawing: false, post: 41 }, ...phone };
/** The wet paint (docs/plans/2026-12-13-graffiti-wet-paint-design.md): smooth edges, the light on the lines, the mist and the drips, on a light and a dark post. No board draws this. */
export const Paint: Story = { args: { drawing: false, post: 0 }, parameters: { moment: undefined }, render: () => <PaintSheet /> };
