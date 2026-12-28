/**
 * Steel Chair's effect (docs/plans/2026-11-15-steel-chair-plan.md, Task 5, as amended: the world is the post's content area). Read here: which
 * plays are drawn, what a run is and when it starts and ends, where the chairs come to rest, the sounds, reduced motion, a play's moment, the
 * filter's two branches, what the Lens is told, and that nothing depends on who is reading. jsdom has no layout, so the boxes are stubbed: the
 * content area (`.kb-act-main`) is 300 by `size.h`, the effect's host sits 10 px in from its left and 8 px down, and the words are the host's box
 * less the room (chair.ts ROOM_HEIGHT). Frames are the test's own (`requestAnimationFrame` is a queue it drains with a clock it advances), and the
 * observers are fakes it fires.
 */
import { act, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { StrictMode, useState } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { CardPlay, CardView, EffectProps } from '../../../../engine/ui/cards/types.ts';
import { viewProblems } from '../../../../engine/ui/cards/lens-words.ts';
import { NO_INK } from '../../../../engine/ui/cards/claims.ts';
import type { Act } from '../../../../engine/ui/data/api.ts';
import { renderInWorld } from '../../../../engine/ui/test-world.tsx';
import { seededChance } from '../../../../engine/ui/chance.ts';
import { bodies, cornersOf, DEPTH, HALF, STEP } from './body.ts';
import { MOST_FRAME_S } from './clock.ts';
import { canPiecesOf, depthOf, drawn, FLOOR_DEPTH, GIVE, INSET, K, ladderPiecesOf, LID_TOP, piecesFor, project, roomHeightOf, shadeOf, Z_FRONT } from './chair.ts';
import { objectOf } from './objects.ts';
import { coversOf, groupCovers, type Cover } from './placing.ts';
import { forcePieces, makeSolids, type SolidArt, type SolidBody } from './solid.ts';
import { fakeCanvas } from '../../../../engine/ui/glass/fake-gl.ts';
import { readMeshes } from './mesh.ts';
import { DENT_SCALE, FULL_DENT } from './dent.ts';
import { LATE_MS, SteelChairEffect, VOICES } from './Effect.tsx';
import { LID_SECONDS } from './lid.ts';
import { ui } from '../cards/steel-chair/ui.ts';

const hub = vi.hoisted(() => ({
  trusted: true,
  gameOn: false,
  /* The toggle's label the hook gives: 'Game sounds' signed in, 'Sound' on the front door. */
  gameLabel: 'Game sounds',
  set: undefined as unknown as (on: boolean) => void,
  sound: { play: undefined as unknown as ReturnType<typeof import('vitest').vi.fn>, loop: undefined as unknown, caption: undefined as unknown },
  setPlays: (() => {}) as (plays: CardPlay[]) => void,
  setCovered: (() => {}) as (covered: boolean) => void,
  /** The post's landing run, as the engine tells the effect (`EffectProps.landing`). */
  setLanding: (() => {}) as (landing: import('../../../../engine/ui/cards/types.ts').EffectProps['landing']) => void,
  /* What the mocked body.ts saw: the steps run, and the world the last run built. */
  steps: 0,
  world: null as import('./body.ts').World | null,
  /** Puts every body to sleep after each step (a world that is quiet whatever was thrown), for the test that a due throw keeps the loop going. */
  sleepAll: false,
  /** Puts every body to sleep in the step that reports a hit (a world whose bodies are asleep from their first contact), so a dent or a lid is still moving when no body is. */
  sleepOnHit: false,
  /** What the mocked `dentImages` calls (a spy made in `beforeEach`, so the effect's arguments can be read): fixed addresses from the play's id. */
  images: undefined as unknown as import('vitest').Mock<(play: string, ...rest: unknown[]) => { bend: string; shade: string; light: string }>,
  /** The puffs the effect mounted (Puff.tsx is drawn by its own test): the props each was given, in order. */
  puffs: [] as { key: string | null; spout: { x: number; y: number }; place: string; host: HTMLElement; done: () => void }[],
  /** The hits the world reported (body.ts `step`), in order: the point each body hit at. */
  hits: [] as { id: number; at: { x: number; y: number } }[],
  /** The calls to chair.ts's `piecesFor`, by object: how often a piece list was built. */
  built: [] as string[],
  /** How often the solids' painter asked for a body's rig (mesh.ts `rigOf`) and for what a body covers (placing.ts `coversOf`). */
  rigs: 0,
  covers: 0,
  /** What every body's picture covers where a test says, with no shadow (placing.ts `coversOf` is otherwise the real one): a rectangle of the content area's px. */
  cover: null as { left: number; top: number; right: number; bottom: number } | null,
}));
vi.mock('./mesh.ts', async (original) => {
  const actual = await original<typeof import('./mesh.ts')>();
  return { ...actual, rigOf: (...a: Parameters<typeof actual.rigOf>) => { hub.rigs++; return actual.rigOf(...a); } };
});
vi.mock('./placing.ts', async (original) => {
  const actual = await original<typeof import('./placing.ts')>();
  return {
    ...actual,
    coverOf: (...a: Parameters<typeof actual.coverOf>) => hub.cover ?? actual.coverOf(...a),
    coversOf: (...a: Parameters<typeof actual.coversOf>) => { hub.covers++; return hub.cover ? { body: hub.cover, shadow: null } : actual.coversOf(...a); },
  };
});
vi.mock('./chair.ts', async (original) => {
  const actual = await original<typeof import('./chair.ts')>();
  return { ...actual, piecesFor: (...a: Parameters<typeof actual.piecesFor>) => { hub.built.push(a[0]); return actual.piecesFor(...a); } };
});
/** The page's solids, as the test drives them: the renderer's state, the art's, a story's allowance, and who is told of a change. */
const solid = vi.hoisted(() => ({
  gpu: 'none' as 'none' | 'software' | 'lost' | 'ready',
  art: 'loading' as 'loading' | 'failed' | 'ready',
  software: false,
  /** A story's force-off of the solids. */
  pieces: false,
  /** Whether anything asked for the page's solids (`solids()`), which is what makes them: a render only peeks. */
  started: false,
  told: new Set<() => void>(),
  toldSoftware: new Set<() => void>(),
  draw: undefined as unknown as import('vitest').Mock<(...a: unknown[]) => void>,
  /** The real renderer (solid.ts `makeSolids`) on a counting fake GL, where a test sets it: the mocked page's draw goes to it, so the cost of a run is read at the GL. */
  real: null as null | { draw: (...a: never[]) => void },
}));
vi.mock('./solid.ts', async (original) => {
  const actual = await original<typeof import('./solid.ts')>();
  const watch = (l: () => void) => { solid.told.add(l); return () => { solid.told.delete(l); }; };
  return {
    makeSolids: actual.makeSolids,
    solids: () => {
      solid.started = true;
      return {
      get art() { return solid.art; },
      get renderer() { return solid.gpu === 'none' ? null : { draw: (...a: unknown[]) => (solid.real ? (solid.real.draw as (...x: unknown[]) => void)(...a) : solid.draw(...a)), get gpu() { return solid.gpu; }, watch }; },
      watch,
      };
    },
    peekSolids: () => (solid.started ? { art: solid.art, gpu: solid.gpu } : { art: 'loading', gpu: 'none' }),
    softwareAllowed: () => solid.software,
    piecesForced: () => solid.pieces,
    forcePieces: (on: boolean) => { solid.pieces = on; for (const l of [...solid.toldSoftware]) l(); },
    watchSoftware: (l: () => void) => { solid.toldSoftware.add(l); return () => { solid.toldSoftware.delete(l); }; },
    allowSoftware: (on: boolean) => { solid.software = on; for (const l of [...solid.toldSoftware]) l(); },
  };
});
vi.mock('./Puff.tsx', async () => {
  const { createElement } = await import('react');
  return {
    Puff: (p: { spout: { x: number; y: number }; place: string; host: HTMLElement; done: () => void }) => { hub.puffs.push({ key: null, spout: p.spout, place: p.place, host: p.host, done: p.done }); return createElement('i', { 'data-puff': '', 'data-x': p.spout.x, 'data-y': p.spout.y }); },
    forgetScratch: () => {},
  };
});
vi.mock('./body.ts', async (original) => {
  const actual = await original<typeof import('./body.ts')>();
  return {
    ...actual,
    step: (...a: Parameters<typeof actual.step>) => {
      hub.steps++;
      const events = actual.step(...a);
      for (const e of events) if (e.kind === 'hit') hub.hits.push({ id: e.id, at: { ...e.at } });
      if (hub.sleepAll || (hub.sleepOnHit && events.some((e) => e.kind === 'hit'))) for (const b of a[0].list) b.asleep = true;
      return events;
    },
    createWorld: (...a: Parameters<typeof actual.createWorld>) => { hub.world = actual.createWorld(...a); return hub.world; },
  };
});
vi.mock('../../../../engine/ui/audio/useGameSound.ts', () => ({ useGameSound: () => ({ on: hub.gameOn, set: hub.set, label: hub.gameLabel }) }));
vi.mock('../../../../engine/ui/audio/sound.ts', async (original) => {
  const actual = await original<typeof import('../../../../engine/ui/audio/sound.ts')>();
  return { ...actual, useSound: () => hub.sound };
});
vi.mock('./dent.ts', async (original) => {
  const actual = await original<typeof import('./dent.ts')>();
  return { ...actual, filterTrusted: () => hub.trusted, dentImages: (play: string, ...rest: unknown[]) => hub.images(play, ...rest),
  };
});

const post = { id: 'p1', character: 'c1', kind: 'post', thread: 't1', targetActId: null, seq: 1, createdAt: '2026-10-29T12:00:00Z', payload: { body: 'hi' }, currentPayload: { body: 'hi' }, editedAt: null } as unknown as Act;
const FAR = '2099-01-01T00:00:00Z';
/** The room the chair's own post keeps (chair.ts `roomHeightOf`): the CSS's fallback and, with chairs alone, what the effect sets. */
const ROOM_HEIGHT = roomHeightOf([]);
/** The px the oblique view draws a body at its hit (z = 0) above its world y: where its dent is drawn from the hit. */
const HIT_LIFT_PX = -project({ x: 0, y: 0, z: 0 }).y;
/** A play's id that rolls a chair (objects.ts: nine in ten do), so that a test's chairs are drawn as chairs whatever the id table says: `sc9` rolls a ladder. */
const chairId = (n: number): string => { let id = `sc${n}`; while (objectOf(id) !== 'chair') id += 'c'; return id; };
const play = (n: number, ends: string | undefined = FAR): CardPlay => ({ id: chairId(n), card: 'steel-chair', layer: n, caster: 'c2', message: '', config: {}, playedAt: '2026-10-29T12:00:00Z', post: 'p1', ...(ends !== undefined ? { ends } : {}) });

/* The page, as the test drives it. */
let queue = new Map<number, FrameRequestCallback>();
let nextFrame = 1;
let requested = 0;
let clock = 0;
const drain = () => { const run = [...queue.values()]; queue.clear(); clock += 16; for (const cb of run) cb(clock); };
/** One frame's time: the timers' 16 ms and the frames the page asked for. */
const frame = () => act(() => { vi.advanceTimersByTime(16); drain(); });
/** Frames until the page asks for none and at least `least` ms have passed (the throws are 42 steps, 350 ms, apart), at most `most` frames. */
const rest = (least = 1200, most = 1500) => { const from = clock; for (let i = 0; i < most && (queue.size > 0 || clock - from < least); i++) frame(); };
/** One frame of `ms` of the wall clock: the page's frames come as the machine gives them, 16 ms on a fast one and more on a slow one. */
const frameOf = (ms: number) => act(() => { vi.advanceTimersByTime(ms); clock += ms; const run = [...queue.values()]; queue.clear(); for (const cb of run) cb(clock); });
/** Frames of `ms` until the page asks for none. */
const restAt = (ms: number, most = 6000) => { for (let i = 0; i < most && queue.size > 0; i++) frameOf(ms); };
const settled = () => { act(() => { vi.advanceTimersByTime(0); }); rest(); };

const watching: { cb: IntersectionObserverCallback; seen: Set<Element>; opts?: IntersectionObserverInit }[] = [];
class FakeIntersection {
  readonly entry = { cb: undefined as unknown as IntersectionObserverCallback, seen: new Set<Element>(), opts: undefined as IntersectionObserverInit | undefined };
  constructor(cb: IntersectionObserverCallback, opts?: IntersectionObserverInit) { this.entry.cb = cb; this.entry.opts = opts; watching.push(this.entry); }
  observe(el: Element) { this.entry.seen.add(el); }
  unobserve(el: Element) { this.entry.seen.delete(el); }
  disconnect() { this.entry.seen.clear(); }
  takeRecords() { return []; }
}
/** Reports each element `pick` chooses that `o` watches as in the window (or out of it). */
const tell = (o: (typeof watching)[number], on: boolean, pick: (el: Element) => boolean) => { for (const el of o.seen) if (pick(el)) o.cb([{ target: el, isIntersecting: on, intersectionRatio: on ? 1 : 0 } as IntersectionObserverEntry], o as unknown as IntersectionObserver); };
const isHost = (el: Element) => el.classList.contains('dw-chair');
/** The content area comes into the window (or leaves it): the arming watch, which watches the area (the post's body, or the ORIGIN box's area), and measures its rect (`areaTop`) against the clear view. */
const aim = (on: boolean) => act(() => { for (const o of [...watching]) tell(o, on, (el) => !isHost(el)); });
/** The post is in the window at all (or wholly gone): the leave watch, which watches the effect's host. */
const see = (on: boolean) => act(() => { for (const o of [...watching]) tell(o, on, isHost); });
/** The page scrolls: the engine's scroll listener measures on the next frame. */
const scrolled = () => { act(() => { window.dispatchEvent(new Event('scroll')); drain(); }); };
/** The content area's top in the window, which the `.kb-act-main` stub reports (jsdom's window is 768 px tall). */
let areaTop = 0;
const watched = () => watching.filter((o) => o.seen.size > 0).length;
const sized: { cb: () => void; watching: Set<Element> }[] = [];
class FakeResize {
  readonly entry = { cb: undefined as unknown as () => void, watching: new Set<Element>() };
  constructor(cb: () => void) { this.entry.cb = cb; sized.push(this.entry); }
  observe(el: Element) { this.entry.watching.add(el); }
  unobserve(el: Element) { this.entry.watching.delete(el); }
  disconnect() { this.entry.watching.clear(); }
}
let size = { h: 200 };
/** The content area's width: 300 unless a test narrows the post. */
let areaWidth = 300;
/** Whether the words wrapper's client rect is moved 4 px by the hit's shake (a transform moves `getBoundingClientRect` and not `offsetLeft`). */
let shaking = false;
/** How much a scaled ancestor shrinks the words box's client rect (its layout size, `offsetWidth`, is not scaled). */
let wordsScale = 1;
/** Whether the content area is `size.h` tall plus the room while the effect's host is in it (what the CSS does), or `size.h` always. */
let roomAdds = false;
/** The ORIGIN box's content area (`.kb-origin-area`), which the stub gives a size of its own, not the post's. */
const originArea = { w: 260, h: 150 };
/** The boxes a `Range` over a text node reports (jsdom has no `getClientRects`), in the window's px, or none. A range over an element reports that element's border box too, as a browser does (the wrapper's, 280 wide), which is not where the text is. */
let textRects: { left: number; top: number; width: number; height: number }[] | null = null;
/** The post comes into the middle of the view and stays for the arming wait: a run starts. */
const arm = () => { aim(true); act(() => { vi.advanceTimersByTime(300); }); };
/** The post's middle comes into view; a run begins and the world goes on to rest. */
const run = () => { see(true); arm(); settled(); };

interface Options { plays?: CardPlay[]; moment?: EffectProps['moment']; still?: boolean; covered?: boolean; landing?: EffectProps['landing']; place?: 'thread' | 'origin'; reader?: EffectProps['reader']; wrapped?: boolean | 'area' | 'beside' }
/** What the effect told the engine through `settling`, in order. */
const says: boolean[] = [];
/** Stable, as the engine's own is for the pair (EffectProps.settling): the effect lists it in its dependencies. */
const tellSettling = (busy: boolean): void => { says.push(busy); };
const busyNow = () => says.at(-1);
const made = { show: vi.fn<(view: CardView | null) => void>(), followed: vi.fn(), save: vi.fn(), release: vi.fn(), hold: vi.fn<(held: boolean) => void>() };
function Host({ o }: { o: Options }) {
  const [plays, setPlays] = useState(o.plays ?? [play(1)]);
  hub.setPlays = setPlays;
  const [covered, setCovered] = useState(o.covered ?? false);
  hub.setCovered = setCovered;
  const [landing, setLanding] = useState(o.landing);
  hub.setLanding = setLanding;
  const props: EffectProps = {
    covered, settling: tellSettling, obscure: () => {},
    post, plays, states: {}, released: new Set(), written: new Map(), tally: null, reader: o.reader ?? { author: false, caster: false }, place: o.place ?? 'thread', reach: 'post', still: o.still ?? false, moment: o.moment ?? null,
    show: made.show, followed: made.followed, ink: NO_INK, holdScreen: () => {}, holdLandings: made.hold, ...(landing ? { landing } : {}), marks: null, save: made.save, release: made.release, nameOf: () => 'Spritey', give: async () => ({ ok: false, error: 'no' }), moreGifts: async () => {}, wallet: null,
    children: <div data-kb-words-box><p data-kb-words>The words of the post.</p></div>,
  };
  const inner = <SteelChairEffect {...props} />;
  if (o.wrapped === false) return inner;
  /* 'area': the ORIGIN box's place, a marked area inside the opening post's marked `.kb-act-main`. */
  /* 'beside': a post's body that holds the effect and, beside it, an ORIGIN box's own content area. */
  if (o.wrapped === 'beside') return <div className="kb-act-main" data-kb-content-area>{inner}<div className="kb-origin-area" data-kb-content-area /></div>;
  if (o.wrapped === 'area') return <div className="kb-act-main" data-kb-content-area><div className="kb-origin-area" data-kb-content-area>{inner}</div></div>;
  return <div className="kb-act-main" data-kb-content-area>{inner}</div>;
}
const mount = (o: Options = {}) => renderInWorld(<Host o={o} />, { chance: chair });
const lastView = (): CardView => made.show.mock.calls.filter((c) => c[0] !== null).at(-1)![0]!;
const sheet = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'steel-chair.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
/** The text inside the braces of the first at-rule that starts with `head`, or null (braces matched, so nested rules are inside it), and the sheet with that at-rule taken out. */
function atRule(source: string, head: string): { inner: string | null; rest: string } {
  const at = source.indexOf(head);
  if (at < 0) return { inner: null, rest: source };
  const open = source.indexOf('{', at);
  let depth = 0, end = open;
  for (; end < source.length; end++) { if (source[end] === '{') depth++; else if (source[end] === '}' && --depth === 0) break; }
  return { inner: source.slice(open + 1, end), rest: source.slice(0, at) + source.slice(end + 1) };
}
const SUPPORTS_HAS = '@supports selector(:has(a))';
const guarded = atRule(sheet, SUPPORTS_HAS);
const rulesOf = (source: string, selector: string) => [...source.matchAll(/([^{}]+)\{([^}]*)\}/gu)].filter(([, sel]) => sel!.split(',').some((x) => x.trim() === selector)).map(([, , body]) => body).join(';');
/** The rules outside the `@supports` block. */
const ruleOf = (selector: string) => rulesOf(guarded.rest, selector);
/** The rules that only apply where `:has()` does. */
const ruleWithHas = (selector: string) => rulesOf(guarded.inner ?? '', selector);

const rect = (left: number, top: number, width: number, height: number) => ({ x: left, y: top, left, top, right: left + width, bottom: top + height, width, height, toJSON: () => ({}) });
const areaHeight = (el: Element) => size.h + (roomAdds && el.querySelector('.dw-chair') ? ROOM_HEIGHT : 0);

const host = () => document.querySelector<HTMLElement>('.dw-chair');
const wordsEl = () => document.querySelector<HTMLElement>('[data-kb-words-box]')!;
/** The content area the effect found (the post's body), where the shake and the bend are set. */
const areaEl = () => document.querySelector<HTMLElement>('.kb-act-main')!;
const groups = () => [...document.querySelectorAll<HTMLElement>('.dw-chair-group')];
const dents = () => [...document.querySelectorAll<HTMLElement>('.dw-chair-dent')];
const dentAt = () => dents().map((d) => [d.style.left, d.style.top]);
/**
 * Where a chair's eight corners are drawn, in the content area's px: the group's transform string (translate3d, perspective, matrix3d, scale3d,
 * left to right, as chair.ts `transformOf` writes it) carried out on each corner of the folded box, perspective divide included.
 */
function corners(group: HTMLElement): { x: number; y: number }[] {
  const mulM = (a: number[], b: number[]) => { const o = new Array<number>(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] = o[c * 4 + r]! + a[k * 4 + r]! * b[c * 4 + k]!; return o; };
  let m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  for (const [, fn, args] of group.style.transform.matchAll(/([a-z0-9]+)\(([^)]*)\)/gu)) {
    const n = args!.split(',').map(parseFloat);
    m = mulM(m, fn === 'translate3d' ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, n[0]!, n[1]!, n[2]!, 1]
      : fn === 'perspective' ? [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, -1 / n[0]!, 0, 0, 0, 1]
      : fn === 'scale3d' ? [n[0]!, 0, 0, 0, 0, n[1]!, 0, 0, 0, 0, n[2]!, 0, 0, 0, 0, 1]
      : n);
  }
  const out: { x: number; y: number }[] = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    const v = [sx * HALF[0], sy * HALF[1], sz * HALF[2]] as const;
    const w = m[3]! * v[0] + m[7]! * v[1] + m[11]! * v[2] + m[15]!;
    out.push({ x: (m[0]! * v[0] + m[4]! * v[1] + m[8]! * v[2] + m[12]!) / w, y: (m[1]! * v[0] + m[5]! * v[1] + m[9]! * v[2] + m[13]!) / w });
  }
  return out;
}
/** How far past a border a resting chair's corner may be drawn: none (the world is inset by chair.ts `INSET` so the chair's own perspective cannot take it past), to a hundredth of a px. */
const SLACK = 0.01;
/**
 * The highest a resting chair's lowest drawn point can be above the bottom border: the floor recedes up the screen, so a chair standing on a
 * narrow face at the very back (its contact points at most 4 px in front of its middle, which is at -(DEPTH + GIVE)) is lifted by this much; a chair
 * lying flat is lifted by at most FLOOR_DEPTH, 28.
 */
const HIGHEST = K * (Z_FRONT + DEPTH + GIVE + HALF[2]);
/** A resting chair is drawn on or above the content area's bottom border (within `SLACK`), and no more than `HIGHEST` above it. */
function expectOnFloor(group: HTMLElement, floor: number): void {
  const low = Math.max(...corners(group).map((c) => c.y));
  expect(low, 'lowest drawn point against the bottom border').toBeLessThanOrEqual(floor + SLACK);
  expect(low, "lowest drawn point is within the floor's depth of the border").toBeGreaterThan(floor - HIGHEST - 0.5);
}

/*
 * Every run draws its throws from a generator seeded from the context's `chance.seed()`. So that the file does not depend on luck, each test has
 * the same sequence of seeds (every run a test makes gets the next one, so two runs still differ), and a test that needs one throw pins it.
 */
/** A seed for which sc1 and sc3 lie on the floor and not on sc2. It was 2 until the dent was sized and aimed in the height it may land in (Task 2) moved every throw: under that aim seed 2 lands sc3 on sc2, so sc3 falls when sc2 goes, and seed 4 is one where both lie on the floor. */
const PINNED_SEED = 4;
/**
 * Bounds of the solids' work in a whole run (the guard in 'the solids', which says what a run is). Chosen from the run's figures, which are the same on every machine and every run (the run is
 * seeded, its clock is the test's and the count is taken at the GL). Now (the hidden canvas only grows, solid.ts `canvasFor`): 10.695 Mpx in 749 draws and 5 resizes in flight, 0.022 Mpx in 1 draw
 * and 2 resizes at rest. The pixels are about one and a half times that (16e6 and 0.033e6), so that a retuned throw or new art has room; the old draws are red: the head before the growing canvas
 * (447661f8e: 10.695 Mpx, 191 resizes, 101 of them on a picture no larger than one drawn before), and the code before efccbefb1 (each tile drawing the union of every cover, its canvas sized to
 * each picture: 45.554 Mpx and 520 resizes in flight, 8.768 Mpx and 48 at rest). The resizes are the owner's "none on a paint once sized": in flight at most 6, the few growth steps of the first frames
 * (5 now, one step of headroom), and `unexplained` is exactly 0, a paint that resizes only when its picture is larger, in a dimension, than every one before it. At rest 2 is the fresh page's own
 * first sizing (width and height, once); the rest test makes a new page, so it is not the in-flight run's canvas.
 */
const LIMITS = { flightPx: 16e6, flightResizes: 6, restPx: 0.033e6, restResizes: 2 };
/** A seed that puts sc1 and sc3's dents about 35 px apart (overlapping) and sc2's more than 136 px from both (seed 23, found by hand). */
const SEED_TWO_AND_ONE = 23;
/** A seed that lays the three dents on the one-line text over one another (found by hand). */
const OVERLAPPING_SEED = 1;
let seeds = 0;
/** The seed the nth unpinned run gets. */
const seedAt = (n: number) => Math.imul(n, 2654435761) >>> 0;
let pinned: number | null = null;
/** The context's chance for the mounts below: each run takes the pinned seed or the next in the sequence. */
const chair = { random: () => 0.5, seed: () => pinned ?? seedAt(++seeds) };
const pin = (seed: number | null) => { pinned = seed; };

