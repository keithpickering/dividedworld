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
 *
 * `Arriving` and `LandingThenSprayed` are a drawing going on by itself (docs/plans/2026-12-23-graffiti-spray-on-design.md): another player tags the wall at 31% while the reader
 * watches, once and then three times at once; and the card is played on a post in view with a first drawing, which goes on once the card has landed. The can is heard after any press
 * on the page.
 */
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useEffect, useState, useRef } from 'react';
import { useKayfa } from '../../../../engine/ui/context.tsx';
import type { Fake } from '../../../../engine/ui/data/fake.ts';
import { Frame } from '../../../../engine/ui/frame/Frame.tsx';
import { useLocation } from '../../../../engine/ui/router.tsx';
import { LoadedThread } from '../../../../engine/ui/loaded.tsx';
import { cardOf, type World } from '../../../../engine/ui/story.tsx';
import type { Can, Cap } from '../../cards/graffiti.ts';
import { Wall as Sprayed, paintWall, wallDensity, type WallAct } from '../../cards/graffiti/spray.ts';
import { storyLater, storyWait, storyWork, useStoryMove } from '../../../../engine/ui/story-moves.ts';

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

/** Hand post `post` a Graffiti wall, drawn on, then say the thread is ready to be read: the wall's play once it is. */
function useSeeded(thread: string | null, post: number): string | null {
  const { api, instance } = useKayfa();
  const [ready, setReady] = useState<string | null>(null);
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
      if (live) setReady(play);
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
      {thread && ready !== null ? <LoadedThread thread={thread} /> : <div aria-busy="true" />}
    </Frame>
  );
}

/* ---------------------------------------------------------------------------------- a drawing that arrives ---- */

/** A short tag about the height `y`, small enough that four fit under the wall's limit. */
const dab = (can: Can, y: number, x0: number) => ({ box: BOX, groups: [{ at: [0.5, 0.5], anchor: { kind: 'box' }, unit: 'em', strokes: [{ can, cap: 'stock', points: ems(wave(y, x0, x0 + 0.22, 0.07, 16)) }] }] });
const ARRIVALS = [dab('cyan', 0.45, 0.4), dab('yellow', 0.2, 0.1), dab('white', 0.55, 0.68), dab('black', 0.7, 0.3)];
/** The other player of the two stories: their drawing is sprayed on, as the reader's own never is. */
let stranger: { readonly account: string; readonly mask: string } | null = null;

/** Run `act` signed in as the other player, and put the reader back. */
async function asStranger<T>(fake: Fake, act: (mask: string) => Promise<T>): Promise<T> {
  if (stranger === null) throw new Error('the story has no second player');
  const reader = (await fake.session()).account;
  fake.signInAs(stranger.account);
  const made = act(stranger.mask);
  fake.signInAs(reader);
  return made;
}

/** The wall at 31% on #42, then another player's tag, and three more at once. */
function ArrivingWall() {
  const { api, instance } = useKayfa();
  const thread = /^\/t\/([^/]+)/u.exec(useLocation().path)?.[1] ?? null;
  const ready = useSeeded(thread, 42);
  useStoryMove(thread === null || ready === null ? null : () => {
    const canvas = document.querySelector('#post-42 canvas');
    if (!canvas) return false;
    canvas.scrollIntoView?.({ block: 'center' });
    void storyWork((async () => {
      const fake = api as Fake;
      const account = fake.seed.account('story-tagger', { seasoned: true });
      stranger = { account, mask: fake.seed.character(account, 'Tagger', instance.classes[0]!.key) };
      const tag = async (n: number): Promise<void> => {
        const drawn = await asStranger(fake, (mask) => Promise.resolve(api.draw(ready, mask, ARRIVALS[n]!)));
        if (!drawn.ok) throw new Error(`the tag was refused: ${drawn.error}`);
      };
      await storyWait(1500);
      await tag(0);
      await storyWait(2500);
      for (const n of [1, 2, 3]) await tag(n);
      await storyWait(3000);
    })());
    return true;
  }, [thread, ready, api, instance]);
  return <Frame>{thread && ready !== null ? <LoadedThread thread={thread} /> : <div aria-busy="true" />}</Frame>;
}

const DAY = 86_400_000;
/** What the landing's world made: the thread and the post the card is played on. */
let landingOn: { readonly thread: string; readonly target: string } | null = null;

