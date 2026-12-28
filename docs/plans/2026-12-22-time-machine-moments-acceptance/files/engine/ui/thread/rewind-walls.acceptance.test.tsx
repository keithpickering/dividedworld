/**
 * Acceptance, Task 4: under a rewind a wall and a drive stand as they stood at the point, and a moment a later draw, wash or gift changed is
 * offered (docs/plans/2026-12-22-time-machine-moments-plan.md). The cards are the engine's own test cards.
 */
import { cleanup, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState, type ComponentProps } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { createFake } from '../data/fake.ts';
import { renderIn, testInstance, type WorldOptions } from '../test-world.tsx';
import { ThreadScreen } from './Thread.tsx';

const MINUTE = 60_000;
type Rules = (typeof testInstance.cards)[number];
type CardUi = NonNullable<WorldOptions['cards']>[number];
type EffectProps = ComponentProps<NonNullable<CardUi['Effect']>>;
const rules = (key: string, extra: Partial<Rules> = {}): Rules => ({
  key, name: key, alignment: 'salty', rarity: 'common', reaches: ['post'], playPrice: () => 0,
  validateConfig: (c) => ({ ok: true, value: c ?? {} }), canApply: () => ({ ok: true, value: undefined }), ...extra,
});
const listed = (input: unknown, key: 'strokes' | 'cuts'): unknown[] => (input as Record<string, unknown[]>)[key]!;
const wallRules = rules('wall', {
  stack: 1,
  surface: {
    limitKey: 'wall.limit', mostLive: 10, coats: { line: 20, most: 40 },
    validateDraw: (input) => ({ ok: true, value: { strokes: listed(input, 'strokes') as never, payload: { box: { w: 60, h: 40 }, groups: [], strokes: listed(input, 'strokes') } } }),
    validateWash: (input) => ({ ok: true, value: { cuts: (listed(input, 'cuts') as { draw: string; presses: [number, number][]; radius: number }[]).map((c) => ({ ...c, aspect: 1 })), payload: { cuts: listed(input, 'cuts') } } }),
  },
});
const instance = {
  ...testInstance,
  cards: [
    wallRules,
    rules('appeal', { stack: 3, drive: { lasts: { unit: 'day', count: 7 }, gifts: ['giftSmall', 'giftBig'], overhead: 'giftOverhead' } }),
    rules('note'),
    rules('clock', { rarity: 'rare', lasts: { unit: 'day', count: 1 }, rewind: { upTo: 'rare' } }),
  ],
  settings: {
    ...testInstance.settings,
    cardSettings: { ...testInstance.settings.cardSettings, 'wall.limit': 100 },
    economy: { ...testInstance.settings.economy, giftSmall: 10, giftBig: 25, giftOverhead: 20 },
  },
};
const KEYS = instance.cards.map((c) => c.key);

/* A dab of paint at `x`, and a wash that takes one coat off a draw's dab. */
const dab = (x: number) => ({ strokes: [{ width: 0.04, aspect: 1, points: [[x, 0.5]] }] });
const pass = (draw: string) => ({ cuts: [{ draw, presses: Array.from({ length: 13 }, (_, k): [number, number] => [-0.5 + (k * 0.5) / 3, 0.5]), radius: 0.5 }] });

function seeded() {
  const fake = createFake({ instance });
  const ana = fake.seed.account('ana');
  const bo = fake.seed.account('bo');
  const anaFace = fake.seed.character(ana, 'Ana Face', 'face');
  const boFace = fake.seed.character(bo, 'Bo Face', 'face');
  const { thread, act: post } = fake.seed.thread('general', anaFace, 'Hello', 'The first words.');
  fake.seed.cards(bo, { clock: 3 });
  fake.seed.wallet(bo, 500);
  fake.signInAs(bo);
  const wait = (minutes: number) => { fake.clock.advance(minutes * MINUTE); };
  const play = (card: string) => fake.seed.card(boFace, post, card, { message: '' });
  const draw = async (wall: string, x: number) => {
    fake.signInAs(bo);
    const done = await fake.draw(wall, boFace, dab(x));
    if (!done.ok) throw new Error(done.error);
    return done.value.id;
  };
  const wash = async (wall: string, drawn: string) => {
    fake.signInAs(ana);
    expect((await fake.wash(wall, anaFace, pass(drawn))).ok).toBe(true);
    fake.signInAs(bo);
  };
  const edit = async (words: string) => {
    fake.signInAs(ana);
    expect((await fake.edit(post, anaFace, words)).ok).toBe(true);
    fake.signInAs(bo);
    return (await fake.history(post)).at(-1)!.id;
  };
  return { fake, ana, bo, anaFace, boFace, thread, post, wait, play, draw, wash, edit };
}