beforeEach(() => {
  hub.puffs = [];
  solid.gpu = 'none'; solid.art = 'loading'; solid.software = false; solid.pieces = false; solid.started = false; hub.rigs = 0; hub.covers = 0; hub.cover = null; solid.told.clear(); solid.toldSoftware.clear(); solid.draw = vi.fn(); solid.real = null;
  says.length = 0;
  vi.useFakeTimers();
  queue = new Map(); nextFrame = 1; requested = 0; clock = 0; watching.length = 0; sized.length = 0; size = { h: 200 }; areaTop = 0; areaWidth = 300; shaking = false; wordsScale = 1; roomAdds = false; textRects = null; seeds = 0; pinned = null; hub.steps = 0; hub.world = null; hub.sleepAll = false; hub.sleepOnHit = false;
  (Range.prototype as unknown as { getClientRects: (this: Range) => unknown }).getClientRects = function (this: Range) {
    if (textRects === null) return [];
    return this.startContainer.nodeType === Node.TEXT_NODE ? textRects.map((r) => rect(r.left, r.top, r.width, r.height)) : [rect(10, 8, 280, size.h - 16 - ROOM_HEIGHT)];
  };
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => { const id = nextFrame++; requested++; queue.set(id, cb); return id; });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => { queue.delete(id); });
  vi.stubGlobal('IntersectionObserver', FakeIntersection);
  vi.stubGlobal('ResizeObserver', FakeResize);
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    /* The hit's shake is a transform on the content area: it moves the area's rect and every rect inside it, by the same 4 px and 1 px. */
    const [dx, dy] = shaking ? [4, -1] : [0, 0];
    if (this.classList.contains('kb-origin-area')) return rect(0, 0, originArea.w, originArea.h);
    if (this.classList.contains('kb-act-main')) return rect(dx, dy + areaTop, areaWidth, areaHeight(this));
    if (this.classList.contains('dw-chair')) return rect(10 + dx, 8 + dy, 280, size.h - 16);
    if (this.hasAttribute('data-kb-words-box')) return rect(10 + dx, 8 + dy, 280 * wordsScale, (size.h - 16 - ROOM_HEIGHT) * wordsScale);
    return rect(0, 0, 0, 0);
  });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.hasAttribute('data-kb-words-box') ? 280 : 0; });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.hasAttribute('data-kb-words-box') ? size.h - 16 - ROOM_HEIGHT : 0; });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-origin-area') ? originArea.w : this.classList.contains('kb-act-main') ? areaWidth : 0; });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) { return this.classList.contains('kb-origin-area') ? originArea.h : this.classList.contains('kb-act-main') ? areaHeight(this) : 0; });
  document.documentElement.setAttribute('data-kb-motion', 'full');
  hub.trusted = true;
  hub.images = vi.fn((play: string) => ({
    bend: `data:image/png;base64,B${play}`, shade: `data:image/png;base64,S${play}`, light: `data:image/png;base64,L${play}`,
  }));
  hub.gameOn = false;
  hub.gameLabel = 'Game sounds';
  hub.hits = []; hub.built = [];
  hub.set = vi.fn();
  hub.sound = { play: vi.fn(async () => null), loop: vi.fn(), caption: vi.fn() };
  made.show.mockClear(); made.followed.mockClear(); made.save.mockClear(); made.release.mockClear(); made.hold.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (Range.prototype as unknown as { getClientRects?: unknown }).getClientRects;
  document.documentElement.removeAttribute('data-kb-motion');
});

describe('which plays, and what is drawn', () => {
  test('with no live play it draws the words alone and shows nothing: no host, no room, no chairs', () => {
    mount({ plays: [play(1, '2000-01-01T00:00:00Z')] });
    expect(document.querySelector('[data-kb-words]')).toHaveTextContent('The words of the post.');
    expect(host()).toBeNull();
    expect(document.querySelector('.dw-chair-room')).toBeNull();
    expect(made.show).toHaveBeenLastCalledWith(null);
    expect(made.show.mock.calls.every((c) => c[0] === null)).toBe(true);
  });

  test.each([1, 2, 3])('with %i live plays a run draws that many chairs and dents', (n) => {
    mount({ plays: Array.from({ length: n }, (_, i) => play(i + 1)) });
    expect(groups()).toHaveLength(0);
    run();
    expect(groups()).toHaveLength(n);
    expect(dents()).toHaveLength(n);
  });

  /* The room is "room inside the content area above its bottom border": the reactions row, the signature and the spun line come after the
     effect's host in `.kb-act-main`, so a strip under the words is nowhere near the floor. The room is the content area's own last ROOM_HEIGHT px,
     which the effect marks (`data-dw-chair-room`) on the body it found; one rule serves a thread post's body and the ORIGIN box's area alike. */
  test('1. the room is the marked body\'s last ROOM_HEIGHT px, by a rule that reads no :has() and sits in no @supports :has block', () => {
    expect(ruleOf('[data-dw-chair-room]::after'), 'the marked body has an ::after').toMatch(/content:\s*''/u);
    expect(ruleOf('[data-dw-chair-room]::after')).toMatch(/display:\s*block/u);
    expect(ruleOf('[data-dw-chair-room]::after'), 'the ::after is the room tall, ROOM_HEIGHT px where nothing sets it').toMatch(new RegExp(`height:\\s*var\\(--dw-chair-room,\\s*${ROOM_HEIGHT}px\\)`, 'u'));
    expect(sheet, 'no rule reads :has(').not.toContain(':has(');
    expect(sheet, 'no @supports block guards :has').not.toContain('@supports selector');
    expect(ruleOf('.dw-chair[data-kb-bleed] .dw-chair-room'), 'the strip in the host is hidden where a body was found').toMatch(/display:\s*none/u);
    /* The strip itself is a plain rule: where there is no body it stays, ROOM_HEIGHT px, in the host. */
    expect(ruleOf('.dw-chair-room')).toMatch(new RegExp(`height:\\s*var\\(--dw-chair-room,\\s*${ROOM_HEIGHT}px\\)`, 'u'));
  });

  test('2. in a thread the body carries data-dw-chair-room and the host data-kb-bleed, and both come off when the play ends', () => {
    mount();
    run();
    const body = document.querySelector<HTMLElement>('.kb-act-main')!;
    const h = host()!;
    expect(body, "the body found carries the room's mark").toHaveAttribute('data-dw-chair-room');
    expect(h, 'the host is marked as bleeding into a body').toHaveAttribute('data-kb-bleed');
    /* The play ends and the post stays: the body is still in the page, so what it carries is what a reader sees. */
    act(() => { hub.setPlays([]); });
    expect(body.isConnected).toBe(true);
    expect(body, "the room's mark is gone with the effect").not.toHaveAttribute('data-dw-chair-room');
    expect(h, "the host's bleed mark is gone too").not.toHaveAttribute('data-kb-bleed');
  });

  test('2a. chairs live and never run (never in view), then the play ends: the body keeps no mark', () => {
    mount();
    const body = document.querySelector<HTMLElement>('.kb-act-main')!;
    act(() => { hub.setPlays([]); });
    expect(body.isConnected).toBe(true);
    expect(body, 'no empty room is left on the post').not.toHaveAttribute('data-dw-chair-room');
  });

  test('2b. run, then the post leaves the view (the run is cleared), then the play ends: the body keeps no mark', () => {
    mount();
    run();
    const body = document.querySelector<HTMLElement>('.kb-act-main')!;
    see(false);
    act(() => { hub.setPlays([]); });
    expect(body.isConnected).toBe(true);
    expect(body, 'no empty room is left on the post').not.toHaveAttribute('data-dw-chair-room');
  });

  test('2c. the body is marked from the moment the effect mounts, before any run', () => {
    mount();
    expect(document.querySelector('.kb-act-main'), 'the room is there before a run, so the post does not grow when one starts').toHaveAttribute('data-dw-chair-room');
    expect(host()).toHaveAttribute('data-kb-bleed');
  });

  test('2e. under a curtain the room is there at the rolled object\'s height, opening the curtain leaves it as it was, and the play ending takes it off', () => {
    mount({ covered: true });
    const body = document.querySelector<HTMLElement>('.kb-act-main')!;
    const want = `${roomHeightOf([objectOf(chairId(1))])}px`;
    expect(body, 'the covered post has its room before the curtain opens').toHaveAttribute('data-dw-chair-room');
    expect(body.style.getPropertyValue('--dw-chair-room')).toBe(want);
    act(() => { hub.setCovered(false); });
    expect(body).toHaveAttribute('data-dw-chair-room');
    expect(body.style.getPropertyValue('--dw-chair-room'), 'opening the curtain does not move the room').toBe(want);
    act(() => { hub.setCovered(true); });
    expect(body).toHaveAttribute('data-dw-chair-room');
    expect(body.style.getPropertyValue('--dw-chair-room')).toBe(want);
    act(() => { hub.setPlays([]); });
    expect(body, 'the mark is gone with the play').not.toHaveAttribute('data-dw-chair-room');
    expect(body.style.getPropertyValue('--dw-chair-room')).toBe('');
  });

  test('2f. covered, the host moved under another content area: the old body is unmarked and the new one marked at the room\'s height', () => {
    mount({ covered: true });
    const first = document.querySelector<HTMLElement>('.kb-act-main')!;
    const other = document.createElement('div');
    other.className = 'kb-act-main';
    other.setAttribute('data-kb-content-area', '');
    document.body.appendChild(other);
    const h = host()!;
    try {
      first.removeChild(h);
      other.appendChild(h);
      act(() => { for (const r of sized) r.cb(); });
      expect(other, 'the new body has the mark').toHaveAttribute('data-dw-chair-room');
      expect(other.style.getPropertyValue('--dw-chair-room')).toBe(`${roomHeightOf([objectOf(chairId(1))])}px`);
      expect(first, 'the old one lost it').not.toHaveAttribute('data-dw-chair-room');
      expect(first.style.getPropertyValue('--dw-chair-room')).toBe('');
    } finally {
      other.removeChild(h);
      first.appendChild(h);
      other.remove();
    }
  });

  test('2d. the effect moved under another body before its first measure: the old body is unmarked and the new one marked', () => {
    mount();
    const first = document.querySelector<HTMLElement>('.kb-act-main')!;
    expect(first).toHaveAttribute('data-dw-chair-room');
    const other = document.createElement('div');
    other.className = 'kb-act-main';
    other.setAttribute('data-kb-content-area', '');
    document.body.appendChild(other);
    const h = host()!;
    first.removeChild(h);
    other.appendChild(h);
    try {
      /* Removed and put back, the host's size changes and the room's observer wakes. */
      act(() => { for (const r of sized) r.cb(); });
      run();
      expect(other, 'the new body has the mark').toHaveAttribute('data-dw-chair-room');
      expect(first, 'the old one lost it').not.toHaveAttribute('data-dw-chair-room');
      expect(h).toHaveAttribute('data-kb-bleed');
    } finally {
      other.removeChild(h);
      first.appendChild(h);
      other.remove();
    }
  });

  test('4. with no marked ancestor the host\'s box is the world and the room stays in the host, after the words: ROOM_HEIGHT px', () => {
    mount({ place: 'origin', wrapped: false });
    const room = document.querySelector('.dw-chair-room')!;
    expect(ruleOf('.dw-chair-room')).toMatch(new RegExp(`height:\\s*var\\(--dw-chair-room,\\s*${ROOM_HEIGHT}px\\)`, 'u'));
    expect(wordsEl().nextElementSibling).toBe(room);
    expect(host()).toContainElement(room as HTMLElement);
    run();
    expect(host(), 'no body, so nothing bleeds').not.toHaveAttribute('data-kb-bleed');
    expect(document.querySelector('[data-dw-chair-room]'), 'no body, so nothing is marked').toBeNull();
  });

  test('the host carries no data-kb-chair mark: nothing reads it', () => {
    mount();
    expect(host()).not.toHaveAttribute('data-kb-chair');
  });

  test('the world is sized after the room: the first run starts with the content area as tall as it is with the room in it', () => {
    roomAdds = true;
    mount();
    run();
    /* The world is the content area less the inset (chair.ts `INSET`) at the sides and the floor. */
    expect(hub.world!.width).toBeCloseTo(300 - 2 * INSET, 6);
    expect(hub.world!.height).toBeCloseTo(200 + ROOM_HEIGHT - INSET, 6);
    expect(hub.world!.floorY).toBeCloseTo(200 + ROOM_HEIGHT - INSET, 6);
    /* The chairs' layer is not placed by the effect: it is in the `thrown` slot, which the engine makes the content area's padding box. */
    const slot = document.querySelector<HTMLElement>('.dw-chair-layer')!.parentElement!;
    expect(slot).toHaveAttribute('data-kb-band-slot');
    expect([slot.style.top, slot.style.right, slot.style.bottom, slot.style.left]).toEqual(['0px', '0px', '0px', '0px']);
  });

  test('a fourth play handed over with one ended draws three', () => {
    mount({ plays: [play(1), play(2, '2000-01-01T00:00:00Z'), play(3), play(4), play(5)] });
    run();
    expect(groups()).toHaveLength(3);
    expect(dents()).toHaveLength(3);
  });

  test('a play whose end passes on an open page loses its chair and dent, and the others stay where they lie', () => {
    /* Removing a body wakes the ones left, so a chair that lay on the removed one must fall; the run is seeded from `crypto`, so the seed is
       pinned to a throw in which neither remaining chair rests on sc2 (both lie on the floor), and the others then stay exactly where they lie. */
    pin(PINNED_SEED);
    const w = mount({ plays: [play(1), play(2, '2026-10-29T12:00:30Z'), play(3)] });
    run();
    expect(groups()).toHaveLength(3);
    const heldAt = new Map(groups().filter((g) => g.dataset.play !== 'sc2').map((g) => [g.dataset.play, g.style.transform]));
    act(() => { w.fake.clock.advance(31_000); vi.advanceTimersByTime(31_000); });
    rest(400);
    expect(groups().map((g) => g.dataset.play).sort()).toEqual(['sc1', 'sc3']);
    expect(dents()).toHaveLength(2);
    expect(busyNow(), 'every chair is asleep').toBe(false);
    for (const [id, was] of heldAt) expect(groups().find((g) => g.dataset.play === id)!.style.transform, `chair ${id}`).toBe(was);
  });

  test('a play that lands while the post is in view throws that chair alone into the standing world', () => {
    mount({ plays: [play(1)] });
    run();
    const first = groups()[0]!.style.transform;
    const dent = dentAt();
    act(() => { hub.setPlays([play(1), play(2)]); });
    expect(groups()).toHaveLength(2);
    rest(900);
    expect(groups()).toHaveLength(2);
    expect(dents()).toHaveLength(2);
    expect(dentAt()[0]).toEqual(dent[0]);
    expect(busyNow(), 'the chair is asleep').toBe(false);
    expect(first).toBeTruthy();
  });
});

describe('the layers and the world fill the content area', () => {
  test('the dents\' layer is marked as ink and placed over the content area border to border, and a resize places it again; the chairs\' layer is in the `thrown` slot of the area', () => {
    mount();
    run();
    const dents = document.querySelector<HTMLElement>('.dw-chair-dents')!;
    expect(dents).toHaveAttribute('data-kb-effect-ink');
    expect(dents).toHaveAttribute('aria-hidden', 'true');
    expect(dents.parentElement).toBe(host());
    /* The content area starts 10 px left of and 8 px above the host, and is 300 wide and `size.h` tall. */
    expect([dents.style.left, dents.style.top, dents.style.width, dents.style.height]).toEqual(['-10px', '-8px', '300px', '200px']);
    size = { h: 260 };
    act(() => { for (const r of sized) r.cb(); });
    expect([dents.style.left, dents.style.top, dents.style.width, dents.style.height]).toEqual(['-10px', '-8px', '300px', '260px']);
    const chairs = document.querySelector<HTMLElement>('.dw-chair-layer')!;
    expect(chairs).toHaveAttribute('aria-hidden', 'true');
    /* The slot is the area's padding box: the chairs' px are the world's px, with no placing of the effect's own. */
    expect(chairs.parentElement).toHaveAttribute('data-kb-band-slot');
    expect(chairs.closest('[data-kb-band]')).toHaveAttribute('data-kb-band', 'thrown');
    expect(chairs.closest('[data-kb-band]')!.parentElement).toBe(document.querySelector('.kb-act-main'));
  });

  test('the content area is found with the body and watched, so a resize wakes the chairs and they come to rest on the new floor', () => {
    mount();
    run();
    const body = document.querySelector('.kb-act-main')!;
    expect(sized.some((r) => r.watching.has(body) && r.watching.has(host()!))).toBe(true);
    expectOnFloor(groups()[0]!, 200);
    size = { h: 260 };
    act(() => { for (const r of sized) r.cb(); });
    expect(queue.size).toBeGreaterThan(0);
    rest(600);
    expectOnFloor(groups()[0]!, 260);
    expect(queue.size).toBe(0);
  });

  test("3. at place origin the world is the marked area's, the room is the area's and not the opening post's body's", () => {
    mount({ place: 'origin', wrapped: 'area' });
    run();
    const area = document.querySelector<HTMLElement>('.kb-origin-area')!;
    const outer = document.querySelector<HTMLElement>('.kb-act-main')!;
    const layer = document.querySelector<HTMLElement>('.dw-chair-layer')!;
    expect(layer.closest('[data-kb-band="thrown"]')!.parentElement, 'the chairs are in the `thrown` layer of the box\'s area, and not of the opening post\'s body').toBe(area);
    expect(area, "the area carries the room's mark").toHaveAttribute('data-dw-chair-room');
    expect(outer, 'the outer body does not').not.toHaveAttribute('data-dw-chair-room');
    expect(host()).toHaveAttribute('data-kb-bleed');
    expect(hub.world!.width, "the world is the area's width less the inset at both sides").toBeCloseTo(originArea.w - 2 * INSET, 6);
    expect(hub.world!.height, 'and its height less the inset at the floor').toBeCloseTo(originArea.h - INSET, 6);
    expect(groups()).toHaveLength(1);
    expectOnFloor(groups()[0]!, originArea.h);
  });

  test('5. a body that changes: the mark moves with it', () => {
    mount();
    run();
    const first = document.querySelector<HTMLElement>('.kb-act-main')!;
    expect(first).toHaveAttribute('data-dw-chair-room');
    const other = document.createElement('div');
    other.className = 'kb-act-main';
    other.setAttribute('data-kb-content-area', '');
    document.body.appendChild(other);
    const h = host()!;
    first.removeChild(h);
    other.appendChild(h);
    try {
      act(() => { for (const r of sized) r.cb(); });
      expect(other, 'the new body has the mark').toHaveAttribute('data-dw-chair-room');
      expect(first, 'the old one lost it').not.toHaveAttribute('data-dw-chair-room');
      expect(h).toHaveAttribute('data-kb-bleed');
    } finally {
      other.removeChild(h);
      first.appendChild(h);
      other.remove();
    }
  });

  test("outside a thread (no marked ancestor) the effect's own box is the world", () => {
    mount({ place: 'origin', wrapped: false });
    run();
    const layer = document.querySelector<HTMLElement>('.dw-chair-layer')!;
    expect(layer.closest('[data-kb-band="thrown"]')!.parentElement, 'with no area the slot is made in the host').toBe(host());
    expect(groups()).toHaveLength(1);
    expectOnFloor(groups()[0]!, 184);
  });

  test('every chair ends inside the content area, on its bottom border or on another chair, asleep, and the frame loop stops', () => {
    mount();
    run();
    expect(queue.size).toBe(0);
    const [g] = groups();
    expect(busyNow(), 'the chair is asleep').toBe(false);
    const cs = corners(g!);
    expectOnFloor(g!, 200);
    for (const c of cs) { expect(c.x).toBeGreaterThan(-SLACK); expect(c.x).toBeLessThan(300 + SLACK); }
    const asked = requested;
    act(() => { vi.advanceTimersByTime(2000); });
    expect(requested).toBe(asked);
  });

  test('three chairs all come to rest inside the content area', () => {
    mount({ plays: [play(1), play(2), play(3)] });
    run();
    expect(queue.size).toBe(0);
    for (const g of groups()) {
      expect(busyNow(), 'every chair is asleep').toBe(false);
      expectOnFloor(g, 200);
      for (const c of corners(g)) { expect(c.x).toBeGreaterThan(-SLACK); expect(c.x).toBeLessThan(300 + SLACK); }
    }
  });

  /* The words' wrapper is as wide as the content area, so on a one-line post a throw aimed at its box lands right of the text and bends nothing.
     The aim is the box the text really takes: the union of the client rects of a Range over the words (stubbed: jsdom has none). Where that box
     is shorter than a dent it is grown (dent.ts `hitZone`, and its own tests): the dent's center may be a dent's width beside the text, or
     below it, so the dent may land off the text. */
  test("the throw aims at the box the text really occupies, not the words wrapper's: the dent's center is within a dent's reach of it, inside the content area", () => {
    textRects = [{ left: 40, top: 30, width: 60, height: 18 }, { left: 40, top: 48, width: 30, height: 18 }];
    for (let k = 0; k < 6; k++) {
      pin(1000 + k);
      const w = mount();
      run();
      const [d] = dents();
      const x = parseFloat(d!.style.left), y = parseFloat(d!.style.top), dw = parseFloat(d!.style.width), dh = parseFloat(d!.style.height);
      /* The text's union is x 40 to 100, y 30 to 66 in the content area's px (it starts at the window's origin); the dent's center is no more than
         a dent's width beside it and a dent's height below it, and no more than half a dent's height above its top. */
      const cx = x + dw / 2, cy = y + dh / 2;
      expect(cx >= 40 - dw - 0.5 && cx <= 100 + dw + 0.5 && cy >= 30 - dh / 2 - 0.5 && cy <= 66 + dh + 0.5, `dent box ${x},${y} ${dw}x${dh} is within reach of the text (40 to 100, 30 to 66)`).toBe(true);
      /* The area (300 by 200) holds a dent, so the dent lies inside it. */
      expect(x).toBeGreaterThanOrEqual(-0.5); expect(y).toBeGreaterThanOrEqual(-0.5);
      expect(x + dw).toBeLessThanOrEqual(300.5); expect(y + dh).toBeLessThanOrEqual(200.5);
      w.unmount();
    }
  });

  test('where a Range reports nothing (no layout), the aim falls back to the words wrapper\'s box', () => {
    textRects = null;
    pin(7);
    mount();
    run();
    const [d] = dents();
    const x = parseFloat(d!.style.left) + parseFloat(d!.style.width) / 2;
    /* The wrapper is 280 wide, 10 in from the content area's edge: the aim is anywhere across it. */
    expect(x).toBeGreaterThanOrEqual(10 + 0.15 * 280 - 0.01);
    expect(x).toBeLessThanOrEqual(10 + 0.85 * 280 + 0.01);
  });

  test('a chair nearer the reader paints over one farther back: each group has the z-index of its depth', () => {
    mount({ plays: [play(1), play(2), play(3)] });
    run();
    const z = new Map(bodies(hub.world!).map((b) => [`sc${b.id}`, b.position.z]));
    const index = new Map(groups().map((g) => [g.dataset.play!, Number(g.style.zIndex)]));
    expect(groups().every((g) => /^\d+$/u.test(g.style.zIndex))).toBe(true);
    for (const [a, za] of z) {
      expect(index.get(a)).toBe(depthOf(za));
      for (const [b, zb] of z) if (za > zb + 0.2) expect(index.get(a)!, `${a} (z ${za}) over ${b} (z ${zb})`).toBeGreaterThan(index.get(b)!);
    }
  });

  test('a hit puts a dent at its point and shakes the post content area once', () => {
    mount();
    see(true); arm();
    expect(areaEl()).not.toHaveAttribute('data-dw-chair-shake');
    settled();
    expect(areaEl(), "the shake is on the content area, not on the words").toHaveAttribute('data-dw-chair-shake');
    expect(wordsEl()).not.toHaveAttribute('data-dw-chair-shake');
    expect(dents()).toHaveLength(1);
  });
});