/** A reader on a thread of three posts, and another player holding the card. */
const landingWorld: World = (fake, instance) => {
  const cls = instance.classes[0]!.key;
  const board = instance.boards.find((b) => !b.system)!.slug;
  const reader = fake.seed.account('story-reader', { seasoned: true });
  const author = fake.seed.character(fake.seed.account('story-author', { seasoned: true }), 'Kooper Trooper', cls);
  const account = fake.seed.account('story-tagger', { seasoned: true });
  stranger = { account, mask: fake.seed.character(account, 'Tagger', cls) };
  /* The fake's clock is brought to the page's: a play's end is read against it. */
  fake.clock.advance(Date.now() - fake.clock.now());
  const now = fake.clock.now();
  const thread = fake.seed.thread(board, author, 'Ranking every Mario Kart', 'Ranking every Mario Kart, worst to best.', { at: now - 4 * DAY });
  const posts = ['The physics in the original engine were never the problem.', 'I played forty of the contest entries last weekend, and the ones that felt good all used the default settings, which tells you something about the settings.', 'Anyway the new level editor is fine. Stop asking for slopes.']
    .map((words, i) => fake.seed.post(thread.thread, author, words, { at: now - (3 - i) * DAY }));
  fake.seed.cards(account, { [cardOf(instance.cards, 'graffiti').key]: 1 });
  fake.seed.wallet(account, 100_000);
  fake.signInAs(reader);
  landingOn = { thread: thread.thread, target: posts[1]! };
};

function Landed() {
  const { api, instance } = useKayfa();
  const [thread, setThread] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    void storyWork((async () => {
      for (const c of instance.cards) await api.closeCue(c.key);
      for (let i = 0; i < 40 && landingOn === null; i++) await storyWait(50);
      if (landingOn === null) throw new Error('the landing story has no thread');
      if (live) setThread(landingOn.thread);
    })());
    return () => { live = false; };
  }, [api, instance]);
  useStoryMove(thread === null ? null : () => {
    const on = landingOn;
    const rows = document.querySelectorAll('[data-kb-post-row]');
    if (on === null || rows.length === 0) return false;
    rows[Math.min(2, rows.length - 1)]?.scrollIntoView?.({ block: 'center' });
    void storyWork((async () => {
      await storyWait(1000);
      const played = await asStranger(api as Fake, (mask) => Promise.resolve(api.playCard(cardOf(instance.cards, 'graffiti').key, mask, on.target, {}, '', 'post', undefined, ARRIVALS[0])));
      if (!played.ok) throw new Error(`the play was refused: ${played.error}`);
      /* Long enough for the throw, the landing and the drawing after it. */
      await storyWait(3500);
    })());
    return true;
  }, [thread, api, instance]);
  return <Frame>{thread === null ? <div aria-busy="true" /> : <LoadedThread thread={thread} />}</Frame>;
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
  parameters: { layout: 'fullscreen' },
};
export default meta;

type Story = StoryObj<typeof Wall>;
/* Each story names its own moment: the landing's has a world of its own, which a moment on the meta would be seeded in place of. */
const main = { parameters: { moment: '01-main' } } as const;
const phone = { parameters: { moment: '02-phone' } } as const;

/** The mockup's moment: a wall at 31%, the toolbar open under #42, a cyan stroke in progress. */
export const Drawing: Story = { args: { drawing: true, post: 42 }, ...main };
export const DrawingPhone: Story = { args: { drawing: true, post: 42 }, ...phone };
/** The same wall under the fixture's Whoops! splat on #41: the splat covers the paint. */
export const UnderASplat: Story = { args: { drawing: false, post: 41 }, ...main };
export const UnderASplatPhone: Story = { args: { drawing: false, post: 41 }, ...phone };
/** Another player's tag going on over the wall at 31%, then three at once: the first goes on, and the two newest after it. */
export const Arriving: Story = { args: { drawing: false, post: 42 }, render: () => <ArrivingWall />, ...main };
export const ArrivingPhone: Story = { ...Arriving, ...phone };
/** The card played on a post in view with its first drawing, which is sprayed on once the card has landed. */
export const LandingThenSprayed: Story = { args: { drawing: false, post: 0 }, parameters: { world: landingWorld }, render: () => <Landed /> };
/** The wet paint (docs/plans/2026-12-13-graffiti-wet-paint-design.md): smooth edges, the light on the lines, the mist and the drips, on a light and a dark post. No board draws this. */
export const Paint: Story = { args: { drawing: false, post: 0 }, render: () => <PaintSheet /> };