/**
 * A wall, a drive and a plain card. By the point the wall has two tags, the second partly washed, and the drive one gift. After it, a third tag is
 * drawn, the first is washed away and a second gift lands. Then Bo rewinds to the point.
 */
async function world() {
  const w = seeded();
  w.wait(3);
  const wall = w.play('wall');
  const drive = w.play('appeal');
  const note = w.play('note');
  w.wait(1);
  const first = await w.draw(wall, 0.1);
  const second = await w.draw(wall, 0.5);
  w.fake.seed.donation(w.boFace, drive, 100);
  w.wait(1);
  await w.wash(wall, second);
  w.wait(1);
  const point = await w.edit('The second words.');
  const wallThen = (await w.fake.surfaceActs(wall))!;
  const driveThen = (await w.fake.driveGifts([drive]))[0]!;
  w.wait(1);
  const later = await w.draw(wall, 0.9);
  await w.wash(wall, first);
  await w.wash(wall, first);
  w.fake.seed.donation(w.boFace, drive, 250);
  w.wait(1);
  await w.edit('The third words.');
  /* The world's own check: the wall and the drive have changed since the point. */
  expect((await w.fake.surfaceActs(wall))!.acts.map((a) => a.id)).not.toContain(first);
  expect((await w.fake.driveGifts([drive]))[0]!.total).toBe(350);
  const played = await w.fake.playCard('clock', w.boFace, w.post, { to: point }, '');
  if (!played.ok) throw new Error(`the rewind was refused: ${played.error}`);
  return { ...w, wall, drive, note, first, second, later, wallThen, driveThen, clock: played.value.id };
}
type Layer = { readonly act: { readonly id: string }; readonly past?: unknown };
const layersOf = async (w: Awaited<ReturnType<typeof world>>): Promise<Map<string, Layer>> =>
  new Map(((await w.fake.rewindView(w.clock))!.picture!.layers as readonly Layer[]).map((l) => [l.act.id, l]));
type Wall = { covered: number; older: number; acts: { id: string; share?: number; places?: unknown }[] };
const wallFacts = (wall: Wall) => ({ covered: wall.covered, older: wall.older, acts: wall.acts.map((a) => ({ id: a.id, share: a.share, places: a.places })) });

describe('the picture of a wall and a drive', () => {
  test('a wall’s layer carries what the wall answered at the point: the covered cells, each tag’s share and places, and the older count', async () => {
    const w = await world();
    const past = (await layersOf(w)).get(w.wall)!.past as Wall;
    expect(past).toBeDefined();
    expect(wallFacts(past)).toEqual(wallFacts(w.wallThen as unknown as Wall));
  });

  test('a tag washed away after the point is in it, and one added after is not', async () => {
    const w = await world();
    const past = (await layersOf(w)).get(w.wall)!.past as Wall;
    expect(past).toBeDefined();
    const ids = past.acts.map((a) => a.id);
    expect(ids).toContain(w.first);
    expect(ids).toContain(w.second);
    expect(ids).not.toContain(w.later);
  });

  test('a drive’s layer carries its total, count and gifts as at the point, and no other layer has any past', async () => {
    const w = await world();
    const layers = await layersOf(w);
    expect(layers.get(w.drive)!.past).toEqual(w.driveThen);
    expect(layers.get(w.drive)!.past).toMatchObject({ total: 100, count: 1 });
    expect(layers.get(w.note)).not.toHaveProperty('past');
  });
});

describe('a moment a later draw, wash or gift changed', () => {
  const offered = async (w: ReturnType<typeof seeded>) => (await w.fake.rewindPoints(w.post)).map((m) => m.act);

  test('a wall’s landing is offered once someone draws on it', async () => {
    const w = seeded();
    w.wait(3);
    const wall = w.play('wall');
    w.wait(1);
    expect(await offered(w)).not.toContain(wall);
    await w.draw(wall, 0.1);
    expect(await offered(w)).toContain(wall);
  });

  test('a wall’s landing is offered once its author washes it', async () => {
    const w = seeded();
    w.wait(3);
    const wall = w.play('wall');
    const drawn = await w.draw(wall, 0.1);
    w.wait(1);
    expect(await offered(w)).not.toContain(wall);
    await w.wash(wall, drawn);
    expect(await offered(w)).toContain(wall);
  });

  test('a drive’s landing is offered once someone gives to it', async () => {
    const w = seeded();
    w.wait(3);
    const drive = w.play('appeal');
    w.wait(1);
    expect(await offered(w)).not.toContain(drive);
    w.fake.seed.donation(w.boFace, drive, 100);
    expect(await offered(w)).toContain(drive);
  });
});