describe('what a re-arm and a reflow leave behind', () => {
  /* The run's effect re-arms when reduced motion, the place or the moment changes. Its cleanup used to keep the drawn chairs and dents (clearing
     only the run's own state), and the reduced path skips a play that already has a dent, so the old dent stayed where it was while the new chair
     was aimed elsewhere. */
  test("turning reduced motion on while a run stands re-arms with no ghosts: one dent per live play, at the new run's hit", async () => {
    mount({ plays: [play(1), play(2)] });
    run();
    const before = dentAt();
    expect(before).toHaveLength(2);
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    await act(async () => { await Promise.resolve(); });
    /* The old chairs and dents are gone with the run that drew them, and nothing is drawn until the post's middle is seen again. */
    expect(groups()).toHaveLength(0);
    expect(dents()).toHaveLength(0);
    aim(true);
    expect(groups()).toHaveLength(2);
    expect(dents(), 'exactly one dent per live play').toHaveLength(2);
    const after = dentAt();
    expect(after).not.toEqual(before);
    /* The same seed in a fresh reduced mount draws the same hits: the dents are where this run's chairs were aimed. */
    cleanup();
    pin(seedAt(2));
    mount({ plays: [play(1), play(2)] });
    see(true); aim(true);
    expect(dentAt()).toEqual(after);
  });

  /* The arming watch is on the content area, found when the run's effect runs; these count the watchers that have an element in sight. */
  const armedOn = (el: Element) => watching.filter((o) => o.seen.has(el)).length;

  test('reduced motion turned on and off again with a post on screen leaves one run and one arming watch on the area, nothing doubled', async () => {
    mount();
    run();
    const area = areaEl();
    expect(groups()).toHaveLength(1);
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    await act(async () => { await Promise.resolve(); });
    document.documentElement.setAttribute('data-kb-motion', 'full');
    await act(async () => { await Promise.resolve(); });
    expect(groups(), 'the old run went with its effect').toHaveLength(0);
    expect(armedOn(area), 'one arming watch on the area').toBe(1);
    run();
    expect(groups(), 'one run stands').toHaveLength(1);
    expect(dents()).toHaveLength(1);
    expect(armedOn(area), 'still one arming watch on the area').toBe(1);
  });

  test('with no content area the arming watch is on the host', () => {
    mount({ wrapped: false });
    expect(host()).not.toBeNull();
    expect(armedOn(host()!)).toBeGreaterThanOrEqual(1);
    /* The host is the watched element, so a report on it (`see`) is the arming report. */
    see(true);
    act(() => { vi.advanceTimersByTime(300); });
    expect(groups(), 'a report on the host starts the run').toHaveLength(1);
  });

  /* The room effect follows a host put under another content area with a size observer on the host; the arming watch follows it the same way,
     or a host moved after mount would keep waiting on an area that is gone and never report framed. */
  test('a host moved under another content area is then watched there for arming, and the old area no longer is', () => {
    mount({ wrapped: 'beside' });
    const old = document.querySelector<HTMLElement>('.kb-act-main')!;
    const next = document.querySelector<HTMLElement>('.kb-origin-area')!;
    expect(armedOn(old)).toBe(1);
    expect(armedOn(next)).toBe(0);
    next.appendChild(host()!);
    act(() => { for (const r of sized) r.cb(); });
    expect(armedOn(next), 'the new area is watched').toBe(1);
    expect(armedOn(old), 'the old area is not').toBe(0);
    aim(true);
    act(() => { vi.advanceTimersByTime(300); });
    expect(groups(), 'a report on the new area starts the run').toHaveLength(1);
  });

  test('a host moved under another content area while the 300 ms wait is running drops that wait: nothing starts on the old area\'s say-so', () => {
    mount({ wrapped: 'beside' });
    const next = document.querySelector<HTMLElement>('.kb-origin-area')!;
    aim(true);
    act(() => { vi.advanceTimersByTime(200); });
    next.appendChild(host()!);
    act(() => { for (const r of sized) r.cb(); });
    act(() => { vi.advanceTimersByTime(300); });
    expect(groups()).toHaveLength(0);
  });

  test('the post leaving the frame while a run stands leaves the run alone: its size is still watched and it says nothing', () => {
    mount();
    run();
    expect(groups()).toHaveLength(1);
    const told = says.length;
    aim(false);
    expect(sized.some((r) => r.watching.size > 0), 'the box\'s size is still watched').toBe(true);
    expect(says.length, 'nothing is told to the engine').toBe(told);
    expect(groups()).toHaveLength(1);
  });

  test('a browser without ResizeObserver still runs, and unmounting it throws nothing', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    const view = mount();
    run();
    expect(groups()).toHaveLength(1);
    expect(() => view.unmount()).not.toThrow();
  });

  /* A post opened from a fold is first measured while the fold swings its row, nearly edge on (thread/fold.tsx): the words are read with the row laid flat, as the area is (#2438). */
  test('in a row a fold is turning, the throw lands where it lands in a row at rest', () => {
    const spots: string[][] = [];
    const flat = vi.mocked(Element.prototype.getBoundingClientRect).getMockImplementation()!;
    const lines = [{ left: 40, top: 120, width: 60, height: 18 }];
    /* The row turns about its own top, at the window's. */
    const high = () => (document.body.style.transform === '' || document.body.style.transform === 'none' ? 1 : 0.05);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) { const r = flat.call(this); return rect(r.left, r.top * high(), r.width, r.height * high()); });
    (Range.prototype as unknown as { getClientRects: () => unknown }).getClientRects = () => lines.map((r) => rect(r.left, r.top * high(), r.width, r.height * high()));
    textRects = lines;
    try {
      for (const turn of ['', 'rotateX(-87deg)']) {
        document.body.setAttribute('data-kb-post-row', '');
        document.body.style.transform = turn;
        pin(1000);
        const w = mount();
        run();
        spots.push(dents().map((d) => `${d.style.left} ${d.style.top}`));
        w.unmount();
      }
    } finally { document.body.removeAttribute('data-kb-post-row'); document.body.style.transform = ''; }
    expect(spots[0]).toHaveLength(1);
    expect(spots[1]).toEqual(spots[0]);
  });

  /* A transform (the hit's 4 px shake) moves getBoundingClientRect but not the layout box, so a size callback that fires mid-shake must not
     read the shake as a new place for the words, store it, and wake the world. */
  test("a size callback mid-shake measures the words box's place in the post, not the shake: nothing moves and no frame is asked for", () => {
    mount();
    run();
    expect(areaEl()).toHaveAttribute('data-dw-chair-shake');
    const asked = requested;
    const filterBefore = document.querySelector('filter')!.getAttribute('x');
    shaking = true;
    act(() => { for (const r of sized) r.cb(); });
    expect(requested, 'frames asked for after a callback that changed nothing').toBe(asked);
    expect(queue.size).toBe(0);
    expect(document.querySelector('filter')!.getAttribute('x')).toBe(filterBefore);
  });

  test("under a scaled ancestor the words' filter is sized by the words box's layout size, not its scaled client rect", () => {
    wordsScale = 0.5;
    mount();
    run();
    const f = document.querySelector('filter[id$="-words"]')!;
    expect(Number(f.getAttribute('width')), 'the region is the layout width plus DENT_SCALE on each side').toBe(280 + 2 * DENT_SCALE);
    expect(Number(f.getAttribute('height'))).toBe(size.h - 16 - ROOM_HEIGHT + 2 * DENT_SCALE);
  });

  test('when the content area the effect finds changes mid-dent, the bend and the shake move to the new area and leave the old', () => {
    mount();
    run();
    const first = areaEl();
    expect(first.style.getPropertyValue('--kb-bend')).not.toBe('');
    expect(first).toHaveAttribute('data-dw-chair-shake');
    const other = document.createElement('div');
    other.className = 'kb-act-main';
    other.setAttribute('data-kb-content-area', '');
    document.body.appendChild(other);
    const h = host()!;
    first.removeChild(h);
    other.appendChild(h);
    try {
      act(() => { for (const r of sized) r.cb(); });
      expect(other.style.getPropertyValue('--kb-bend'), 'the new area is bent').not.toBe('');
      expect(first.style.getPropertyValue('--kb-bend'), 'the old area is not').toBe('');
      expect(first.style.getPropertyValue('--kb-bend-words')).toBe('');
      expect(first).not.toHaveAttribute('data-dw-chair-shake');
    } finally {
      other.removeChild(h);
      first.appendChild(h);
      other.remove();
    }
  });

  test('a re-arm mid-run (reduced motion on, or the moment changing) leaves no bend and no shake behind', async () => {
    mount();
    run();
    expect(areaEl().style.getPropertyValue('--kb-bend')).not.toBe('');
    expect(areaEl()).toHaveAttribute('data-dw-chair-shake');
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    await act(async () => { await Promise.resolve(); });
    expect(areaEl().style.getPropertyValue('--kb-bend'), 'no bend until the post is seen again').toBe('');
    expect(areaEl().style.getPropertyValue('--kb-bend-words')).toBe('');
    expect(areaEl()).not.toHaveAttribute('data-dw-chair-shake');
  });

  /* A dent keeps its px in the content area; after the post narrows, the shading (an overflow-visible layer) of one that no longer fits would
     poke out of the post. The dent is decoration: it goes, and its play and chair are unchanged. */
  test('a dent that no longer fits the narrowed post is dropped, and its chair and play stay', () => {
    pin(PINNED_SEED);
    mount({ plays: [play(1), play(2)] });
    run();
    expect(dents()).toHaveLength(2);
    const centers = dents().map((d) => parseFloat(d.style.left) + parseFloat(d.style.width) / 2);
    /* Each dent has its own size now; the effect's own check uses the largest a dent can be (the base: 60% of the 280 px wrapper, 160, or the
       zone a dent may land in: the 200 px area less the room). */
    const radius = Math.min(160, 0.6 * 280, 200 - ROOM_HEIGHT) / 2;
    /* The post narrows until the right edge of the box cuts the farther dent's circle, and not the nearer one's. */
    const farther = Math.max(...centers), nearer = Math.min(...centers);
    expect(farther - nearer, 'the seed puts the two dents apart').toBeGreaterThan(2);
    areaWidth = Math.ceil((farther + nearer) / 2 + radius);
    expect(nearer + radius).toBeLessThanOrEqual(areaWidth);
    expect(farther + radius).toBeGreaterThan(areaWidth);
    const chairsBefore = groups().map((g) => g.dataset.play).sort();
    act(() => { for (const r of sized) r.cb(); });
    rest(400);
    const left = dents().map((d) => [parseFloat(d.style.left), parseFloat(d.style.width)] as const);
    expect(left, 'only the dent that no longer fits is gone').toHaveLength(1);
    for (const [x, w] of left) expect(x + w, 'the remaining dent lies inside the post').toBeLessThanOrEqual(areaWidth + 0.01);
    expect(groups().map((g) => g.dataset.play).sort()).toEqual(chairsBefore);
    expect(lastView().state).toBe('Dented by 2 chairs');
    expect(document.querySelector('filter')!.querySelectorAll('feImage')).toHaveLength(1);
  });
});

describe('a dent: its own images, and how its shading combines', () => {
  const dentBox = (d: HTMLElement) => {
    const width = parseFloat(d.style.width), height = parseFloat(d.style.height);
    return { x: parseFloat(d.style.left), y: parseFloat(d.style.top), width, height };
  };
  const urlOf = (el: HTMLElement, name: string) => el.style.getPropertyValue(name);
  const bends = () => [...document.querySelectorAll('filter[id$="-words"] feImage')].map((e) => e.getAttribute('href'));

  test("three plays' dents each carry their own play's shade and light, and each feImage its own bend", () => {
    mount({ plays: [play(1), play(2), play(3)] });
    run();
    const found = dents();
    expect(found).toHaveLength(3);
    const glows = [...document.querySelectorAll<HTMLElement>('.dw-chair-glow')];
    expect(glows).toHaveLength(3);
    for (const d of found) expect(urlOf(d, '--dw-dent-img'), d.dataset.play).toBe(`url("data:image/png;base64,S${d.dataset.play}")`);
    for (const g of glows) expect(urlOf(g, '--dw-glow-img'), g.dataset.play).toBe(`url("data:image/png;base64,L${g.dataset.play}")`);
    expect(bends()).toEqual(found.map((d) => `data:image/png;base64,B${d.dataset.play}`));
    expect(new Set(bends()).size).toBe(3);
  });

  /* The effect's own call: which play, which box (the very one the dent's shade element is styled with), which density. */
  const callsOf = () => hub.images.mock.calls as unknown as [string, { x: number; y: number; width: number; height: number }, number][];
  const lastCallFor = (id: string) => callsOf().filter((c) => c[0] === id).at(-1)!;

  test("each dent's images are asked for with its own play, its own box and the density", () => {
    mount({ plays: [play(1), play(2), play(3)] });
    run();
    const found = dents();
    expect(found).toHaveLength(3);
    expect(new Set(found.map((d) => d.style.width + d.style.height)).size, 'the dents are not all one size').toBeGreaterThan(1);
    for (const d of found) {
      const [id, box, density] = lastCallFor(d.dataset.play!);
      expect(id).toBe(d.dataset.play);
      const own = dentBox(d);
      expect(box.width).toBeCloseTo(own.width, 6);
      expect(box.height).toBeCloseTo(own.height, 6);
      expect(density).toBe(1);
    }
  });

  test('the density is the device pixel ratio held to 2', () => {
    vi.stubGlobal('devicePixelRatio', 3);
    mount();
    run();
    expect(hub.images.mock.calls.length).toBeGreaterThan(0);
    expect(new Set(callsOf().map((c) => c[2]))).toEqual(new Set([2]));
    hub.images.mockClear();
    vi.stubGlobal('devicePixelRatio', 1.5);
    mount({ plays: [play(7)] });
    run();
    expect(new Set(callsOf().map((c) => c[2]))).toEqual(new Set([1.5]));
  });

  test("a play's dent has the same images on every run and for every reader: only where it lands changes", () => {
    const first = mount({ plays: [play(1), play(2), play(3)], reader: { author: false, caster: false } });
    run();
    const imgs = dents().map((d) => [urlOf(d, '--dw-dent-img'), d.dataset.play]);
    const places = dentAt();
    const filter = bends();
    first.unmount();
    pin(9);
    mount({ plays: [play(1), play(2), play(3)], reader: { author: true, caster: true } });
    run();
    expect(dents().map((d) => [urlOf(d, '--dw-dent-img'), d.dataset.play]), 'the same images').toEqual(imgs);
    expect(bends(), 'the same bends').toEqual(filter);
    expect(dentAt(), 'in other places').not.toEqual(places);
  });

  test('no crease is drawn, with one dent or with three that overlap', () => {
    mount();
    run();
    expect(document.querySelector('.dw-chair-creases')).toBeNull();
    expect(document.querySelector('.dw-chair-crease-layer')).toBeNull();
    cleanup();
    pin(SEED_TWO_AND_ONE);
    mount({ plays: [play(1), play(2), play(3)] });
    run();
    expect(dents()).toHaveLength(3);
    expect(document.querySelector('.dw-chair-creases')).toBeNull();
    expect(document.querySelector('.dw-chair-crease-layer')).toBeNull();
  });

  test('1. no blend: the sheet holds no mix-blend-mode and no @supports, the two layers are shown outside forced colors, and the images come from variables', () => {
    expect(sheet, 'a blend takes its backdrop from the nearest stacking context, which a place that shows a post may leave empty (#768)').not.toMatch(/mix-blend-mode/u);
    expect(sheet, 'nothing is gated on a blend any more').not.toMatch(/@supports/u);
    for (const sel of ['.dw-chair-dents', '.dw-chair-glows']) expect(ruleOf(sel), sel).not.toMatch(/display:\s*none/u);
    expect(ruleOf('.dw-chair-dent')).toMatch(/background:[^;]*var\(--dw-dent-img/u);
    expect(ruleOf('.dw-chair-glow')).toMatch(/background:[^;]*var\(--dw-glow-img/u);
    expect(sheet, 'the images replaced every gradient').not.toMatch(/radial-gradient/u);
    expect(sheet).toMatch(/forced-colors: active\)\s*\{\s*\.dw-chair-shading,\s*\.dw-chair-layer\s*\{\s*display: none/u);
    mount();
    run();
    for (const cls of ['dw-chair-dents', 'dw-chair-glows']) {
      const layer = document.querySelector<HTMLElement>(`.${cls}`)!;
      expect(layer, cls).not.toBeNull();
      expect(layer).toHaveClass('dw-chair-shading');
      expect(layer).toHaveAttribute('data-kb-effect-ink');
      expect(layer).toHaveAttribute('aria-hidden', 'true');
      expect(layer.style.width).toBe('300px');
    }
  });

  test('on a post of little text the dents are spread beyond the line and lie inside the content area', () => {
    textRects = [{ left: 10, top: 9, width: 80, height: 18 }];
    const around: number[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      pin(seed);
      const w = mount({ plays: [play(1), play(2), play(3)] });
      run();
      for (const d of dents()) {
        const b = dentBox(d);
        expect(b.x, `seed ${seed}: dent left`).toBeGreaterThanOrEqual(-0.5);
        expect(b.y).toBeGreaterThanOrEqual(-0.5);
        expect(b.x + b.width).toBeLessThanOrEqual(300.5);
        expect(b.y + b.height).toBeLessThanOrEqual(200.5);
        /* The dent's center is within a dent's width of the line's sides and a dent's height below it (it may land wholly beside the line). */
        const cx = b.x + b.width / 2, cy = b.y + b.height / 2;
        expect(cx >= 10 - b.width - 0.5 && cx <= 90 + b.width + 0.5 && cy >= 9 - b.height / 2 - 0.5 && cy <= 27 + b.height + 0.5, `seed ${seed}: dent ${JSON.stringify(b)} is within reach of the line`).toBe(true);
        around.push(b.x + b.width / 2);
      }
      w.unmount();
    }
    /* Spread: the centers are not all within the line's own x range (10 to 90), as aiming only at the text would have it. */
    expect(around.filter((x) => x > 90).length, 'some dents land to the right of the one short line').toBeGreaterThan(around.length / 4);
  });
});

describe("the dents stay above the floor's room", () => {
  /* A post's content area is at least 22.5em tall (thread.css), so on a short post the hit zone has room below the line: a dent's circle is kept above
     the last ROOM_HEIGHT px, where the chairs lie, and not only inside the area. (250 px: shorter than the real minimum, so that the zone's reach
     below the line, a dent's diameter, would otherwise go into the room.) */
  test('on a short post in a content area taller than its room every dent lies above the room', () => {
    size = { h: 250 };
    textRects = [{ left: 10, top: 9, width: 80, height: 18 }];
    for (let seed = 1; seed <= 12; seed++) {
      pin(seed);
      const w = mount({ plays: [play(1), play(2), play(3)] });
      run();
      expect(dents(), `seed ${seed}`).toHaveLength(3);
      for (const d of dents()) {
        const bottom = parseFloat(d.style.top) + parseFloat(d.style.height);
        expect(bottom, `seed ${seed}: a dent's bottom edge against the room's top (${250 - ROOM_HEIGHT})`).toBeLessThanOrEqual(250 - ROOM_HEIGHT + 0.5);
      }
      w.unmount();
    }
  });
});

describe('a dent fits the room it has', () => {
  const dentBox = (d: HTMLElement) => ({ x: parseFloat(d.style.left), y: parseFloat(d.style.top), width: parseFloat(d.style.width), height: parseFloat(d.style.height) });
  const inside = (b: { x: number; y: number; width: number; height: number }, w: number, h: number, label: string) => {
    expect(b.x, `${label}: left`).toBeGreaterThanOrEqual(-0.5);
    expect(b.y, `${label}: top`).toBeGreaterThanOrEqual(-0.5);
    expect(b.x + b.width, `${label}: right`).toBeLessThanOrEqual(w + 0.5);
    expect(b.y + b.height, `${label}: bottom`).toBeLessThanOrEqual(h + 0.5);
  };

  test('2. a later dent is drawn capped against the dents before it, and the first is drawn as it is alone', () => {
    /* The stub's images are fixed addresses, so here they say what they were asked with: where an earlier dent is handed over the address differs
       (dent.ts `dentImages` does the pixels, dent.test.ts). */
    hub.images = vi.fn((id: string, ...rest: unknown[]) => {
      const earlier = (rest[2] as { play: string }[] | undefined) ?? [];
      const tag = earlier.length > 0 ? `+${earlier.map((e) => e.play).join('+')}` : '';
      return { bend: `data:image/png;base64,B${id}`, shade: `data:image/png;base64,S${id}${tag}`, light: `data:image/png;base64,L${id}${tag}` };
    });
    textRects = [{ left: 10, top: 9, width: 80, height: 18 }];
    pin(OVERLAPPING_SEED);
    mount({ plays: [play(1), play(2), play(3)] });
    run();
    const found = dents();
    expect(found).toHaveLength(3);
    const boxes = found.map(dentBox);
    type Rect = typeof boxes[number];
    const near = (a: Rect, b: Rect) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    expect(near(boxes[0]!, boxes[1]!) && (near(boxes[0]!, boxes[2]!) || near(boxes[1]!, boxes[2]!)), 'the seed lays the three dents over one another').toBe(true);
    const calls = hub.images.mock.calls.slice(-3) as unknown as [string, Rect, number, { play: string; box: Rect }[] | undefined][];
    found.forEach((d, i) => {
      const id = d.dataset.play!;
      const alone = `url("data:image/png;base64,S${id}")`;
      const shade = d.style.getPropertyValue('--dw-dent-img');
      if (i === 0) expect(shade, 'the first is its own image').toBe(alone);
      else expect(shade, `dent ${i} is not its image alone`).not.toBe(alone);
      expect(calls[i]![0]).toBe(id);
      expect(calls[i]![1], `dent ${i}'s box, in the area's px`).toMatchObject(boxes[i]!);
      expect(calls[i]![3] ?? [], `dent ${i}: the dents before it, with their boxes in the area's px`)
        .toMatchObject(found.slice(0, i).map((e, j) => ({ play: e.dataset.play, box: boxes[j] })));
    });
  });

  test('3. the dent fits a short area: its box lies inside a 120 px area and is at most 120 tall', () => {
    size = { h: 120 };
    textRects = [{ left: 10, top: 9, width: 80, height: 18 }];
    for (let seed = 1; seed <= 12; seed++) {
      pin(seed);
      const w = mount({ plays: [play(1), play(2), play(3)] });
      run();
      expect(dents(), `seed ${seed}`).toHaveLength(3);
      for (const d of dents()) {
        const b = dentBox(d);
        inside(b, 300, 120, `seed ${seed}`);
        expect(b.height, `seed ${seed}: height`).toBeLessThanOrEqual(120 + 0.01);
      }
      w.unmount();
    }
  });

  test('4. the dent fits above the room where there is room: 200 px less ROOM_HEIGHT', () => {
    size = { h: 200 };
    textRects = [{ left: 10, top: 9, width: 80, height: 18 }];
    for (let seed = 1; seed <= 12; seed++) {
      pin(seed);
      const w = mount({ plays: [play(1), play(2), play(3)] });
      run();
      for (const d of dents()) {
        const b = dentBox(d);
        expect(b.height, `seed ${seed}: height`).toBeLessThanOrEqual(200 - ROOM_HEIGHT + 0.01);
        expect(b.y + b.height, `seed ${seed}: bottom`).toBeLessThanOrEqual(200 - ROOM_HEIGHT + 0.5);
      }
      w.unmount();
    }
  });

  test("5. the tall text's dents are inside: a text as wide as the area and 300 px tall in a 400 px area", () => {
    size = { h: 400 };
    textRects = [{ left: 0, top: 0, width: 300, height: 300 }];
    for (let seed = 1; seed <= 12; seed++) {
      pin(seed);
      const w = mount({ plays: [play(1), play(2), play(3)] });
      run();
      expect(dents(), `seed ${seed}`).toHaveLength(3);
      for (const d of dents()) inside(dentBox(d), 300, 400, `seed ${seed}`);
      w.unmount();
    }
  });

  test('6. the least height of a marked area is the full dent and the room, held equal to the constants', () => {
    expect(FULL_DENT + ROOM_HEIGHT).toBe(237);
    expect(ruleOf('[data-dw-chair-room]')).toMatch(new RegExp(`min-height:\\s*calc\\(${FULL_DENT}px \\+ var\\(--dw-chair-room,\\s*${ROOM_HEIGHT}px\\)\\)`, 'u'));
  });
});

describe('when a run starts and ends', () => {
  test('a run starts only after the post\'s middle has been in view for 300 ms, and not if it leaves first', () => {
    mount();
    see(true);
    aim(true);
    act(() => { vi.advanceTimersByTime(299); });
    drain();
    expect(groups()).toHaveLength(0);
    aim(false);
    act(() => { vi.advanceTimersByTime(100); });
    expect(groups()).toHaveLength(0);
    aim(true);
    act(() => { vi.advanceTimersByTime(299); });
    expect(groups()).toHaveLength(0);
    act(() => { vi.advanceTimersByTime(1); });
    expect(groups()).toHaveLength(1);
  });

  /* Framed is the engine's (engine/ui/cards/framed.ts): 85% of the content area, or 85% of the clear view, is in the window. */
  test('a content area reported in at half its height does not start a run, however long it waits', () => {
    mount();
    areaTop = -100; // 200 px tall, so 100 px (50%) shows
    /* Every watched element is reported in, the host as well as the area: the old middle-band rule watched the host and started a run on this. */
    aim(true); see(true);
    act(() => { vi.advanceTimersByTime(5000); drain(); });
    expect(groups()).toHaveLength(0);
    expect(busyNow(), 'it is not settling: nothing is due').toBe(false);
  });

  test('a tall content area that fills the view starts a run 300 ms later, with its floor below the view', () => {
    size = { h: 1536 };
    mount();
    aim(true);
    expect(areaEl().getBoundingClientRect().bottom, 'the floor is out of the window').toBeGreaterThan(window.innerHeight);
    act(() => { vi.advanceTimersByTime(299); });
    expect(groups()).toHaveLength(0);
    act(() => { vi.advanceTimersByTime(1); });
    settled();
    expect(groups()).toHaveLength(1);
  });

  test('an area framed and then scrolled to half before 300 ms starts nothing, and framed again waits a full 300 ms', () => {
    mount();
    aim(true);
    act(() => { vi.advanceTimersByTime(200); });
    areaTop = -100;
    scrolled();
    act(() => { vi.advanceTimersByTime(1000); });
    expect(groups()).toHaveLength(0);
    areaTop = 0;
    scrolled();
    act(() => { vi.advanceTimersByTime(299); });
    expect(groups()).toHaveLength(0);
    act(() => { vi.advanceTimersByTime(1); });
    expect(groups()).toHaveLength(1);
  });

  test('in an ORIGIN box the arming watch is on the box\'s area, not the post\'s body', () => {
    mount({ place: 'origin', wrapped: 'area' });
    const watched = watching.flatMap((o) => [...o.seen]);
    expect(watched).toContain(document.querySelector('.kb-origin-area'));
    expect(watched).not.toContain(areaEl());
    aim(true);
    act(() => { vi.advanceTimersByTime(300); });
    expect(groups()).toHaveLength(1);
  });

  test('under reduced motion an area reported in with a tenth shown draws the pile at once', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    mount();
    areaTop = -180; // 20 of 200 px show
    aim(true);
    expect(groups()).toHaveLength(1);
    expect(dents()).toHaveLength(1);
  });

  test('followed is never said, however often a run starts: the card has no cue', () => {
    mount();
    see(true);
    arm();
    settled();
    see(false); aim(false); see(true); arm(); settled();
    expect(made.followed).not.toHaveBeenCalled();
  });

  test('leaving the view clears the run, and coming back runs again with a different target', () => {
    mount();
    run();
    const first = dentAt();
    expect(first).toHaveLength(1);
    see(false);
    expect(groups()).toHaveLength(0);
    expect(dents()).toHaveLength(0);
    expect(queue.size).toBe(0);
    aim(false);
    aim(true);
    act(() => { vi.advanceTimersByTime(300); });
    settled();
    expect(dents()).toHaveLength(1);
    expect(dentAt()).not.toEqual(first);
  });

  test('a post out of view holds one arming observer and nothing else: no size observer, no frame', () => {
    mount({ plays: [play(1), play(2)] });
    run();
    expect(sized.some((r) => r.watching.size > 0)).toBe(true);
    see(false); aim(false);
    /* The room's own observer watches the host alone and stays while a play is live; the run's size observer (the host and its area) is gone. */
    expect(sized.every((r) => r.watching.size === 0 || (r.watching.size === 1 && r.watching.has(host()!)))).toBe(true);
    expect(queue.size).toBe(0);
    expect(watched()).toBe(1);
    expect([...watching.find((o) => o.seen.size > 0)!.seen], 'the one observer left watches the content area').toEqual([areaEl()]);
  });

  /* The staggered throws wait on the world's step count and not on a timer, so a run adds no timer once it has started. */
  test('unmounting stops everything: observers, frames and timers of the run, and nothing is requested or heard afterward', () => {
    const w = mount({ plays: [play(1), play(2), play(3)] });
    const timers = vi.getTimerCount();
    see(true); arm();
    frame();
    expect(groups(), 'the staggered throws are still due').toHaveLength(1);
    expect(queue.size, 'and the loop is waiting for a frame').toBeGreaterThan(0);
    expect(vi.getTimerCount(), 'a run adds no timer of its own: the throws are on the step count').toBe(timers);
    w.unmount();
    expect(watched()).toBe(0);
    expect(sized.every((r) => r.watching.size === 0)).toBe(true);
    expect(queue.size).toBe(0);
    expect(vi.getTimerCount(), 'timers left after unmount').toBe(0);
    const asked = requested;
    hub.sound.play.mockClear();
    act(() => { vi.advanceTimersByTime(5000); drain(); });
    expect(requested, 'frames requested after unmount').toBe(asked);
    expect(hub.sound.play).not.toHaveBeenCalled();
    expect(document.querySelector('.dw-chair')).toBeNull();
  });

  test('under StrictMode (effects run, are cleaned up and run again) there is still one run: one chair, one hit sound', () => {
    pin(PINNED_SEED);
    renderInWorld(<StrictMode><Host o={{ plays: [play(1), play(2), play(3)] }} /></StrictMode>, { chance: chair });
    run();
    expect(groups()).toHaveLength(3);
    expect(dents()).toHaveLength(3);
    const keys = (hub.sound.play.mock.calls as unknown as [string][]).map((c) => c[0]);
    expect(keys.filter((k) => k === 'steel-chair.hit'), 'one hit sound per chair').toHaveLength(3);
    expect(keys.filter((k) => k.startsWith('steel-chair.settle-')), 'one settle sound per chair').toHaveLength(3);
    expect(watched(), 'one arming and one leaving observer, not a pair left by the first effect').toBe(2);
  });

  /* body.ts's step costs from 0.02 ms to 0.12 ms and the clock caps what one frame owes (clock.ts MOST_FRAME_S, 30 steps): a background tab coming back must
     not owe hundreds of them (which makes the next frame slower still). A frame shorter than the cap is stepped in full, none of it dropped (#1331). */
  test('a frame two seconds after the last runs at most 30 steps and drops the rest; a frame of 70 ms runs all its steps', () => {
    mount({ plays: [play(1), play(2), play(3)] });
    see(true); arm();
    for (let i = 0; i < 5; i++) frame();
    expect(queue.size).toBeGreaterThan(0);
    hub.steps = 0;
    act(() => { clock += 2000; drain(); });
    expect(hub.steps).toBeGreaterThan(0);
    expect(hub.steps).toBeLessThanOrEqual(MOST_FRAME_S / STEP);
    hub.steps = 0;
    frameOf(70); frameOf(70);
    expect(hub.steps, 'two frames of 70 ms are 140 ms, 16 or 17 steps').toBeGreaterThanOrEqual(16);
    expect(hub.steps).toBeLessThanOrEqual(17);
  });

  test("throws are 0.35 s of the world's time apart: 42 steps", () => {
    mount({ plays: [play(1), play(2), play(3)] });
    see(true); arm();
    expect(groups()).toHaveLength(1);
    for (let i = 0; i < 200 && hub.steps < 100; i++) {
      frame();
      const expected = hub.steps < 42 ? 1 : hub.steps < 84 ? 2 : 3;
      expect(groups().length, `after ${hub.steps} steps`).toBe(expected);
    }
    expect(hub.steps).toBeGreaterThanOrEqual(100);
  });
});

/*
 * The throws' clock is the world's: chair n enters when n times 42 steps have run, so a run is a pure function of its seed and the box, and the
 * frame rate is not in it (a wall-clock stagger entered the chairs at a step that depended on it, and the 4-step cap drops time on a slow frame).
 */
describe("the throws are staggered in the world's own time", () => {
  const threePlays = () => [play(1), play(2), play(3)];
  /** What a run left: every chair's transform, the dents' places and the bodies' rests. */
  const left = () => ({
    transforms: groups().map((g) => [g.dataset.play, g.style.transform]),
    dents: dentAt(),
    bodies: bodies(hub.world!).map((b) => [b.id, b.position, b.quaternion, b.asleep]),
  });

  test.each([2, 5, 23])('the same seed (%i) ends in the same pile at 16 ms frames and at 50 ms frames, which hit the cap and drop time', (seed) => {
    const ends = [16, 50].map((ms) => {
      pin(seed);
      const w = mount({ plays: threePlays() });
      see(true); arm();
      restAt(ms);
      expect(groups()).toHaveLength(3);
      const out = left();
      w.unmount();
      return out;
    });
    expect(ends[1]).toEqual(ends[0]);
  });

  test('the second chair enters only after 42 steps have run, whatever the wall clock says', () => {
    mount({ plays: threePlays() });
    see(true); arm();
    expect(groups()).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(2000); });
    expect(groups(), 'two seconds of timers and no frame').toHaveLength(1);
    expect(hub.steps).toBe(0);
    for (let i = 0; i < 100 && hub.steps < 42; i++) { frame(); if (hub.steps < 42) expect(groups()).toHaveLength(1); }
    expect(hub.steps).toBeGreaterThanOrEqual(42);
    expect(groups().length).toBeGreaterThanOrEqual(2);
  });

  test('the loop keeps asking for frames while a throw is due, even with every body asleep, and stops once all are thrown and asleep', () => {
    hub.sleepAll = true;
    mount({ plays: threePlays() });
    see(true); arm();
    for (let i = 0; i < 400 && hub.steps < 84; i++) {
      frame();
      if (hub.steps < 84) expect(queue.size, `after ${hub.steps} steps: a throw is still due`).toBeGreaterThan(0);
    }
    expect(groups()).toHaveLength(3);
    for (let i = 0; i < 10; i++) frame();
    expect(queue.size, 'all thrown and asleep').toBe(0);
    expect(bodies(hub.world!).every((b) => b.asleep)).toBe(true);
  });

  test('leaving the view mid-stagger throws nothing more', () => {
    mount({ plays: threePlays() });
    see(true); arm();
    for (let i = 0; i < 5; i++) frame();
    expect(hub.steps).toBeLessThan(42);
    see(false);
    expect(groups()).toHaveLength(0);
    const steps = hub.steps;
    act(() => { vi.advanceTimersByTime(2000); drain(); drain(); });
    expect(groups()).toHaveLength(0);
    expect(hub.steps).toBe(steps);
    expect(queue.size).toBe(0);
  });

  test('Throw again mid-stagger starts over with one chair, and the old run throws nothing more', () => {
    mount({ plays: threePlays() });
    see(true); arm();
    for (let i = 0; i < 20; i++) frame();
    expect(groups().length).toBeLessThan(3);
    const again = lastView().controls.find((c) => c.kind === 'press')! as { run: () => void };
    act(() => { again.run(); });
    expect(groups()).toHaveLength(1);
    hub.steps = 0;
    for (let i = 0; i < 100 && hub.steps < 42; i++) { frame(); if (hub.steps < 42) expect(groups()).toHaveLength(1); }
  });

  test('a play that lands while the run is still staggering is thrown alone, at once, and the run goes on', () => {
    mount({ plays: [play(1), play(2)] });
    see(true); arm();
    for (let i = 0; i < 3; i++) frame();
    expect(groups()).toHaveLength(1);
    act(() => { hub.setPlays([play(1), play(2), play(3)]); });
    expect(groups().map((g) => g.dataset.play).sort(), 'sc2 still waits for its step; sc3 is thrown at once').toEqual(['sc1', 'sc3']);
    restAt(16);
    expect(groups()).toHaveLength(3);
  });

  test('reduced motion places the throws 42 steps apart, so its rest is the one the animated run ends in for the same seed', () => {
    const rests: ReturnType<typeof left>[] = [];
    for (const mode of ['full', 'reduce'] as const) {
      document.documentElement.setAttribute('data-kb-motion', mode);
      pin(2);
      const w = mount({ plays: threePlays() });
      see(true); arm(); restAt(16);
      expect(groups()).toHaveLength(3);
      rests.push(left());
      w.unmount();
    }
    expect(rests[1]!.transforms, 'the chairs lie as the animated run left them').toEqual(rests[0]!.transforms);
    expect(rests[1]!.dents, 'the dents are where the chairs hit').toEqual(rests[0]!.dents);
    expect(rests[1]!.bodies).toEqual(rests[0]!.bodies);
  });
});

describe('sound', () => {
  const heard = () => hub.sound.play.mock.calls as unknown as [string, { group?: string; voices?: number; lateMs?: number }][];
  const counts = () => {
    const keys = heard().map((c) => c[0]);
    return {
      hits: keys.filter((k) => k === 'steel-chair.hit').length,
      settles: keys.filter((k) => /^steel-chair\.settle-[1-4]$/u.test(k)).length,
      all: keys.length,
      carried: heard().every((c) => c[1].group === 'steel-chair' && typeof c[1].voices === 'number' && c[1].voices === VOICES && c[1].lateMs === LATE_MS),
    };
  };

  test('every run plays a hit and one settle sound per chair, in the group and with lateMs LATE_MS: the first, a replay by scroll and one by Throw again', () => {
    /* A chair that lands on another never touches the floor, so it has no floor sound; the seed is pinned to a throw in which all three reach it (seed 6, for one, lands a chair on another). */
    pin(2);
    mount({ plays: [play(1), play(2), play(3)] });
    run();
    const first = counts();
    expect(first.hits).toBe(3);
    expect(first.settles).toBe(3);
    expect(first.all).toBe(6);
    expect(first.carried, 'each play carries the group, its voices and lateMs').toBe(true);
    hub.sound.play.mockClear();
    see(false); aim(false); see(true); arm(); settled();
    expect(groups()).toHaveLength(3);
    expect(counts(), 'a replay by scroll sounds as the first run did').toEqual(first);
    hub.sound.play.mockClear();
    const again = lastView().controls.find((c) => c.kind === 'press')! as { run: () => void };
    act(() => { again.run(); });
    settled();
    expect(groups()).toHaveLength(3);
    expect(counts(), 'Throw again sounds as the first run did').toEqual(first);
  });
});

describe('sound by object', () => {
  const keys = () => (hub.sound.play.mock.calls as unknown as [string][]).map((c) => c[0]);
  const chairsOwn = (heard: string[]) => heard.filter((k) => k === 'steel-chair.hit' || /^steel-chair\.settle-[1-4]$/u.test(k));

  test('a ladder (play-2) plays the chair\'s hit and one of its own two settles', () => {
    pin(2);
    mount({ plays: [{ ...play(1), id: 'play-2' }] });
    run();
    const heard = keys();
    expect(heard.filter((k) => k === 'steel-chair.hit')).toHaveLength(1);
    expect(heard.filter((k) => /^steel-chair\.ladder-settle-[12]$/u.test(k))).toHaveLength(1);
    expect(heard.filter((k) => /^steel-chair\.settle-/u.test(k)), 'none of the chair\'s settles').toEqual([]);
    expect(heard.filter((k) => k.includes('ladder-hit') || k.includes('can-hit'))).toEqual([]);
  });

  const calls = () => hub.sound.play.mock.calls as unknown as [string, { caption?: string }][];
  const captionsOf = (re: RegExp) => calls().filter((c) => re.test(c[0])).map((c) => c[1].caption);

  test('a can (play-6) hits captioned "Can bangs", and its settles pass no override', () => {
    pin(2);
    mount({ plays: [{ ...play(1), id: 'play-6' }] });
    run();
    expect(captionsOf(/^steel-chair\.hit$/u)).toEqual(['Can bangs']);
    expect(calls().filter((c) => /^steel-chair\.settle-[1-4]$/u.test(c[0]))).toHaveLength(1);
    expect(captionsOf(/^steel-chair\.settle-[1-4]$/u)).toEqual([undefined]);
  });

  test('a ladder (play-2) hits captioned "Ladder clangs", and its settles pass no override', () => {
    pin(2);
    mount({ plays: [{ ...play(1), id: 'play-2' }] });
    run();
    expect(captionsOf(/^steel-chair\.hit$/u)).toEqual(['Ladder clangs']);
    expect(calls().filter((c) => /^steel-chair\.ladder-settle-[12]$/u.test(c[0]))).toHaveLength(1);
    expect(captionsOf(/^steel-chair\.ladder-settle-[12]$/u)).toEqual([undefined]);
  });

  test('a chair\'s hit and settle pass no caption override', () => {
    pin(2);
    mount({ plays: [play(1)] });
    run();
    const own = calls().filter((c) => c[0] === 'steel-chair.hit' || /^steel-chair\.settle-[1-4]$/u.test(c[0]));
    expect(own).toHaveLength(2);
    expect(own.map((c) => c[1].caption)).toEqual([undefined, undefined]);
  });

  test('an extinguisher (play-93) plays its own hit and exactly one of its two settles, and none of the chair\'s', () => {
    pin(2);
    expect(objectOf('play-93')).toBe('extinguisher');
    mount({ plays: [{ ...play(1), id: 'play-93' }] });
    run();
    const heard = keys();
    expect(heard.filter((k) => k === 'steel-chair.extinguisher-hit')).toHaveLength(1);
    expect(heard.filter((k) => /^steel-chair\.extinguisher-settle-[12]$/u.test(k))).toHaveLength(1);
    expect(heard.filter((k) => k === 'steel-chair.hit' || /^steel-chair\.settle-[1-4]$/u.test(k)), 'none of the chair\'s').toEqual([]);
  });

  test('a can (play-6) hits and lands with the chair\'s sounds, and its lid lands out of sight 900 ms after its launch with a can-settle take, once', () => {
    pin(2);
    expect(objectOf('play-6')).toBe('can');
    mount({ plays: [{ ...play(1), id: 'play-6' }] });
    see(true); arm();
    /* Run frames until the hit, then no further than 800 ms after it: the lid has not landed. */
    let guard = 0;
    while (hub.hits.length === 0 && guard++ < 600) frame();
    expect(hub.hits).toHaveLength(1);
    expect(keys().filter((k) => k === 'steel-chair.hit'), 'the can\'s hit is the chair\'s').toHaveLength(1);
    expect(keys().filter((k) => k.includes('can-settle')), 'the lid has not landed at its launch').toEqual([]);
    act(() => { vi.advanceTimersByTime(880); });
    expect(keys().filter((k) => k.includes('can-settle')), 'not yet at 880 ms').toEqual([]);
    act(() => { vi.advanceTimersByTime(40); });
    const lands = (hub.sound.play.mock.calls as unknown as [string, { group?: string; voices?: number; lateMs?: number }][]).filter((c) => /^steel-chair\.can-settle-[12]$/u.test(c[0]));
    expect(lands, 'at 920 ms the lid has landed').toHaveLength(1);
    expect(lands[0]![1]).toEqual({ group: 'steel-chair', voices: VOICES, lateMs: LATE_MS });
    settled();
    const heard = keys();
    expect(heard.filter((k) => /^steel-chair\.settle-[1-4]$/u.test(k)), 'the can\'s own floor sound is one of the chair\'s four').toHaveLength(1);
    expect(heard.filter((k) => k.includes('can-hit') || k.includes('can-settle')).length, 'only the lid\'s landing').toBe(1);
  });

  test('a can that is cleared before its lid lands never makes the landing sound', () => {
    pin(2);
    mount({ plays: [{ ...play(1), id: 'play-6' }] });
    see(true); arm();
    let guard = 0;
    while (hub.hits.length === 0 && guard++ < 600) frame();
    see(false);
    act(() => { vi.advanceTimersByTime(2000); });
    expect(keys().filter((k) => k.includes('can-settle'))).toEqual([]);
  });

  test('a chair plays only the chair\'s sounds, and no lid lands', () => {
    pin(2);
    mount({ plays: [play(1)] });
    run();
    act(() => { vi.advanceTimersByTime(2000); });
    const heard = keys();
    expect(chairsOwn(heard)).toHaveLength(2);
    expect(heard.filter((k) => k.includes('can-') || k.includes('ladder-') || k.includes('extinguisher-'))).toEqual([]);
  });
});

describe('the hit shake', () => {
  const shaken = () => areaEl().getAttribute('data-dw-chair-shake');
  test('a ladder (play-2) shakes 1.5 times a chair: the heavy shake, and a chair or a can the plain one', () => {
    for (const [id, want] of [['play-2', 'heavy'], ['play-6', ''], ['play-93', ''], [undefined, '']] as const) {
      cleanup();
      hub.hits = [];
      pin(2);
      mount({ plays: [id ? { ...play(1), id } : play(1)] });
      see(true); arm();
      let guard = 0;
      while (hub.hits.length === 0 && guard++ < 600) frame();
      expect(shaken(), `${id}`).toBe(want);
    }
  });
  test('the stylesheet\'s heavy shake is 6 px against the chair\'s 4 px', () => {
    const css = sheet;
    const block = (name: string) => css.slice(css.indexOf(`@keyframes ${name}`), css.indexOf('}\n}', css.indexOf(`@keyframes ${name}`)));
    expect(block('dw-chair-shake')).toContain('translate(4px, -1px)');
    expect(block('dw-chair-shake-heavy')).toContain('translate(6px, -1px)');
    expect(css).toMatch(/\[data-dw-chair-shake='heavy'\]\s*\{[^}]*dw-chair-shake-heavy/u);
  });
});

describe('a dent is centered on its body\'s hit point, for every object', () => {
  test.each([['play-0', 'chair'], ['play-6', 'can'], ['play-2', 'ladder'], ['play-93', 'extinguisher']] as const)('%s (%s)', (id, object) => {
    expect(objectOf(id)).toBe(object);
    pin(2);
    mount({ plays: [{ ...play(1), id }] });
    run();
    expect(hub.hits).toHaveLength(1);
    const hit = hub.hits[0]!.at;
    const [d] = dents();
    const box = { x: parseFloat(d!.style.left), y: parseFloat(d!.style.top), width: parseFloat(d!.style.width), height: parseFloat(d!.style.height) };
    expect(box.x + box.width / 2, 'across').toBeCloseTo(hit.x + INSET, 1);
    expect(box.y + box.height / 2, 'down').toBeCloseTo(hit.y - HIT_LIFT_PX, 1);
    /* And the object's own dent is its own size: the box is the shape's from dentPrimitives, not the chair's. */
    expect(box.width).toBeGreaterThan(0);
  });
});

describe('a piece list is built once for an object that does not fold', () => {
  test.each([['play-6', 'can'], ['play-93', 'extinguisher']] as const)('%s (%s): its pieces are the lists the effect holds, and none is built over a whole run, the can\'s lid leaving included', (id, object) => {
    pin(2);
    mount({ plays: [{ ...play(1), id }] });
    hub.built = [];
    run();
    expect(hub.built.filter((o) => o === object)).toEqual([]);
  });
  test('a ladder, which folds, is built again as it folds', () => {
    pin(2);
    mount({ plays: [{ ...play(1), id: 'play-2' }] });
    hub.built = [];
    run();
    expect(hub.built.filter((o) => o === 'ladder').length).toBeGreaterThan(10);
  });
});

describe("the extinguisher's puff", () => {
  const keys = () => (hub.sound.play.mock.calls as unknown as [string, { group?: string; voices?: number; lateMs?: number }][]).map((c) => c[0]);
  const puffEls = () => [...document.querySelectorAll<HTMLElement>('[data-puff]')];

  test('an extinguisher (play-93) at its first floor contact mounts a puff at its spout, inside the content area, and plays the hiss once, in the group', () => {
    pin(2);
    expect(objectOf('play-93')).toBe('extinguisher');
    mount({ plays: [{ ...play(1), id: 'play-93' }] });
    see(true); arm();
    expect(puffEls(), 'none before it lands').toHaveLength(0);
    settled();
    expect(puffEls()).toHaveLength(1);
    const x = Number(puffEls()[0]!.dataset.x), y = Number(puffEls()[0]!.dataset.y);
    expect(x).toBeGreaterThan(0);
    expect(x).toBeLessThan(areaWidth);
    expect(y).toBeGreaterThan(0);
    expect(y).toBeLessThan(size.h + ROOM_HEIGHT);
    expect(keys().filter((k) => k === 'steel-chair.extinguisher-hiss')).toHaveLength(1);
    const call = (hub.sound.play.mock.calls as unknown as [string, { group?: string }][]).find((c) => c[0] === 'steel-chair.extinguisher-hiss')!;
    expect(call[1].group).toBe('steel-chair');
  });

  test('a curtain that shuts while the puff stands clears it, as it clears the lid, and a puff is not drawn while covered', () => {
    pin(2);
    mount({ plays: [{ ...play(1), id: 'play-93' }] });
    see(true); arm();
    settled();
    expect(puffEls(), 'the puff stands').toHaveLength(1);
    act(() => { hub.setCovered(true); });
    expect(puffEls(), 'the puff is gone the moment the curtain shuts').toHaveLength(0);
    settled();
    expect(puffEls(), 'and none is drawn over the curtain after').toHaveLength(0);
  });

  test('the puff is mounted with its `air` slot as its host, in the content area, keyed by the extinguisher\'s play, and the slot goes when the puff does', () => {
    pin(2);
    mount({ plays: [{ ...play(1), id: 'play-93' }] });
    see(true); arm();
    settled();
    const slot = hub.puffs.at(-1)!.host;
    expect(slot).toHaveAttribute('data-kb-band-slot');
    expect(slot).toHaveAttribute('data-kb-play', 'play-93');
    expect(slot.closest('[data-kb-band]')).toHaveAttribute('data-kb-band', 'air');
    expect(slot.closest('[data-kb-band]')!.parentElement).toBe(document.querySelector('.kb-act-main'));
    expect(document.querySelector('[data-kb-band="thrown"]'), 'the chairs are in a layer of their own').not.toBeNull();
    expect(document.querySelector('[data-kb-band="air"]')).not.toBeNull();
  });

  test('a puff that says it is done after the post has already cleared it (a curtain shut over it) clears nothing and throws nothing', () => {
    pin(2);
    mount({ plays: [{ ...play(1), id: 'play-93' }] });
    see(true); arm();
    settled();
    const stale = hub.puffs.at(-1)!.done;
    act(() => { hub.setCovered(true); });
    expect(puffEls()).toHaveLength(0);
    expect(() => { act(() => { stale(); }); }).not.toThrow();
    expect(puffEls()).toHaveLength(0);
  });

  test('an older puff\'s done leaves a newer puff standing, and the newer one\'s own done clears it', () => {
    pin(2);
    mount({ plays: [{ ...play(1), id: 'play-93' }] });
    run();
    const older = hub.puffs.at(-1)!.done;
    const again = lastView().controls.find((c) => c.kind === 'press')! as { run: () => void };
    act(() => { again.run(); });
    settled();
    expect(puffEls()).toHaveLength(1);
    act(() => { older(); });
    expect(puffEls(), 'the older one\'s done does not clear the newer').toHaveLength(1);
    act(() => { hub.puffs.at(-1)!.done(); });
    expect(puffEls(), 'its own done does').toHaveLength(0);
  });

  test('a chair mounts no puff and plays no hiss', () => {
    pin(2);
    mount({ plays: [play(1)] });
    run();
    expect(puffEls()).toHaveLength(0);
    expect(hub.puffs).toHaveLength(0);
    expect(keys().filter((k) => k.includes('hiss'))).toEqual([]);
  });

  test('a new throw of the same play while a puff stands starts a new one in its place', () => {
    pin(2);
    mount({ plays: [{ ...play(1), id: 'play-93' }] });
    run();
    expect(puffEls()).toHaveLength(1);
    const first = hub.puffs.length;
    const again = lastView().controls.find((c) => c.kind === 'press')! as { run: () => void };
    act(() => { again.run(); });
    settled();
    expect(hub.puffs.length, 'a puff was started again').toBeGreaterThan(first);
    expect(puffEls(), 'and only one stands').toHaveLength(1);
    expect(keys().filter((k) => k === 'steel-chair.extinguisher-hiss')).toHaveLength(2);
  });

  test('under reduced motion there is no puff and no hiss', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    pin(2);
    mount({ plays: [{ ...play(1), id: 'play-93' }] });
    run();
    expect(puffEls()).toHaveLength(0);
    expect(keys().filter((k) => k.includes('hiss'))).toEqual([]);
    document.documentElement.removeAttribute('data-kb-motion');
  });
});