/* The wall's effect says which tags it was handed and has a press to draw and to wash; the drive's says what drives it was handed. */
let drawer = '';
function WallEffect({ children, plays, surface }: EffectProps) {
  const [said, setSaid] = useState<string[]>([]);
  useEffect(() => { surface?.near(); }, [surface]);
  const id = plays[0]!.id;
  const say = (what: string) => (a: { ok: boolean }) => setSaid((was) => [...was, `${what} ${a.ok ? 'done' : 'refused'}`]);
  return (
    <div data-kb-wrap="wall" data-acts={surface?.acts?.map((a) => `${a.id}:${a.share ?? ''}`).join(' ') ?? 'none'}>
      <button type="button" onClick={() => { void surface?.draw(id, drawer, dab(0.3)).then(say('draw')); }}>Draw</button>
      <button type="button" onClick={() => { void surface?.wash(id, pass(surface.acts![0]!.id)).then(say('wash')); }}>Wash</button>
      <output>{said.join(', ')}</output>
      {children}
    </div>
  );
}
function DriveEffect({ children, drives }: EffectProps) {
  const held = (drives ?? []).map((d) => ({ open: d.open, total: d.total, count: d.count, gifts: d.gifts.map((g) => g.id) }));
  return <div data-kb-wrap="appeal" data-drives={JSON.stringify(held)}>{children}</div>;
}
const art = { color: '#ffd23f', ink: '#1a1300', canvas: '', mark: '', credit: 'Test' };
const plain = (key: string, Effect: CardUi['Effect']): CardUi => ({ key, art, summary: 'x', lasts: () => 'Until it ends', effect: () => `${key}.`, Effect });
const Words = ({ children }: EffectProps) => <>{children}</>;
const cards: CardUi[] = [plain('wall', WallEffect), plain('appeal', DriveEffect), plain('note', Words), plain('clock', Words)];

describe('a wall and a drive on a rewound post', () => {
  beforeEach(() => {
    Element.prototype.scrollIntoView = vi.fn();
    localStorage.clear();
    document.documentElement.setAttribute('data-kb-motion', 'reduce');
  });
  afterEach(() => { cleanup(); document.documentElement.removeAttribute('data-kb-motion'); vi.restoreAllMocks(); });

  async function open() {
    const w = await world();
    drawer = w.anaFace;
    w.fake.signInAs(w.ana);
    const doc = (await w.fake.threadPage(w.thread, {}, 20, KEYS))!;
    renderIn(w.fake, <ThreadScreen thread={w.thread} doc={doc} />, { path: `/t/${w.thread}`, instance, cards });
    const post = await screen.findByRole('article', { name: /^Post 1 /u });
    return { w, post };
  }
  const wrap = (post: HTMLElement, key: string) => post.querySelector<HTMLElement>(`[data-kb-wrap="${key}"]`);

  test('the wall is handed the tags as they stood, and draws, washes and sends nothing', async () => {
    const { w, post } = await open();
    const then = w.wallThen.acts.map((a) => `${a.id}:${a.share ?? ''}`).join(' ');
    await waitFor(() => expect(wrap(post, 'wall')).toHaveAttribute('data-acts', then));
    const draw = vi.spyOn(w.fake, 'draw');
    const wash = vi.spyOn(w.fake, 'wash');
    const before = wallFacts((await w.fake.surfaceActs(w.wall)) as unknown as Wall);
    await userEvent.click(screen.getByRole('button', { name: 'Draw' }));
    await userEvent.click(screen.getByRole('button', { name: 'Wash' }));
    expect(await screen.findByText('draw refused, wash refused')).toBeInTheDocument();
    expect(draw).not.toHaveBeenCalled();
    expect(wash).not.toHaveBeenCalled();
    expect(wallFacts((await w.fake.surfaceActs(w.wall)) as unknown as Wall)).toEqual(before);
  });

  test('the drive is handed one closed drive holding the gifts and total of the point', async () => {
    const { w, post } = await open();
    const then = [{ open: false, total: 100, count: 1, gifts: w.driveThen.gifts.map((g) => g.id) }];
    await waitFor(() => expect(wrap(post, 'appeal')).toHaveAttribute('data-drives', JSON.stringify(then)));
  });
});