describe('each object is drawn as itself, in the room it needs', () => {
  const roomOf = () => areaEl().style.getPropertyValue('--dw-chair-room');
  const nodes = (id: string) => [...document.querySelectorAll<HTMLElement>(`.dw-chair-group[data-play="${id}"] .dw-chair-piece`)];

  test('a chair post draws the chair\'s pieces and sets the chair\'s room', () => {
    mount({ plays: [play(1)] });
    run();
    expect(roomOf()).toBe('77px');
    expect(host()!.style.getPropertyValue('--dw-chair-room')).toBe('77px');
    expect(nodes(play(1).id).map((n) => n.dataset.kind)).toEqual(piecesFor('chair', 1, true).map((p) => p.kind));
  });

  test('a ladder (play-2) draws the ladder\'s pieces, and the marked area carries the ladder\'s room, which goes with the play', () => {
    expect(objectOf('play-2')).toBe('ladder');
    mount({ plays: [{ ...play(1), id: 'play-2' }] });
    run();
    const drawnPieces = nodes('play-2');
    const want = ladderPiecesOf(1);
    expect(drawnPieces).toHaveLength(want.length);
    expect(drawnPieces.map((n) => [parseFloat(n.style.width), parseFloat(n.style.height)])).toEqual(want.map((p) => [p.width, p.height]));
    expect(drawnPieces.map((n) => n.dataset.kind)).toEqual(want.map((p) => p.kind));
    expect(roomOf()).toBe(`${roomHeightOf(['ladder'])}px`);
    expect(roomHeightOf(['ladder'])).toBeGreaterThan(77);
    /* The pieces are shaded in the ladder's aluminum, not steel gray: bluer than the chair's rgb(b, b + 6, b + 16) by its color. */
    expect(drawnPieces.some((n) => n.style.background !== '' || n.style.borderColor !== '')).toBe(true);
    act(() => { hub.setPlays([]); });
    expect(areaEl().style.getPropertyValue('--dw-chair-room'), 'the property goes with the effect').toBe('');
  });

  test('a can after a chair raises the room, and the can\'s end lowers it again', () => {
    mount({ plays: [play(1)] });
    run();
    expect(roomOf()).toBe('77px');
    act(() => { hub.setPlays([play(1), { ...play(2), id: 'play-6' }]); });
    expect(roomOf()).toBe(`${roomHeightOf(['chair', 'can'])}px`);
    act(() => { hub.setPlays([play(1)]); });
    expect(roomOf()).toBe('77px');
  });

  describe('the can\'s lid', () => {
    const lidsNow = () => [...document.querySelectorAll<HTMLElement>('.dw-chair-layer .dw-chair-lid')];
    const canGroup = () => document.querySelector<HTMLElement>('.dw-chair-group[data-play="play-6"]')!;

    test('the lid\'s group is in the `thrown` slot with the chairs, whose z-index (over every chair) is the layer\'s own', () => {
      mount({ plays: [{ ...play(1), id: 'play-6' }] });
      see(true); arm();
      for (let i = 0; i < 400 && lidsNow().length === 0; i++) frame();
      expect(lidsNow()).toHaveLength(1);
      expect(lidsNow()[0]!.closest('[data-kb-band]')).toHaveAttribute('data-kb-band', 'thrown');
      expect(lidsNow()[0]!.parentElement).toBe(document.querySelector('.dw-chair-layer'));
    });

    test('at the hit the lid\'s group leaves the can\'s, flies on the same frame loop, and is gone after the arc\'s time, the can drawn without it', () => {
      mount({ plays: [{ ...play(1), id: 'play-6' }] });
      see(true); arm();
      expect(canGroup().querySelectorAll('.dw-chair-piece')).toHaveLength(canPiecesOf(true).length);
      let seen = 0;
      for (let i = 0; i < 400 && lidsNow().length === 0; i++) { frame(); }
      expect(lidsNow(), 'the lid comes off at the hit').toHaveLength(1);
      const first = clock;
      const lid = lidsNow()[0]!;
      expect(lid.querySelectorAll('.dw-chair-piece')).toHaveLength(canPiecesOf(true).length - canPiecesOf(false).length);
      expect(canGroup().querySelectorAll('.dw-chair-piece')).toHaveLength(canPiecesOf(false).length);
      frame(); frame();
      expect(lid.style.transform, 'it follows the arc').toMatch(/^translate3d\(.*\) matrix3d\(/);
      const before = lid.style.transform;
      expect(queue.size, 'the loop stays up while a lid flies').toBeGreaterThan(0);
      frame();
      expect(lid.style.transform).not.toBe(before);
      for (let i = 0; i < 200 && clock - first < (LID_SECONDS + 0.2) * 1000; i++) { frame(); if (lidsNow().length === 0) seen++; }
      expect(lidsNow(), 'the lid\'s group is removed once it is done').toHaveLength(0);
      expect(seen).toBeGreaterThan(0);
      expect(canGroup().querySelectorAll('.dw-chair-piece'), 'the can\'s pieces no longer include the lid').toHaveLength(canPiecesOf(false).length);
      settled();
      expect(queue.size, 'and the loop comes to rest').toBe(0);
    });

    /* One clock (#1331): the lid ages by the same real time as the bodies, so a can's settle (the loop saying settling(false) waits on the lid) takes the
       same page time on a slow runner's 250 ms frames as on 16 ms ones (the sleep is seen on a frame's end, and the run says so on the next paint: two frames), and the lid is gone LID_SECONDS after it came off. */
    test.each([70, 250])('a can thrown at its seed has its lid gone and settles after the same page time on %i ms frames as on 16 ms ones, within two frames', (ms) => {
      const timed = (frameMs: number) => {
        cleanup(); says.length = 0; queue.clear();
        pin(PINNED_SEED);
        mount({ plays: [{ ...play(1), id: 'play-6' }] });
        see(true); arm();
        const from = clock;
        let lidAt: number | null = null, lidGone: number | null = null, quiet: number | null = null;
        for (let i = 0; i < 4000 && quiet === null; i++) {
          frameOf(frameMs);
          if (lidAt === null && lidsNow().length > 0) lidAt = clock;
          if (lidAt !== null && lidGone === null && lidsNow().length === 0) lidGone = clock;
          if (lidAt !== null && says.at(-1) === false) quiet = clock;
        }
        return { lidFor: lidAt === null || lidGone === null ? Infinity : lidGone - lidAt, rested: quiet === null ? Infinity : quiet - from };
      };
      const base = timed(16), slow = timed(ms);
      expect(slow.lidFor, `the lid flew ${slow.lidFor} ms of page time on ${ms} ms frames`).toBeLessThanOrEqual(LID_SECONDS * 1000 + ms);
      expect(Math.abs(slow.lidFor - base.lidFor), `the lid flew ${slow.lidFor} ms of page time on ${ms} ms frames, against ${base.lidFor} on 16 ms frames: neither faster nor slower`).toBeLessThanOrEqual(ms);
      expect(Math.abs(slow.rested - base.rested), `settled after ${slow.rested} ms of page time, against ${base.rested} on 16 ms frames`).toBeLessThanOrEqual(2 * ms + 16);
    });

    test('Throw again while the lid flies leaves no lid node behind, and draws a whole can again', () => {
      mount({ plays: [{ ...play(1), id: 'play-6' }] });
      see(true); arm();
      for (let i = 0; i < 400 && lidsNow().length === 0; i++) frame();
      expect(lidsNow()).toHaveLength(1);
      const press = lastView().controls.find((c) => c.kind === 'press')! as { run: () => void };
      act(() => { press.run(); });
      expect(lidsNow(), 'no lid group is left on the layer').toHaveLength(0);
      expect(document.querySelectorAll('.dw-chair-lid')).toHaveLength(0);
      expect(canGroup().querySelectorAll('.dw-chair-piece'), 'the can is whole again').toHaveLength(canPiecesOf(true).length);
    });

    test('the play ending while the lid flies leaves no lid node behind, and the can is whole when it comes back', () => {
      mount({ plays: [{ ...play(1), id: 'play-6' }] });
      see(true); arm();
      for (let i = 0; i < 400 && lidsNow().length === 0; i++) frame();
      expect(lidsNow()).toHaveLength(1);
      act(() => { hub.setPlays([play(2)]); });
      expect(document.querySelectorAll('.dw-chair-lid'), 'the lid goes with its can').toHaveLength(0);
      act(() => { hub.setPlays([play(2), { ...play(1), id: 'play-6' }]); });
      expect(canGroup().querySelectorAll('.dw-chair-piece')).toHaveLength(canPiecesOf(true).length);
    });

    test('a can drawn at rest under reduced motion has no lid, and no lid group ever stands', () => {
      document.documentElement.setAttribute('data-kb-motion', 'reduce');
      mount({ plays: [{ ...play(1), id: 'play-6' }] });
      run();
      expect(canGroup().querySelectorAll('.dw-chair-piece')).toHaveLength(canPiecesOf(false).length);
      expect(lidsNow()).toHaveLength(0);
    });

    test('Throw again puts a whole can on the layer again, and its lid comes off again', () => {
      mount({ plays: [{ ...play(1), id: 'play-6' }] });
      run();
      expect(canGroup().querySelectorAll('.dw-chair-piece')).toHaveLength(canPiecesOf(false).length);
      const press = lastView().controls.find((c) => c.kind === 'press')! as { run: () => void };
      act(() => { press.run(); });
      expect(canGroup().querySelectorAll('.dw-chair-piece'), 'a fresh run starts from the whole can').toHaveLength(canPiecesOf(true).length);
      for (let i = 0; i < 400 && lidsNow().length === 0; i++) frame();
      expect(lidsNow()).toHaveLength(1);
    });
  });

  test('a clipped cap carries its clip-path', () => {
    mount({ plays: [{ ...play(1), id: 'play-6' }] });
    run();
    expect(nodes('play-6').filter((n) => n.style.clipPath.startsWith('polygon(')).length).toBeGreaterThanOrEqual(2);
  });

  test('the Lens names the objects', () => {
    mount({ plays: [play(1), { ...play(2), id: 'play-2' }, { ...play(3), id: 'play-6' }] });
    expect(lastView().state).toBe('Dented by a chair, a ladder and a trash can');
  });
});

describe('sound across the effect coming and going inside one mount', () => {
  test('after the last play ends and a new one lands, the new run sounds', () => {
    mount({ plays: [play(1)] });
    run();
    expect(hub.sound.play).toHaveBeenCalled();
    /* The play goes: the chairs component unmounts, the words are bare. A new play lands: it mounts again, inside the same mount of the effect. */
    act(() => { hub.setPlays([]); });
    expect(host()).toBeNull();
    hub.sound.play.mockClear();
    act(() => { hub.setPlays([play(2)]); });
    see(true); arm(); settled();
    expect(groups()).toHaveLength(1);
    expect(hub.sound.play).toHaveBeenCalled();
    expect((hub.sound.play.mock.calls as unknown as [string, { group?: string; voices?: number; lateMs?: number }][]).every((c) => c[1].group === 'steel-chair' && typeof c[1].voices === 'number' && c[1].voices === VOICES && c[1].lateMs === LATE_MS), 'the new run\'s plays carry the group, its voices and lateMs').toBe(true);
    expect(hub.sound.play).toHaveBeenCalledWith('steel-chair.hit', { group: 'steel-chair', voices: VOICES, lateMs: LATE_MS });
  });

  test('a run abandoned by the post scrolling out of view before its hit makes no further sound', () => {
    mount({ plays: [play(1)] });
    see(true); arm();
    expect(groups()).toHaveLength(1);
    expect(hub.sound.play, 'the chair is thrown and has not yet hit').not.toHaveBeenCalled();
    see(false);
    expect(groups()).toHaveLength(0);
    act(() => { vi.advanceTimersByTime(3000); drain(); drain(); });
    for (let i = 0; i < 200; i++) frame();
    expect(hub.sound.play, 'nothing sounds for a run that was left').not.toHaveBeenCalled();
  });
});

describe('reduced motion', () => {
  test('no frame is asked for, no flight and no shake: the dents and resting chairs are drawn at once, and no sound plays', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    mount({ plays: [play(1), play(2)] });
    const timers = vi.getTimerCount();
    see(true); aim(true);
    /* No timer is advanced: reduced motion has no wait, so the picture is there the moment the post's middle is in view. */
    expect(vi.getTimerCount(), 'no arming wait was started').toBe(timers);
    expect(requested).toBe(0);
    expect(groups()).toHaveLength(2);
    expect(dents()).toHaveLength(2);
    expect(busyNow(), 'every chair is asleep').toBe(false);
    for (const g of groups()) { expectOnFloor(g, 200); for (const c of corners(g)) { expect(c.x).toBeGreaterThan(-SLACK); expect(c.x).toBeLessThan(300 + SLACK); } }
    expect(document.querySelector('[data-dw-chair-shake]')).toBeNull();
    expect(hub.sound.play).not.toHaveBeenCalled();
    expect(requested).toBe(0);
  });

  test('every chair it draws at once lies low: its top is no higher than the room above the content area bottom border', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    for (let seed = 1; seed <= 12; seed++) {
      pin(seed);
      const w = mount({ plays: [play(1), play(2), play(3)] });
      see(true); aim(true);
      expect(groups(), `seed ${seed}`).toHaveLength(3);
      /* The world the effect simulates: INSET in from the sides, its floor INSET above the content area's bottom border. */
      const areaHeight = hub.world!.floorY + INSET;
      for (const b of bodies(hub.world!)) {
        expect(b.asleep, `seed ${seed}`).toBe(true);
        const center = { x: b.position.x + INSET, y: b.position.y, z: b.position.z };
        const top = Math.min(...cornersOf(b).map((c) => drawn([c[0] + INSET, c[1], c[2]], center).y));
        expect(areaHeight - top, `seed ${seed}: a chair's top is ${areaHeight - top} above the border, the room ${ROOM_HEIGHT}`).toBeLessThanOrEqual(ROOM_HEIGHT);
      }
      w.unmount();
    }
  });

  test('a chair at rest says how many nudges its body took (data-nudges), so a picture that shows no nudge can still be told from one that had it', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    const counts: number[] = [];
    for (let seed = 1; seed <= 30; seed++) {
      pin(seed);
      const w = mount({ plays: [play(1), play(2), play(3)] });
      see(true); aim(true);
      /* The bodies are added in the plays' order, so the nth body is the nth chair by play id. */
      const drawn = groups().sort((x, y) => x.dataset.play!.localeCompare(y.dataset.play!));
      const views = [...bodies(hub.world!)].sort((x, y) => x.id - y.id);
      expect(drawn, `seed ${seed}`).toHaveLength(views.length);
      for (const [i, b] of views.entries()) {
        expect(drawn[i]).toHaveAttribute('data-nudges', String(b.nudges));
        counts.push(b.nudges);
      }
      w.unmount();
    }
    expect(counts.some((n) => n >= 1), 'some seed in 30 nudged a chair').toBe(true);
    expect(counts.some((n) => n === 0), 'and some did not').toBe(true);
  });

  test('it still differs from run to run', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    mount();
    see(true); aim(true); act(() => { vi.advanceTimersByTime(300); });
    const first = dentAt();
    see(false); aim(false); see(true); aim(true); act(() => { vi.advanceTimersByTime(300); });
    expect(dentAt()).toHaveLength(1);
    expect(dentAt()).not.toEqual(first);
  });
});

/** A moment's time: before the ended play's end below, and before the plays' far end too. */
const AT = { at: Date.parse('1999-12-31T00:00:00Z') };
const BEHIND = '2000-01-01T00:00:00Z';

describe('a moment', () => {
  test("a play whose end is behind today's clock is thrown in a moment, as the post stood then", () => {
    mount({ plays: [play(1, BEHIND)], moment: AT });
    run();
    expect(groups()).toHaveLength(1);
    expect(dents()).toHaveLength(1);
    cleanup();
    mount({ plays: [play(1, BEHIND)] });
    run();
    expect(groups(), 'a live post drops it').toHaveLength(0);
  });

  test('a single play whose end is after the moment says "Ends" in the way out, though the page\'s clock is past it', () => {
    mount({ plays: [play(1, BEHIND)], moment: AT });
    expect(lastView().ends).toMatch(/^Ends /u);
  });

  test('the run waits for the post to be in view, and does not start before the arming wait', () => {
    mount({ plays: [play(1), play(2)], moment: AT });
    expect(groups(), 'nothing is drawn at mount').toHaveLength(0);
    expect(requested).toBe(0);
    see(true); aim(true);
    act(() => { vi.advanceTimersByTime(299); });
    expect(groups(), 'not before 300 ms in view').toHaveLength(0);
    act(() => { vi.advanceTimersByTime(1); });
    expect(groups(), 'the first chair is thrown').toHaveLength(1);
    settled();
    expect(groups()).toHaveLength(2);
  });

  test('the run is cleared when the post leaves the view, and a new one starts when it comes back', () => {
    mount({ plays: [play(1)], moment: AT });
    run();
    expect(groups()).toHaveLength(1);
    see(false);
    expect(groups()).toHaveLength(0);
    expect(dents()).toHaveLength(0);
    aim(false); aim(true); act(() => { vi.advanceTimersByTime(300); });
    expect(groups()).toHaveLength(1);
  });

  test('the hit sounds are asked of the mixer, in the group and with lateMs', () => {
    mount({ plays: [play(1)], moment: AT });
    run();
    expect(hub.sound.play).toHaveBeenCalledWith('steel-chair.hit', { group: 'steel-chair', voices: VOICES, lateMs: LATE_MS });
  });

  test('under reduced motion it is settled at once and silent, as live', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    mount({ plays: [play(1), play(2)], moment: AT });
    see(true); aim(true);
    expect(requested, 'no frame').toBe(0);
    expect(groups()).toHaveLength(2);
    expect(dents()).toHaveLength(2);
    expect(busyNow(), 'every chair is asleep').toBe(false);
    expect(hub.sound.play).not.toHaveBeenCalled();
    expect(document.querySelector('[data-dw-chair-shake]')).toBeNull();
  });

  test('the sound toggle takes its label from the hook, so on the front door it is Sound', () => {
    hub.gameLabel = 'Sound';
    mount({ plays: [play(1)], moment: AT });
    run();
    expect(lastView().controls.map((c) => [c.kind, c.label])).toEqual([['press', 'Throw again'], ['toggle', 'Sound']]);
  });

  test("Throw again is in the view's controls and throws again, with a different target", () => {
    mount({ plays: [play(1)], moment: AT });
    run();
    expect(lastView().controls.map((c) => [c.kind, c.label])).toEqual([['press', 'Throw again'], ['toggle', 'Game sounds']]);
    const first = dentAt();
    act(() => { (lastView().controls[0] as { run: () => void }).run(); });
    settled();
    expect(groups()).toHaveLength(1);
    expect(dentAt()).not.toEqual(first);
  });

  test('a box that measures nothing when the run arms starts the run when it gets a size, while the post stays in view', () => {
    size = { h: 0 };
    mount({ plays: [play(1)], moment: AT });
    see(true); aim(true);
    act(() => { vi.advanceTimersByTime(300); });
    expect(groups(), 'nothing is thrown at zero').toHaveLength(0);
    size = { h: 200 };
    act(() => { for (const r of sized) r.cb(); });
    settled();
    expect(groups(), 'the run starts when the box has a size').toHaveLength(1);
    expect(dents()).toHaveLength(1);
  });

  test('followed is never called, and nothing is saved or released', () => {
    mount({ plays: [play(1), play(2)], moment: AT });
    run();
    expect(groups()).toHaveLength(2);
    expect(made.followed).not.toHaveBeenCalled();
    expect(made.save).not.toHaveBeenCalled();
    expect(made.release).not.toHaveBeenCalled();
  });
});

describe('a stale still flag is ignored', () => {
  const stale = (plays: CardPlay[]) => mount({ plays, still: true, moment: null });

  test('the run waits for the post to be in view: nothing is thrown at mount', () => {
    stale([play(1)]);
    expect(groups()).toHaveLength(0);
    expect(requested).toBe(0);
    see(true); aim(true);
    act(() => { vi.advanceTimersByTime(300); });
    expect(groups()).toHaveLength(1);
  });

  test('the hit sound is asked of the mixer', () => {
    stale([play(1)]);
    run();
    expect(hub.sound.play).toHaveBeenCalledWith('steel-chair.hit', { group: 'steel-chair', voices: VOICES, lateMs: LATE_MS });
  });

  test("Throw again is in the view's controls and throws again", () => {
    stale([play(1)]);
    run();
    expect(lastView().controls.map((c) => c.label)).toEqual(['Throw again', 'Game sounds']);
    const first = dentAt();
    act(() => { (lastView().controls[0] as { run: () => void }).run(); });
    settled();
    expect(groups()).toHaveLength(1);
    expect(dentAt()).not.toEqual(first);
  });

  test('the run is cleared on leaving view', () => {
    stale([play(1)]);
    run();
    expect(groups()).toHaveLength(1);
    see(false);
    expect(groups()).toHaveLength(0);
  });
});

describe('the filter', () => {
  test('where it is trusted the content area is bent with the filters, once there is a dent, and the filter has the plan\'s parts', () => {
    mount({ plays: [play(1), play(2)] });
    expect(areaEl().style.getPropertyValue('--kb-bend-words')).toBe('');
    run();
    const filter = document.querySelector('filter')!;
    expect(filter).not.toBeNull();
    expect(areaEl().style.getPropertyValue('--kb-bend-words')).toContain(`#${filter.id}`);
    expect(filter.getAttribute('color-interpolation-filters')).toBe('sRGB');
    expect(filter.getAttribute('primitiveUnits')).toBe('userSpaceOnUse');
    const map = filter.querySelector('feDisplacementMap')!;
    expect(map.getAttribute('xChannelSelector')).toBe('R');
    expect(map.getAttribute('yChannelSelector')).toBe('G');
    expect(Number(map.getAttribute('scale'))).toBe(DENT_SCALE);
    expect(filter.querySelector('feFlood')!.getAttribute('flood-color')).toBe('rgb(128,128,128)');
    expect(filter.querySelectorAll('feImage')).toHaveLength(2);
    expect(document.querySelector('svg')!).toHaveAttribute('aria-hidden', 'true');
  });

  /* Without a region the filter gets the default (-10% and 120% of the wrapper's box), and a displacement of up to DENT_SCALE / 2 px moves the
     glyphs of a one-line post outside it, clipping them above and below. The region is the wrapper's box plus DENT_SCALE on every side, in the
     wrapper's own px (the same units the primitives use). */
  test("the filter's region is the words wrapper's box plus DENT_SCALE on every side, in user space, so no displaced glyph is clipped", () => {
    mount({ plays: [play(1)] });
    run();
    const filter = document.querySelector('filter')!;
    expect(filter.getAttribute('filterUnits')).toBe('userSpaceOnUse');
    expect(Number(filter.getAttribute('x'))).toBe(-DENT_SCALE);
    expect(Number(filter.getAttribute('y'))).toBe(-DENT_SCALE);
    /* The wrapper is 280 wide and size.h - 16 - ROOM_HEIGHT tall in the stub. */
    expect(Number(filter.getAttribute('width'))).toBe(280 + 2 * DENT_SCALE);
    expect(Number(filter.getAttribute('height'))).toBe(200 - 16 - ROOM_HEIGHT + 2 * DENT_SCALE);
    /* The region follows the wrapper when it is resized. */
    size = { h: 260 };
    act(() => { for (const r of sized) r.cb(); });
    expect(Number(filter.getAttribute('height'))).toBe(260 - 16 - ROOM_HEIGHT + 2 * DENT_SCALE);
  });

  /* Each dent's map is an opaque square, neutral outside its circle; merged with source-over a later square overwrote the part of an earlier ring
     it overlapped, with a hard straight edge. The offsets are added instead: 0.5 + sum of (d - 0.5), one arithmetic composite per dent. */
  test('overlapping dents add their offsets: one arithmetic composite per dent, chained from the neutral flood, and no merge', () => {
    mount({ plays: [play(1), play(2), play(3)] });
    run();
    const filter = document.querySelector('filter')!;
    expect(filter.querySelector('feMerge')).toBeNull();
    const adds = [...filter.querySelectorAll('feComposite[operator="arithmetic"]')];
    expect(adds).toHaveLength(3);
    for (const a of adds) expect(['k1', 'k2', 'k3', 'k4'].map((k) => Number(a.getAttribute(k)))).toEqual([0, 1, 1, -0.5]);
    expect(adds[0]!.getAttribute('in')).toBe('neutral');
    expect(adds[1]!.getAttribute('in')).toBe(adds[0]!.getAttribute('result'));
    expect(adds[2]!.getAttribute('in')).toBe(adds[1]!.getAttribute('result'));
    expect(filter.querySelector('feDisplacementMap')!.getAttribute('in2')).toBe(adds[2]!.getAttribute('result'));
    /* A dent's own square is laid over neutral first, so that it adds nothing (zero offset) outside its circle. */
    const overs = [...filter.querySelectorAll('feComposite[operator="over"]')];
    expect(overs).toHaveLength(3);
    for (const o of overs) expect(o.getAttribute('in2')).toBe('neutral');
    expect(adds.map((a) => a.getAttribute('in2'))).toEqual(overs.map((o) => o.getAttribute('result')));
  });

  test('a dent grows from nothing to full strength over 90 ms', () => {
    mount();
    see(true); arm();
    let first = 0;
    for (let i = 0; i < 400 && !first; i++) { frame(); if (dents().length) first = i; }
    const slope = () => Number(document.querySelector('feComponentTransfer feFuncR')!.getAttribute('slope'));
    expect(slope()).toBeLessThan(1);
    for (let i = 0; i < 8; i++) frame();
    expect(slope()).toBe(1);
  });

  test('where it is not trusted the words carry no filter and the shading alone is drawn', () => {
    hub.trusted = false;
    mount();
    run();
    expect(areaEl().getAttribute('style') ?? '').not.toContain('--kb-bend');
    expect(document.querySelector('filter')).toBeNull();
    expect(dents()).toHaveLength(1);
  });
});

describe('the filter, where an image cannot be made', () => {
  test("a dent whose bend is '' turns the filter off, and its shade and light are still set", () => {
    hub.images = vi.fn((play: string) => ({ bend: '', shade: `data:image/png;base64,S${play}`, light: `data:image/png;base64,L${play}` }));
    mount();
    run();
    expect(dents()).toHaveLength(1);
    expect(areaEl().getAttribute('style') ?? '').not.toContain('--kb-bend');
    const d = dents()[0]!;
    expect(d.style.getPropertyValue('--dw-dent-img')).toBe(`url("data:image/png;base64,S${d.dataset.play}")`);
    expect(document.querySelector<HTMLElement>('.dw-chair-glow')!.style.getPropertyValue('--dw-glow-img')).toBe(`url("data:image/png;base64,L${d.dataset.play}")`);
  });
});

describe('what it tells the Lens', () => {
  test.each([[1, 'Dented by a chair'], [2, 'Dented by 2 chairs'], [3, 'Dented by 3 chairs']])('with %i live plays: the state words, plain and short', (n, state) => {
    mount({ plays: Array.from({ length: n }, (_, i) => play(i + 1, `2026-11-0${i + 1}T12:00:00Z`)) });
    const view = lastView();
    expect(view.state).toBe(state);
    expect(view.state.split(/\s+/u).length).toBeLessThanOrEqual(6);
    expect(view).toMatchObject({ progress: null, yours: false, notes: {} });
    expect(viewProblems(view, { holds: false, covers: false })).toEqual([]);
    if (n === 1) expect(view.ends).toMatch(/^Ends /u);
    else expect(view.ends).toMatch(/^The first one is gone .*\.$/u);
    expect(view.controls.map((c) => [c.kind, c.label])).toEqual([['press', 'Throw again'], ['toggle', 'Game sounds']]);
    expect(view.controls[1]).toMatchObject({ on: false, set: hub.set });
  });

  test('the soonest end is the first chair\'s', () => {
    mount({ plays: [play(1, '2026-11-03T12:00:00Z'), play(2, '2026-11-01T12:00:00Z')] });
    expect(lastView().ends).toContain('The first one is gone');
    mount({ plays: [play(3, '2026-11-01T12:00:00Z')] });
    expect(lastView().ends).toMatch(/^Ends /u);
  });

  test('a play with no ends gives no ends line alone; beside one that has an end, the line names the first gone', () => {
    const { ends: _ends, ...bare } = play(1);
    mount({ plays: [bare] });
    expect(lastView().ends).toBeUndefined();
    mount({ plays: [bare, play(2, '2026-11-03T12:00:00Z')] });
    expect(lastView().ends, 'one chair of two ends, so the line says it is the first gone, not that the card ends').toMatch(/^The first one is gone .*\.$/u);
  });

  test('Throw again clears the run and starts another, with a different target', () => {
    mount();
    run();
    const first = dentAt();
    const again = lastView().controls[0] as { run: () => void };
    act(() => { again.run(); });
    settled();
    expect(groups()).toHaveLength(1);
    expect(dentAt()).not.toEqual(first);
  });

  test('it clears its view when it goes', () => {
    const w = mount();
    w.unmount();
    expect(made.show).toHaveBeenLastCalledWith(null);
  });
});

describe('nobody is special', () => {
  test('it reads neither who wrote the post nor who played the card, and saves and releases nothing', () => {
    const reader = new Proxy({} as EffectProps['reader'], { get() { throw new Error('read the reader'); } });
    mount({ reader });
    run();
    expect(groups()).toHaveLength(1);
    expect(made.save).not.toHaveBeenCalled();
    expect(made.release).not.toHaveBeenCalled();
  });

  test('props that differ only in reader render the same', () => {
    const html = (reader: EffectProps['reader']) => {
      pin(PINNED_SEED);
      const w = mount({ plays: [play(1), play(2)], moment: AT, reader });
      run();
      expect(groups(), 'both chairs are thrown').toHaveLength(2);
      expect(dents(), 'and both dents drawn').toHaveLength(2);
      const out = (document.querySelector('.dw-chair') as HTMLElement).outerHTML.replace(/id="[^"]*"/gu, 'id=""').replace(/url\(&quot;#[^)]*\)/gu, 'url()');
      w.unmount();
      return out;
    };
    const a = html({ author: false, caster: false });
    expect(html({ author: true, caster: false })).toBe(a);
    expect(html({ author: false, caster: true })).toBe(a);
  });
});

/*
 * The bend (docs/plans/2026-11-23-dent-bend-design.md, 1 and 2): no element of the effect's carries a filter, which would clip and trap every layer that
 * fills the content area; the effect gives the engine two filters through `setBend`, and the area and the words box wear them by custom properties.
 */
describe('the bend, set on the content area', () => {
  const props = (el: HTMLElement) => [el.style.getPropertyValue('--kb-bend'), el.style.getPropertyValue('--kb-bend-words')];
  const filters = () => ({ area: document.querySelector('filter[id$="-area"]')!, words: document.querySelector('filter[id$="-words"]')! });

  test('no element in the effect carries a filter once a dent lands: there is no wrapper of the effect\'s own', () => {
    mount();
    run();
    expect(dents()).toHaveLength(1);
    expect(document.querySelector('.dw-chair-words'), 'no wrapper').toBeNull();
    for (const el of document.querySelectorAll<HTMLElement>('.dw-chair, .dw-chair *, [data-kb-words-box]')) {
      expect(el.style.filter, `${el.className || el.tagName} has no filter of its own`).toBe('');
    }
  });

  test('the area carries --kb-bend and --kb-bend-words naming the two filters, and loses both on unmount and when the last play ends', () => {
    mount();
    expect(props(areaEl())).toEqual(['', '']);
    run();
    const { area, words } = filters();
    expect(area).not.toBeNull();
    expect(words).not.toBeNull();
    expect(area.id).not.toBe(words.id);
    expect(props(areaEl())).toEqual([`url("#${area.id}")`, `url("#${words.id}")`]);
    /* The last play ends and the post stays: the area is still in the page, and the bend is gone with the effect. */
    act(() => { hub.setPlays([]); });
    expect(areaEl().isConnected).toBe(true);
    expect(props(areaEl())).toEqual(['', '']);
    expect(areaEl().getAttribute('style') ?? '').not.toContain('--kb-bend');
    /* An unmount takes it off too. */
    cleanup();
    mount();
    run();
    const area2 = areaEl();
    expect(props(area2)[0]).not.toBe('');
    cleanup();
    expect(props(area2)).toEqual(['', '']);
  });

  test('the post leaving the view clears the run and the bend with it', () => {
    mount();
    run();
    expect(props(areaEl())[0]).not.toBe('');
    see(false);
    expect(props(areaEl())).toEqual(['', '']);
  });

  /* jsdom computes no cascade, so the reset that keeps a nested ORIGIN area from inheriting its post's bend (thread.css) is checked in the browser (e2e/steel-chair.spec.ts). */
  test('only the area the effect found is given the bend: an ORIGIN box\'s area beside it is given neither property', () => {
    mount({ wrapped: 'beside' });
    run();
    expect(props(areaEl())[0]).not.toBe('');
    const origin = document.querySelector<HTMLElement>('.kb-origin-area')!;
    expect(props(origin)).toEqual(['', '']);
  });

  test('with no content area only the words property is set, on the host, and the shake is on the host', () => {
    mount({ wrapped: false, place: 'origin' });
    run();
    const { words } = filters();
    expect(host()!.style.getPropertyValue('--kb-bend-words')).toBe(`url("#${words.id}")`);
    expect(host()!.style.getPropertyValue('--kb-bend')).toBe('');
    expect(host()).toHaveAttribute('data-dw-chair-shake');
    act(() => { hub.setPlays([]); });
    expect(document.querySelector('[data-dw-chair-shake]')).toBeNull();
  });

  test('the two filters differ in where they stand and their region, and in nothing else', () => {
    mount({ plays: [play(1), play(2)] });
    run();
    const { area, words } = filters();
    /* Words: the words box's px (280 wide, size.h - 16 - ROOM_HEIGHT tall in the stub). Area: the content area's (areaWidth by size.h). */
    expect([area.getAttribute('x'), area.getAttribute('y')].map(Number)).toEqual([-DENT_SCALE, -DENT_SCALE]);
    expect(Number(area.getAttribute('width'))).toBe(areaWidth + 2 * DENT_SCALE);
    expect(Number(area.getAttribute('height'))).toBe(size.h + 2 * DENT_SCALE);
    expect(Number(words.getAttribute('width'))).toBe(280 + 2 * DENT_SCALE);
    const shape = (f: Element) => [...f.children].map((c) => [c.tagName, c.getAttribute('in'), c.getAttribute('in2'), c.getAttribute('result'), c.getAttribute('operator')].join('|'));
    expect(shape(area)).toEqual(shape(words));
    /* The area's feImages stand where the dents do in the content area; the words' are relative to the words box, which stands at (10, 8) in it. */
    const at = (f: Element) => [...f.querySelectorAll('feImage')].map((e) => [Number(e.getAttribute('x')), Number(e.getAttribute('y')), e.getAttribute('width'), e.getAttribute('height')]);
    const [aw, ww] = [at(area), at(words)];
    expect(aw).toHaveLength(2);
    aw.forEach((p, i) => {
      expect(p[0]! as number - (ww[i]![0] as number)).toBeCloseTo(10, 5);
      expect(p[1]! as number - (ww[i]![1] as number)).toBeCloseTo(8, 5);
      expect([p[2], p[3]]).toEqual([ww[i]![2], ww[i]![3]]);
    });
    /* Each dent's box in the area's filter is where its shading lies in the area. */
    const shaded = dents().map((d) => [parseFloat(d.style.left), parseFloat(d.style.top)]);
    expect(aw.map((p) => [p[0], p[1]])).toEqual(shaded);
  });

  test('both filters\' transfer functions are driven by one dent\'s growth', () => {
    mount();
    see(true); arm();
    for (let i = 0; i < 400 && !dents().length; i++) frame();
    const slopes = () => ['area', 'words'].map((w) => Number(document.querySelector(`filter[id$="-${w}"] feFuncR`)!.getAttribute('slope')));
    const intercepts = () => ['area', 'words'].map((w) => Number(document.querySelector(`filter[id$="-${w}"] feFuncG`)!.getAttribute('intercept')));
    expect(slopes()[0]).toBeLessThan(1);
    let mid = false;
    for (let i = 0; i < 12; i++) {
      frame();
      const [a, w] = slopes();
      expect(a, 'the same slope in both').toBe(w);
      expect(intercepts()[0]).toBe(intercepts()[1]);
      if (a! > 0 && a! < 1) mid = true;
    }
    expect(mid, 'caught between nothing and full').toBe(true);
    expect(slopes()).toEqual([1, 1]);
    expect(intercepts()).toEqual([0, 0]);
  });

  test('where the filter is not trusted neither property is set', () => {
    hub.trusted = false;
    mount();
    run();
    expect(areaEl().getAttribute('style') ?? '').not.toContain('--kb-bend');
  });
});

describe('a curtain over the post (covered)', () => {
  test('a covered post in view arms and throws nothing; uncovered, it throws once as if it had just scrolled in', () => {
    mount({ covered: true });
    run();
    expect(groups(), 'no chair while covered').toHaveLength(0);
    expect(dents(), 'no dent while covered').toHaveLength(0);
    expect(hub.steps, 'no world was stepped while covered').toBe(0);
    act(() => { hub.setCovered(false); });
    run();
    expect(groups()).toHaveLength(1);
    expect(dents()).toHaveLength(1);
  });

  test('Throw again is not offered while covered', () => {
    mount({ covered: true });
    run();
    expect(lastView().controls.map((c) => c.label)).toEqual(['Game sounds']);
    act(() => { hub.setCovered(false); });
    run();
    expect(lastView().controls.map((c) => c.label)).toEqual(['Throw again', 'Game sounds']);
  });

  test('a run that stands when the curtain shuts is cleared, and starts again when it opens', () => {
    mount();
    run();
    expect(groups()).toHaveLength(1);
    act(() => { hub.setCovered(true); });
    settled();
    expect(groups()).toHaveLength(0);
    act(() => { hub.setCovered(false); });
    run();
    expect(groups()).toHaveLength(1);
  });
});

describe('the draw comes from the context\'s chance', () => {
  /** The points the bodies of one mount hit at, over a whole run, with a chance seeded by `seed`. */
  const hitsWith = (seed: string): { id: number; at: { x: number; y: number } }[] => {
    hub.hits = [];
    const view = renderInWorld(<Host o={{}} />, { chance: seededChance(seed) });
    run();
    const got = hub.hits.map((h) => ({ id: h.id, at: { ...h.at } }));
    view.unmount();
    cleanup();
    return got;
  };

  test('two mounts with chances seeded alike throw the same, and another seed throws otherwise', () => {
    const a = hitsWith('same');
    expect(a.length).toBeGreaterThan(0);
    expect(hitsWith('same')).toEqual(a);
    expect(hitsWith('another')).not.toEqual(a);
  });
});

describe('it says when it has settled', () => {
  test('busy from mount until the floor\'s room is made, and then not busy while nothing has been thrown', () => {
    mount();
    expect(says[0]).toBe(true);
    expect(busyNow()).toBe(false);
    expect(host()!.style.getPropertyValue('--dw-chair-room')).not.toBe('');
  });

  test('busy while a throw waits for the arming and while the bodies move, not busy once every one is asleep', () => {
    mount({ plays: [play(1), play(2)] });
    see(true); aim(true);
    expect(busyNow(), 'the throw is due').toBe(true);
    act(() => { vi.advanceTimersByTime(300); });
    expect(groups()).toHaveLength(1);
    expect(busyNow(), 'a body is in flight').toBe(true);
    frame();
    expect(busyNow()).toBe(true);
    settled();
    expect(groups()).toHaveLength(2);
    expect(queue.size).toBe(0);
    expect(busyNow(), 'every body is asleep').toBe(false);
  });

  test('not busy when the post leaves the view before the throw was due', () => {
    mount();
    see(true); aim(true);
    expect(busyNow()).toBe(true);
    aim(false);
    expect(busyNow()).toBe(false);
  });

  test('not busy when the box has no size to throw in', () => {
    size = { h: 0 };
    mount();
    see(true); aim(true);
    act(() => { vi.advanceTimersByTime(300); });
    expect(groups()).toHaveLength(0);
    expect(busyNow()).toBe(false);
  });

  test('a curtain that shuts while a body is moving ends the busy', () => {
    mount();
    see(true); aim(true);
    act(() => { vi.advanceTimersByTime(300); });
    frame();
    expect(busyNow()).toBe(true);
    act(() => { hub.setCovered(true); });
    expect(busyNow()).toBe(false);
  });

  test('a post that is covered at the start is never left busy, and a curtain that opens runs as a fresh arrival', () => {
    mount({ covered: true });
    run();
    expect(busyNow()).toBe(false);
    act(() => { hub.setCovered(false); });
    see(true); aim(true);
    expect(busyNow()).toBe(true);
    settled();
    expect(busyNow()).toBe(false);
  });

  test('under reduced motion the throws are placed at once and it is not busy', () => {
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
    mount({ plays: [play(1), play(2)] });
    see(true); aim(true);
    expect(groups()).toHaveLength(2);
    expect(busyNow()).toBe(false);
  });

  test('a moment settles as a live run does', () => {
    mount({ plays: [play(1)], moment: AT });
    see(true); aim(true);
    expect(busyNow()).toBe(true);
    settled();
    expect(busyNow()).toBe(false);
  });

  test('a play that arrives while the run stands wakes it, and it is busy until that one sleeps too', () => {
    mount();
    run();
    expect(busyNow()).toBe(false);
    act(() => { hub.setPlays([play(1), play(2)]); });
    expect(busyNow()).toBe(true);
    settled();
    expect(busyNow()).toBe(false);
  });

  test('a second play arriving does not tear the run down: the first chair\'s group is the same element', () => {
    mount();
    run();
    const first = groups()[0]!;
    expect(first).toBeDefined();
    act(() => { hub.setPlays([play(1), play(2)]); });
    expect(first.isConnected, 'the run was not cleared and redrawn').toBe(true);
    expect(groups()).toContain(first);
    expect(groups().length).toBe(2);
  });

  test('the post going away while a body moves leaves it not busy', () => {
    const m = mount();
    see(true); aim(true);
    act(() => { vi.advanceTimersByTime(300); });
    frame();
    expect(busyNow()).toBe(true);
    m.unmount();
    expect(busyNow()).toBe(false);
  });
});

describe('the solids: which drawing a post has, written as one decision', () => {
  let forced = false;
  const changes = new Set<() => void>();
  const media = () => {
    window.matchMedia = vi.fn((query: string) => ({
      get matches() { return query.includes('forced-colors') ? forced : false; },
      addEventListener: (_: string, l: () => void) => { if (query.includes('forced-colors')) changes.add(l); },
      removeEventListener: (_: string, l: () => void) => { changes.delete(l); }, media: query, onchange: null,
    })) as unknown as typeof window.matchMedia;
  };
  /** The reader turns forced colors on or off while the page is up. */
  const force = (on: boolean) => { forced = on; act(() => { for (const l of [...changes]) l(); }); };
  /* A 2D context that records nothing: the painter's frame is the renderer's, which the test replaces. */
  const context = { setTransform() {}, clearRect() {}, save() {}, restore() {}, beginPath() {}, rect() {}, clip() {}, drawImage() {} };
  beforeEach(() => { forced = false; changes.clear(); media(); vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D); });
  afterEach(() => { delete (window as { matchMedia?: unknown }).matchMedia; });
  const layerEl = () => document.querySelector<HTMLElement>('.dw-chair-layer')!;
  const drawing = () => layerEl().getAttribute('data-dw-chair-drawing');
  const solidTiles = () => document.querySelectorAll('.dw-chair-solid');
  /** Whether any piece of any chair was given a shade. */
  const shaded = () => [...document.querySelectorAll<HTMLElement>('.dw-chair-piece')].some((n) => n.style.background !== '' || n.style.borderColor !== '');
  const tell = () => act(() => { for (const l of [...solid.told]) l(); });

  test.each([
    ['no WebGL', 'none', 'ready', false, 'pieces'],
    ['a ready context and art still loading', 'ready', 'loading', false, 'pieces'],
    ['a ready context and the art failed', 'ready', 'failed', false, 'pieces'],
    ['a ready context and the art read', 'ready', 'ready', false, 'solid'],
    ['a software renderer, not allowed', 'software', 'ready', false, 'pieces'],
    ['a software renderer, allowed by a story', 'software', 'ready', true, 'solid'],
    ['a lost context', 'lost', 'ready', false, 'pieces'],
  ] as const)('%s: the layer says %s', (_, gpu, art, software, want) => {
    solid.gpu = gpu; solid.art = art; solid.software = software;
    mount();
    run();
    expect(drawing()).toBe(want);
    expect(solidTiles().length > 0, 'the solids have a tile layer only while solid').toBe(want === 'solid');
  });

  test('the solids\' tiles are drawn in the `thrown` slot the chairs are in, not in the host', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    mount();
    run();
    const tile = solidTiles()[0];
    expect(tile, 'a tile layer is made while solid').toBeDefined();
    expect(tile!.parentElement).toHaveAttribute('data-kb-band-slot');
    expect(tile!.parentElement!.closest('[data-kb-band="thrown"]')).not.toBeNull();
    expect(tile!.parentElement).toBe(layerEl().parentElement);
  });

  test('under forced colors it is none, and no tile layer is made', () => {
    forced = true; solid.gpu = 'ready'; solid.art = 'ready';
    mount();
    run();
    expect(drawing()).toBe('none');
    expect(solidTiles().length).toBe(0);
  });

  test('the pieces are rendered in every case, and the stylesheet hides them only while solid', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    mount();
    run();
    expect(groups().length).toBe(1);
    expect(groups()[0]!.querySelectorAll('.dw-chair-piece').length).toBeGreaterThan(3);
    expect(ruleOf(".dw-chair-layer[data-dw-chair-drawing='solid']")).toMatch(/visibility:\s*hidden/u);
    expect(ruleOf('.dw-chair-solid')).toMatch(/pointer-events:\s*none/u);
  });

  test('while solid the group still moves and counts nudges, and no piece is shaded; as pieces they are shaded', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    mount();
    run();
    expect(groups()[0]!.style.transform).not.toBe('');
    expect(groups()[0]!.style.zIndex).not.toBe('');
    expect(groups()[0]!.hasAttribute('data-nudges')).toBe(true);
    expect(shaded()).toBe(false);
    cleanup();
    solid.gpu = 'none';
    mount();
    run();
    expect(shaded()).toBe(true);
  });

  test('a loss returns to pieces, shaded in that same frame, and a restore returns to solid', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    mount();
    run();
    expect(drawing()).toBe('solid');
    expect(shaded()).toBe(false);
    solid.gpu = 'lost';
    tell();
    expect(drawing()).toBe('pieces');
    expect(shaded(), 'shaded without waiting for a frame').toBe(true);
    expect(solidTiles().length).toBe(0);
    solid.gpu = 'ready';
    tell();
    expect(drawing()).toBe('solid');
    expect(solidTiles().length).toBeGreaterThan(0);
  });

  test('art arriving later turns pieces into solids, and a story allowing software does too', () => {
    solid.gpu = 'software'; solid.art = 'loading';
    mount();
    run();
    expect(drawing()).toBe('pieces');
    solid.art = 'ready'; tell();
    expect(drawing()).toBe('pieces');
    act(() => { solid.software = true; for (const l of [...solid.toldSoftware]) l(); });
    expect(drawing()).toBe('solid');
  });

  test('the tile layer is stopped when the run is cleared', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    mount();
    run();
    expect(solidTiles().length).toBeGreaterThan(0);
    see(false);
    expect(solidTiles().length).toBe(0);
  });
  test('the painter hands the renderer the resting chair with its shadow, inside the tile, and a lid in flight with its fade and none', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    pin(PINNED_SEED);
    mount({ plays: [{ ...play(1), id: 'play-6' }] });
    see(true); arm();
    const drawn: { bodies: { object: string; opacity: number; shadow: boolean; parts: { part: string }[] }[]; rect: { left: number; top: number; right: number; bottom: number } }[] = [];
    solid.draw = vi.fn((_ctx: unknown, rect: unknown, _density: unknown, bodies: unknown) => { drawn.push({ rect, bodies } as (typeof drawn)[number]); });
    for (let i = 0; i < 400 && !drawn.some((d) => d.bodies.some((b) => b.parts.length === 1 && b.parts[0]!.part === 'can-lid')); i++) frame();
    const lid = drawn.find((d) => d.bodies.some((b) => b.parts.length === 1 && b.parts[0]!.part === 'can-lid'));
    expect(lid, 'a frame drew the lid as a body of its own').toBeDefined();
    expect(lid!.bodies.find((b) => b.parts[0]!.part === 'can-lid')!.shadow).toBe(false);
    settled();
    const rest = drawn.at(-1)!;
    expect(rest, 'the rest is painted once the loop stops').toBeDefined();
    expect(rest.bodies.map((b) => b.object)).toEqual(['can']);
    expect(rest.bodies[0]!.shadow, 'a body that has hit casts its shadow').toBe(true);
    expect(rest.bodies[0]!.parts.map((p) => p.part)).toEqual(['can-body']);
    expect(rest.rect.left).toBeGreaterThanOrEqual(0);
    expect(rest.rect.right).toBeLessThanOrEqual(300);
    expect(rest.rect.top).toBeGreaterThanOrEqual(0);
    expect(rest.rect.bottom).toBeLessThanOrEqual(200);
    expect(drawn.some((d) => d.bodies.some((b) => b.object === 'can' && !b.shadow && b.parts.some((p) => p.part === 'can-body'))), 'a body still flying casts none').toBe(true);
  });

  test('a story forcing the pieces draws pieces on a context that is ready, told through the same listeners, and solid again when it lets go', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    mount();
    run();
    expect(drawing()).toBe('solid');
    act(() => { forcePieces(true); });
    expect(drawing()).toBe('pieces');
    expect(shaded(), 'shaded in the frame it is forced').toBe(true);
    expect(solidTiles().length).toBe(0);
    act(() => { forcePieces(false); });
    expect(drawing()).toBe('solid');
    expect(solidTiles().length).toBeGreaterThan(0);
  });

  test('a story that forces the pieces before the post mounts gives pieces from the first frame', () => {
    solid.gpu = 'ready'; solid.art = 'ready'; solid.pieces = true;
    mount();
    run();
    expect(drawing()).toBe('pieces');
    expect(solidTiles().length).toBe(0);
  });

  test('a render makes nothing of the page\'s solids: the effect asks for them, and not at all under forced colors', () => {
    forced = true; solid.gpu = 'ready'; solid.art = 'ready';
    mount();
    run();
    expect(solid.started, 'forced colors never start the renderer or the art').toBe(false);
    cleanup();
    forced = false;
    mount();
    expect(solid.started, 'the effect starts them').toBe(true);
    run();
    expect(drawing()).toBe('solid');
  });

  test('a post holding a play that has not run (a curtain shut over it, so nothing is armed) has asked for the solids, so the first throw it ever shows is solid from its start', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    mount({ covered: true });
    expect(groups(), 'nothing has run').toHaveLength(0);
    expect(solid.started, 'the art is requested as the page loads, not when the first throw starts').toBe(true);
  });

  test('a post holding a play that has not run, under forced colors, still never starts the solids', () => {
    forced = true; solid.gpu = 'ready'; solid.art = 'ready';
    mount({ covered: true });
    expect(solid.started).toBe(false);
    cleanup();
    mount();
    expect(solid.started, 'forced colors, not run: no renderer and no art fetch').toBe(false);
  });

  test('a post with no live play does not start the solids', () => {
    mount({ plays: [] });
    expect(solid.started).toBe(false);
  });

  test('forced colors turned off while the post is up start the solids then, and turned on remove the tile layer and shade the pieces', () => {
    forced = true; solid.gpu = 'ready'; solid.art = 'ready';
    mount();
    run();
    expect(drawing()).toBe('none');
    expect(solid.started).toBe(false);
    force(false);
    expect(solid.started).toBe(true);
    expect(drawing()).toBe('solid');
    expect(solidTiles().length).toBeGreaterThan(0);
    force(true);
    expect(drawing()).toBe('none');
    expect(solidTiles().length).toBe(0);
    expect(shaded(), 'shaded in the frame it is turned on').toBe(true);
  });

  test('after unmount the page\'s listener sets are empty and no tile is left', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    const m = mount();
    run();
    expect(solid.told.size).toBeGreaterThan(0);
    expect(solid.toldSoftware.size).toBeGreaterThan(0);
    expect(solidTiles().length).toBeGreaterThan(0);
    m.unmount();
    expect(solid.told.size).toBe(0);
    expect(solid.toldSoftware.size).toBe(0);
    expect(solidTiles().length).toBe(0);
  });

  /** A can that throws its lid (the pinned seed), the painter's draws recorded with the lid group's own opacity as it stood at the draw. */
  const canRun = () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    pin(PINNED_SEED);
    mount({ plays: [{ ...play(1), id: 'play-6' }] });
    see(true); arm();
    const calls: { bodies: { object: string; opacity: number; shadow: boolean; parts: { part: string }[] }[]; lid: string | null }[] = [];
    solid.draw = vi.fn((_ctx: unknown, _rect: unknown, _density: unknown, bodies: unknown) => {
      calls.push({ bodies: bodies as (typeof calls)[number]['bodies'], lid: document.querySelector<HTMLElement>('.dw-chair-lid')?.style.opacity ?? null });
    });
    return calls;
  };
  const isLid = (b: { readonly parts: readonly { readonly part: string }[] }) => b.parts.length === 1 && b.parts[0]!.part === 'can-lid';

  test('a lid in flight is drawn with its own fade, and the fade falls below 1 before it is spent', () => {
    /* Wide and tall enough, and the words in the middle, so that the lid is still inside the box when it starts to fade: a lid outside the box is in no tile and is not drawn. */
    areaWidth = 1200; size = { h: 1500 }; textRects = [{ left: 500, top: 300, width: 200, height: 60 }];
    const calls = canRun();
    for (let i = 0; i < 600 && !calls.some((d) => d.bodies.some((b) => isLid(b) && b.opacity < 1)); i++) frame();
    const lids = calls.flatMap((d) => d.bodies.filter(isLid).map((b) => ({ b, group: d.lid })));
    expect(lids.length).toBeGreaterThan(0);
    for (const { b, group } of lids) expect(b.opacity).toBeCloseTo(Number(group), 3);
    expect(lids.some(({ b }) => b.opacity < 1), 'a fading frame was drawn').toBe(true);
  });

  test('a context lost while a lid is in flight shades the lid in that same frame, as it shades the chairs', () => {
    const calls = canRun();
    for (let i = 0; i < 600 && !calls.some((d) => d.bodies.some(isLid)); i++) frame();
    const lidNodes = () => [...document.querySelectorAll<HTMLElement>('.dw-chair-lid .dw-chair-piece')];
    expect(lidNodes().length, 'a lid is in flight').toBeGreaterThan(0);
    expect(lidNodes().every((n) => n.style.background === '' && n.style.borderColor === '')).toBe(true);
    solid.gpu = 'lost';
    tell();
    expect(lidNodes().length).toBeGreaterThan(0);
    expect(lidNodes().every((n) => n.style.background !== '' || n.style.borderColor !== ''), 'every node of the lid shaded without waiting for a frame').toBe(true);
  });

  test('a rest is painted once and held, and a tile made again after the view returns draws again', () => {
    const calls = canRun();
    settled();
    const rested = calls.length;
    expect(rested).toBeGreaterThan(0);
    expect(calls.at(-1)!.bodies.every((b) => b.shadow), 'the last draw is the rest, every body of it asleep and casting its shadow').toBe(true);
    for (let i = 0; i < 6; i++) frame();
    expect(calls.length, 'no draw while it rests').toBe(rested);
    see(false); aim(false);
    expect(solidTiles().length).toBe(0);
    see(true); arm(); settled();
    expect(calls.length, 'a tile made again draws').toBeGreaterThan(rested);
    expect(calls.at(-1)!.bodies.every((b) => b.shadow)).toBe(true);
  });

  test('with several tiles held, one frame asks for each body\'s cover once and its rig at most once, and a tile the cover misses is not drawn', () => {
    size = { h: 1800 };
    solid.gpu = 'ready'; solid.art = 'ready';
    mount();
    see(true); arm();
    const tiles = solidTiles().length;
    expect(tiles, 'several tiles are held').toBeGreaterThan(2);
    const draws: number[] = [];
    solid.draw = vi.fn(() => { draws.push(clock); });
    let drew = 0;
    for (let i = 0; i < 60; i++) {
      hub.rigs = 0; hub.covers = 0; draws.length = 0;
      frame();
      if (draws.length === 0) continue;
      drew++;
      expect(hub.rigs, 'a rig is asked for at most once a frame however many tiles, and a chair keeps its parts between frames').toBeLessThanOrEqual(1);
      expect(hub.covers, 'one chair, one cover a frame').toBe(1);
      expect(draws.length, 'a tile the bodies do not reach is skipped').toBeLessThan(tiles);
    }
    expect(drew, 'some frame drew').toBeGreaterThan(0);
  });

  /* ---- What the painter hands the renderer, read closely. ---- */
  interface Handed { worldFloor: number; rect: { left: number; top: number; right: number; bottom: number }; floorY: number; list: SolidBody[]; views: ReturnType<typeof bodies>; lid: { x: number; y: number; opacity: number; matrix: number[] } | null; clock: number; box: { w: number; h: number } }
  /** Every draw the page's renderer is asked for, as it stood at the call (the bodies' own places are the world's live objects, so they are copied), with the world's bodies and the lid group's style at that moment. */
  const handed = (): Handed[] => {
    const calls: Handed[] = [];
    solid.draw = vi.fn((_ctx: unknown, rect: unknown, _density: unknown, list: unknown, floorY: unknown) => {
      const group = document.querySelector<HTMLElement>('.dw-chair-lid');
      const at = group ? /translate3d\(([-\d.]+)px, ([-\d.]+)px, 0px\) matrix3d\(([^)]*)\)/u.exec(group.style.transform) : null;
      calls.push({
        rect: { ...(rect as Handed['rect']) }, floorY: floorY as number, clock, worldFloor: hub.world?.floorY ?? NaN, box: { w: areaWidth, h: size.h },
        list: (list as SolidBody[]).map((b) => ({ ...b, position: { ...b.position }, rotation: [...b.rotation], parts: b.parts.map((p) => ({ part: p.part, matrix: [...p.matrix] })) })),
        views: hub.world ? bodies(hub.world) : [],
        lid: at ? { x: Number(at[1]), y: Number(at[2]) + LID_TOP, opacity: Number(group!.style.opacity), matrix: at[3]!.split(',').map(Number) } : null,
      });
    });
    return calls;
  };
  /** A unit quaternion's turn as a column-major matrix, worked out here from the quaternion (the oracle for the effect's own). */
  const turnOf = (q: { w: number; x: number; y: number; z: number }): number[] => {
    const { w, x, y, z } = q;
    return [1 - 2 * (y * y + z * z), 2 * (x * y + z * w), 2 * (x * z - y * w), 0, 2 * (x * y - z * w), 1 - 2 * (x * x + z * z), 2 * (y * z + x * w), 0, 2 * (x * z + y * w), 2 * (y * z - x * w), 1 - 2 * (x * x + y * y), 0, 0, 0, 0, 1];
  };
  const IDENTITY_MATRIX = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  const near = (got: readonly number[], want: readonly number[], tolerance: number, what: string) => {
    expect(got.length, `${what}: its length`).toBe(want.length);
    expect(got.every((n, i) => Math.abs(n - want[i]!) <= tolerance), `${what}: ${JSON.stringify(got)} against ${JSON.stringify(want)}`).toBe(true);
  };
  /** The rig's names, by object, as mesh.ts draws it; and the piece of the pieces list that moves each (null: the object's own frame). */
  const RIG: Record<string, readonly (readonly [string, string | null])[]> = {
    chair: [['chair-back', null], ['chair-seat', 'seat'], ['chair-rear', 'rear']],
    ladder: [['ladder-front', null], ['ladder-tread', 'tread-0'], ['ladder-tread', 'tread-1'], ['ladder-tread', 'tread-2'], ['ladder-tread', 'tread-3'], ['ladder-rear', 'rear'], ['ladder-spreader', 'spreader']],
    can: [['can-body', null]],
    extinguisher: [['ext-body', null]],
  };
  /** How far a lid's picture is taken to reach from its middle (the lid's radius, its handle and the rim's antialiasing), and how much nearer than any body it is drawn: the lid's own figures. */
  const LID_BOX = 44;
  const LID_FRONT = 50;
  const lidCover = (at: { x: number; y: number }): Cover => ({ left: Math.floor(at.x - LID_BOX), top: Math.floor(at.y - LID_BOX), right: Math.ceil(at.x + LID_BOX), bottom: Math.ceil(at.y + LID_BOX) });
  /** The view a drawn body is of: the one at its place (the effect hands the world's own position). */
  const viewOf = (c: Handed, b: SolidBody) => c.views.find((v) => v.position.x === b.position.x && v.position.y === b.position.y && v.position.z === b.position.z);
  const areaOf = (r: Cover) => Math.max(0, r.right - r.left) * Math.max(0, r.bottom - r.top);
  /** Within `slack` px on every side (a lid's place is read back from its style, to two decimals). */
  const within = (a: Cover, g: Cover, slack = 0) => a.left >= g.left - slack && a.top >= g.top - slack && a.right <= g.right + slack && a.bottom <= g.bottom + slack;
  const same = (a: Cover, b: Cover, slack: number) => Math.abs(a.left - b.left) <= slack && Math.abs(a.top - b.top) <= slack && Math.abs(a.right - b.right) <= slack && Math.abs(a.bottom - b.bottom) <= slack;
  /** A rectangle cut to tile `t` of a box `w` by `h` (512 px a tile, the last what is left). */
  const cutTo = (g: Cover, t: number, w: number, h: number): Cover => ({ left: Math.max(0, g.left), top: Math.max(512 * t, g.top), right: Math.min(w, g.right), bottom: Math.min(Math.min(512 * (t + 1), h), g.bottom) });
  interface Piece { id: number; body: Cover; shadow: Cover | null }
  /** A frame's pieces as the test works them out: each body drawn anywhere in the frame (one whose chair is not in the page yet is drawn nowhere) with what it covers (placing.ts `coversOf`), and the lid in flight. */
  const piecesAt = (same: readonly Handed[]): Piece[] => {
    const seen = new Map<number, Piece>();
    for (const c of same) {
      for (const b of c.list) {
        if (isLid(b)) continue;
        const v = viewOf(c, b);
        if (v && !seen.has(v.id)) seen.set(v.id, { id: v.id, ...coversOf(v, b.object, c.floorY) });
      }
    }
    const at = same[0]!.lid;
    return [...seen.values(), ...(at ? [{ id: -1, body: lidCover(at), shadow: null }] : [])];
  };
  /**
   * Checks the draws of one frame (or one paint outside a frame): each rectangle is one of the frame's groups (placing.ts `groupCovers` of every piece's picture and shown shadow)
   * cut to a tile, and its list is exactly the bodies whose picture or shadow lies in that group, each casting its shadow only where the shadow lies in it. Returns the group of each draw.
   */
  const checkDraws = (same: readonly Handed[]): Cover[] => {
    const pieces = piecesAt(same);
    const groups = groupCovers(pieces.flatMap((p) => (p.shadow ? [p.body, p.shadow] : [p.body])));
    return same.map((c) => {
      const t = Math.floor(c.rect.top / 512), box = c.box;
      const g = groups.find((x) => within(c.rect, cutTo(x, t, box.w, box.h), 1) && within(cutTo(x, t, box.w, box.h), c.rect, 1));
      expect(g, `${JSON.stringify(c.rect)} is one of the frame's groups ${JSON.stringify(groups)} cut to tile ${t}`).toBeDefined();
      const want = pieces.filter((p) => within(p.body, g!, 1) || (p.shadow !== null && within(p.shadow, g!)));
      const got = c.list.map((b) => (isLid(b) ? -1 : viewOf(c, b)?.id));
      expect(got.sort(), `the bodies drawn in ${JSON.stringify(g)}`).toEqual(want.map((p) => p.id).sort());
      for (const b of c.list) {
        if (isLid(b)) continue;
        const p = pieces.find((x) => x.id === viewOf(c, b)!.id)!;
        expect(b.shadow, 'a body casts its shadow in a rectangle exactly where the shadow shows and lies in it').toBe(p.shadow !== null && within(p.shadow, g!));
      }
      return g!;
    });
  };
  const byFrame = (calls: readonly Handed[]): Handed[][] => {
    const frames = new Map<number, Handed[]>();
    for (const c of calls) frames.set(c.clock, [...(frames.get(c.clock) ?? []), c]);
    return [...frames.values()];
  };

  test('every body is drawn as the world has it, from its pieces at the fold it has, and each rectangle is a group of what the bodies, their shadows and a lid in flight cover', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    pin(PINNED_SEED);
    const objects = ['chair', 'ladder', 'can'] as const;
    /* The tile layer reports a painter that throws with console.error and carries on, so a painter that breaks shows only there. */
    const reported = vi.spyOn(console, 'error').mockImplementation(() => {});
    mount({ plays: [play(1), { ...play(2), id: 'play-2' }, { ...play(3), id: 'play-6' }] });
    see(true); arm();
    const calls = handed();
    rest();
    expect(reported, 'the painter broke nothing').not.toHaveBeenCalled();
    reported.mockRestore();
    expect(calls.length).toBeGreaterThan(5);
    let withLid = 0, withLidless = 0, folding = false;
    for (const c of calls) {
      const bodiesDrawn = c.list.filter((b) => !b.parts.every((p) => p.part === 'can-lid'));
      expect(bodiesDrawn.length, 'a body whose chair is not in the page yet is not drawn').toBeLessThanOrEqual(c.views.length);
      bodiesDrawn.forEach((b) => {
        const v = viewOf(c, b)!;
        expect(v, 'each body drawn is one of the world\'s, at its place').toBeDefined();
        expect(b.object).toBe(objects[c.views.indexOf(v)]);
        expect(b.scale).toBe(v.scale);
        expect(b.position).toEqual(v.position);
        near(b.rotation, turnOf(v.quaternion), 1e-9, `the turn of ${b.object}`);
        expect(b.opacity).toBe(1);
        if (b.shadow) expect(v.phase, 'a body in flight casts no shadow').toBe('tumbling');
        const lidOn = b.parts.some((p) => p.part === 'can-lid');
        if (b.object === 'can') { if (lidOn) withLid++; else withLidless++; }
        const pieces = piecesFor(b.object, v.fold, lidOn);
        const rig = lidOn ? [...RIG.can!, ['can-lid', null] as const] : RIG[b.object]!;
        expect(b.parts.map((p) => p.part)).toEqual(rig.map(([part]) => part));
        b.parts.forEach((p, i) => {
          const piece = rig[i]![1];
          if (piece === null) { expect(p.matrix, `${p.part} is in the object's own frame`).toEqual(IDENTITY_MATRIX); return; }
          if (v.fold < 0.99) folding = true;
          near(p.matrix, pieces.find((x) => x.name === piece)!.matrix, 0.5, `${p.part}'s matrix`);
        });
      });
      const lids = c.list.filter((b) => b.parts.length === 1 && b.parts[0]!.part === 'can-lid');
      expect(lids.length, 'a lid in flight is drawn at most once a rectangle, and only while its group stands').toBeLessThanOrEqual(c.lid ? 1 : 0);
      if (lids.length === 1) {
        const lid = lids[0]!, at = c.lid!;
        expect(lid.object).toBe('can');
        expect(lid.parts).toEqual([{ part: 'can-lid', matrix: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -LID_TOP, 0, 1] }]);
        expect(lid.scale).toBe(1);
        expect(lid.shadow).toBe(false);
        expect(lid.opacity).toBeCloseTo(at.opacity, 2);
        near(lid.rotation, at.matrix, 1e-4, 'the lid\'s turn is the one its group has');
        expect(lid.position.x, 'the lid is in the world (the content area less INSET)').toBeCloseTo(at.x - INSET, 1);
        expect(lid.position.y, 'with the lift of the oblique view taken out').toBeCloseTo(at.y - K * LID_FRONT, 1);
        expect(lid.position.z, 'and nearer than any body').toBe(Z_FRONT + LID_FRONT);
      }
    }
    for (const same of byFrame(calls)) checkDraws(same);
    expect(withLid, 'the can was drawn with its lid on').toBeGreaterThan(0);
    expect(withLidless, 'and without it').toBeGreaterThan(0);
    expect(folding, 'a hinged object was drawn partly folded').toBe(true);
    expect(calls.some((c) => c.list.some(isLid)), 'a lid was drawn in flight').toBe(true);
    expect(calls.some((c) => c.list.some((b) => b.shadow)), 'a shadow was cast').toBe(true);
  });

  test('bodies apart are drawn apart: each frame draws no more than what their pictures and shown shadows cover, never the span between them', () => {
    size = { h: 1800 };
    solid.gpu = 'ready'; solid.art = 'ready';
    let spread = 0;
    for (const seed of [PINNED_SEED, 1, 2, 3, 5, 6]) {
      cleanup(); pin(seed);
      textRects = [{ left: 20, top: 40, width: 260, height: 300 }];
      mount({ plays: [play(1), play(2), { ...play(3), id: 'play-6' }] });
      see(true); arm();
      const calls = handed();
      rest();
      for (const same of byFrame(calls)) {
        const pieces = piecesAt(same);
        const inBox = (r: Cover): Cover => ({ left: Math.max(0, r.left), top: Math.max(0, r.top), right: Math.min(300, r.right), bottom: Math.min(1800, r.bottom) });
        const drawnArea = same.reduce((n, c) => n + areaOf(c.rect), 0);
        /* What the pictures and shown shadows cover, taken together where they meet (two that touch at a corner are drawn in the rectangle that holds both). */
        const covered = groupCovers(pieces.flatMap((p) => (p.shadow ? [p.body, p.shadow] : [p.body]))).reduce((n, g) => n + areaOf(inBox(g)), 0);
        const span = areaOf(inBox(pieces.reduce((u, p) => ({ left: Math.min(u.left, p.body.left), top: Math.min(u.top, p.body.top), right: Math.max(u.right, p.body.right), bottom: Math.max(u.bottom, p.body.bottom) }), pieces[0]!.body)));
        /* A lid's place is read back from its style to two decimals, so its box may be a px off on a side: 2% to spare. */
        expect(drawnArea, `frame ${same[0]!.clock} (seed ${seed}): drew ${drawnArea} px² for pieces covering ${covered}`).toBeLessThanOrEqual(covered * 1.02 + 2);
        if (pieces.length > 1 && span > 3 * covered) {
          spread++;
          expect(drawnArea * 3, `frame ${same[0]!.clock} (seed ${seed}): bodies far apart, not drawn in the ${span} px² between them`).toBeLessThan(span);
        }
      }
    }
    expect(spread, 'some frame had bodies far apart (the span between them three times what they cover)').toBeGreaterThan(0);
  });

  test('a body high over the floor casts no shadow, and is drawn in its own small rectangle, not one that reaches down to the floor', () => {
    size = { h: 1800 };
    solid.gpu = 'ready'; solid.art = 'ready';
    pin(PINNED_SEED);
    textRects = [{ left: 20, top: 40, width: 260, height: 200 }];
    mount({ plays: [play(1)] });
    see(true); arm();
    const calls = handed();
    rest();
    const high = calls.filter((c) => c.list.length === 1 && viewOf(c, c.list[0]!)!.phase === 'tumbling' && c.worldFloor - viewOf(c, c.list[0]!)!.position.y > 600);
    expect(high.length, 'the chair was drawn tumbling far above the floor').toBeGreaterThan(0);
    for (const c of high) {
      expect(c.list[0]!.shadow, 'its shadow is past the fade: none is cast').toBe(false);
      expect(c.rect.bottom - c.rect.top, `${JSON.stringify(c.rect)} is the chair's own, not down to the floor at ${c.floorY}`).toBeLessThan(300);
    }
  });

  test('with several tiles held, every tile a group meets is handed that group\'s one list, and each rectangle is a group cut to that tile', () => {
    size = { h: 1800 };
    solid.gpu = 'ready'; solid.art = 'ready';
    pin(PINNED_SEED);
    mount({ plays: [play(1), play(2)] });
    see(true); arm();
    const calls = handed();
    rest();
    let several = 0;
    for (const same of byFrame(calls)) {
      for (const c of same) expect(c.list.length, 'a body, once its pieces are in the page').toBeGreaterThan(0);
      const groups = checkDraws(same);
      for (let i = 0; i < same.length; i++) {
        for (let j = i + 1; j < same.length; j++) {
          if (groups[i] !== groups[j]) continue;
          several++;
          expect(same[j]!.list, 'a group\'s list is made once and handed to each tile it meets').toEqual(same[i]!.list);
        }
      }
    }
    expect(several, 'a group was drawn in more than one tile').toBeGreaterThan(0);
  });

  test('the same list object is handed to every tile a group meets, not one made for each', () => {
    size = { h: 1800 };
    solid.gpu = 'ready'; solid.art = 'ready';
    pin(PINNED_SEED);
    mount();
    see(true); arm();
    const draws = new Map<number, { rect: Cover; list: unknown }[]>();
    solid.draw = vi.fn((_ctx: unknown, rect: unknown, _density: unknown, list: unknown) => { draws.set(clock, [...(draws.get(clock) ?? []), { rect: { ...(rect as Cover) }, list }]); });
    rest();
    /* One body (one play): every draw of a frame is of its one group, cut to the tiles it meets. */
    const several = [...draws.values()].filter((l) => l.length > 1);
    expect(several.length, 'a frame drew in more than one tile').toBeGreaterThan(0);
    for (const l of several) for (const x of l) expect(x.list).toBe(l[0]!.list);
  });

  /**
   * The work the solids ask of the GL in a whole run, read at the GL itself (the real renderer, solid.ts, on a counting stand-in context) and so independent of how fast a machine is:
   * the pixels each draw covers (its viewport, which is the picture's canvas px, cw * ch) summed over a run, and how often the canvas is given a new size (a new drawing buffer,
   * 1 to 30 ms a time on SwiftShader). Commit efccbefb1 fixed a tile that drew the union of every body's cover (up to 1884 by 1024 px a tile, 135 Mpx in the budget story's 4 s
   * scroll, e2e/effect-tiles.spec.ts) and resized the canvas on most paints; this keeps it from coming back unseen.
   * The run is the budget story's three plays (an extinguisher, a chair and a can) from the pinned seed in a 1200 by 1000 box (the floor is near the window, so the rest is painted), every
   * frame to the loop's end and 200 more; and the same plays in a world asleep from its first step, for the rest. The bounds and how they were chosen are `LIMITS`'s comment.
   */
  test('a whole run asks the GL for a bounded number of pixels and resizes the canvas a bounded number of times, in flight and at rest', async () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const bin = readFileSync(path.resolve(here, 'art', 'meshes.bin'));
    const image = { width: 64, height: 64 } as unknown as TexImageSource;
    const meshes = readMeshes(JSON.parse(readFileSync(path.resolve(here, 'art', 'meshes.json'), 'utf8')), bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
    const art: SolidArt = { meshes, caps: image, wear: { chair: image, can: image, ladder: image, extinguisher: image } };
    /** One run of the budget story's three plays (an extinguisher, a chair and a can) on the real renderer, to the loop's end and 200 frames past it: what the GL was asked for. */
    const work = async (asleep: boolean) => {
      cleanup(); queue.clear(); clock = 0; hub.sleepAll = asleep;
      const { canvas, fake } = fakeCanvas();
      const count = { px: 0, draws: 0, resizes: 0, unexplained: 0 };
      let w = 100, h = 100, maxW = 0, maxH = 0, seen = 0;
      Object.defineProperty(canvas, 'width', { get: () => w, set: (n: number) => { if (n !== w) count.resizes++; w = n; } });
      Object.defineProperty(canvas, 'height', { get: () => h, set: (n: number) => { if (n !== h) count.resizes++; h = n; } });
      const gl = new Proxy(fake.gl, {
        get(t, prop: string) {
          const v = (t as unknown as Record<string, unknown>)[prop];
          if (prop === 'viewport') return (x: number, y: number, vw: number, vh: number) => {
            /* A resize (made just before this call, in the same paint) is explained when this picture is larger than any before it in a dimension: the canvas only grows. */
            const grew = vw > maxW || vh > maxH;
            if (count.resizes > seen && !grew) count.unexplained++;
            seen = count.resizes; maxW = Math.max(maxW, vw); maxH = Math.max(maxH, vh);
            count.px += vw * vh; count.draws++; (v as (...a: number[]) => void)(x, y, vw, vh); };
          return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(t) : v;
        },
      });
      (canvas as unknown as { getContext: () => unknown }).getContext = () => gl;
      const page = makeSolids({ canvas: () => canvas, art: () => Promise.resolve(art) });
      for (let i = 0; i < 20; i++) await Promise.resolve();
      expect(page.art, 'the art is read').toBe('ready');
      solid.gpu = 'ready'; solid.art = 'ready'; solid.real = page.renderer!;
      areaWidth = 1200; size = { h: 1000 };
      pin(PINNED_SEED);
      mount({ plays: [{ ...play(1), id: 'play-93' }, { ...play(2), id: 'play-0' }, { ...play(3), id: 'play-6' }] });
      see(true); arm();
      for (let i = 0; i < 1500 && (queue.size > 0 || i < 80); i++) frame();
      const run = { ...count };
      for (let i = 0; i < 200; i++) frame();
      return { run, idle: { px: count.px - run.px, draws: count.draws - run.draws, resizes: count.resizes - run.resizes, unexplained: count.unexplained - run.unexplained } };
    };
    const flight = await work(false);
    const rested = await work(true);
    const mpx = (n: number) => `${(n / 1e6).toFixed(3)} Mpx`;
    console.log(`solids' work, one run: in flight ${flight.run.draws} draws, ${mpx(flight.run.px)}, ${flight.run.resizes} resizes (${flight.run.unexplained} not from a larger picture); at rest ${rested.run.draws} draws, ${mpx(rested.run.px)}, ${rested.run.resizes} resizes`);
    expect(flight.run.draws, 'the run drew').toBeGreaterThan(5);
    expect(rested.run.draws, 'the rest drew').toBeGreaterThan(0);
    expect(flight.run.px, 'pixels drawn in flight').toBeLessThanOrEqual(LIMITS.flightPx);
    expect(flight.run.resizes, 'canvas resizes in flight: the few growth steps of the first frames').toBeLessThanOrEqual(LIMITS.flightResizes);
    expect(flight.run.unexplained, 'a paint that resized the canvas although its picture was no larger than one drawn before').toBe(0);
    expect(rested.run.px, 'pixels drawn at rest').toBeLessThanOrEqual(LIMITS.restPx);
    expect(rested.run.resizes, 'canvas resizes at rest (a fresh page: only its own first sizing)').toBeLessThanOrEqual(LIMITS.restResizes);
    expect(rested.run.unexplained, 'a paint at rest that resized the canvas although its picture was no larger than one drawn before').toBe(0);
    expect(flight.idle, 'nothing is drawn or resized once the loop has stopped').toEqual({ px: 0, draws: 0, resizes: 0, unexplained: 0 });
    expect(rested.idle, 'nothing is drawn or resized at rest').toEqual({ px: 0, draws: 0, resizes: 0, unexplained: 0 });
  });

  test('a chair keeps its parts for the whole run, a can makes them again once, when its lid has gone, and the extinguisher and a can at rest are not made again by a redraw', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    pin(PINNED_SEED);
    mount({ plays: [{ ...play(1), id: 'play-93' }] });
    see(true); arm();
    handed();
    hub.rigs = 0;
    rest();
    expect(hub.rigs, 'one rig for the extinguisher, however many frames and tiles').toBe(1);
    cleanup();
    mount({ plays: [{ ...play(1), id: 'play-6' }] });
    see(true); arm();
    handed();
    hub.rigs = 0;
    rest();
    expect(hub.rigs, 'a can: its parts with the lid on, and again without it').toBe(2);
    /* The rest is painted once more where the post comes back: the parts it already has are kept. */
    see(false); aim(false); see(true); arm();
    hub.rigs = 0;
    settled();
    expect(hub.rigs, 'a new run has its own parts').toBeLessThanOrEqual(2);
  });

  test('every piece of every object, drawn as pieces, has its matrix from the first frame, and a can\'s lid pieces leave with the lid', () => {
    pin(PINNED_SEED);
    mount({ plays: [play(1), { ...play(2), id: 'play-2' }, { ...play(3), id: 'play-6' }, ] });
    run();
    const views = bodies(hub.world!);
    expect(views).toHaveLength(3);
    groups().forEach((g, k) => {
      const v = views[k]!;
      const nodes = [...g.querySelectorAll<HTMLElement>('.dw-chair-piece')];
      const pieces = piecesFor(['chair', 'ladder', 'can'][k] as 'chair', v.fold, false);
      expect(nodes.length, `object ${k} has its nodes`).toBeGreaterThanOrEqual(pieces.length);
      pieces.forEach((piece, i) => {
        const at = /^matrix3d\(([^)]*)\)$/u.exec(nodes[i]!.style.transform);
        expect(at, `${piece.name} of object ${k} has a matrix`).not.toBeNull();
        near(at![1]!.split(',').map(Number), piece.matrix, 0.5, `${piece.name} of object ${k}`);
      });
    });
  });

  test('a lid in flight is shaded as pieces, each piece by the way it faces as the lid turns, a frame at a time', () => {
    areaWidth = 1200; size = { h: 1500 };
    solid.gpu = 'none'; solid.art = 'ready';
    pin(PINNED_SEED);
    mount({ plays: [{ ...play(1), id: 'play-6' }] });
    see(true); arm();
    const lidNodes = () => [...document.querySelectorAll<HTMLElement>('.dw-chair-lid .dw-chair-piece')];
    for (let i = 0; i < 600 && lidNodes().length === 0; i++) frame();
    expect(lidNodes().length, 'a lid is in flight').toBeGreaterThan(0);
    const lidPieces = canPiecesOf(true).filter((p) => p.lid);
    expect(lidPieces.length).toBe(lidNodes().length);
    /* What a style holds once a color is written to it, as the page reads it back. */
    const probe = document.createElement('div');
    const written = (css: string, property: 'background' | 'borderColor'): string => { probe.style[property] = css; return probe.style[property]; };
    const seen = new Set<string>();
    let checked = 0;
    for (let i = 0; i < 40 && lidNodes().length > 0; i++) {
      frame();
      const group = document.querySelector<HTMLElement>('.dw-chair-lid');
      const turn = group ? /matrix3d\(([^)]*)\)/u.exec(group.style.transform) : null;
      if (!turn) continue;
      const m = turn[1]!.split(',').map(Number);
      /* The pose's matrix is written to five places; the shade is of the matrix itself, so it is read from the style within that rounding. */
      lidNodes().forEach((n, k) => {
        const piece = lidPieces[k]!;
        const normal: [number, number, number] = [m[0]! * piece.normal[0] + m[4]! * piece.normal[1] + m[8]! * piece.normal[2], m[1]! * piece.normal[0] + m[5]! * piece.normal[1] + m[9]! * piece.normal[2], m[2]! * piece.normal[0] + m[6]! * piece.normal[1] + m[10]! * piece.normal[2]];
        const want = written(shadeOf(normal, piece.color), piece.kind === 'frame' ? 'borderColor' : 'background');
        if (piece.kind === 'frame') { expect(n.style.background, `${piece.name} has no background shade`).toBe(''); expect(n.style.borderColor, piece.name).toBe(want); }
        else { expect(n.style.borderColor, `${piece.name} has no border shade`).toBe(''); expect(n.style.background, `${piece.name} is shaded by the way it faces now`).toBe(want); }
        seen.add(n.style.background);
        checked++;
      });
    }
    expect(checked, 'the lid was checked over several frames').toBeGreaterThan(lidPieces.length * 3);
    expect(seen.size, 'the shade follows the lid as it turns').toBeGreaterThan(1);
  });

  test('a lid in flight keeps the loop going when every body is asleep, until it is spent', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    hub.sleepOnHit = true;
    mount({ plays: [{ ...play(1), id: 'play-6' }] });
    see(true); arm();
    for (let i = 0; i < 400 && !document.querySelector('.dw-chair-lid'); i++) frame();
    expect(document.querySelector('.dw-chair-lid'), 'the can hit and its lid is in flight').not.toBeNull();
    expect(bodies(hub.world!).every((b) => b.asleep), 'the can is asleep').toBe(true);
    for (let i = 0; i < 1500 && queue.size > 0; i++) frame();
    expect(queue.size, 'the loop ended').toBe(0);
    expect(document.querySelector('.dw-chair-lid'), 'the lid flew until it was spent').toBeNull();
  });

  test('a dent still growing keeps the loop going when the body that made it is asleep', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    hub.sleepOnHit = true;
    mount();
    see(true); arm();
    const slope = () => Number(document.querySelector('feComponentTransfer feFuncR')?.getAttribute('slope'));
    for (let i = 0; i < 400 && dents().length === 0; i++) frame();
    expect(dents(), 'the chair hit').toHaveLength(1);
    expect(bodies(hub.world!).every((b) => b.asleep)).toBe(true);
    for (let i = 0; i < 1500 && queue.size > 0; i++) frame();
    expect(slope(), 'the dent reached full depth').toBe(1);
  });

  test('a size change wakes a standing loop without asking for a second frame', () => {
    mount();
    see(true); arm();
    for (let i = 0; i < 3; i++) frame();
    expect(queue.size, 'one frame is asked for').toBe(1);
    size = { h: 220 };
    act(() => { for (const r of sized) r.cb(); });
    expect(queue.size, 'a loop that is running is not asked again').toBe(1);
  });

  describe('a resize under reduced motion', () => {
    beforeEach(() => { document.documentElement.setAttribute('data-kb-motion', 'reduce'); });
    afterEach(() => { document.documentElement.removeAttribute('data-kb-motion'); });

    test('settles the pile in the new box at once and draws it, with no frame asked for, as pieces', () => {
      mount({ plays: [play(1), play(2)] });
      see(true); aim(true);
      const before = groups().map((g) => g.style.transform);
      size = { h: 400 };
      act(() => { for (const r of sized) r.cb(); });
      expect(requested, 'no frame').toBe(0);
      const after = groups().map((g) => g.style.transform);
      expect(after, 'the chairs are drawn where the taller box has them').not.toEqual(before);
      for (const g of groups()) expectOnFloor(g, 400);
    });

    test('draws the solids again in the new box', () => {
      solid.gpu = 'ready'; solid.art = 'ready';
      mount({ plays: [play(1)] });
      see(true); aim(true);
      const calls = handed();
      for (let i = 0; i < 3; i++) frame();
      expect(calls.length, 'the rest is drawn').toBeGreaterThan(0);
      const drawn = calls.length, floor = calls.at(-1)!.floorY;
      size = { h: 400 };
      act(() => { for (const r of sized) r.cb(); });
      for (let i = 0; i < 3; i++) frame();
      expect(calls.length, 'the tile was drawn again').toBeGreaterThan(drawn);
      const last = calls.at(-1)!;
      expect(last.floorY, 'on the taller box\'s floor').toBeCloseTo(hub.world!.floorY, 6);
      expect(last.floorY).toBeGreaterThan(floor);
      expect(last.list[0]!.position).toEqual(last.views[0]!.position);
    });
  });

  test('a frame that finds the renderer gone (the page lost its context and has not said so yet) draws nothing and breaks nothing, and so does one whose drawing has changed to pieces', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    pin(PINNED_SEED);
    const reported = vi.spyOn(console, 'error').mockImplementation(() => {});
    mount();
    see(true); arm();
    const calls = handed();
    for (let i = 0; i < 400 && calls.length === 0; i++) frame();
    expect(calls.length, 'drawing while the renderer is there').toBeGreaterThan(0);
    const before = calls.length;
    solid.gpu = 'none';
    for (let i = 0; i < 3; i++) frame();
    expect(calls.length, 'nothing is drawn with no renderer').toBe(before);
    expect(reported, 'and the painter broke nothing in not drawing').not.toHaveBeenCalled();
    solid.gpu = 'ready';
    for (let i = 0; i < 2; i++) frame();
    expect(calls.length, 'and drawing goes on once there is one').toBeGreaterThan(before);
    /* A render (any one) that finds the pieces forced draws them before the page has said so: the solids are not drawn over them. */
    solid.pieces = true;
    act(() => { hub.setPlays([play(1)]); });
    const forced = calls.length;
    for (let i = 0; i < 3; i++) frame();
    expect(calls.length, 'no solid is drawn while the drawing is the pieces').toBe(forced);
    reported.mockRestore();
  });

  test('a body whose cover has no width or no height, or lies off a tile, draws nothing in it; one with an area is drawn there', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    size = { h: 1800 };
    mount();
    see(true); arm(); settled();
    const calls = handed();
    let flip = false;
    /* The cover is held where it is until something marks the rest stale: a size change wakes the loop, which does. */
    const drawnWith = (cover: { left: number; top: number; right: number; bottom: number }) => {
      hub.cover = cover;
      calls.length = 0;
      flip = !flip;
      size = { h: flip ? 1801 : 1800 };
      act(() => { for (const r of sized) r.cb(); });
      rest(200);
      return [...new Set(calls.map((c) => JSON.stringify(c.rect)))].map((j) => JSON.parse(j) as unknown);
    };
    expect(drawnWith({ left: 40, top: 100, right: 40, bottom: 300 }), 'no width').toEqual([]);
    expect(drawnWith({ left: 40, top: 100, right: 90, bottom: 100 }), 'no height').toEqual([]);
    expect(drawnWith({ left: 40, top: 512, right: 90, bottom: 700 }), 'the cover starts where the first tile ends').toEqual([{ left: 40, top: 512, right: 90, bottom: 700 }]);
    expect(drawnWith({ left: 40, top: 100, right: 90, bottom: 512 }), 'the cover ends where the second tile starts').toEqual([{ left: 40, top: 100, right: 90, bottom: 512 }]);
    expect(drawnWith({ left: 40, top: 100, right: 90, bottom: 300 }), 'an area').toEqual([{ left: 40, top: 100, right: 90, bottom: 300 }]);
  });

  test('before a run stands there is no tile layer, even where the drawing is solid', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    mount();
    expect(solidTiles().length, 'mounted, nothing thrown').toBe(0);
    see(true); arm(); settled();
    expect(solidTiles().length, 'a run stands').toBeGreaterThan(0);
  });

  test('a tile layer made while the bodies are moving loops with them', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    pin(PINNED_SEED);
    mount();
    see(true); arm();
    const calls = handed();
    for (let i = 0; i < 400 && calls.length === 0; i++) frame();
    expect(calls.length, 'drawing while the bodies fly').toBeGreaterThan(0);
    act(() => { solid.gpu = 'lost'; for (const l of [...solid.told]) l(); });
    expect(solidTiles().length, 'the layer is gone with the context').toBe(0);
    act(() => { solid.gpu = 'ready'; for (const l of [...solid.told]) l(); });
    expect(solidTiles().length, 'and made again with it').toBeGreaterThan(0);
    const drawsAt: number[] = [];
    for (let i = 0; i < 6 && queue.size > 0; i++) { const n = calls.length; frame(); drawsAt.push(calls.length - n); }
    expect(drawsAt.length, 'the bodies are still moving').toBeGreaterThanOrEqual(4);
    expect(drawsAt.filter((n) => n > 0).length, `the layer draws in the frames the bodies move in: ${drawsAt}`).toBeGreaterThanOrEqual(drawsAt.length - 1);
  });

  test('the page\'s notice that the drawing changed is carried out in the turn it is given: the layer\'s word, the tiles and the pieces\' shades are there before React has rendered', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    mount();
    run();
    expect(drawing()).toBe('solid');
    expect(solidTiles().length).toBeGreaterThan(0);
    act(() => {
      solid.gpu = 'lost';
      for (const l of [...solid.told]) l();
      expect(drawing(), 'the layer says so at once').toBe('pieces');
      expect(solidTiles().length, 'the tiles are gone').toBe(0);
      expect(shaded(), 'and the pieces are shaded').toBe(true);
    });
  });

  test('a draw made outside a frame (the box changed size) is of the bodies and the floor as they are then, each time', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    pin(PINNED_SEED);
    mount({ plays: [play(1), play(2)] });
    see(true); arm(); settled();
    const calls = handed();
    for (const h of [260, 330, 400]) {
      size = { h };
      act(() => { for (const r of sized) r.cb(); });
    }
    expect(calls.length, 'the box was drawn outside a frame').toBeGreaterThan(1);
    for (const c of calls) {
      checkDraws([c]);
      expect(c.floorY, 'the floor the draw is given is the world\'s then').toBeCloseTo(c.worldFloor, 6);
    }
    expect(new Set(calls.map((c) => c.floorY)).size, 'each size has its own floor').toBeGreaterThan(1);
  });

  test('a lid in flight is drawn in its own box: alone where it is clear of the can, with it where they meet, on whichever side it flies', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    areaWidth = 1200; size = { h: 1500 };
    /* The can covers a small place in the middle of the box (a cover the test gives it), so that the lid's box decides each rectangle. */
    const can = { left: 600, top: 400, right: 601, bottom: 401 };
    const seen = { apart: 0, left: 0, right: 0 };
    for (const seed of Array.from({ length: 16 }, (_, i) => i + 1)) {
      cleanup(); pin(seed);
      hub.cover = can;
      /* The words on the right half of the box for half the seeds, so that the lid flies right as well as left. */
      textRects = seed % 2 === 0 ? [{ left: 800, top: 300, width: 300, height: 60 }] : null;
      mount({ plays: [{ ...play(1), id: 'play-6' }] });
      see(true); arm();
      const calls = handed();
      rest();
      for (const c of calls) {
        const lid = c.list.find(isLid);
        if (!lid || !c.lid) continue;
        const box = lidCover(c.lid);
        const groups = groupCovers([can, box]);
        const t = Math.floor(c.rect.top / 512);
        const g = groups.find((x) => same(cutTo(x, t, 1200, 1500), c.rect, 1));
        expect(g, `${JSON.stringify(c.rect)} is one of ${JSON.stringify(groups)} cut to a tile (seed ${seed})`).toBeDefined();
        if (groups.length === 2) {
          seen.apart++;
          expect(c.list, 'apart, the lid is drawn alone in its box').toEqual([lid]);
        }
        if (box.right < can.left) seen.left++;
        if (box.left > can.right) seen.right++;
      }
      for (const c of calls.filter((x) => !x.list.some(isLid))) expect(same(c.rect, can, 0), `with no lid in it, a rectangle is the can's own (seed ${seed})`).toBe(true);
    }
    expect(seen.apart, 'the lid was drawn apart from the can').toBeGreaterThan(0);
    expect(seen.left, 'clear of it on the left').toBeGreaterThan(0);
    expect(seen.right, 'and on the right').toBeGreaterThan(0);
  });

  test('a layer made while the bodies are at rest does not loop: nothing is asked for and nothing is drawn again', () => {
    solid.gpu = 'ready'; solid.art = 'ready';
    pin(PINNED_SEED);
    mount();
    run();
    expect(queue.size, 'at rest').toBe(0);
    const calls = handed();
    act(() => { solid.gpu = 'lost'; for (const l of [...solid.told]) l(); });
    act(() => { solid.gpu = 'ready'; for (const l of [...solid.told]) l(); });
    expect(solidTiles().length, 'the layer is made again').toBeGreaterThan(0);
    rest(100);
    expect(calls.length, 'it drew the rest').toBeGreaterThan(0);
    const drawn = calls.length;
    for (let i = 0; i < 6; i++) frame();
    expect(calls.length, 'and holds it').toBe(drawn);
    expect(queue.size, 'no frame is asked for').toBe(0);
  });
});

/*
 * A play that lands live is thrown at its beat (issue #2376): the engine's landing covers the post while `landing` is `covered`, so an object thrown then is never seen to hit. The room it needs
 * is made under that cover, and the object enters once the landing has ended, however it ended.
 */
describe('a play that lands live', () => {
  const heard = () => (hub.sound.play.mock.calls as unknown as [string][]).map((c) => c[0]);
  const at = (id: string, phase: 'covered' | 'opened') => ({ play: id, phase });
  const land = (id: string, phase: 'covered' | 'opened' | null) => act(() => { hub.setLanding(phase === null ? undefined : at(id, phase)); });
  /** Whether the post's landings are held now: the last thing the effect said. */
  const held = () => made.hold.mock.calls.at(-1)?.[0] ?? false;
  /** The play arrives on the standing post, its cover shut, in one commit as the engine gives it. */
  const arrive = (plays: CardPlay[], id: string) => act(() => { hub.setPlays(plays); hub.setLanding(at(id, 'covered')); });
  const frames = (ms: number) => { for (let t = 0; t < ms; t += 16) frame(); };

  test('the card draws its own arrival', () => {
    expect(ui.entrance).toBe(true);
    expect(ui.foldsRow).toBeUndefined();
  });

  test.each([['chair', 'play-0'], ['can', 'play-6'], ['ladder', 'play-2'], ['extinguisher', 'play-93']] as const)('a %s is not thrown under the cover, however long it is shut, and is thrown and heard once it has opened', (object, id) => {
    expect(objectOf(id)).toBe(object);
    mount({ plays: [{ ...play(1), id }], landing: at(id, 'covered') });
    see(true); arm();
    frames(2000);
    expect(groups(), 'nothing is thrown under the cover').toHaveLength(0);
    expect(dents()).toHaveLength(0);
    expect(heard()).toEqual([]);
    expect(areaEl().style.getPropertyValue('--dw-chair-room'), 'its room is made under the cover').toBe(`${roomHeightOf([object])}px`);
    land(id, 'opened');
    expect(groups(), 'it enters at the beat, with no second wait').toHaveLength(1);
    expect(dents(), 'and has not hit yet').toHaveLength(0);
    land(id, null);
    settled();
    expect(groups()).toHaveLength(1);
    expect(dents()).toHaveLength(1);
    expect(heard().filter((k) => /hit$/u.test(k))).toHaveLength(1);
  });

  test('its throw is the one its seed gives any run: the same dent and the same rest', () => {
    pin(PINNED_SEED);
    mount();
    run();
    const plain = { dent: dentAt(), rest: groups()[0]!.style.transform };
    cleanup();
    mount({ landing: at(chairId(1), 'covered') });
    see(true); arm();
    frames(700);
    land(chairId(1), 'opened');
    land(chairId(1), null);
    settled();
    expect({ dent: dentAt(), rest: groups()[0]!.style.transform }).toEqual(plain);
  });

  test('the chairs already on the post stay where they lie while the new one waits, and it alone is thrown', () => {
    pin(PINNED_SEED);
    mount({ plays: [play(1)] });
    run();
    const lay = groups()[0]!.style.transform, dent = dentAt();
    hub.sound.play.mockClear();
    expect(held()).toBe(false);
    arrive([play(1), play(2)], chairId(2));
    expect(held(), "the post's next landing waits for this one's throw").toBe(true);
    frames(1000);
    expect(groups().map((g) => g.dataset.play)).toEqual([chairId(1)]);
    expect(groups()[0]!.style.transform).toBe(lay);
    expect(heard()).toEqual([]);
    land(chairId(2), 'opened');
    expect(groups().map((g) => g.dataset.play)).toEqual([chairId(1), chairId(2)]);
    land(chairId(2), null);
    settled();
    expect(dentAt()[0]).toEqual(dent[0]);
    expect(dents()).toHaveLength(2);
    expect(heard().filter((k) => k === 'steel-chair.hit'), 'one hit: the new one').toHaveLength(1);
  });

  test('a landing a press ended early, with no opened beat given, still throws it, once', () => {
    mount({ landing: at(chairId(1), 'covered') });
    see(true); arm();
    expect(groups()).toHaveLength(0);
    land(chairId(1), null);
    expect(groups()).toHaveLength(1);
    settled();
    expect(groups()).toHaveLength(1);
    expect(heard().filter((k) => k === 'steel-chair.hit')).toHaveLength(1);
  });

  test('a beat that comes before the post has been framed for its wait throws it when the wait ends, once', () => {
    mount({ landing: at(chairId(1), 'covered') });
    see(true); aim(true);
    act(() => { vi.advanceTimersByTime(100); });
    land(chairId(1), 'opened');
    land(chairId(1), null);
    expect(groups()).toHaveLength(0);
    act(() => { vi.advanceTimersByTime(200); });
    expect(groups()).toHaveLength(1);
    settled();
    expect(heard().filter((k) => k === 'steel-chair.hit')).toHaveLength(1);
  });

  test('two that land in a row are each thrown at their own beat', () => {
    mount({ plays: [play(1)], landing: at(chairId(1), 'covered') });
    see(true); arm();
    land(chairId(1), 'opened');
    land(chairId(1), null);
    settled();
    arrive([play(1), play(2)], chairId(2));
    frames(500);
    expect(groups()).toHaveLength(1);
    land(chairId(2), 'opened');
    expect(groups()).toHaveLength(2);
    settled();
    expect(heard().filter((k) => k === 'steel-chair.hit')).toHaveLength(2);
  });

  test('a beat that came under a curtain throws it once the curtain opens', () => {
    mount({ covered: true, landing: at(chairId(1), 'covered') });
    see(true); aim(true);
    land(chairId(1), null);
    frames(1000);
    expect(groups()).toHaveLength(0);
    act(() => { hub.setCovered(false); hub.setLanding(at(chairId(1), 'opened')); });
    land(chairId(1), null);
    see(true); arm();
    expect(groups()).toHaveLength(1);
    settled();
    expect(heard().filter((k) => k === 'steel-chair.hit')).toHaveLength(1);
  });

  test('Throw again under the cover throws the standing chairs and leaves the new one to its beat', () => {
    mount({ plays: [play(1)] });
    run();
    arrive([play(1), play(2)], chairId(2));
    act(() => { (lastView().controls[0] as { run: () => void }).run(); });
    frames(1000);
    expect(groups().map((g) => g.dataset.play)).toEqual([chairId(1)]);
    land(chairId(2), 'opened');
    expect(groups()).toHaveLength(2);
  });

  describe("the post's next landing is held back until the throw has ended", () => {
    test('from under the cover until every body is asleep', () => {
      mount({ landing: at(chairId(1), 'covered') });
      see(true); arm();
      expect(held(), 'held before the beat, so none starts as this one ends').toBe(true);
      frames(500);
      expect(held(), 'a run with nothing in it yet lets nothing go').toBe(true);
      land(chairId(1), 'opened');
      land(chairId(1), null);
      frames(480);
      expect(dents(), 'it has hit').toHaveLength(1);
      expect(held(), 'and is still falling').toBe(true);
      settled();
      expect(busyNow()).toBe(false);
      expect(held()).toBe(false);
      act(() => { (lastView().controls[0] as { run: () => void }).run(); });
      settled();
      expect(made.hold.mock.calls, 'taken once and let go once, and a later run says nothing').toEqual([[true], [false]]);
    });

    test.each([
      ['the post leaves the view mid-throw', () => { see(false); }],
      ['a curtain shuts mid-throw', () => { act(() => { hub.setCovered(true); }); }],
      ['the play is gone mid-throw', () => { act(() => { hub.setPlays([]); }); }],
    ])('let go when %s', (_what, end) => {
      mount({ landing: at(chairId(1), 'covered') });
      see(true); arm();
      land(chairId(1), 'opened');
      land(chairId(1), null);
      frames(100);
      expect(held()).toBe(true);
      end();
      expect(held()).toBe(false);
    });

    test('let go as the landing ends where nothing is thrown: the post is out of the frame, or under a curtain', () => {
      mount({ landing: at(chairId(1), 'covered') });
      expect(held()).toBe(true);
      land(chairId(1), null);
      expect(held(), 'out of the frame').toBe(false);
      cleanup(); made.hold.mockClear();
      mount({ covered: true, landing: at(chairId(1), 'covered') });
      expect(held()).toBe(true);
      land(chairId(1), null);
      expect(held(), 'under a curtain').toBe(false);
    });

    test.each([['in view', false], ['under a curtain', true]])('let go when the play is gone while its landing still covers the post, %s', (_where, covered) => {
      mount({ covered, landing: at(chairId(1), 'covered') });
      see(true); arm();
      expect(held()).toBe(true);
      act(() => { hub.setPlays([]); });
      expect(held()).toBe(false);
    });

    test('never held by a run a scroll or Throw again started', () => {
      mount({ plays: [play(1), play(2)] });
      run();
      act(() => { (lastView().controls[0] as { run: () => void }).run(); });
      settled();
      expect(made.hold).not.toHaveBeenCalled();
    });
  });
});
